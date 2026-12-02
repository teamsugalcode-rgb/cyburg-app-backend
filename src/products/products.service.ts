import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService) {}

  findAll(search?: string, paging: PageParams | null = null) {
    const where: Prisma.ProductWhereInput | undefined = search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { sku: { contains: search, mode: 'insensitive' } },
            { barcode: { contains: search, mode: 'insensitive' } },
          ],
        }
      : undefined;
    return findPaged(
      paging,
      (range) =>
        this.prisma.product.findMany({
          where,
          include: {
            units: true,
            baseUnit: true,
            stock: true,
            category: true,
            brand: true,
            conversions: { include: { fromUnit: true, toUnit: true } },
            serials: { where: { status: 'IN_STOCK' }, orderBy: { serialNumber: 'asc' } },
          },
          orderBy: { name: 'asc' },
          ...range,
        }),
      () => this.prisma.product.count({ where }),
    );
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        units: true,
        baseUnit: true,
        stock: true,
        category: true,
        brand: true,
        conversions: { include: { fromUnit: true, toUnit: true } },
        serials: { orderBy: { serialNumber: 'asc' } },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return product;
  }

  async create(dto: CreateProductDto) {
    const exists = await this.prisma.product.findFirst({
      where: {
        OR: [{ sku: dto.sku }, dto.barcode ? { barcode: dto.barcode } : undefined].filter(
          Boolean,
        ) as any,
      },
    });
    if (exists) throw new ConflictException('SKU or barcode already exists');

    // Create product, its base unit, and its zero stock ledger row atomically
    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku: dto.sku,
          barcode: dto.barcode,
          name: dto.name,
          description: dto.description,
          model: dto.model,
          categoryId: dto.categoryId || undefined,
          brandId: dto.brandId || undefined,
          trackSerials: dto.trackSerials ?? false,
          costPrice: dto.costPrice ?? 0,
          sellingPrice: dto.sellingPrice ?? 0,
          minimumStock: dto.minimumStock ?? 0,
          isActive: dto.isActive ?? true,
        },
      });

      const baseUnit = await tx.productUnit.create({
        data: {
          productId: product.id,
          unitName: dto.baseUnitName || 'Piece',
          isBase: true,
        },
      });

      const updated = await tx.product.update({
        where: { id: product.id },
        data: { baseUnitId: baseUnit.id },
        include: { units: true, baseUnit: true },
      });

      await tx.stock.create({
        data: { productId: product.id, baseOnHand: 0 },
      });

      return updated;
    });
  }

  async update(id: string, dto: UpdateProductDto) {
    await this.findOne(id);
    const { baseUnitName: _ignored, ...data } = dto as UpdateProductDto & { baseUnitName?: string };
    return this.prisma.product.update({
      where: { id },
      data,
      include: { units: true, baseUnit: true, stock: true, category: true, brand: true },
    });
  }

  async addSerial(productId: string, serialNumber: string, notes?: string) {
    const product = await this.findOne(productId);
    const normalized = serialNumber.trim();
    if (!normalized) throw new ConflictException('Serial number is required');
    const exists = await this.prisma.productSerial.findUnique({
      where: { productId_serialNumber: { productId, serialNumber: normalized } },
    });
    if (exists) throw new ConflictException('Serial number already exists for this product');
    if (!product.trackSerials) {
      await this.prisma.product.update({ where: { id: productId }, data: { trackSerials: true } });
    }
    return this.prisma.productSerial.create({
      data: { productId, serialNumber: normalized, notes },
    });
  }

  async removeSerial(productId: string, serialId: string) {
    const serial = await this.prisma.productSerial.findFirst({ where: { id: serialId, productId } });
    if (!serial) throw new NotFoundException('Serial not found');
    if (serial.status !== 'IN_STOCK') {
      throw new ConflictException('Only in-stock serials can be removed');
    }
    await this.prisma.productSerial.delete({ where: { id: serialId } });
    return { success: true };
  }

  async remove(id: string) {
    await this.findOne(id);
    // Soft-guard: keep products referenced by transactions (ledger / PO / sales)
    const [movementCount, poItemCount, saleItemCount] = await Promise.all([
      this.prisma.stockMovement.count({ where: { productId: id } }),
      this.prisma.purchaseOrderItem.count({ where: { productId: id } }),
      this.prisma.saleItem.count({ where: { productId: id } }),
    ]);
    if (movementCount > 0 || poItemCount > 0 || saleItemCount > 0) {
      await this.prisma.product.update({ where: { id }, data: { isActive: false } });
      return { success: true, deactivated: true };
    }
    // Clear self-FK to base unit so cascade delete of units can succeed
    await this.prisma.$transaction(async (tx) => {
      await tx.product.update({ where: { id }, data: { baseUnitId: null } });
      await tx.product.delete({ where: { id } });
    });
    return { success: true, deactivated: false };
  }

  async lowStock() {
    const products = await this.prisma.product.findMany({
      where: { isActive: true },
      include: { stock: true, baseUnit: true },
    });
    return products.filter((p) => p.stock && Number(p.stock.baseOnHand) <= Number(p.minimumStock));
  }
}
