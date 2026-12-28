// A Postgres date arrives as a JavaScript Date (local midnight), and String(date) starts "Fri Nov 06" with no year. Returns YYYY-MM-DD.
export const isoDay = (v: unknown): string =>
  v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(v.getDate()).padStart(2, "0")}`
    : String(v ?? "").slice(0, 10);
