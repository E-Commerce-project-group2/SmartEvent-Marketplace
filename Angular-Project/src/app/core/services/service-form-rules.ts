export function buildServiceImages(drafts: { url: string; alt: string }[]): { url: string; alt?: string }[] {
  return drafts.flatMap(({ url, alt }) => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return [];
    const trimmedAlt = alt.trim();
    return [{ url: trimmedUrl, ...(trimmedAlt ? { alt: trimmedAlt } : {}) }];
  });
}

export function cateringMenuSelectionSatisfied(menu: { id: string }[], selectedIds: string[]): boolean {
  return menu.length === 0 || menu.some((item) => selectedIds.includes(item.id));
}
