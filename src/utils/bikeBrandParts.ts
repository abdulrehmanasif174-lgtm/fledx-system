export function normalizeBikeBrandKey(raw: unknown): string {
  const s = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!s || s === 'all' || s === 'all bikes' || s === 'all_bikes' || s === 'universal') {
    return 'ALL_BIKES';
  }
  if (s === 'sanya' || s === 'saniya') {
    return 'saniya';
  }
  if (
    s === 'honda 150' ||
    s === 'honda150' ||
    s === 'honda 150 unicorn' ||
    s === 'honda unicorn 150' ||
    s === 'honda unicorn' ||
    s === 'unicorn 150'
  ) {
    return 'honda 150';
  }
  return s;
}

export function formatCanonicalBikeBrand(raw: unknown): string {
  const s = String(raw || '').trim();
  const key = normalizeBikeBrandKey(s);
  if (key === 'ALL_BIKES') return 'All Bikes';
  if (key === 'saniya') return 'Saniya';
  if (key === 'honda 150') return 'Honda 150';
  return s;
}

export function getPartBikeBrand(part: Record<string, unknown>): string {
  const raw = part.Bike_Brand ?? part.BikeBrand ?? part.Compatibility ?? '';
  return formatCanonicalBikeBrand(raw);
}

export function doesPartMatchBikeBrand(
  part: Record<string, unknown>,
  targetBikeBrand: unknown,
  options?: { allowUniversal?: boolean }
): boolean {
  const targetKey = normalizeBikeBrandKey(targetBikeBrand);
  if (!targetBikeBrand || targetKey === 'ALL_BIKES') {
    return false;
  }
  const partKey = normalizeBikeBrandKey(part.Bike_Brand ?? part.BikeBrand ?? part.Compatibility ?? '');
  if (partKey === 'ALL_BIKES') {
    return options?.allowUniversal !== false;
  }
  return partKey === targetKey;
}

const RIDER_PRICE_KEYS = new Set([
  'Unit_Price_AED',
  'UnitPriceAED',
  'Approved_Official_Price_AED',
  'Approved_Price_AED',
  'Proposed_Price_AED',
]);

export function stripPartPricesForRider<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!RIDER_PRICE_KEYS.has(k)) {
      out[k] = v;
    }
  }
  return out;
}
