import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { SalesService } from '../sales/sales.service';
import { CreateQuotationDto, QuotationItemDto, QuotationTermsDto } from './dto/create-quotation.dto';
import { UpdateQuotationDto } from './dto/update-quotation.dto';
import { ConvertQuotationDto } from './dto/convert-quotation.dto';

@Injectable()
export class QuotationsService {
  constructor(
    private prisma: PrismaService,
    private sales: SalesService,
  ) {}

  findAll(paging: PageParams | null = null) {
    return findPaged(
      paging,
      (range) =>
        this.prisma.quotation.findMany({
          include: { customer: true, items: true },
          orderBy: { createdAt: 'desc' },
          ...range,
        }),
      () => this.prisma.quotation.count(),
    );
  }

  async findOne(id: string) {
    const quote = await this.prisma.quotation.findUnique({
      where: { id },
      include: {
        customer: true,
        createdBy: true,
        sale: true,
        items: { include: { product: true, unit: true } },
      },
    });
    if (!quote) throw new NotFoundException('Quotation not found');
    return quote;
  }

  private async generateQuoteNumber() {
    const count = await this.prisma.quotation.count();
    const year = new Date().getFullYear();
    return `QT-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  async create(dto: CreateQuotationDto, userId?: string) {
    if (!dto.items?.length) throw new BadRequestException('Quotation must have at least one item');
    await this.ensureCustomer(dto.customerId);
    const quoteNumber = await this.generateQuoteNumber();
    const discount = dto.discount ?? 0;
    const totalAmount = this.netTotal(this.subtotal(dto.items), discount);

    return this.prisma.quotation.create({
      data: {
        quoteNumber,
        customerId: dto.customerId,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : undefined,
        ...this.termsData(dto),
        discount,
        totalAmount,
        createdById: userId,
        items: {
          create: dto.items.map((item) => this.itemData(item)),
        },
      },
      include: { items: true, customer: true },
    });
  }

  async update(id: string, dto: UpdateQuotationDto) {
    const quote = await this.findOne(id);
    if (quote.status === 'CONVERTED') throw new BadRequestException('Converted quotations cannot be edited');
    if (quote.status === 'CANCELLED' && dto.status !== 'DRAFT') {
      throw new BadRequestException('Cancelled quotations cannot be edited');
    }
    // Only a newly chosen customer must be active; keeping a since-deactivated one is fine.
    if (dto.customerId && dto.customerId !== quote.customerId) await this.ensureCustomer(dto.customerId);

    return this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        if (dto.items.length === 0) throw new BadRequestException('Quotation must have at least one item');
        await tx.quotationItem.deleteMany({ where: { quotationId: id } });
        await tx.quotationItem.createMany({
          data: dto.items.map((item) => ({ quotationId: id, ...this.itemData(item) })),
        });
      }

      // Recompute the total when either the items or the discount change.
      let totalAmount: number | undefined;
      if (dto.items || dto.discount !== undefined) {
        const subtotal = dto.items
          ? this.subtotal(dto.items)
          : quote.items.reduce((sum, i) => sum + Number(i.lineTotal), 0);
        totalAmount = this.netTotal(subtotal, dto.discount ?? Number(quote.discount));
      }

      return tx.quotation.update({
        where: { id },
        data: {
          ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
          ...this.termsData(dto),
          ...(dto.discount !== undefined ? { discount: dto.discount } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.validUntil !== undefined
            ? { validUntil: dto.validUntil ? new Date(dto.validUntil) : null }
            : {}),
          ...(totalAmount !== undefined ? { totalAmount } : {}),
        },
        include: { items: { include: { product: true, unit: true } }, customer: true },
      });
    });
  }

  async convert(id: string, dto: ConvertQuotationDto, userId?: string) {
    const quote = await this.findOne(id);
    if (quote.status === 'CONVERTED') throw new BadRequestException('Quotation already converted');
    if (quote.status === 'CANCELLED') throw new BadRequestException('Cancelled quotations cannot be converted');

    const serialsByProduct = new Map((dto.serials ?? []).map((s) => [s.productId, s.serialIds]));

    const sale = await this.sales.create(
      {
        customerId: quote.customerId,
        customerName: quote.customer.name,
        quotationId: quote.id,
        remarks: quote.remarks ?? `Converted from ${quote.quoteNumber}`,
        items: quote.items.map((item) => ({
          productId: item.productId,
          unitId: item.unitId,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice),
          serialIds: serialsByProduct.get(item.productId),
        })),
      },
      userId,
    );

    await this.prisma.quotation.update({ where: { id }, data: { status: 'CONVERTED' } });
    return sale;
  }

  async cancel(id: string) {
    const quote = await this.findOne(id);
    if (quote.status === 'CONVERTED') throw new BadRequestException('Converted quotations cannot be cancelled');
    if (quote.status === 'CANCELLED') throw new BadRequestException('Quotation is already cancelled');
    return this.prisma.quotation.update({ where: { id }, data: { status: 'CANCELLED' } });
  }

  private subtotal(items: QuotationItemDto[]) {
    return items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  }

  private netTotal(subtotal: number, discount: number) {
    if (discount > subtotal) throw new BadRequestException('Discount cannot be more than the subtotal');
    return subtotal - discount;
  }

  private itemData(item: QuotationItemDto) {
    return {
      productId: item.productId,
      unitId: item.unitId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.quantity * item.unitPrice,
      description: item.description?.trim() || null,
      availability: item.availability?.trim() || null,
    };
  }

  /** Text fields; only those present in the request are written (an empty string clears one). */
  private termsData(dto: QuotationTermsDto) {
    const keys = ['remarks', 'projectDescription', 'deliveryLeadtime', 'paymentTerms', 'inclusions', 'otherTerms'] as const;
    const data: Partial<Record<(typeof keys)[number], string | null>> = {};
    for (const k of keys) {
      if (dto[k] !== undefined) data[k] = dto[k]?.trim() || null;
    }
    return data;
  }

  private async ensureCustomer(id: string) {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    if (!customer.isActive) throw new BadRequestException('Customer is inactive');
  }
}
