import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

/** Same forwarded-bearer-token pattern used by Scribe's clients - the
 * investigator's own token gates the write, Realtime is just the transport. */
@Injectable()
export class RealtimeCaseMgmtClient {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  async updateSubjectLabel(
    caseId: string,
    subjectId: string,
    body: { label?: string; notes?: string },
    bearerToken: string,
  ): Promise<unknown> {
    const { data } = await firstValueFrom(
      this.http.patch(`${this.baseUrl()}/cases/${caseId}/subjects/${subjectId}`, body, {
        headers: { Authorization: `Bearer ${bearerToken}` },
      }),
    );
    return data;
  }

  private baseUrl(): string {
    return this.config.get('CASE_MGMT_URL', 'http://localhost:3004/api')!;
  }
}
