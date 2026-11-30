import { Module } from '@nestjs/common';
import { ProductUnitConversionsService } from './product-unit-conversions.service';
import { ProductUnitConversionsController } from './product-unit-conversions.controller';

@Module({
  controllers: [ProductUnitConversionsController],
  providers: [ProductUnitConversionsService],
  exports: [ProductUnitConversionsService],
})
export class ProductUnitConversionsModule {}
