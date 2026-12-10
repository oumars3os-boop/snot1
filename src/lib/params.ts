export type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export function readParams(sp: SP) {
  const limitVal = parseInt(one(sp.limit), 10);
  return {
    q: one(sp.q).slice(0, 80),
    group: one(sp.group).slice(0, 120),
    page: Math.max(1, parseInt(one(sp.page), 10) || 1),
    limit: Number.isFinite(limitVal) && limitVal > 0 ? limitVal : undefined,
  };
}
