import { PrismaClient, Permission } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  // --- Permissions ---
  const permissionCodes = [
    'users.manage',
    'roles.manage',
    'products.manage',
    'suppliers.manage',
    'stock.manage',
    'purchase_orders.manage',
    'sales.manage',
    'customers.manage',
    'quotations.manage',
    'expenses.manage',
    'reports.view',
    'settings.manage',
    'audit_logs.view',
  ];

  const permissions: Permission[] = [];
  for (const code of permissionCodes) {
    permissions.push(
      await prisma.permission.upsert({
        where: { code },
        update: {},
        create: { code },
      }),
    );
  }

  // --- Roles ---
  const adminRole = await prisma.role.upsert({
    where: { name: 'ADMIN' },
    update: {},
    create: { name: 'ADMIN', description: 'Full system access' },
  });

  const staffRole = await prisma.role.upsert({
    where: { name: 'STAFF' },
    update: {},
    create: { name: 'STAFF', description: 'Day-to-day inventory operations' },
  });

  // Admin gets all permissions
  for (const perm of permissions) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: adminRole.id, permissionId: perm.id },
    });
  }

  // Staff gets operational permissions
  const staffPermCodes = [
    'products.manage',
    'stock.manage',
    'purchase_orders.manage',
    'sales.manage',
    'customers.manage',
    'quotations.manage',
    'expenses.manage',
  ];
  for (const perm of permissions.filter((p) => staffPermCodes.includes(p.code))) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: staffRole.id, permissionId: perm.id } },
      update: {},
      create: { roleId: staffRole.id, permissionId: perm.id },
    });
  }

  // --- Admin user ---
  const passwordHash = await bcrypt.hash('Admin@12345', 10);
  const admin = await prisma.user.upsert({
    where: { email: 'admin@cyburg.local' },
    update: {},
    create: {
      username: 'admin',
      email: 'admin@cyburg.local',
      passwordHash,
      fullName: 'System Administrator',
      isActive: true,
    },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: adminRole.id } },
    update: {},
    create: { userId: admin.id, roleId: adminRole.id },
  });

  // --- Sample product with unit conversions ---
  const product = await prisma.product.upsert({
    where: { sku: 'SAMPLE-001' },
    update: {},
    create: {
      sku: 'SAMPLE-001',
      name: 'Angle Grinder Disc 4.5 in',
      description: 'Demo industrial product to illustrate unit conversions',
      costPrice: 45,
      sellingPrice: 75,
      minimumStock: 24,
    },
  });

  const piece = await prisma.productUnit.upsert({
    where: { productId_unitName: { productId: product.id, unitName: 'Piece' } },
    update: {},
    create: { productId: product.id, unitName: 'Piece', isBase: true },
  });

  const pack = await prisma.productUnit.upsert({
    where: { productId_unitName: { productId: product.id, unitName: 'Pack' } },
    update: {},
    create: { productId: product.id, unitName: 'Pack', isBase: false },
  });

  const box = await prisma.productUnit.upsert({
    where: { productId_unitName: { productId: product.id, unitName: 'Case' } },
    update: {},
    create: { productId: product.id, unitName: 'Case', isBase: false },
  });

  await prisma.product.update({ where: { id: product.id }, data: { baseUnitId: piece.id } });

  // Pack = 6 Pieces, Case = 24 Pieces
  await prisma.productUnitConversion.upsert({
    where: { productId_fromUnitId_toUnitId: { productId: product.id, fromUnitId: pack.id, toUnitId: piece.id } },
    update: {},
    create: { productId: product.id, fromUnitId: pack.id, toUnitId: piece.id, multiplier: 6 },
  });

  await prisma.productUnitConversion.upsert({
    where: { productId_fromUnitId_toUnitId: { productId: product.id, fromUnitId: box.id, toUnitId: piece.id } },
    update: {},
    create: { productId: product.id, fromUnitId: box.id, toUnitId: piece.id, multiplier: 24 },
  });

  await prisma.stock.upsert({
    where: { productId: product.id },
    update: {},
    create: { productId: product.id, baseOnHand: 0 },
  });

  const category = await prisma.category.upsert({
    where: { name: 'Consumables' },
    update: {},
    create: { name: 'Consumables', description: 'Discs, bits, filters, PPE' },
  });
  const brand = await prisma.brand.upsert({
    where: { name: 'Generic' },
    update: {},
    create: { name: 'Generic' },
  });
  await prisma.product.update({
    where: { id: product.id },
    data: { categoryId: category.id, brandId: brand.id, model: 'AG-4.5' },
  });

  await prisma.customer.upsert({
    where: { id: '00000000-0000-0000-0000-000000000011' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000011',
      name: 'Walk-in / Cash Customer',
      notes: 'Default counter customer',
    },
  });

  // --- Sample supplier ---
  await prisma.supplier.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      name: 'Demo Industrial Supply Co.',
      contactPerson: 'Jane Dela Cruz',
      phone: '+63 900 000 0000',
      email: 'supplier@example.com',
    },
  });

  // --- Default settings ---
  await prisma.setting.upsert({
    where: { key: 'company_name' },
    update: { value: 'CYBURG INDUSTRIAL EQUIPMENT TRADING' },
    create: { key: 'company_name', value: 'CYBURG INDUSTRIAL EQUIPMENT TRADING' },
  });

  console.log('Seed complete. Admin login: admin@cyburg.local / Admin@12345');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
