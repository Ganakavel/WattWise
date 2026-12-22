import type { TariffSlab } from '../types';

export function calculateLocalSlabAmount(
  units: number,
  slabs: TariffSlab[]
): { configured: boolean; totalAmount: number | null; marginalRate: number | null } {
  if (!slabs || slabs.length === 0) {
    return { configured: false, totalAmount: null, marginalRate: null };
  }
  const ordered = [...slabs].sort((a, b) => a.from_unit - b.from_unit);
  let remaining = Math.max(0, units);
  let energy = 0;
  let fixed = 0;
  let prevUpper = 0;
  let marginalRate = ordered[0].rate_per_kwh;

  for (const s of ordered) {
    const lower =
      s.from_unit > 0 && s.from_unit === prevUpper + 1 ? prevUpper : s.from_unit;
    const cap =
      s.to_unit !== null && s.to_unit !== undefined
        ? Math.max(0, s.to_unit - lower)
        : Infinity;
    if (s.to_unit !== null && s.to_unit !== undefined) {
      prevUpper = s.to_unit;
    }
    const used = remaining > 0 ? Math.min(remaining, cap) : 0;
    if (used > 0) {
      energy += used * s.rate_per_kwh;
      fixed += s.fixed_charge || 0;
      marginalRate = s.rate_per_kwh;
    }
    remaining = Math.max(0, remaining - used);
  }

  return {
    configured: true,
    totalAmount: Math.round((energy + fixed) * 100) / 100,
    marginalRate,
  };
}
