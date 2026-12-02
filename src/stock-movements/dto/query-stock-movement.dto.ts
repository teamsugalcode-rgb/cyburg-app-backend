import { IsOptional, IsString, IsUUID } from 'class-validator';

export class QueryStockMovementDto {
  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsString()
  movementType?: string;

  @IsOptional()
  take?: number;

  @IsOptional()
  page?: number;

  @IsOptional()
  pageSize?: number;
}
