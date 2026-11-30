import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductUnitDto } from './dto/create-product-unit.dto';
import { UpdateProductUnitDto } from './dto/update-product-unit.dto';

@Injectable()
export class ProductUnitsService {
  constructor(private prisma: PrismaService) {}

  findAllForProduct(productId: string) {
    return this.prisma.productUnit.findMany({ where: { productId }, orderBy: { unitName: 'asc' } });
  }

  async findOne(id: string) {
    const unit = await this.prisma.productUnit.findUnique({ where: { id } });
    if (!unit) throw new NotFoundException('Product unit not found');
    return unit;
  }

  async create(dto: CreateProductUnitDto) {
    const exists = await this.prisma.productUnit.findUnique({
      where: { productId_unitName: { productId: dto.productId, unitName: dto.unitName } },
    });
    if (exists) throw new ConflictException('Unit name already exists for this product');

    if (dto.isBase) {
      throw new BadRequestException(
        'A base unit is created automatically with the product. Use additional (non-base) units here.',
      );
    }

    return this.prisma.productUnit.create({
      data: { productId: dto.productId, unitName: dto.unitName, isBase: false },
    });
  }

  async update(id: string, dto: UpdateProductUnitDto) {
    const unit = await this.findOne(id);
    if (unit.isBase) {
      throw new BadRequestException('Cannot modify the base unit');
    }
    return this.prisma.productUnit.update({ where: { id }, data: { unitName: dto.unitName } });
  }

  async remove(id: string) {
    const unit = await this.findOne(id);
    if (unit.isBase) {
      throw new BadRequestException('Cannot delete the base unit');
    }
    const [usedInConversion, movementCount, poItemCount, saleItemCount] = await Promise.all([
      this.prisma.productUnitConversion.count({
        where: { OR: [{ fromUnitId: id }, { toUnitId: id }] },
      }),
      this.prisma.stockMovement.count({ where: { unitId: id } }),
      this.prisma.purchaseOrderItem.count({ where: { unitId: id } }),
      this.prisma.saleItem.count({ where: { unitId: id } }),
    ]);
    if (usedInConversion > 0) {
      throw new BadRequestException('Remove related unit conversions first');
    }
    if (movementCount > 0 || poItemCount > 0 || saleItemCount > 0) {
      throw new BadRequestException('Unit is used in stock, purchase, or sales history and cannot be removed');
    }
    await this.prisma.productUnit.delete({ where: { id } });
    return { success: true };
  }
}
