import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private prisma: PrismaService) {}

  findAll(search?: string, paging: PageParams | null = null) {
    const where: Prisma.SupplierWhereInput | undefined = search
      ? { name: { contains: search, mode: 'insensitive' } }
      : undefined;
    return findPaged(
      paging,
      (range) => this.prisma.supplier.findMany({ where, orderBy: { name: 'asc' }, ...range }),
      () => this.prisma.supplier.count({ where }),
    );
  }

  async findOne(id: string) {
    const supplier = await this.prisma.supplier.findUnique({ where: { id } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    return supplier;
  }

  create(dto: CreateSupplierDto) {
    return this.prisma.supplier.create({ data: dto });
  }

  async update(id: string, dto: UpdateSupplierDto) {
    await this.findOne(id);
    return this.prisma.supplier.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    const poCount = await this.prisma.purchaseOrder.count({ where: { supplierId: id } });
    if (poCount > 0) {
      await this.prisma.supplier.update({ where: { id }, data: { isActive: false } });
      return { success: true, deactivated: true };
    }
    await this.prisma.supplier.delete({ where: { id } });
    return { success: true, deactivated: false };
  }
}
