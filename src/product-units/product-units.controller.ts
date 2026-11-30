import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ProductUnitsService } from './product-units.service';
import { CreateProductUnitDto } from './dto/create-product-unit.dto';
import { UpdateProductUnitDto } from './dto/update-product-unit.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Permissions } from '../common/decorators/permissions.decorator';

@ApiTags('product-units')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('product-units')
export class ProductUnitsController {
  constructor(private service: ProductUnitsService) {}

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
  create(@Body() dto: CreateProductUnitDto) {
    return this.service.create(dto);
  }

  @Permissions('products.manage')
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProductUnitDto) {
    return this.service.update(id, dto);
  }

  @Permissions('products.manage')
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
