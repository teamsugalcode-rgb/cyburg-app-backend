import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { CreateSaleDto } from './dto/create-sale.dto';

@Injectable()
export class SalesService {
  constructor(
    private prisma: PrismaService,
    private stockMovements: StockMovementsService,
  ) {}

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      (range) =>
        this.prisma.sale.findMany({
          include: { items: true, customer: true },
          orderBy: { createdAt: 'desc' },
          ...range,
        }),
      () => this.prisma.sale.count(),
    );
  }

  async findOne(id: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: {
        items: { include: { product: true, unit: true, serials: true } },
        createdBy: true,
        customer: true,
        quotation: true,
      },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    return sale;
  }

  private async generateSaleNumber() {
    const count = await this.prisma.sale.count();
    const year = new Date().getFullYear();
    return `SI-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  /**
   * Snapshots the cost of each line at the moment of sale. Product.costPrice is
   * per base unit, so it is scaled by the unit conversion: selling 2 Packs
   * (6 Pieces each) at 10.00/Piece costs 120.00, i.e. 60.00 per Pack.
   */
  private async costLines(items: CreateSaleDto['items']) {
    const productIds = [...new Set(items.map((i) => i.productId))];
    const [products, conversions] = await Promise.all([
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, name: true, costPrice: true, baseUnitId: true },
      }),
      this.prisma.productUnitConversion.findMany({ where: { productId: { in: productIds } } }),
    ]);
    const productById = new Map(products.map((p) => [p.id, p]));
    const multiplier = new Map(
      conversions.map((c) => [`${c.productId}:${c.fromUnitId}:${c.toUnitId}`, Number(c.multiplier)]),
    );

    return items.map((item) => {
      const product = productById.get(item.productId);
      if (!product) throw new NotFoundException('Product not found');
      let m = 1;
      if (item.unitId !== product.baseUnitId) {
        const found = multiplier.get(`${item.productId}:${item.unitId}:${product.baseUnitId}`);
        if (found === undefined) {
          throw new BadRequestException(
            `No unit conversion defined between this unit and the base unit of ${product.name}`,
          );
        }
        m = found;
      }
      const exactCost = item.quantity * m * Number(product.costPrice);
      return {
        unitCost: item.quantity ? Math.round((exactCost / item.quantity) * 10000) / 10000 : 0,
        costTotal: Math.round(exactCost * 100) / 100,
      };
    });
  }

  /**
   * A sale is recorded and its stock deducted in the same transaction.
   * Example: 2 Packs sold -> -12 Pieces (base unit), given Pack multiplier = 6.
   * If any line item has insufficient stock, the whole sale is rolled back.
   */
  async create(dto: CreateSaleDto, userId?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Sale must have at least one item');
    }

    const saleNumber = await this.generateSaleNumber();
    const totalAmount = dto.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

    let customerName = dto.customerName;
    if (dto.customerId) {
      const customer = await this.prisma.customer.findUnique({ where: { id: dto.customerId } });
      if (!customer) throw new NotFoundException('Customer not found');
      customerName = customerName || customer.name;
    }

    const costs = await this.costLines(dto.items);

    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.create({
        data: {
          saleNumber,
          customerId: dto.customerId,
          customerName,
          quotationId: dto.quotationId,
          remarks: dto.remarks,
          totalAmount,
          createdById: userId,
          items: {
            create: dto.items.map((item, i) => ({
              productId: item.productId,
              unitId: item.unitId,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.quantity * item.unitPrice,
              unitCost: costs[i].unitCost,
              costTotal: costs[i].costTotal,
            })),
          },
        },
        include: { items: true },
      });

      const remainingItems = [...sale.items];
      for (const [i, item] of dto.items.entries()) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        const saleItemIndex = remainingItems.findIndex((si) => si.productId === item.productId);
        const saleItem = saleItemIndex >= 0 ? remainingItems.splice(saleItemIndex, 1)[0] : undefined;
        if (product?.trackSerials) {
          const serialIds = item.serialIds ?? [];
          if (serialIds.length !== Math.round(item.quantity)) {
            throw new BadRequestException(
              `${product.name} requires ${Math.round(item.quantity)} serial number(s)`,
            );
          }
          for (const serialId of serialIds) {
            const serial = await tx.productSerial.findFirst({
              where: { id: serialId, productId: item.productId, status: 'IN_STOCK' },
            });
            if (!serial) {
              throw new BadRequestException(`Serial is not available for ${product.name}`);
            }
            await tx.productSerial.update({
              where: { id: serialId },
              data: { status: 'SOLD', saleItemId: saleItem?.id },
            });
          }
        }

        await this.stockMovements.createMovementTx(
          tx,
          {
            productId: item.productId,
            movementType: 'SALE',
            referenceType: 'SALE',
            referenceId: sale.id,
            quantity: item.quantity,
            unitId: item.unitId,
            cost: costs[i].unitCost,
            remarks: `Sold via ${saleNumber}`,
          },
          userId,
        );
      }

      return sale;
    });
  }

  /**
   * Cancels a completed sale and reverses its stock impact via RETURN_IN movements.
   */
  async cancel(id: string, userId?: string) {
    const sale = await this.findOne(id);
    if (sale.status !== 'COMPLETED') {
      throw new BadRequestException('Only completed sales can be cancelled');
    }

    const activeDeliveries = await this.prisma.deliveryReceipt.count({
      where: { saleId: id, status: { not: 'CANCELLED' } },
    });
    if (activeDeliveries > 0) {
      throw new BadRequestException('Cancel this sale’s delivery receipts before cancelling the sale');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.productSerial.updateMany({
        where: { saleItemId: { in: sale.items.map((i) => i.id) } },
        data: { status: 'IN_STOCK', saleItemId: null },
      });

      for (const item of sale.items) {
        await this.stockMovements.createMovementTx(
          tx,
          {
            productId: item.productId,
            movementType: 'RETURN_IN',
            referenceType: 'SALE',
            referenceId: sale.id,
            quantity: Number(item.quantity),
            unitId: item.unitId,
            cost: item.unitCost != null ? Number(item.unitCost) : undefined,
            remarks: `Cancelled sale ${sale.saleNumber}`,
          },
          userId,
        );
      }

      return tx.sale.update({ where: { id }, data: { status: 'CANCELLED' } });
    });
  }
}
