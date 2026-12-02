import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  private sanitize(user: any) {
    const { passwordHash, refreshToken, ...rest } = user;
    return rest;
  }

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      async (range) => {
        const users = await this.prisma.user.findMany({
          include: { userRoles: { include: { role: true } } },
          orderBy: { createdAt: 'desc' },
          ...range,
        });
        return users.map((u) => this.sanitize(u));
      },
      () => this.prisma.user.count(),
    );
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user) throw new NotFoundException('User not found');
    return this.sanitize(user);
  }

  async create(dto: CreateUserDto) {
    const exists = await this.prisma.user.findFirst({
      where: { OR: [{ email: dto.email }, { username: dto.username }] },
    });
    if (exists) throw new ConflictException('Username or email already in use');

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        username: dto.username,
        email: dto.email,
        fullName: dto.fullName,
        passwordHash,
        userRoles: dto.roleIds
          ? { create: dto.roleIds.map((roleId) => ({ roleId })) }
          : undefined,
      },
      include: { userRoles: { include: { role: true } } },
    });
    return this.sanitize(user);
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.findOne(id);

    if (dto.email || dto.username) {
      const conflict = await this.prisma.user.findFirst({
        where: {
          id: { not: id },
          OR: [
            ...(dto.email ? [{ email: dto.email }] : []),
            ...(dto.username ? [{ username: dto.username }] : []),
          ],
        },
      });
      if (conflict) throw new ConflictException('Username or email already in use');
    }

    if (dto.roleIds) {
      await this.prisma.userRole.deleteMany({ where: { userId: id } });
    }

    const user = await this.prisma.user.update({
      where: { id },
      data: {
        username: dto.username,
        email: dto.email,
        fullName: dto.fullName,
        isActive: dto.isActive,
        // Drop refresh session when deactivating so the user cannot stay signed in
        ...(dto.isActive === false ? { refreshToken: null } : {}),
        userRoles: dto.roleIds
          ? { create: dto.roleIds.map((roleId) => ({ roleId })) }
          : undefined,
      },
      include: { userRoles: { include: { role: true } } },
    });
    return this.sanitize(user);
  }

  async remove(id: string) {
    await this.findOne(id);
    // Soft-guard: keep users referenced by transactions / audit history
    const [movementCount, poCount, saleCount, expenseCount, auditCount] = await Promise.all([
      this.prisma.stockMovement.count({ where: { createdById: id } }),
      this.prisma.purchaseOrder.count({ where: { createdById: id } }),
      this.prisma.sale.count({ where: { createdById: id } }),
      this.prisma.expense.count({ where: { createdById: id } }),
      this.prisma.auditLog.count({ where: { userId: id } }),
    ]);
    if (
      movementCount > 0 ||
      poCount > 0 ||
      saleCount > 0 ||
      expenseCount > 0 ||
      auditCount > 0
    ) {
      await this.prisma.user.update({
        where: { id },
        data: { isActive: false, refreshToken: null },
      });
      return { success: true, deactivated: true };
    }
    await this.prisma.user.delete({ where: { id } });
    return { success: true, deactivated: false };
  }
}
