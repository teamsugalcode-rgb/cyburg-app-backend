import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateBrandDto } from './dto/create-brand.dto';
import { UpdateBrandDto } from './dto/update-brand.dto';

@Injectable()
export class BrandsService {
  constructor(private prisma: PrismaService) {}

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      (range) => this.prisma.brand.findMany({ orderBy: { name: 'asc' }, ...range }),
      () => this.prisma.brand.count(),
    );
  }

  async findOne(id: string) {
    const row = await this.prisma.brand.findUnique({ where: { id } });
    if (!row) throw new NotFoundException('Brand not found');
    return row;
  }

  async create(dto: CreateBrandDto) {
    const exists = await this.prisma.brand.findUnique({ where: { name: dto.name } });
    if (exists) throw new ConflictException('Brand name already exists');
    return this.prisma.brand.create({ data: dto });
  }

  async update(id: string, dto: UpdateBrandDto) {
    await this.findOne(id);
    return this.prisma.brand.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    const count = await this.prisma.product.count({ where: { brandId: id } });
    if (count > 0) {
      await this.prisma.brand.update({ where: { id }, data: { isActive: false } });
      return { success: true, deactivated: true };
    }
    await this.prisma.brand.delete({ where: { id } });
    return { success: true, deactivated: false };
  }
}
