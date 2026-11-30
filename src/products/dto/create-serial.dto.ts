import { IsOptional, IsString } from 'class-validator';

export class CreateSerialDto {
  @IsString()
  serialNumber: string;

  @IsOptional()
  @IsString()
  notes?: string;
}
