/**
 * PROD-13 (2026-12-11): photos are either an external `http(s)://` link (the original IMG-01 rule, kept so every existing
 * product keeps working with no migration) or a compressed photo chosen from the device and stored as a JPEG data address
 * (`image-compression.ts` makes these; MockAPI's own request-size ceiling, confirmed at 102,400 bytes, is why that
 * compression step exists and why a whole saved record's photos must stay well under it — see MAX_TOTAL_IMAGE_DATA_CHARS).
 * A link or address that is empty or does not load shows a placeholder (see SafeImageComponent). These pure functions are
 * the one place where a typed or uploaded photo is checked and tidied; product-record.ts uses the same rule for products.
 */
export const MAX_IMAGE_LINKS = 8;
/**
 * Products may also take photos chosen from the computer (the team found that link-only photos never reached customers). Such a photo is
 * shrunk in the browser to a small JPEG and kept in the record as a data address, like the sign-up pictures. At most this many per product,
 * so a product row stays light.
 */
export const MAX_UPLOADED_PHOTOS = 4;
/** Same size cap as the sign-up pictures (about 150 KB). */
const MAX_UPLOAD_LENGTH = 200_000;
const UPLOADED = /^data:image[/](?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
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

/** A photo chosen from the computer and kept as a small data address. Only JPEG, PNG and WEBP, never SVG or other data. */
export function isUploadedPhoto(value: string): boolean {
  return value.length <= MAX_UPLOAD_LENGTH && UPLOADED.test(value);
}

/** A message for the first problem in the list, or '' when it can be saved. `allowUploads`: products also accept photos from the computer. */
export function imageLinksError(links: readonly ImageLink[], max = MAX_IMAGE_LINKS, allowUploads = false): string {
  if (links.length > max) return `Use at most ${max} photos.`;
  // isImageUrl() alone accepts any data address (any page that merely displays a saved photo needs that); a page
  // that does not offer uploads must still refuse one being typed or pasted in, so a data address is rejected here first.
  if (!allowUploads && links.some((link) => link.url.trim().toLowerCase().startsWith('data:'))) {
    return 'Every photo needs a valid link that starts with http:// or https://.';
  }
  const uploaded = allowUploads ? links.filter((link) => isUploadedPhoto(link.url)).length : 0;
  if (uploaded > MAX_UPLOADED_PHOTOS) return `Choose at most ${MAX_UPLOADED_PHOTOS} photos from your computer; add the others as links.`;
  if (links.some((link) => !isImageUrl(link.url) && !(allowUploads && isUploadedPhoto(link.url)))) {
    return allowUploads ? 'Every photo needs a picture from your computer or a link that starts with http:// or https://.' : 'Every photo needs a valid link that starts with http:// or https://.';
  }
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
