import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { RequirePermission } from '@org/auth';
import { TraceDto } from './dto/trace.dto.js';
import { TraceService } from './trace.service.js';

@Controller()
export class TraceController {
  constructor(private readonly traceService: TraceService) {}

  @RequirePermission('trace:run')
  @Post('trace')
  trace(@Body() dto: TraceDto) {
    return this.traceService.trace(dto);
  }

  @RequirePermission('trace:run')
  @Get('subgraph')
  subgraph(@Query('nodeIds') nodeIds: string) {
    return this.traceService.querySubgraph(nodeIds.split(','));
  }
}
