import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Permissions('reports.view')
@Controller('reports')
export class ReportsController {
  constructor(private service: ReportsService) {}

  @Get('stock-valuation')
  stockValuation() {
    return this.service.stockValuation();
  }

  @Get('sales')
  salesReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.service.salesReport(from, to);
  }

  @Get('purchases')
  purchasesReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.service.purchasesReport(from, to);
  }

  @Get('expenses')
  expensesReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.service.expensesReport(from, to);
  }

  @Get('products')
  productsReport() {
    return this.service.productsReport();
  }

  @Get('customers')
  customersReport() {
    return this.service.customersReport();
  }

  @Get('movements')
  movementLedger(@Query('productId') productId?: string) {
    return this.service.movementLedger(productId);
  }
}
