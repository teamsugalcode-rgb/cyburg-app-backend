import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateDeliveryReceiptDto } from './dto/create-delivery-receipt.dto';
import { UpdateDeliveryReceiptDto } from './dto/update-delivery-receipt.dto';

const DETAIL_INCLUDE = {
  customer: true,
  createdBy: { select: { id: true, fullName: true } },
  sale: { select: { id: true, saleNumber: true, createdAt: true, totalAmount: true } },
  items: { include: { product: true, unit: true } },
} satisfies Prisma.DeliveryReceiptInclude;

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class DeliveryReceiptsService {
  constructor(private prisma: PrismaService) {}

  findAll(saleId?: string, paging: PageParams | null = null) {
    const where: Prisma.DeliveryReceiptWhereInput = { saleId };
    return findPaged(
      paging,
      (range) =>
        this.prisma.deliveryReceipt.findMany({
          where,
          include: {
            customer: true,
            sale: { select: { id: true, saleNumber: true } },
            items: true,
          },
          orderBy: { createdAt: 'desc' },
          ...range,
        }),
      () => this.prisma.deliveryReceipt.count({ where }),
    );
  }

  async findOne(id: string) {
    const dr = await this.prisma.deliveryReceipt.findUnique({ where: { id }, include: DETAIL_INCLUDE });
    if (!dr) throw new NotFoundException('Delivery receipt not found');
    return dr;
  }

  /**
   * Per sale line: quantity sold, already delivered (non-cancelled DRs), and remaining.
   * The "new DR" form uses this so users only deliver what is still outstanding.
   */
  async deliverableForSale(saleId: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: saleId },
      include: { customer: true, items: { include: { product: true, unit: true } } },
    });
    if (!sale) throw new NotFoundException('Sale not found');

    const delivered = await this.deliveredBySaleItem(this.prisma, saleId);
    return {
      sale,
      items: sale.items.map((item) => {
        const ordered = Number(item.quantity);
        const done = delivered.get(item.id) ?? 0;
        return {
          saleItemId: item.id,
          productId: item.productId,
          unitId: item.unitId,
          product: item.product,
          unit: item.unit,
          ordered,
          delivered: done,
          remaining: Math.max(0, ordered - done),
        };
      }),
    };
  }

  private async generateDrNumber(tx: Db) {
    const count = await tx.deliveryReceipt.count();
    const year = new Date().getFullYear();
    return `DR-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  private async deliveredBySaleItem(tx: Db, saleId: string) {
    const rows = await tx.deliveryReceiptItem.groupBy({
      by: ['saleItemId'],
      where: { deliveryReceipt: { saleId, status: { not: 'CANCELLED' } } },
      _sum: { quantity: true },
    });
    return new Map(rows.map((r) => [r.saleItemId, Number(r._sum.quantity ?? 0)]));
  }

  async create(dto: CreateDeliveryReceiptDto, userId?: string) {
    const sale = await this.prisma.sale.findUnique({
      where: { id: dto.saleId },
      include: { customer: true, items: true },
    });
    if (!sale) throw new NotFoundException('Sale not found');
    if (sale.status !== 'COMPLETED') throw new BadRequestException('Only completed sales can be delivered');

    const saleItems = new Map(sale.items.map((i) => [i.id, i]));
    const seen = new Set<string>();
    for (const line of dto.items) {
      if (!saleItems.has(line.saleItemId)) throw new BadRequestException('Item does not belong to this sale');
      if (seen.has(line.saleItemId)) throw new BadRequestException('Each sale item may appear only once');
      seen.add(line.saleItemId);
    }

    return this.prisma.$transaction(async (tx) => {
      // Re-check outstanding quantities inside the transaction to avoid over-delivery.
      const delivered = await this.deliveredBySaleItem(tx, sale.id);
      for (const line of dto.items) {
        const item = saleItems.get(line.saleItemId)!;
        const remaining = Number(item.quantity) - (delivered.get(item.id) ?? 0);
        if (line.quantity > remaining + 1e-9) {
          throw new BadRequestException(
            `Delivery quantity exceeds remaining quantity (${remaining}) for one of the items`,
          );
        }
      }

      const drNumber = await this.generateDrNumber(tx);
      return tx.deliveryReceipt.create({
        data: {
          drNumber,
          saleId: sale.id,
          customerId: sale.customerId,
          customerName: sale.customer?.name ?? sale.customerName,
          deliveryAddress: dto.deliveryAddress ?? sale.customer?.address ?? undefined,
          deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : undefined,
          deliveredBy: dto.deliveredBy,
          receivedBy: dto.receivedBy,
          vehicleNo: dto.vehicleNo,
          remarks: dto.remarks,
          createdById: userId,
          items: {
            create: dto.items.map((line) => {
              const item = saleItems.get(line.saleItemId)!;
              return {
                saleItemId: item.id,
                productId: item.productId,
                unitId: item.unitId,
                quantity: line.quantity,
              };
            }),
          },
        },
        include: DETAIL_INCLUDE,
      });
    });
  }

  async update(id: string, dto: UpdateDeliveryReceiptDto) {
    const dr = await this.findOne(id);
    if (dr.status === 'CANCELLED') throw new BadRequestException('Cancelled delivery receipts cannot be edited');
    return this.prisma.deliveryReceipt.update({
      where: { id },
      data: {
        deliveryAddress: dto.deliveryAddress,
        deliveryDate: dto.deliveryDate ? new Date(dto.deliveryDate) : undefined,
        deliveredBy: dto.deliveredBy,
        receivedBy: dto.receivedBy,
        vehicleNo: dto.vehicleNo,
        remarks: dto.remarks,
      },
      include: DETAIL_INCLUDE,
    });
  }

  async markDelivered(id: string, receivedBy?: string) {
    const dr = await this.findOne(id);
    if (dr.status !== 'PENDING') {
      throw new BadRequestException(`Delivery receipt is already ${dr.status.toLowerCase()}`);
    }
    return this.prisma.deliveryReceipt.update({
      where: { id },
      data: { status: 'DELIVERED', deliveredAt: new Date(), receivedBy: receivedBy || dr.receivedBy },
      include: DETAIL_INCLUDE,
    });
  }

  async cancel(id: string) {
    const dr = await this.findOne(id);
    if (dr.status === 'CANCELLED') throw new BadRequestException('Delivery receipt is already cancelled');
    return this.prisma.deliveryReceipt.update({
      where: { id },
      data: { status: 'CANCELLED' },
      include: DETAIL_INCLUDE,
    });
  }

  /**
   * Summary of items across delivery receipts, grouped by product + unit.
   * Cancelled DRs are always excluded; `status` narrows to PENDING or DELIVERED.
   */
  async itemsSummary(from?: string, to?: string, status?: 'PENDING' | 'DELIVERED') {
    const receipts = await this.prisma.deliveryReceipt.findMany({
      where: {
        status: status ?? { not: 'CANCELLED' },
        deliveryDate: {
          gte: from ? new Date(from) : undefined,
          lte: to ? new Date(to) : undefined,
        },
      },
      select: {
        id: true,
        status: true,
        items: {
          select: {
            productId: true,
            unitId: true,
            quantity: true,
            product: { select: { sku: true, name: true } },
            unit: { select: { unitName: true } },
          },
        },
      },
    });

    type Row = {
      productId: string;
      sku: string;
      name: string;
      unit: string;
      quantity: number;
      deliveredQuantity: number;
      pendingQuantity: number;
      receiptIds: Set<string>;
    };
    const rows = new Map<string, Row>();

    for (const dr of receipts) {
      for (const item of dr.items) {
        const key = `${item.productId}:${item.unitId}`;
        let row = rows.get(key);
        if (!row) {
          row = {
            productId: item.productId,
            sku: item.product.sku,
            name: item.product.name,
            unit: item.unit.unitName,
            quantity: 0,
            deliveredQuantity: 0,
            pendingQuantity: 0,
            receiptIds: new Set(),
          };
          rows.set(key, row);
        }
        const qty = Number(item.quantity);
        row.quantity += qty;
        if (dr.status === 'DELIVERED') row.deliveredQuantity += qty;
        else row.pendingQuantity += qty;
        row.receiptIds.add(dr.id);
      }
    }

    const items = [...rows.values()]
      .map(({ receiptIds, ...r }) => ({ ...r, receiptCount: receiptIds.size }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      receiptCount: receipts.length,
      deliveredCount: receipts.filter((r) => r.status === 'DELIVERED').length,
      pendingCount: receipts.filter((r) => r.status === 'PENDING').length,
      lineCount: items.length,
      totalQuantity: items.reduce((s, r) => s + r.quantity, 0),
      items,
    };
  }
}
