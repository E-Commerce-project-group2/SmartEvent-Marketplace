export interface ServicePortfolioDraft {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  altText: string;
  kind: 'completed_work' | 'concept';
  permissionConfirmed: boolean;
}

function isSafeImageUrl(value: string): boolean {
  if (/^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.trim())) {
    return value.length <= 220_000;
  }
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function validateServicePortfolio(items: readonly ServicePortfolioDraft[]): string {
  for (const item of items) {
    const hasContent = !!(item.title.trim() || item.description.trim() || item.imageUrl.trim() || item.altText.trim());
    if (!hasContent) continue;
    if (!item.title.trim()) return 'Give each portfolio item a title.';
    if (!isSafeImageUrl(item.imageUrl)) return 'Portfolio images must use a valid HTTPS URL.';
    if (!item.permissionConfirmed) return 'Confirm you have permission to publish each portfolio item.';
    if (!item.altText.trim()) return 'Add descriptive alt text for each portfolio image.';
  }
  return '';
}

export function buildServicePortfolio(items: readonly ServicePortfolioDraft[], makeId: () => string = () => `portfolio-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`) {
  return items.filter((item) => !!item.title.trim()).map((item) => ({
    id: item.id || makeId(),
    title: item.title.trim(),
    description: item.description.trim(),
    imageUrl: item.imageUrl.trim(),
    altText: item.altText.trim(),
    kind: item.kind,
    permissionConfirmed: item.permissionConfirmed,
  }));
}
