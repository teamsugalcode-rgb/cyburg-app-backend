import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';

@Injectable()
export class StockService {
  constructor(private prisma: PrismaService) {}

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      (range) =>
        this.prisma.stock.findMany({
          include: { product: { include: { baseUnit: true } } },
          orderBy: { product: { name: 'asc' } },
          ...range,
        }),
      () => this.prisma.stock.count(),
    );
  }

  async findOneByProduct(productId: string) {
    const stock = await this.prisma.stock.findUnique({
      where: { productId },
      include: { product: { include: { baseUnit: true } } },
    });
    if (!stock) throw new NotFoundException('Stock record not found for this product');
    return stock;
  }

  async totalStockValue() {
    const stocks = await this.prisma.stock.findMany({ include: { product: true } });
    const totalValue = stocks.reduce(
      (sum, s) => sum + Number(s.baseOnHand) * Number(s.product.costPrice),
      0,
    );
    return { totalValue };
  }
}
