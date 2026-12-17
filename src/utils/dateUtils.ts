/**
 * Returns local calendar date in YYYY-MM-DD format (avoids UTC midnight off-by-one bug for IST users).
 */
export function toLocalYmd(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses DD/MM/YYYY or YYYY-MM-DD into a local Date (midnight), or null if invalid.
 */
export function parseFlexibleDate(value: string): Date | null {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;

  let y = 0;
  let m = 0;
  let d = 0;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const [dd, mm, yyyy] = trimmed.split('/').map(Number);
    d = dd;
    m = mm;
    y = yyyy;
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [yyyy, mm, dd] = trimmed.split('-').map(Number);
    y = yyyy;
    m = mm;
    d = dd;
  } else {
    return null;
  }

  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}
