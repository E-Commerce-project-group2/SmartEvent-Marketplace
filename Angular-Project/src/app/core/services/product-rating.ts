/**
 * The product side of a rating update. Review aggregation (the average and the count of the reviews) stays in ReviewService; this only
 * checks the two numbers it hands over and maps them onto the approved rating fields of a product: `rating: { avg, count }` and the flat
 * `reviewCount`. Nothing is averaged or recounted here.
 */
export interface RatingChanges {
  rating: { avg: number; count: number };
  reviewCount: number;
}

/** The fields to save, or an Error message when the numbers cannot be a rating (a count below 0, an average outside 0 to 5, an average with no reviews). */
export function ratingChanges(average: number, count: number): RatingChanges {
  if (!Number.isInteger(count) || count < 0) throw new Error('The number of reviews must be a whole number of 0 or more.');
  if (!Number.isFinite(average) || average < 0 || average > 5) throw new Error('The average rating must be between 0 and 5.');
  if (count === 0 && average !== 0) throw new Error('A product with no reviews has an average of 0.');
  return { rating: { avg: average, count }, reviewCount: count };
}
