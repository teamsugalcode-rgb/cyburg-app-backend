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

  /** Product catalogue with stock position and completed-sales revenue. */
  async productsReport() {
    const [products, sold] = await Promise.all([
      this.prisma.product.findMany({
        include: { category: true, brand: true, baseUnit: true, stock: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.saleItem.groupBy({
        by: ['productId'],
        where: { sale: { status: 'COMPLETED' } },
        _sum: { lineTotal: true },
        _count: { _all: true },
      }),
    ]);
    const soldByProduct = new Map(sold.map((s) => [s.productId, s]));

    const rows = products.map((p) => {
      const onHand = Number(p.stock?.baseOnHand ?? 0);
      const s = soldByProduct.get(p.id);
      return {
        productId: p.id,
        sku: p.sku,
        name: p.name,
        category: p.category?.name ?? null,
        brand: p.brand?.name ?? null,
        unit: p.baseUnit?.unitName ?? null,
        onHand,
        minimumStock: Number(p.minimumStock),
        costPrice: Number(p.costPrice),
        sellingPrice: Number(p.sellingPrice),
        stockValue: onHand * Number(p.costPrice),
        isLowStock: onHand <= Number(p.minimumStock),
        isActive: p.isActive,
        salesLines: s?._count._all ?? 0,
        salesRevenue: Number(s?._sum.lineTotal ?? 0),
      };
    });

    return {
      count: rows.length,
      activeCount: rows.filter((r) => r.isActive).length,
      lowStockCount: rows.filter((r) => r.isActive && r.isLowStock).length,
      totalStockValue: rows.reduce((sum, r) => sum + r.stockValue, 0),
      totalSalesRevenue: rows.reduce((sum, r) => sum + r.salesRevenue, 0),
      products: rows,
    };
  }

  /** Customers with completed-sales totals and quotation counts. */
  async customersReport() {
    const [customers, sales, quotes] = await Promise.all([
      this.prisma.customer.findMany({ orderBy: { name: 'asc' } }),
      this.prisma.sale.groupBy({
        by: ['customerId'],
        where: { status: 'COMPLETED', customerId: { not: null } },
        _sum: { totalAmount: true },
        _count: { _all: true },
        _max: { createdAt: true },
      }),
      this.prisma.quotation.groupBy({
        by: ['customerId'],
        _count: { _all: true },
      }),
    ]);
    const salesBy = new Map(sales.map((s) => [s.customerId, s]));
    const quotesBy = new Map(quotes.map((q) => [q.customerId, q._count._all]));

    const rows = customers
      .map((c) => {
        const s = salesBy.get(c.id);
        return {
          customerId: c.id,
          name: c.name,
          contactPerson: c.contactPerson,
          phone: c.phone,
          email: c.email,
          address: c.address,
          isActive: c.isActive,
          salesCount: s?._count._all ?? 0,
          totalRevenue: Number(s?._sum.totalAmount ?? 0),
          lastPurchaseAt: s?._max.createdAt ?? null,
          quotationCount: quotesBy.get(c.id) ?? 0,
        };
      })
      .sort((a, b) => b.totalRevenue - a.totalRevenue || a.name.localeCompare(b.name));

    return {
      count: rows.length,
      activeCount: rows.filter((r) => r.isActive).length,
      totalRevenue: rows.reduce((sum, r) => sum + r.totalRevenue, 0),
      customers: rows,
    };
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
