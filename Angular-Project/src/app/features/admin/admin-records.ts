export class AdminRecords<T extends { id: string }> {
  rows: T[] = [];
  loading = true;
  saving = false;
  error = '';

  async load(fetch: () => Promise<T[]>): Promise<void> {
    if (this.saving) return;
    this.loading = true;
    this.error = '';
    try {
      this.rows = await fetch();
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
      this.rows = [...this.rows.filter((item) => item.id !== row.id), row];
      return true;
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Could not save the change. Try again.';
      return false;
    } finally {
      this.saving = false;
    }
  }
}
