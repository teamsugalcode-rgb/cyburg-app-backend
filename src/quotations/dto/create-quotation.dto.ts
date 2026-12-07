import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class QuotationItemDto {
  @IsUUID()
  productId: string;

  @IsUUID()
  unitId: string;

  @IsNumber()
  @Min(0.0001)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  /** Extra specification lines printed under the product name. */
  @IsOptional()
  @IsString()
  description?: string;

  /** e.g. "S" (stock), "N/A" (not available) or a lead time. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  availability?: string;
}

/** Fields shared by create and update: the quotation's header, terms and discount. */
export class QuotationTermsDto {
  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  discount?: number;

  @IsOptional()
  @IsString()
  deliveryLeadtime?: string;

  @IsOptional()
  @IsString()
  paymentTerms?: string;

  @IsOptional()
  @IsString()
  inclusions?: string;

  @IsOptional()
  @IsString()
  otherTerms?: string;
}

export class CreateQuotationDto extends QuotationTermsDto {
  @IsUUID()
  customerId: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items: QuotationItemDto[];
}
