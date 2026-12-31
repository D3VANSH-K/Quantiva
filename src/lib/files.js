const cell = (value) => {
  const text = String(value ?? '');
  // A spreadsheet would run a name such as "=1+1" as a formula.
  const safe = typeof value === 'string' && /^[=+\-@\t]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export const toCsv = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n');

export function saveFile(name, content) {
  const blob =
    content instanceof Blob ? content : new Blob(['\ufeff', content], { type: 'text/csv' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
