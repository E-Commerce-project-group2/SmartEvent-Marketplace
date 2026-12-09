/**
 * C14 (customize a package before booking it). The customer changes the quantity of each product in an equipment package, or
 * leaves a product out (quantity 0). Products that are not in the package cannot be added here, so the package stays the
 * company's offer. Prices are not touched: a package is charged as its products at their normal prices (package-rules.ts), so a
 * changed package is charged exactly like the products it still contains. Stock, dates, company and "at least 2 products" are
 * checked afterwards by Abdallah's package rules on the customized list, the same way as for the original package.
 */
export interface PackageLine {
  productId: string;
  quantity: number;
}

/** The most of one product a customer may ask for in a customized package (the same cap as the stock limit is checked later). */
export const MAX_CUSTOM_QUANTITY = 999;

export interface CustomizedPackage {
  items: PackageLine[];
  /** Products left out (quantity 0). */
  removed: string[];
  /** Products whose quantity changed. */
  changed: string[];
  problems: string[];
}

/**
 * Applies the customer's choices (product id → quantity) to the package items. Unknown product ids are refused, missing
 * choices keep the package quantity, and the original order of the items is kept.
 */
export function customizePackage(original: readonly PackageLine[], choices: Readonly<Record<string, number | string | null | undefined>>): CustomizedPackage {
  const problems: string[] = [];
  const known = new Set(original.map((i) => String(i.productId)));
  for (const id of Object.keys(choices)) if (!known.has(id)) problems.push('Only products that are in this package can be changed.');
  const items: PackageLine[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const item of original) {
    const raw = choices[String(item.productId)];
    const quantity = raw === undefined || raw === null || raw === '' ? item.quantity : Number(raw);
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_CUSTOM_QUANTITY) {
      problems.push(`Enter a whole number from 0 to ${MAX_CUSTOM_QUANTITY} for each product.`);
      continue;
    }
    if (quantity === 0) { removed.push(item.productId); continue; }
    if (quantity !== item.quantity) changed.push(item.productId);
    items.push({ productId: item.productId, quantity });
  }
  if (!items.length && !problems.length) problems.push('Keep at least one product in the package.');
  return { items, removed, changed, problems: [...new Set(problems)] };
}
