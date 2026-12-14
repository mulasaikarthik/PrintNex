/** Formats an amount in paise as Indian rupees, e.g. 125050 -> "₹1,250.50". */
export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2
  }).format(rupees);
}

/** Rupees typed by a person (e.g. "2.50") to whole paise. */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
