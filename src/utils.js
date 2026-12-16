export function formatTimestamp(dateString) {
  const date = new Date(dateString);
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// TZS amounts: grouped digits, no hidden decimals on whole shillings.
export function formatTZS(amount) {
  const value = Number(amount) || 0;
  return (
    'TZS ' +
    value.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })
  );
}

// Dates from a `date` column arrive as "YYYY-MM-DD"; parse them at local
// midnight so the displayed day never shifts by a timezone offset.
export function formatDate(value) {
  if (!value) return '';
  const isPlainDate =
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = isPlainDate ? new Date(value + 'T00:00:00') : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}