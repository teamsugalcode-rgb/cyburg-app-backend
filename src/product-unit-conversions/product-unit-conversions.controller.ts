import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProductUnitConversionsService } from './product-unit-conversions.service';
import { CreateConversionDto } from './dto/create-conversion.dto';
import { UpdateConversionDto } from './dto/update-conversion.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';

@ApiTags('product-unit-conversions')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('product-unit-conversions')
export class ProductUnitConversionsController {
  constructor(private service: ProductUnitConversionsService) {}

  @Get()
  findAllForProduct(@Query('productId') productId: string) {
    return this.service.findAllForProduct(productId);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.service.findOne(id);
  }

  @Permissions('products.manage')
  @Post()
  create(@Body() dto: CreateConversionDto) {
    return this.service.create(dto);
  }

  @Permissions('products.manage')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateConversionDto) {
    return this.service.update(id, dto);
  }

  @Permissions('products.manage')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
