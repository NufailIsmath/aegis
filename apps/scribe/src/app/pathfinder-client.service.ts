import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import type { Subgraph } from '@org/canonical-model';

/** Same forwarded-bearer-token pattern as CaseMgmtClient - see that file's doc comment. */
@Injectable()
export class PathfinderClient {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  async querySubgraph(nodeIds: string[], bearerToken: string): Promise<Subgraph> {
    const { data } = await firstValueFrom(
      this.http.get(`${this.baseUrl()}/subgraph`, {
        headers: { Authorization: `Bearer ${bearerToken}` },
        params: { nodeIds: nodeIds.join(',') },
      }),
    );
    return data;
  }

  private baseUrl(): string {
    return this.config.get('PATHFINDER_URL', 'http://localhost:3003/api')!;
  }
}
