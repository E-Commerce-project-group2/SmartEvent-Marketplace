import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const isValidEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const isPositiveInt = (n: number): boolean => Number.isInteger(n) && n > 0;
export const isValidDateRange = (start: string, end: string): boolean => {
  const s = Date.parse(start);
  const e = Date.parse(end);
  return !Number.isNaN(s) && !Number.isNaN(e) && e >= s;
};

// ---- Angular form validators (SET-09) ----

/** Stricter than Validators.email: needs a dot and a 2+ letter domain ending (a@b is rejected). */
export const emailValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').trim();
  return !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : { email: true };
};

/** Jordanian mobile: 07X XXX XXXX, +9627XXXXXXXX or 009627XXXXXXXX (operators 77, 78, 79). */
const JO_MOBILE = /^(?:\+962|00962|0)7[789]\d{7}$/;

export const jordanPhoneValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').replace(/[\s-]/g, '');
  return !v || JO_MOBILE.test(v) ? null : { phone: true };
};

/** '079 123 4567' -> '+962791234567' (the format stored in MockAPI). */
export const normalizeJordanPhone = (raw: string): string => `+962${raw.replace(/[\s-]/g, '').slice(-9)}`;

/** At least 8 characters with a letter and a number. (Firebase itself only needs 6.) */
export const strongPasswordValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  if (!v) return null;
  return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? null : { weakPassword: true };
};

/** Real text of 2-60 characters (spaces only do not count). */
export const personNameValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').trim();
  return !v || (v.length >= 2 && v.length <= 60) ? null : { name: true };
};

/** Group validator: `password` and `confirm` controls must be equal. */
export const passwordsMatchValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null =>
  group.get('password')?.value === group.get('confirm')?.value ? null : { mismatch: true };
