import {
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticatedUser, CurrentUser, RequirePermission } from '@org/auth';
import { DocumentsService, UploadedFile as UploadedFileShape } from './documents.service.js';

@Controller('cases/:caseId/documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @RequirePermission('document:upload')
  @Post()
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Param('caseId') caseId: string,
    @UploadedFile() file: UploadedFileShape,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.upload(caseId, file, user.userId);
  }

  @RequirePermission('document:read')
  @Get(':documentId/download-url')
  getDownloadUrl(@Param('documentId') documentId: string) {
    return this.documentsService.getDownloadUrl(documentId);
  }
}
