import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** The business runs on Philippine time; report dates are days in this zone. */
const BUSINESS_UTC_OFFSET = '+08:00';
const BUSINESS_UTC_OFFSET_MS = 8 * 60 * 60 * 1000;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** YYYY-MM-DD of an instant, in business time. */
function businessDate(d: Date) {
  return new Date(d.getTime() + BUSINESS_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number) {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Every day (YYYY-MM-DD) or month (YYYY-MM) key from first to last, inclusive. */
function periodKeys(first: string, last: string, granularity: 'day' | 'month') {
  const keys: string[] = [];
  if (granularity === 'day') {
    for (let t = Date.parse(`${first}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += 86_400_000) {
      keys.push(new Date(t).toISOString().slice(0, 10));
    }
  } else {
    let [y, m] = first.split('-').map(Number);
    const [ly, lm] = last.split('-').map(Number);
    while (y < ly || (y === ly && m <= lm)) {
      keys.push(`${y}-${String(m).padStart(2, '0')}`);
      if (++m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return keys;
}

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

  /**
   * Profit & loss for a date range (from/to are inclusive YYYY-MM-DD dates in
   * business time, Asia/Manila).
   *
   *   Revenue - Cost of goods sold = Gross profit
   *   Gross profit - Expenses      = Net profit
   *
   * COGS uses the cost snapshotted on each sale line (SaleItem.costTotal). Lines
   * sold before cost snapshotting existed fall back to the product's current
   * cost price and are counted in `totals.estimatedLines`.
   */
  async profitReport(from?: string, to?: string) {
    const saleRange = {
      gte: from ? new Date(`${from}T00:00:00${BUSINESS_UTC_OFFSET}`) : undefined,
      lt: to ? new Date(addDays(`${to}T00:00:00${BUSINESS_UTC_OFFSET}`, 1)) : undefined,
    };
    // expenseDate is a DATE column, stored as UTC midnight of that day.
    const expenseRange = {
      gte: from ? new Date(`${from}T00:00:00Z`) : undefined,
      lte: to ? new Date(`${to}T00:00:00Z`) : undefined,
    };

    const [sales, expenses] = await Promise.all([
      this.prisma.sale.findMany({
        where: { status: 'COMPLETED', createdAt: saleRange },
        select: {
          createdAt: true,
          items: {
            select: {
              productId: true,
              unitId: true,
              quantity: true,
              lineTotal: true,
              costTotal: true,
              product: { select: { sku: true, name: true, costPrice: true, baseUnitId: true } },
            },
          },
        },
      }),
      this.prisma.expense.findMany({
        where: { status: 'RECORDED', expenseDate: expenseRange },
        select: { expenseDate: true, category: true, amount: true },
      }),
    ]);

    const fallbackMultiplier = await this.baseMultipliersFor(
      sales.flatMap((s) => s.items.filter((i) => i.costTotal == null)),
    );

    const byProduct = new Map<string, { productId: string; sku: string; name: string; revenue: number; cogs: number }>();
    const trend = new Map<string, { revenue: number; cogs: number; expenses: number }>();
    const bucket = (key: string) => {
      let b = trend.get(key);
      if (!b) trend.set(key, (b = { revenue: 0, cogs: 0, expenses: 0 }));
      return b;
    };

    const allKeys: string[] = [];
    if (from) allKeys.push(from);
    if (to) allKeys.push(to);
    for (const s of sales) allKeys.push(businessDate(s.createdAt));
    for (const e of expenses) allKeys.push(e.expenseDate.toISOString().slice(0, 10));
    allKeys.sort();
    const first = allKeys[0];
    const last = allKeys[allKeys.length - 1];
    const granularity: 'day' | 'month' = first && daysBetween(first, last) <= 62 ? 'day' : 'month';
    const periodOf = (date: string) => (granularity === 'day' ? date : date.slice(0, 7));

    let revenue = 0;
    let cogs = 0;
    let estimatedLines = 0;

    for (const sale of sales) {
      const period = bucket(periodOf(businessDate(sale.createdAt)));
      for (const item of sale.items) {
        const lineRevenue = Number(item.lineTotal);
        let lineCost: number;
        if (item.costTotal != null) {
          lineCost = Number(item.costTotal);
        } else {
          estimatedLines++;
          const multiplier =
            item.unitId === item.product.baseUnitId
              ? 1
              : fallbackMultiplier.get(`${item.productId}:${item.unitId}`) ?? 1;
          lineCost = Number(item.quantity) * multiplier * Number(item.product.costPrice);
        }

        revenue += lineRevenue;
        cogs += lineCost;
        period.revenue += lineRevenue;
        period.cogs += lineCost;

        let p = byProduct.get(item.productId);
        if (!p) {
          p = { productId: item.productId, sku: item.product.sku, name: item.product.name, revenue: 0, cogs: 0 };
          byProduct.set(item.productId, p);
        }
        p.revenue += lineRevenue;
        p.cogs += lineCost;
      }
    }

    let expenseTotal = 0;
    const byExpenseCategory: Record<string, number> = {};
    for (const e of expenses) {
      const amount = Number(e.amount);
      expenseTotal += amount;
      byExpenseCategory[e.category] = (byExpenseCategory[e.category] || 0) + amount;
      bucket(periodOf(e.expenseDate.toISOString().slice(0, 10))).expenses += amount;
    }

    // Fill empty periods so the trend has no gaps.
    if (first) {
      for (const key of periodKeys(first, last, granularity)) bucket(key);
    }

    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - expenseTotal;

    return {
      from: from ?? null,
      to: to ?? null,
      granularity,
      totals: {
        revenue: round2(revenue),
        cogs: round2(cogs),
        grossProfit: round2(grossProfit),
        grossMargin: revenue ? grossProfit / revenue : null,
        expenses: round2(expenseTotal),
        netProfit: round2(netProfit),
        netMargin: revenue ? netProfit / revenue : null,
        salesCount: sales.length,
        estimatedLines,
      },
      trend: [...trend.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([period, b]) => ({
          period,
          revenue: round2(b.revenue),
          cogs: round2(b.cogs),
          expenses: round2(b.expenses),
          grossProfit: round2(b.revenue - b.cogs),
          netProfit: round2(b.revenue - b.cogs - b.expenses),
        })),
      byProduct: [...byProduct.values()]
        .map((p) => ({
          ...p,
          revenue: round2(p.revenue),
          cogs: round2(p.cogs),
          grossProfit: round2(p.revenue - p.cogs),
          margin: p.revenue ? (p.revenue - p.cogs) / p.revenue : null,
        }))
        .sort((a, b) => b.grossProfit - a.grossProfit),
      byExpenseCategory,
    };
  }

  /** Base-unit multipliers keyed "productId:unitId", for lines with no cost snapshot. */
  private async baseMultipliersFor(items: { productId: string; unitId: string; product: { baseUnitId: string | null } }[]) {
    const map = new Map<string, number>();
    if (items.length === 0) return map;
    const conversions = await this.prisma.productUnitConversion.findMany({
      where: { productId: { in: [...new Set(items.map((i) => i.productId))] } },
    });
    const baseUnit = new Map(items.map((i) => [i.productId, i.product.baseUnitId]));
    for (const c of conversions) {
      if (c.toUnitId === baseUnit.get(c.productId)) {
        map.set(`${c.productId}:${c.fromUnitId}`, Number(c.multiplier));
      }
    }
    return map;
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
