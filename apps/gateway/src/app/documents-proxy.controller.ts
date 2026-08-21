import { Controller, Param, Post, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import type { Request } from 'express';
import FormData from 'form-data';
import { firstValueFrom } from 'rxjs';

/**
 * The generic wildcard proxy (proxy.controller.ts) only forwards
 * JSON/urlencoded bodies, so document upload (a multipart body) needs its
 * own route that re-packs the file into a fresh multipart request downstream.
 */
@Controller('cases/:caseId/documents')
export class DocumentsProxyController {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  @Post()
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @Param('caseId') caseId: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: Request,
  ) {
    const form = new FormData();
    form.append('file', file.buffer, { filename: file.originalname, contentType: file.mimetype });

    const targetUrl = `${this.config.get('CASE_MGMT_URL', 'http://localhost:3004/api')}/cases/${caseId}/documents`;
    const response = await firstValueFrom(
      this.http.post(targetUrl, form, {
        headers: { ...form.getHeaders(), Authorization: req.headers.authorization ?? '' },
      }),
    );
    return response.data;
  }
}
