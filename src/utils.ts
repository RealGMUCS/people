const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: unknown): string {
  if (value == null) return '';
  return String(value).replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

const rosterDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

type DateInput = string | number | Date;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

export function formatRosterDate(timestamp: DateInput): string {
  const date = toDate(timestamp);
  return Number.isNaN(date.valueOf()) ? '' : rosterDateFormatter.format(date);
}

// "2018–2023", "until 2023", or "from 2018" for a former member's years in GMU CS.
export function gmuYears(yearStarted: string, yearLeft: string): string {
  if (yearStarted && yearLeft) return `${yearStarted}–${yearLeft}`;
  if (yearLeft) return `until ${yearLeft}`;
  return yearStarted ? `from ${yearStarted}` : '';
}
