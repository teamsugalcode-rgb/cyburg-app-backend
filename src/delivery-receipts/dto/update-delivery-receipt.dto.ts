import { IsDateString, IsOptional, IsString } from 'class-validator';

/** Header fields only. Items are fixed once a DR is issued (cancel and re-issue to change them). */
export class UpdateDeliveryReceiptDto {
  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsDateString()
  deliveryDate?: string;

  @IsOptional()
  @IsString()
  deliveredBy?: string;

  @IsOptional()
  @IsString()
  receivedBy?: string;

  @IsOptional()
  @IsString()
  vehicleNo?: string;

  @IsOptional()
  @IsString()
  remarks?: string;
}

export class MarkDeliveredDto {
  @IsOptional()
  @IsString()
  receivedBy?: string;
}
