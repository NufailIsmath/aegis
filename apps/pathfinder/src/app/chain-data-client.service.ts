import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { JwtService } from '@nestjs/jwt';
import { firstValueFrom } from 'rxjs';
import { issueServiceToken, SERVICE_TOKEN_HEADER } from '@org/auth';
import type { Balance, CanonicalTx, Page } from '@org/canonical-model';

/** Thin HTTP client to chain-data, signing every call as required by the
 * plan §7 "sealed lookups" - chain-data is internal-only (see plan §5 topology). */
@Injectable()
export class ChainDataClient {
  constructor(
    private readonly http: HttpService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  async getAddressActivity(
    chainId: string,
    address: string,
    cursor?: string,
  ): Promise<Page<CanonicalTx>> {
    const { data } = await firstValueFrom(
      this.http.get(
        `${this.baseUrl()}/chains/${encodeURIComponent(chainId)}/address/${address}/activity`,
        { headers: this.authHeader(), params: cursor ? { cursor } : {} },
      ),
    );
    return data;
  }

  async getBalance(chainId: string, address: string): Promise<Balance[]> {
    const { data } = await firstValueFrom(
      this.http.get(
        `${this.baseUrl()}/chains/${encodeURIComponent(chainId)}/address/${address}/balance`,
        { headers: this.authHeader() },
      ),
    );
    return data;
  }

  async explorerUrl(chainId: string, kind: 'tx' | 'address', id: string): Promise<string> {
    const { data } = await firstValueFrom(
      this.http.get(`${this.baseUrl()}/chains/${encodeURIComponent(chainId)}/explorer-url`, {
        headers: this.authHeader(),
        params: { kind, id },
      }),
    );
    return data.url;
  }

  private baseUrl(): string {
    return this.config.get('CHAIN_DATA_URL', 'http://localhost:3002/api')!;
  }

  private authHeader(): Record<string, string> {
    const secret = this.config.get(
      'SERVICE_JWT_SECRET',
      'dev-only-service-secret-change-me',
    )!;
    return { [SERVICE_TOKEN_HEADER]: issueServiceToken(this.jwtService, secret, 'pathfinder') };
  }
}
