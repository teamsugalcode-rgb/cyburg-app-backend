import { IsString, IsUUID, IsOptional, IsBoolean } from 'class-validator';

export class CreateProductUnitDto {
  @IsUUID()
  productId: string;

  @IsString()
  unitName: string;

  @IsOptional()
  @IsBoolean()
  isBase?: boolean;
}
