import { Inject, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { EVENT_SUBJECTS, NATS_EVENT_BUS, NatsEventBus } from '@org/event-contracts';
import { RealtimeCaseMgmtClient } from './realtime-case-mgmt-client.service.js';

interface JoinCasePayload {
  caseId: string;
}

interface LabelUpdatePayload {
  caseId: string;
  subjectId: string;
  label?: string;
  notes?: string;
}

/**
 * WebSocket transport for plan A4 (live in-canvas label editing) and X1
 * (scam flags + graph updates reaching every open investigation instantly).
 * Persistence lives in case-mgmt/pathfinder; this service only relays.
 */
@WebSocketGateway({ cors: { origin: '*' } })
export class RealtimeGateway implements OnGatewayConnection, OnModuleInit {
  @WebSocketServer() private server!: Server;
  private readonly logger = new Logger(RealtimeGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
    @Inject(NATS_EVENT_BUS) private readonly eventBus: NatsEventBus,
    private readonly caseMgmtClient: RealtimeCaseMgmtClient,
  ) {}

  onModuleInit(): void {
    this.eventBus.subscribe(EVENT_SUBJECTS.graphUpdated, (payload) => {
      if (payload.investigationId === 'all-open-cases') {
        this.server.emit('graph:updated', payload);
      } else {
        this.server.to(this.caseRoom(payload.investigationId)).emit('graph:updated', payload);
      }
    });

    this.eventBus.subscribe(EVENT_SUBJECTS.entityFlagged, (payload) => {
      this.server.emit('entity:flagged', payload);
    });
  }

  handleConnection(client: Socket): void {
    const token = this.extractToken(client);
    try {
      this.jwtService.verify(token, {
        secret: this.config.get('JWT_SECRET', 'dev-only-change-me'),
      });
    } catch {
      this.logger.warn(`Rejected WebSocket connection ${client.id}: invalid or missing token`);
      client.disconnect(true);
    }
  }

  @SubscribeMessage('case:join')
  handleJoinCase(@ConnectedSocket() client: Socket, @MessageBody() data: JoinCasePayload): void {
    client.join(this.caseRoom(data.caseId));
  }

  @SubscribeMessage('label:update')
  async handleLabelUpdate(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: LabelUpdatePayload,
  ): Promise<void> {
    const token = this.extractToken(client);
    const updated = await this.caseMgmtClient.updateSubjectLabel(
      data.caseId,
      data.subjectId,
      { label: data.label, notes: data.notes },
      token,
    );
    this.server.to(this.caseRoom(data.caseId)).emit('label:updated', updated);
  }

  private extractToken(client: Socket): string {
    return (client.handshake.auth?.['token'] as string) ?? '';
  }

  private caseRoom(caseId: string): string {
    return `case:${caseId}`;
  }
}
