import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private prisma: PrismaService,
    private stockMovements: StockMovementsService,
  ) {}

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      (range) =>
        this.prisma.purchaseOrder.findMany({
          include: { supplier: true, items: true },
          orderBy: { createdAt: 'desc' },
          ...range,
        }),
      () => this.prisma.purchaseOrder.count(),
    );
  }

  async findOne(id: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id },
      include: { supplier: true, items: { include: { product: true, unit: true } }, createdBy: true },
    });
    if (!po) throw new NotFoundException('Purchase order not found');
    return po;
  }

  private async generatePoNumber() {
    const count = await this.prisma.purchaseOrder.count();
    const year = new Date().getFullYear();
    return `PO-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  async create(dto: CreatePurchaseOrderDto, userId?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Purchase order must have at least one item');
    }

    const poNumber = await this.generatePoNumber();
    const totalAmount = dto.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);

    return this.prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: dto.supplierId,
        remarks: dto.remarks,
        totalAmount,
        createdById: userId,
        status: 'DRAFT',
        items: {
          create: dto.items.map((item) => ({
            productId: item.productId,
            unitId: item.unitId,
            quantity: item.quantity,
            unitCost: item.unitCost,
            lineTotal: item.quantity * item.unitCost,
          })),
        },
      },
      include: { items: true, supplier: true },
    });
  }

  async update(id: string, dto: UpdatePurchaseOrderDto) {
    const po = await this.findOne(id);
    if (po.status === 'RECEIVED') {
      throw new BadRequestException('Received purchase orders cannot be edited');
    }
    if (po.status === 'CANCELLED') {
      throw new BadRequestException('Cancelled purchase orders cannot be edited');
    }

    if (dto.items && dto.items.length === 0) {
      throw new BadRequestException('Purchase order must have at least one item');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
        await tx.purchaseOrderItem.createMany({
          data: dto.items.map((item) => ({
            purchaseOrderId: id,
            productId: item.productId,
            unitId: item.unitId,
            quantity: item.quantity,
            unitCost: item.unitCost,
            lineTotal: item.quantity * item.unitCost,
          })),
        });
      }

      const totalAmount = dto.items
        ? dto.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0)
        : undefined;

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId !== undefined ? { supplierId: dto.supplierId } : {}),
          ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {}),
          ...(totalAmount !== undefined ? { totalAmount } : {}),
        },
        include: { items: { include: { product: true, unit: true } }, supplier: true },
      });
    });
  }

  /**
   * Marks a purchase order as received and posts a PURCHASE stock movement
   * for every line item. Example: 5 Cases -> +120 Pieces (base unit).
   */
  async receive(id: string, userId?: string) {
    const po = await this.findOne(id);
    if (po.status !== 'DRAFT') {
      throw new BadRequestException('Purchase order already processed');
    }

    return this.prisma.$transaction(async (tx) => {
      for (const item of po.items) {
        await this.stockMovements.createMovementTx(
          tx,
          {
            productId: item.productId,
            movementType: 'PURCHASE',
            referenceType: 'PURCHASE_ORDER',
            referenceId: po.id,
            quantity: Number(item.quantity),
            unitId: item.unitId,
            cost: Number(item.unitCost),
            remarks: `Received from PO ${po.poNumber}`,
          },
          userId,
        );
      }

      return tx.purchaseOrder.update({
        where: { id },
        data: { status: 'RECEIVED', receivedAt: new Date() },
        include: { items: true, supplier: true },
      });
    });
  }

  async cancel(id: string) {
    const po = await this.findOne(id);
    if (po.status === 'RECEIVED') {
      throw new BadRequestException('Received purchase orders cannot be cancelled');
    }
    if (po.status === 'CANCELLED') {
      throw new BadRequestException('Purchase order is already cancelled');
    }
    return this.prisma.purchaseOrder.update({ where: { id }, data: { status: 'CANCELLED' } });
  }

  async remove(id: string) {
    const po = await this.findOne(id);
    if (po.status === 'RECEIVED') {
      throw new BadRequestException('Received purchase orders cannot be removed');
    }
    const movementCount = await this.prisma.stockMovement.count({
      where: { referenceType: 'PURCHASE_ORDER', referenceId: id },
    });
    if (movementCount > 0) {
      throw new BadRequestException('Purchase order has stock history and cannot be removed');
    }
    await this.prisma.purchaseOrder.delete({ where: { id } });
    return { success: true };
  }
}
