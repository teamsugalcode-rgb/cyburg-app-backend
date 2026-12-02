import { BadRequestException, Injectable } from '@nestjs/common';
import { MovementType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { ProductUnitConversionsService } from '../product-unit-conversions/product-unit-conversions.service';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { QueryStockMovementDto } from './dto/query-stock-movement.dto';

// Movement types that increase stock on hand
const INBOUND_TYPES: MovementType[] = ['PURCHASE', 'ADJUSTMENT_IN', 'RETURN_IN'];
// Movement types that decrease stock on hand
const OUTBOUND_TYPES: MovementType[] = ['SALE', 'ADJUSTMENT_OUT', 'RETURN_OUT'];

@Injectable()
export class StockMovementsService {
  constructor(
    private prisma: PrismaService,
    private conversions: ProductUnitConversionsService,
  ) {}

  findAll(query: QueryStockMovementDto, paging: PageParams | null = null) {
    const where: Prisma.StockMovementWhereInput = {
      productId: query.productId,
      movementType: query.movementType as MovementType | undefined,
    };
    return findPaged(
      paging,
      (range) =>
        this.prisma.stockMovement.findMany({
          where,
          include: { product: true, unit: true, createdBy: true },
          orderBy: { createdAt: 'desc' },
          take: query.take ? Number(query.take) : 100,
          ...range,
        }),
      () => this.prisma.stockMovement.count({ where }),
    );
  }

  findAllForProduct(productId: string) {
    return this.prisma.stockMovement.findMany({
      where: { productId },
      include: { unit: true, createdBy: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Records a single stock movement and updates the aggregate Stock.baseOnHand
   * inside one DB transaction. All inventory changes MUST go through this method
   * (or its transactional variant `createMovementTx`) so the ledger stays the
   * single source of truth.
   *
   * Workflow example:
   *  Purchase: 5 Cases -> +120 Pieces (Case multiplier = 24)
   *  Sale:     2 Packs -> -12 Pieces  (Pack multiplier = 6)
   */
  async createMovement(dto: CreateStockMovementDto, userId?: string) {
    return this.prisma.$transaction((tx) => this.createMovementTx(tx, dto, userId));
  }

  async createMovementTx(
    tx: Prisma.TransactionClient,
    dto: CreateStockMovementDto,
    userId?: string,
  ) {
    const isInbound = INBOUND_TYPES.includes(dto.movementType);
    const isOutbound = OUTBOUND_TYPES.includes(dto.movementType);
    if (!isInbound && !isOutbound) {
      throw new BadRequestException('Unrecognized movement type');
    }

    const baseQtyUnsigned = await this.conversions.toBaseQuantity(dto.productId, dto.unitId, dto.quantity);
    const sign = isInbound ? 1 : -1;
    const signedQuantity = dto.quantity * sign;
    const signedBaseQuantity = baseQtyUnsigned * sign;

    const stock = await tx.stock.findUnique({ where: { productId: dto.productId } });
    const currentOnHand = stock ? Number(stock.baseOnHand) : 0;

    if (isOutbound && currentOnHand + signedBaseQuantity < 0) {
      throw new BadRequestException(
        `Insufficient stock. On hand: ${currentOnHand}, requested (base units): ${baseQtyUnsigned}`,
      );
    }

    const movement = await tx.stockMovement.create({
      data: {
        productId: dto.productId,
        movementType: dto.movementType,
        referenceType: dto.referenceType,
        referenceId: dto.referenceId,
        quantity: signedQuantity,
        unitId: dto.unitId,
        baseQuantity: signedBaseQuantity,
        cost: dto.cost,
        remarks: dto.remarks,
        createdById: userId,
      },
    });

    await tx.stock.upsert({
      where: { productId: dto.productId },
      update: { baseOnHand: { increment: signedBaseQuantity } },
      create: { productId: dto.productId, baseOnHand: signedBaseQuantity },
    });

    return movement;
  }

  recent(take = 10) {
    return this.prisma.stockMovement.findMany({
      include: { product: true, unit: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }
}
