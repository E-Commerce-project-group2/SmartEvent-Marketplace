export function compareNewest(a: unknown, b: unknown): number {
  return recordTime(b) - recordTime(a);
}

function recordTime(value: unknown): number {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : Number.MIN_SAFE_INTEGER;
}

export class AdminRecords<T extends { id: string; createdAt?: string }> {
  rows: T[] = [];
  loading = true;
  saving = false;
  error = '';

  async load(fetch: () => Promise<T[]>): Promise<void> {
    if (this.saving) return;
    this.loading = true;
    this.error = '';
    try {
      this.rows = [...await fetch()].sort((a, b) => compareNewest(a.createdAt, b.createdAt));
    } catch {
      this.error = 'Could not load the records. Try again.';
    } finally {
      this.loading = false;
    }
  }

  async save(write: () => Promise<T>): Promise<boolean> {
    if (this.saving || this.loading) return false;
    this.saving = true;
    this.error = '';
    try {
      const row = await write();
      const exists = this.rows.some((item) => item.id === row.id);
      this.rows = (exists ? this.rows.map((item) => item.id === row.id ? row : item) : [...this.rows, row])
        .sort((a, b) => compareNewest(a.createdAt, b.createdAt));
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save the change. Try again.';
      return false;
    } finally {
      this.saving = false;
    }
  }
}
