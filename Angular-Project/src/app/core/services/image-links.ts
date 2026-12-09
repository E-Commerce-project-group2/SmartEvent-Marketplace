/**
 * IMG-01 decision: photos are external links (`http(s)://…`), never uploaded files. MockAPI stores text only, an upload host would
 * need a key in the browser, and base64 inside records makes lists slow, so a link is the simplest rule that works. A link that
 * is empty or does not load shows a placeholder (see SafeImageComponent). These pure functions are the one place where a typed
 * link is checked and tidied; product-record.ts uses the same rule for products.
 */
export const MAX_IMAGE_LINKS = 8;

export interface ImageLink {
  url: string;
  alt: string;
}

/** True for an http or https link with a host. Other schemes (javascript:, data:, file:) are never accepted. */
export function isImageUrl(value: string): boolean {
  const text = value.trim();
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
  if (links.length > max) return `Use at most ${max} photos.`;
  if (links.some((link) => !isImageUrl(link.url))) return 'Every photo needs a valid link that starts with http:// or https://.';
  const urls = links.map((link) => link.url.trim().toLowerCase());
  if (new Set(urls).size !== urls.length) return 'The same photo link is listed twice.';
  return '';
}

/** Trims the links and gives each photo a description (screen readers read it): the typed one, or the product name. */
export function tidyImageLinks(links: readonly ImageLink[], fallbackAlt: string): ImageLink[] {
  return links.map((link) => ({ url: link.url.trim(), alt: link.alt.trim() || fallbackAlt.trim() }));
}
