/**
 * One-time backfill: fills SaleItem.unitCost / costTotal for sales recorded
 * before cost was captured at the moment of sale.
 *
 * Old sales never stored their cost, so this uses each product's CURRENT cost
 * price. It is an approximation; every sale made after this change stores its
 * real cost. Safe to re-run: only rows with no cost yet are touched.
 *
 *   npm run prisma:backfill-sale-costs            # apply
 *   npm run prisma:backfill-sale-costs -- --dry   # preview only
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const dryRun = process.argv.includes('--dry');

async function main() {
  const items = await prisma.saleItem.findMany({
    where: { unitCost: null },
    include: { product: { select: { name: true, costPrice: true, baseUnitId: true } } },
  });
  if (items.length === 0) {
    console.log('Nothing to backfill: every sale line already has a cost.');
    return;
  }

  const conversions = await prisma.productUnitConversion.findMany({
    where: { productId: { in: [...new Set(items.map((i) => i.productId))] } },
  });
  const multiplier = new Map<string, number>();
  for (const c of conversions) multiplier.set(`${c.productId}:${c.fromUnitId}:${c.toUnitId}`, Number(c.multiplier));

  let missingConversion = 0;
  let total = 0;

  for (const item of items) {
    let m = 1;
    if (item.unitId !== item.product.baseUnitId) {
      const found = multiplier.get(`${item.productId}:${item.unitId}:${item.product.baseUnitId}`);
      if (found === undefined) missingConversion++;
      else m = found;
    }
    const quantity = Number(item.quantity);
    const exactCost = quantity * m * Number(item.product.costPrice);
    const unitCost = quantity ? Math.round((exactCost / quantity) * 10000) / 10000 : 0;
    const costTotal = Math.round(exactCost * 100) / 100;
    total += costTotal;

    if (!dryRun) {
      await prisma.saleItem.update({ where: { id: item.id }, data: { unitCost, costTotal } });
    }
  }

  console.log(`${dryRun ? '[dry run] Would backfill' : 'Backfilled'} ${items.length} sale line(s); total cost ${total.toFixed(2)}.`);
  if (missingConversion > 0) {
    console.warn(`${missingConversion} line(s) had no unit conversion to the base unit and were costed 1:1.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
