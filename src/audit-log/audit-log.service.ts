import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AuditLogService {
  constructor(private prisma: PrismaService) {}

  log(userId: string | undefined, action: string, entityType: string, entityId?: string, metadata?: any) {
    return this.prisma.auditLog.create({
      data: { userId, action, entityType, entityId, metadata },
    });
  }

  findAll(entityType?: string) {
    return this.prisma.auditLog.findMany({
      where: { entityType },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
