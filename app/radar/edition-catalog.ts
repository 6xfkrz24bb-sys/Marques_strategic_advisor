import type { RadarReport } from './report-content';

// Only these two archived editions predate the complete report schema.
// They remain accessible without inventing retroactive analysis or charts.
const legacyDates = new Set(['2026-12-21', '2026-12-22']);

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isRadarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function httpSource(value: unknown): boolean {
  if (!isText(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function requireField(condition: unknown, path: string): asserts condition {
  if (!condition) throw new Error('Radar: campo inválido ou incompleto: ' + path);
}

export function validateRadarArchive(value: unknown): asserts value is RadarReport[] {
  requireField(Array.isArray(value) && value.length > 0, 'editions');
  const dates = new Set<string>();
  for (const [index, entry] of value.entries()) {
    requireField(object(entry), 'editions[' + index + ']');
    requireField(isRadarDate(entry.date), 'editions[' + index + '].date');
    const date = entry.date;
    requireField(!dates.has(date), date + '.date (duplicada)');
    dates.add(date);
    for (const field of ['title', 'lead', 'freight'] as const) {
      requireField(isText(entry[field]), date + '.' + field);
    }
    requireField(Array.isArray(entry.data) && entry.data.length > 0, date + '.data');
    for (const [i, row] of entry.data.entries()) {
      requireField(Array.isArray(row) && row.length === 6 && row.every(isText) && httpSource(row[5]), date + '.data[' + i + ']');
    }
    requireField(Array.isArray(entry.actions) && entry.actions.length > 0, date + '.actions');
    for (const [i, row] of entry.actions.entries()) {
      requireField(Array.isArray(row) && row.length === 2 && row.every(isText), date + '.actions[' + i + ']');
    }
    if (!legacyDates.has(date) || entry.analysis !== undefined) {
      requireField(Array.isArray(entry.analysis) && entry.analysis.length > 0, date + '.analysis');
      for (const [i, section] of entry.analysis.entries()) {
        requireField(object(section) && isText(section.title) && Array.isArray(section.paragraphs) && section.paragraphs.length > 0 && section.paragraphs.every(isText), date + '.analysis[' + i + ']');
      }
    }
    if (!legacyDates.has(date) || entry.charts !== undefined) {
      requireField(Array.isArray(entry.charts) && entry.charts.length > 0, date + '.charts');
      for (const [i, chart] of entry.charts.entries()) {
        requireField(object(chart) && isText(chart.title) && isText(chart.unit) && isText(chart.source) && Array.isArray(chart.rows) && chart.rows.length >= 2 && chart.rows.length <= 7, date + '.charts[' + i + ']');
        for (const [j, row] of chart.rows.entries()) {
          requireField(object(row) && isText(row.label) && row.label.length <= 55 && typeof row.value === 'number' && Number.isFinite(row.value), date + '.charts[' + i + '].rows[' + j + ']');
        }
      }
    }
  }
}

export function createRadarCatalog(value: unknown) {
  validateRadarArchive(value);
  // ISO dates are lexically chronological; never mutate the publication file.
  const ordered = [...value].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
  const byDate = new Map(ordered.map(edition => [edition.date, edition]));
  return {
    ordered,
    latest: ordered[0],
    // Historical downloads must be exact. Never silently fall back for PDF.
    exact: (date: unknown) => isRadarDate(date) ? byDate.get(date) : undefined,
    display: (date: unknown) => isRadarDate(date) ? byDate.get(date) ?? ordered[0] : ordered[0],
  };
}
