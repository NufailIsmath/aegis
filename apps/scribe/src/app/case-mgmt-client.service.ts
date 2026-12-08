import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

export interface CaseSubject {
  id: string;
  chainId: string;
  address: string;
  label?: string;
  /** Decrypted by case-mgmt on read (plan §7). */
  notes?: string;
}

export interface CaseDetail {
  id: string;
  title: string;
  description?: string;
  subjects: CaseSubject[];
}

/**
 * case-mgmt is reachable directly by end users through the gateway (plan §5
 * topology), so this call forwards the caller's own bearer token rather than
 * minting a separate service credential - the same permission check
 * (`case:read`) that gated the original request gates this one too.
 */
@Injectable()
export class CaseMgmtClient {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  async getCase(caseId: string, bearerToken: string): Promise<CaseDetail> {
    const { data } = await firstValueFrom(
      this.http.get(`${this.baseUrl()}/cases/${caseId}`, {
        headers: { Authorization: `Bearer ${bearerToken}` },
      }),
    );
    return data;
  }

  private baseUrl(): string {
    return this.config.get('CASE_MGMT_URL', 'http://localhost:3004/api')!;
  }
}
