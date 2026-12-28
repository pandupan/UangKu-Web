const ISO_DATE_REGEX = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;

function formatDateInJakarta(date: Date): string {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
    if (ISO_DATE_REGEX.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to UTC ISO string when timezone database is unavailable
  }
  return date.toISOString().slice(0, 10);
}

/**
 * Validates whether a string is a real YYYY-MM-DD calendar date.
 */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match?.groups) {
    return false;
  }
  const year = Number(match.groups.year);
  const month = Number(match.groups.month);
  const day = Number(match.groups.day);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Resolves a safe YYYY-MM-DD reference date from an optional clientDate.
 */
export function resolveReferenceDate(
  clientDate?: string | null,
  now = new Date()
): string {
  if (clientDate) {
    const trimmed = clientDate.trim();
    const candidate = trimmed.length >= 10 ? trimmed.slice(0, 10) : trimmed;
    if (isValidIsoDate(candidate)) {
      return candidate;
    }
  }
  return formatDateInJakarta(now);
}

/**
 * Shifts a valid YYYY-MM-DD date string by a signed number of days.
 */
export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = ISO_DATE_REGEX.exec(isoDate);
  if (!match?.groups) {
    return resolveReferenceDate(undefined);
  }
  const date = new Date(
    Date.UTC(
      Number(match.groups.year),
      Number(match.groups.month) - 1,
      Number(match.groups.day)
    )
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return date.toISOString().slice(0, 10);
}
