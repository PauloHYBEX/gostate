export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
}

export function parsePagination(
  query: Record<string, unknown>,
  defaults: { limit?: number; maxLimit?: number } = {},
): PaginationParams {
  const defaultLimit = defaults.limit ?? 50;
  const maxLimit = defaults.maxLimit ?? 200;

  const rawLimit = Number(query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(maxLimit, Math.floor(rawLimit))
    : defaultLimit;

  const rawPage = Number(query.page);
  const rawOffset = Number(query.offset);

  if (Number.isFinite(rawPage) && rawPage >= 1) {
    const page = Math.floor(rawPage);
    return { page, limit, offset: (page - 1) * limit };
  }

  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
  const page = Math.floor(offset / limit) + 1;
  return { page, limit, offset };
}

export function buildPaginatedMeta(total: number, page: number, limit: number) {
  return {
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
