import { IsEnum, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';
import { MovementType, ReferenceType } from '@prisma/client';

export class CreateStockMovementDto {
  @IsUUID()
  productId: string;

  @IsEnum(MovementType)
  movementType: MovementType;

  @IsOptional()
  @IsEnum(ReferenceType)
  referenceType?: ReferenceType;

  @IsOptional()
  @IsString()
  referenceId?: string;

  @IsNumber()
  @Min(0.0001)
  quantity: number; // always a positive number in the request; direction derived from movementType

  @IsUUID()
  unitId: string;

  @IsOptional()
  @IsNumber()
  cost?: number;

  @IsOptional()
  @IsString()
  remarks?: string;
}
