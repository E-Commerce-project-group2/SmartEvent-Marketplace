/** Gallery moderation: an administrator hides or restores one company image. The owner's own list (`gallery`) is never changed. */
interface WithGallery { gallery: string[]; hiddenGallery?: string[] }

/** What the public sees: the owner's gallery without the hidden images. */
export const visibleGallery = (c: WithGallery): string[] => {
  const hidden = new Set(c.hiddenGallery ?? []);
  return c.gallery.filter((url) => !hidden.has(url));
};

/** The new hidden list after hiding or restoring `url`. Only images that really are in the gallery can be hidden; stale entries are dropped. */
export function toggleHidden(c: WithGallery, url: string): string[] {
  const inGallery = new Set(c.gallery);
  const current = (c.hiddenGallery ?? []).filter((u) => inGallery.has(u));
  if (!inGallery.has(url)) return current;
  return current.includes(url) ? current.filter((u) => u !== url) : [...current, url];
}
