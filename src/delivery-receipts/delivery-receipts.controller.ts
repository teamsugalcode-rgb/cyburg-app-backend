import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { parsePage } from '../common/pagination';
import { DeliveryReceiptsService } from './delivery-receipts.service';
import { CreateDeliveryReceiptDto } from './dto/create-delivery-receipt.dto';
import { MarkDeliveredDto, UpdateDeliveryReceiptDto } from './dto/update-delivery-receipt.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser, CurrentUserPayload } from '../common/decorators/current-user.decorator';

@ApiTags('delivery-receipts')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Permissions('sales.manage')
@Controller('delivery-receipts')
export class DeliveryReceiptsController {
  constructor(private service: DeliveryReceiptsService) {}

  @Get()
  findAll(
    @Query('saleId') saleId?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.service.findAll(saleId, parsePage(page, pageSize));
  }

  // Declared before ':id' so "summary" is not captured as an id.
  @Get('summary')
  itemsSummary(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('status') status?: string,
  ) {
    const s = status === 'PENDING' || status === 'DELIVERED' ? status : undefined;
    return this.service.itemsSummary(from, to, s);
  }

  @Get('deliverable/:saleId')
  deliverable(@Param('saleId') saleId: string) {
    return this.service.deliverableForSale(saleId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Post()
  create(@Body() dto: CreateDeliveryReceiptDto, @CurrentUser() user: CurrentUserPayload) {
    return this.service.create(dto, user.userId);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateDeliveryReceiptDto) {
    return this.service.update(id, dto);
  }

  @Post(':id/deliver')
  markDelivered(@Param('id') id: string, @Body() dto: MarkDeliveredDto) {
    return this.service.markDelivered(id, dto?.receivedBy);
  }

  @Post(':id/cancel')
  cancel(@Param('id') id: string) {
    return this.service.cancel(id);
  }
}
