/**
 * PROD-13 (2026-12-11): photos are either an external `http(s)://` link (the original IMG-01 rule, kept so every existing
 * product keeps working with no migration) or a compressed photo chosen from the device and stored as a JPEG data address
 * (`image-compression.ts` makes these; MockAPI's own request-size ceiling, confirmed at 102,400 bytes, is why that
 * compression step exists and why a whole saved record's photos must stay well under it — see MAX_TOTAL_IMAGE_DATA_CHARS).
 * A link or address that is empty or does not load shows a placeholder (see SafeImageComponent). These pure functions are
 * the one place where a typed or uploaded photo is checked and tidied; product-record.ts uses the same rule for products.
 */
export const MAX_IMAGE_LINKS = 8;
/** How many photos the upload control itself offers per product/package (PROD-13's measured, team-approved target). The
 * schema still allows MAX_IMAGE_LINKS, so a product that already has more (all `http(s)://` links, pasted before this
 * decision) keeps every one of them; only adding new ones from the device is capped here. */
export const MAX_UPLOAD_IMAGES = 3;
/** A single photo's data address, after compression, must stay under this many characters (a generous backstop above
 * image-compression.ts's own, smaller target) or it is refused outright rather than silently making the save fail later. */
export const MAX_SINGLE_IMAGE_DATA_CHARS = 40_000;
/** The whole `images` array's encoded size, summed, must stay under this — safe headroom under MockAPI's measured
 * 102,400-byte request ceiling once the record's other fields (name, description, specs, tags…) are accounted for. */
export const MAX_TOTAL_IMAGE_DATA_CHARS = 90_000;

export interface ImageLink {
  url: string;
  alt: string;
}

const DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** True for an http(s) link with a host, or a compressed photo data address within its own size backstop. Any other
 * scheme (javascript:, file:, an oversized or malformed data address) is never accepted. */
export function isImageUrl(value: string): boolean {
  const text = value.trim();
  if (DATA_URL.test(text)) return text.length <= MAX_SINGLE_IMAGE_DATA_CHARS;
  if (!/^https?:\/\/\S+\.\S+$/i.test(text)) return false;
  try {
    const url = new URL(text);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !!url.hostname.includes('.');
  } catch {
    return false;
  }
}

/** A message for the first problem in the list, or '' when it can be saved. */
export function imageLinksError(links: readonly ImageLink[], max = MAX_IMAGE_LINKS): string {
  if (links.length > max) return `Too many photos: use at most ${max}.`;
  if (links.some((link) => !isImageUrl(link.url))) return 'Every photo needs to be chosen from your device or a valid photo link.';
  const urls = links.map((link) => link.url.trim().toLowerCase());
  if (new Set(urls).size !== urls.length) return 'The same photo is listed twice.';
  const totalChars = links.reduce((sum, link) => sum + link.url.length, 0);
  if (totalChars > MAX_TOTAL_IMAGE_DATA_CHARS) return 'Your photos add up to too much data to save together: remove one or replace it with a smaller picture.';
  return '';
}

/** Trims the links and gives each photo a description (screen readers read it): the typed one, or the product name. */
export function tidyImageLinks(links: readonly ImageLink[], fallbackAlt: string): ImageLink[] {
  return links.map((link) => ({ url: link.url.trim(), alt: link.alt.trim() || fallbackAlt.trim() }));
}
