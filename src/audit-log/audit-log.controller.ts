import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditLogService } from './audit-log.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';

@ApiTags('audit-log')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Permissions('audit_logs.view')
@Controller('audit-log')
export class AuditLogController {
  constructor(private service: AuditLogService) {}

  @Get()
  findAll(@Query('entityType') entityType?: string) {
    return this.service.findAll(entityType);
  }
}
