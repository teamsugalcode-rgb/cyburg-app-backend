/**
 * Opt-in pagination for list endpoints.
 *
 * When the request has no `page` query param, list endpoints keep returning a
 * plain array (dropdowns, POS, PDF exports rely on that). When `page` is given,
 * they return a `Paginated<T>` envelope instead.
 */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 200;

export interface PageParams {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export function parsePage(page?: string | number, pageSize?: string | number): PageParams | null {
  if (page === undefined || page === null || page === '') return null;
  const p = Math.max(1, Math.floor(Number(page)) || 1);
  const size = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(pageSize)) || DEFAULT_PAGE_SIZE));
  return { page: p, pageSize: size, skip: (p - 1) * size, take: size };
}

/**
 * Runs `find` (and `count` when paginating). `find` receives `{ skip, take }`
 * — empty when not paginating — to spread into a Prisma `findMany` call.
 */
export async function findPaged<T>(
  params: PageParams | null,
  find: (range: { skip?: number; take?: number }) => Promise<T[]>,
  count: () => Promise<number>,
): Promise<T[] | Paginated<T>> {
  if (!params) return find({});
  const [items, total] = await Promise.all([find({ skip: params.skip, take: params.take }), count()]);
  return {
    items,
    total,
    page: params.page,
    pageSize: params.pageSize,
    totalPages: Math.max(1, Math.ceil(total / params.pageSize)),
  };
}
