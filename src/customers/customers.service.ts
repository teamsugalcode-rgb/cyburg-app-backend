import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  findAll(search?: string, paging: PageParams | null = null) {
    const where: Prisma.CustomerWhereInput | undefined = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined;
    return findPaged(
      paging,
      (range) => this.prisma.customer.findMany({ where, orderBy: { name: 'asc' }, ...range }),
      () => this.prisma.customer.count({ where }),
    );
  }

  async findOne(id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      include: { sales: { take: 10, orderBy: { createdAt: 'desc' } }, quotations: { take: 10, orderBy: { createdAt: 'desc' } } },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  create(dto: CreateCustomerDto) {
    return this.prisma.customer.create({ data: dto });
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.findOne(id);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  async remove(id: string) {
    await this.findOne(id);
    const [sales, quotes] = await Promise.all([
      this.prisma.sale.count({ where: { customerId: id } }),
      this.prisma.quotation.count({ where: { customerId: id } }),
    ]);
    if (sales > 0 || quotes > 0) {
      await this.prisma.customer.update({ where: { id }, data: { isActive: false } });
      return { success: true, deactivated: true };
    }
    await this.prisma.customer.delete({ where: { id } });
    return { success: true, deactivated: false };
  }
}
