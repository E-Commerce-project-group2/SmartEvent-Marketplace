export function readOptionalEventId(eventId: string | null | undefined): string | null {
  const normalized = eventId?.trim();
  return normalized || null;
}

export function optionalEventQueryParams(eventId: string | null | undefined): { eventId: string } | null {
  const normalized = readOptionalEventId(eventId);
  return normalized ? { eventId: normalized } : null;
}
