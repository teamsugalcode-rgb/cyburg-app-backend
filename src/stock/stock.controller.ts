import { Controller, Get, Param, UseGuards, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { parsePage } from '../common/pagination';
import { StockService } from './stock.service';
import { RolesGuard } from '../common/guards/roles.guard';

@ApiTags('stock')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('stock')
export class StockController {
  constructor(private service: StockService) {}

  @Get()
  findAll(@Query('page') page?: string, @Query('pageSize') pageSize?: string) {
    return this.service.findAll(parsePage(page, pageSize));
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
