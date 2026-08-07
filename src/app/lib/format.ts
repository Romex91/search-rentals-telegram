export function fmtNumber(n: number): string {
  // 620000 → "620 000" (regular spaces so tests and copy-paste behave)
  return new Intl.NumberFormat("ru-RU", { useGrouping: true })
    .format(n)
    .replace(/ /g, " ");
}

export function fmtPrice(
  amount: number | null,
  currency: "AMD" | "USD" | null,
): string {
  if (amount == null) return "Цена не указана";
  if (currency === "USD") return `$${fmtNumber(amount)}`;
  return `${fmtNumber(amount)} AMD`;
}

export function fmtDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}` : iso;
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
