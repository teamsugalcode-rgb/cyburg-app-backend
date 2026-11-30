import { PartialType, OmitType } from '@nestjs/swagger';
import { CreateProductUnitDto } from './create-product-unit.dto';

export class UpdateProductUnitDto extends PartialType(OmitType(CreateProductUnitDto, ['productId'] as const)) {}
