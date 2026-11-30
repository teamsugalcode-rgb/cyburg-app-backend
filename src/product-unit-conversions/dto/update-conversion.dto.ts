import { IsNumber, Min } from 'class-validator';

export class UpdateConversionDto {
  @IsNumber()
  @Min(0.0001)
  multiplier: number;
}
