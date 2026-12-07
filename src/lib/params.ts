export type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export function readParams(sp: SP) {
  return { q: one(sp.q).slice(0, 80), group: one(sp.group).slice(0, 120), page: Math.max(1, parseInt(one(sp.page), 10) || 1) };
}
