import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, RequirePermission } from '@org/auth';
import { CasesService } from './cases.service.js';
import { CreateCaseDto } from './dto/create-case.dto.js';
import { CreateSubjectDto } from './dto/create-subject.dto.js';
import { UpdateSubjectDto } from './dto/update-subject.dto.js';

@Controller('cases')
export class CasesController {
  constructor(private readonly casesService: CasesService) {}

  @RequirePermission('case:write')
  @Post()
  create(@Body() dto: CreateCaseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.casesService.create(dto, user);
  }

  @RequirePermission('case:read')
  @Get()
  findAll(@CurrentUser() user: AuthenticatedUser) {
    return this.casesService.findAllForAgency(user.agencyId);
  }

  @RequirePermission('case:read')
  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.casesService.findOne(id);
  }

  @RequirePermission('label:edit')
  @Post(':id/subjects')
  addSubject(@Param('id') caseId: string, @Body() dto: CreateSubjectDto) {
    return this.casesService.addSubject(caseId, dto);
  }

  @RequirePermission('label:edit')
  @Patch(':id/subjects/:subjectId')
  updateSubject(
    @Param('id') caseId: string,
    @Param('subjectId') subjectId: string,
    @Body() dto: UpdateSubjectDto,
  ) {
    return this.casesService.updateSubject(caseId, subjectId, dto);
  }
}
