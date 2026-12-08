export const isValidEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isPositiveInt = (n: number): boolean => Number.isInteger(n) && n > 0;
export const isValidDateRange = (start: string, end: string): boolean => {
  const s = Date.parse(start);
  const e = Date.parse(end);
  return !Number.isNaN(s) && !Number.isNaN(e) && e >= s;
};
