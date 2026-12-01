import { Module } from '@nestjs/common';
import { DeliveryReceiptsService } from './delivery-receipts.service';
import { DeliveryReceiptsController } from './delivery-receipts.controller';

@Module({
  controllers: [DeliveryReceiptsController],
  providers: [DeliveryReceiptsService],
})
export class DeliveryReceiptsModule {}
