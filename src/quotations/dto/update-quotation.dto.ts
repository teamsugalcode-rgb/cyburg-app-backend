import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsIn, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { QuotationItemDto, QuotationTermsDto } from './create-quotation.dto';

export class UpdateQuotationDto extends QuotationTermsDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsDateString()
  validUntil?: string | null;

  @IsOptional()
  @IsIn(['DRAFT', 'SENT', 'ACCEPTED', 'CANCELLED'])
  status?: 'DRAFT' | 'SENT' | 'ACCEPTED' | 'CANCELLED';

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuotationItemDto)
  items?: QuotationItemDto[];
}
