import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';

export class ConvertSerialsDto {
  @IsUUID()
  productId: string;

  @IsArray()
  @IsUUID('4', { each: true })
  serialIds: string[];
}

export class ConvertQuotationDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ConvertSerialsDto)
  serials?: ConvertSerialsDto[];
}
