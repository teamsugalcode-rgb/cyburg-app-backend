import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ExpenseCategory, ExpensePaymentMethod, ExpenseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { findPaged, PageParams } from '../common/pagination';
import { CreateExpenseDto } from './dto/create-expense.dto';

@Injectable()
export class ExpensesService {
  constructor(private prisma: PrismaService) {}

  findAll(filters?: {
    category?: ExpenseCategory;
    paymentMethod?: ExpensePaymentMethod;
    status?: ExpenseStatus;
    from?: string;
    to?: string;
  }, paging: PageParams | null = null) {
    const where: Prisma.ExpenseWhereInput = {
      category: filters?.category,
      paymentMethod: filters?.paymentMethod,
      status: filters?.status,
      expenseDate: {
        gte: filters?.from ? new Date(filters.from) : undefined,
        lte: filters?.to ? new Date(filters.to) : undefined,
      },
    };
    return findPaged(
      paging,
      (range) =>
        this.prisma.expense.findMany({
          where,
          include: { createdBy: { select: { id: true, fullName: true } } },
          orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
          ...range,
        }),
      () => this.prisma.expense.count({ where }),
    );
  }

  async findOne(id: string) {
    const expense = await this.prisma.expense.findUnique({
      where: { id },
      include: { createdBy: { select: { id: true, fullName: true } } },
    });
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  private async generateExpenseNumber() {
    const count = await this.prisma.expense.count();
    const year = new Date().getFullYear();
    return `EXP-${year}-${String(count + 1).padStart(5, '0')}`;
  }

  async create(dto: CreateExpenseDto, userId?: string) {
    const expenseNumber = await this.generateExpenseNumber();

    return this.prisma.expense.create({
      data: {
        expenseNumber,
        expenseDate: new Date(dto.expenseDate),
        category: dto.category,
        amount: dto.amount,
        paymentMethod: dto.paymentMethod,
        description: dto.description,
        reference: dto.reference,
        remarks: dto.remarks,
        createdById: userId,
      },
      include: { createdBy: { select: { id: true, fullName: true } } },
    });
  }

  async voidExpense(id: string) {
    const expense = await this.findOne(id);
    if (expense.status !== 'RECORDED') {
      throw new BadRequestException('Only recorded expenses can be voided');
    }

    return this.prisma.expense.update({
      where: { id },
      data: { status: 'VOIDED' },
      include: { createdBy: { select: { id: true, fullName: true } } },
    });
  }
}
