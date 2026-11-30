import { IsUUID, IsNumber, Min } from 'class-validator';

export class CreateConversionDto {
  @IsUUID()
  productId: string;

  @IsUUID()
  fromUnitId: string;

  @IsUUID()
  toUnitId: string;

  @IsNumber()
  @Min(0.0001)
  multiplier: number; // quantity of toUnit per 1 fromUnit
}
