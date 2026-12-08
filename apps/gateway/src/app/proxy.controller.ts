import { All, Controller, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import type { Request, Response } from 'express';
import { firstValueFrom } from 'rxjs';

/** Maps the first path segment after /api to the env var holding that
 * downstream service's base URL - the gateway's whole routing table. */
const ROUTE_MAP: Record<string, string> = {
  auth: 'IAM_URL',
  users: 'IAM_URL',
  cases: 'CASE_MGMT_URL',
  trace: 'PATHFINDER_URL',
  subgraph: 'PATHFINDER_URL',
  flags: 'WATCHTOWER_URL',
  dossier: 'SCRIBE_URL',
  analyst: 'SCRIBE_URL',
};

const DEFAULT_URLS: Record<string, string> = {
  IAM_URL: 'http://localhost:3001/api',
  CASE_MGMT_URL: 'http://localhost:3004/api',
  PATHFINDER_URL: 'http://localhost:3003/api',
  WATCHTOWER_URL: 'http://localhost:3005/api',
  SCRIBE_URL: 'http://localhost:3006/api',
};

@Controller()
export class ProxyController {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  @All('*')
  async proxy(@Req() req: Request, @Res() res: Response): Promise<void> {
    if (req.path === '/api/health') {
      res.status(200).json({ status: 'ok', service: 'gateway' });
      return;
    }

    const segments = req.path.replace(/^\/api\//, '').split('/');
    const [prefix, ...rest] = segments;
    const envVar = ROUTE_MAP[prefix];

    if (!envVar) {
      res.status(404).json({ statusCode: 404, message: `Unknown route: ${req.path}` });
      return;
    }

    const targetBase = this.config.get(envVar, DEFAULT_URLS[envVar]);
    const targetUrl = [targetBase, prefix, ...rest].join('/');

    try {
      const response = await firstValueFrom(
        this.http.request({
          method: req.method as never,
          url: targetUrl,
          data: req.body,
          params: req.query,
          headers: { Authorization: req.headers.authorization ?? '' },
          validateStatus: () => true,
        }),
      );
      res.status(response.status).json(response.data);
    } catch (err) {
      res.status(502).json({ statusCode: 502, message: 'Bad gateway', error: String(err) });
    }
  }
}
