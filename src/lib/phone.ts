export function normalizePhone(input: string): string {
  const cleaned = input.replace(/[\s.-]/g, "");
  if (cleaned.startsWith("+")) return "+" + cleaned.slice(1).replace(/\D/g, "");
  return cleaned.replace(/\D/g, "");
}
export function isValidPhone(p: string): boolean {
  return /^\+?\d{8,15}$/.test(p);
}
export function formatPhone(p: string): string {
  const m = /^(\+?\d{1,3})(\d+)$/.exec(p);
  if (!m) return p;
  const rest = m[2];
  const groups = rest.match(/\d{1,2}/g);
  return groups ? `${m[1]} ${groups.join(" ")}` : p;
}
