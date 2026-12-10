export type ReportCell = string | number | null;

export interface ReportData {
  headers: readonly string[];
  arabicHeaders?: Readonly<Record<string, string>>;
  rows: readonly (readonly ReportCell[])[];
  currencyColumns: readonly boolean[];
  totalColumns?: readonly boolean[];
  // Include named rows only for fixed metric names or generated periods.
  namedValues?: readonly (readonly ReportCell[])[];
  mixedMetrics?: boolean;
  statuses?: readonly string[];
}

const knownStatuses = new Set([
  'active', 'inactive', 'published', 'suspended', 'draft', 'archived', 'approved', 'pending', 'placed',
  'confirmed', 'cancelled', 'rejected', 'completed', 'delivered', 'shipped', 'returned', 'overdue',
  'in_progress', 'awaiting_confirmation', 'failed',
  'proposed', 'declined', 'withdrawn', 'ended', 'open', 'awarded', 'closed',
  'picked_up', 'in_transit', 'assigned', 'ready', 'scheduled', 'held', 'settled',
]);

/** The analysis gets measures and status counts for every filtered row, without customer or listing text. */
export function summarizeReport(data: ReportData, headings: readonly string[]) {
  const statusCounts: Record<string, number> = {};
  for (const status of data.statuses ?? []) {
    if (knownStatuses.has(status)) statusCounts[status] = (statusCounts[status] ?? 0) + 1;
  }
  const fields = headings.map((field, column) => {
    let count = 0;
    let missing = 0;
    let total = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const row of data.rows) {
      const value = row[column];
      if (value == null || (!data.mixedMetrics && value === '')) missing++;
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      count++;
      total += value;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return {
      field, missing,
      measure: count && !data.mixedMetrics ? {
        count, min, max, unit: data.currencyColumns[column] ? 'JOD' : undefined,
        total: data.totalColumns?.[column] ? Math.round(total * 1000) / 1000 : undefined,
      } : undefined,
    };
  });

  return {
    headings,
    rowCount: data.rows.length,
    rowsWithUnavailableValues: data.rows.filter((row) => row.includes(null)).length,
    statusCounts,
    fields,
    namedValues: data.namedValues?.slice(0, 24),
  };
}
