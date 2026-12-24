export type RadarChart = {
  title: string;
  unit: string;
  source: string;
  rows: { label: string; value: number }[];
};

export type RadarReport = {
  date: string;
  title: string;
  lead: string;
  data: string[][];
  actions: string[][];
  freight: string;
  analysis?: { title: string; paragraphs: string[] }[];
  charts?: RadarChart[];
};

export function chartScale(chart: RadarChart) {
  const values = chart.rows.map(({ value }) => value);
  const minimum = Math.min(0, ...values);
  const maximum = Math.max(0, ...values);
  const range = maximum - minimum || 1;
  return {
    zero: -minimum / range,
    position: (value: number) => (Math.min(value, 0) - minimum) / range,
    width: (value: number) => Math.abs(value) / range
  };
}

export function chartValue(value: number, unit: string) {
  const number = value.toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  return unit === '%' ? `${number}%` : `${number} ${unit}`;
}
