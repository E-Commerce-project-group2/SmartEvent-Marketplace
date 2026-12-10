import { rentalDays } from './rental-estimate';
import type { RentalRecord } from './rental.service';

const money = (value: number): number => Math.round(value * 1000) / 1000;

export function returnDateInJordan(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Amman' }).format(now);
}

export function carrierReturnDates(
  rental: RentalRecord,
  shipment: { deliveredAt?: string | null; pickedUpAt?: string | null; scheduledPickupAt?: string | null },
  now = new Date(),
) {
  const dateOf = (timestamp?: string | null): string | null =>
    timestamp && Number.isFinite(Date.parse(timestamp)) ? returnDateInJordan(new Date(timestamp)) : null;
  const due = rental.delivery.returnDate ?? rental.period.endDate;
  const pickup = dateOf(shipment.pickedUpAt);
  const scheduled = dateOf(shipment.scheduledPickupAt);
  return {
    actualReturnDate: dateOf(shipment.deliveredAt) ?? returnDateInJordan(now),
    // A missing scan or a carrier appointment after the due date cannot establish customer lateness.
    settlementDate: !pickup || (pickup > due && scheduled && scheduled > due) ? due : pickup,
  };
}

export function calculateReturnSettlement(rental: RentalRecord, actualReturnDate: string, damageCharge: number) {
  const due = rental.delivery.returnDate ?? rental.period.endDate;
  const difference = rentalDays(due, actualReturnDate);
  const lateDays = Number.isFinite(difference) ? Math.max(0, difference) : 0;
  const rate = rental.pricing?.lateFeePerDay;
  const rateRecorded = typeof rate === 'number' && Number.isFinite(rate) && rate >= 0;
  const lateFee = rateRecorded ? money(lateDays * rate) : 0;
  const damage = Number.isFinite(damageCharge) && damageCharge > 0 ? money(damageCharge) : 0;

  const payment = rental.payment;
  const alreadyRefunded = (payment?.refunds ?? []).reduce((sum, refund) =>
    Number.isFinite(refund.amount) && refund.amount > 0 ? money(sum + refund.amount) : sum, 0);
  const refundable = payment && (!payment.provider || payment.provider === 'mock') &&
    ['paid', 'partially_refunded'].includes(payment.status) && Number.isFinite(payment.amount)
    ? Math.max(0, money(payment.amount - alreadyRefunded)) : 0;
  const deposit = rental.pricing?.deposit ?? 0;
  const held = rental.pricing?.depositStatus === 'held' ? Math.min(Math.max(0, deposit), refundable) : 0;
  const fees = money(lateFee + damage);
  const deducted = Math.min(held, fees);

  return {
    lateDays, lateFee, rateRecorded, damageCharge: damage,
    depositHeld: held, depositDeducted: deducted, depositRefund: money(held - deducted),
    balanceDue: money(fees - deducted),
  };
}

export type ReturnSettlement = ReturnType<typeof calculateReturnSettlement>;
