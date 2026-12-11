interface RequestDates {
  createdAt?: string;
  statusHistory?: readonly { at: string }[];
}

function requestTime(request: RequestDates): number {
  const createdAt = Date.parse(request.createdAt ?? '');
  if (Number.isFinite(createdAt)) return createdAt;
  const firstUpdate = Date.parse(request.statusHistory?.[0]?.at ?? '');
  return Number.isFinite(firstUpdate) ? firstUpdate : Number.NEGATIVE_INFINITY;
}

export function newestRequests<T extends RequestDates>(requests: readonly T[]): T[] {
  return [...requests].sort((a, b) => requestTime(b) - requestTime(a));
}
