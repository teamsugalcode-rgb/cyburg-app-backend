import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async stockValuation() {
    const stocks = await this.prisma.stock.findMany({
      include: { product: { include: { baseUnit: true } } },
    });
    return stocks.map((s) => ({
      productId: s.productId,
      sku: s.product.sku,
      name: s.product.name,
      unit: s.product.baseUnit?.unitName,
      onHand: s.baseOnHand,
      costPrice: s.product.costPrice,
      value: Number(s.baseOnHand) * Number(s.product.costPrice),
    }));
  }

  async salesReport(from?: string, to?: string) {
    const sales = await this.prisma.sale.findMany({
      where: {
        status: 'COMPLETED',
        createdAt: {
          gte: from ? new Date(from) : undefined,
          lte: to ? new Date(to) : undefined,
        },
      },
      include: { items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' },
    });

    const totalRevenue = sales.reduce((sum, s) => sum + Number(s.totalAmount), 0);
    return { totalRevenue, count: sales.length, sales };
  }

  async purchasesReport(from?: string, to?: string) {
    const purchases = await this.prisma.purchaseOrder.findMany({
      where: {
        status: 'RECEIVED',
        createdAt: {
          gte: from ? new Date(from) : undefined,
          lte: to ? new Date(to) : undefined,
        },
      },
      include: { items: { include: { product: true } }, supplier: true },
      orderBy: { createdAt: 'desc' },
    });

    const totalSpend = purchases.reduce((sum, p) => sum + Number(p.totalAmount), 0);
    return { totalSpend, count: purchases.length, purchases };
  }

  async movementLedger(productId?: string) {
    return this.prisma.stockMovement.findMany({
      where: { productId },
      include: { product: true, unit: true, createdBy: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async expensesReport(from?: string, to?: string) {
    const expenses = await this.prisma.expense.findMany({
      where: {
        status: 'RECORDED',
        expenseDate: {
          gte: from ? new Date(from) : undefined,
          lte: to ? new Date(to) : undefined,
        },
      },
      include: { createdBy: { select: { id: true, fullName: true } } },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });

    const totalSpend = expenses.reduce((sum, e) => sum + Number(e.amount), 0);
    const byCategory = expenses.reduce<Record<string, number>>((acc, e) => {
      acc[e.category] = (acc[e.category] || 0) + Number(e.amount);
      return acc;
    }, {});

    return { totalSpend, count: expenses.length, byCategory, expenses };
  }
}
