import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { StockService } from './stock.service';
import { RolesGuard } from '../common/guards/roles.guard';

@ApiTags('stock')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('stock')
export class StockController {
  constructor(private service: StockService) {}

  @Get()
  findAll() {
    return this.service.findAll();
  }

  @Get('value')
  totalStockValue() {
    return this.service.totalStockValue();
  }

  @Get('product/:productId')
  findOneByProduct(@Param('productId') productId: string) {
    return this.service.findOneByProduct(productId);
  }
}
