import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async getSummary() {
    const [totalProducts, stocks, productsWithStock, recentMovements, recentPurchases, recentSales] =
      await Promise.all([
        this.prisma.product.count({ where: { isActive: true } }),
        this.prisma.stock.findMany({ include: { product: true } }),
        this.prisma.product.findMany({
          where: { isActive: true },
          include: { stock: true, baseUnit: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.stockMovement.findMany({
          include: { product: true, unit: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.purchaseOrder.findMany({
          include: { supplier: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.sale.findMany({
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
      ]);

    const currentStockValue = stocks.reduce(
      (sum, s) => sum + Number(s.baseOnHand) * Number(s.product.costPrice),
      0,
    );

    const lowStockProducts = stocks.filter(
      (s) => Number(s.baseOnHand) <= Number(s.product.minimumStock),
    );

    return {
      totalProducts,
      currentStockValue,
      lowStockCount: lowStockProducts.length,
      lowStockProducts: lowStockProducts.slice(0, 10).map((s) => ({
        productId: s.productId,
        name: s.product.name,
        sku: s.product.sku,
        onHand: s.baseOnHand,
        minimumStock: s.product.minimumStock,
      })),
      productsRemainingStock: productsWithStock.map((p) => ({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        onHand: p.stock?.baseOnHand ?? 0,
        minimumStock: p.minimumStock,
        baseUnitName: p.baseUnit?.unitName ?? null,
        isLowStock: Number(p.stock?.baseOnHand ?? 0) <= Number(p.minimumStock),
      })),
      recentStockMovements: recentMovements,
      recentPurchases,
      recentSales,
    };
  }

  async getLowStockAlerts() {
    const stocks = await this.prisma.stock.findMany({
      where: { product: { isActive: true } },
      include: { product: { include: { baseUnit: true } } },
    });
    return stocks
      .filter((s) => Number(s.baseOnHand) <= Number(s.product.minimumStock))
      .map((s) => ({
        productId: s.productId,
        name: s.product.name,
        sku: s.product.sku,
        onHand: s.baseOnHand,
        minimumStock: s.product.minimumStock,
        baseUnitName: s.product.baseUnit?.unitName ?? null,
      }));
  }
}
