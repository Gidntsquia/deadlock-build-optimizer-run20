export const img = (rel: string | null) => (rel ? `${import.meta.env.BASE_URL}${rel}` : '');
export const souls = (n: number) => n.toLocaleString('en-US');
export const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
