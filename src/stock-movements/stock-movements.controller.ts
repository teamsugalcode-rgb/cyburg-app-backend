import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { parsePage } from '../common/pagination';
import { StockMovementsService } from './stock-movements.service';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { QueryStockMovementDto } from './dto/query-stock-movement.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';
import { CurrentUser, CurrentUserPayload } from '../common/decorators/current-user.decorator';

@ApiTags('stock-movements')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('stock-movements')
export class StockMovementsController {
  constructor(private service: StockMovementsService) {}

  @Get()
  findAll(@Query() query: QueryStockMovementDto) {
    return this.service.findAll(query, parsePage(query.page, query.pageSize));
  }

  // Manual adjustments (ADJUSTMENT_IN / ADJUSTMENT_OUT / RETURN_IN / RETURN_OUT).
  // PURCHASE and SALE movements are created automatically by their respective modules.
  @Permissions('stock.manage')
  @Post()
  create(@Body() dto: CreateStockMovementDto, @CurrentUser() user: CurrentUserPayload) {
    return this.service.createMovement(dto, user.userId);
  }
}
