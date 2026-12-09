export interface ServicePackageDraft {
  id: string;
  name: string;
  price: number | string;
  includes: string;
}

export interface ServicePackageRecord {
  id: string;
  name: string;
  price: number;
  includes: string[];
}

export function validateServicePackageDrafts(drafts: readonly ServicePackageDraft[]): string {
  for (const draft of drafts) {
    const hasContent = !!draft.name.trim() || String(draft.price).trim() !== '' || !!draft.includes.trim();
    if (!hasContent) continue;
    if (!draft.name.trim()) return 'Enter a name for each package.';
    const price = Number(draft.price);
    if (String(draft.price).trim() === '' || !Number.isFinite(price) || price < 0) return 'Enter a valid amount for each package.';
  }
  return '';
}

export function buildServicePackages(
  drafts: readonly ServicePackageDraft[],
  makeId: () => string = () => `package-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
): ServicePackageRecord[] {
  return drafts
    .filter((draft) => !!draft.name.trim())
    .map((draft) => ({
      id: draft.id || makeId(),
      name: draft.name.trim(),
      price: Number(draft.price),
      includes: draft.includes.split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
    }));
}
