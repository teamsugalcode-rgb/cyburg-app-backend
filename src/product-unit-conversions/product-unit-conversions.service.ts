import { Injectable, ConflictException, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateConversionDto } from './dto/create-conversion.dto';
import { UpdateConversionDto } from './dto/update-conversion.dto';

@Injectable()
export class ProductUnitConversionsService {
  constructor(private prisma: PrismaService) {}

  findAllForProduct(productId: string) {
    return this.prisma.productUnitConversion.findMany({
      where: { productId },
      include: { fromUnit: true, toUnit: true },
    });
  }

  async findOne(id: string) {
    const conversion = await this.prisma.productUnitConversion.findUnique({
      where: { id },
      include: { fromUnit: true, toUnit: true },
    });
    if (!conversion) throw new NotFoundException('Conversion not found');
    return conversion;
  }

  async create(dto: CreateConversionDto) {
    if (dto.fromUnitId === dto.toUnitId) {
      throw new BadRequestException('From-unit and to-unit must differ');
    }

    const exists = await this.prisma.productUnitConversion.findUnique({
      where: {
        productId_fromUnitId_toUnitId: {
          productId: dto.productId,
          fromUnitId: dto.fromUnitId,
          toUnitId: dto.toUnitId,
        },
      },
    });
    if (exists) throw new ConflictException('Conversion already exists for this unit pair');

    return this.prisma.productUnitConversion.create({
      data: dto,
      include: { fromUnit: true, toUnit: true },
    });
  }

  async update(id: string, dto: UpdateConversionDto) {
    await this.findOne(id);
    return this.prisma.productUnitConversion.update({
      where: { id },
      data: { multiplier: dto.multiplier },
      include: { fromUnit: true, toUnit: true },
    });
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.productUnitConversion.delete({ where: { id } });
    return { success: true };
  }

  /**
   * Converts a quantity from a given unit into the product's BASE unit quantity.
   * - If unit is already the base unit, returns the quantity unchanged.
   * - Otherwise looks up a direct conversion (fromUnit -> baseUnit) and multiplies.
   * Throws if no conversion path is defined.
   */
  async toBaseQuantity(productId: string, unitId: string, quantity: number): Promise<number> {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');

    if (unitId === product.baseUnitId) {
      return quantity;
    }

    const conversion = await this.prisma.productUnitConversion.findUnique({
      where: {
        productId_fromUnitId_toUnitId: {
          productId,
          fromUnitId: unitId,
          toUnitId: product.baseUnitId as string,
        },
      },
    });

    if (!conversion) {
      throw new BadRequestException(
        'No unit conversion defined between this unit and the product base unit',
      );
    }

    return quantity * Number(conversion.multiplier);
  }
}
