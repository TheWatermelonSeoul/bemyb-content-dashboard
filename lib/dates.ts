/** 날짜 문자열(YYYY-MM-DD) 계산 도우미. 브라우저·서버 공용 */

const WD = ["일", "월", "화", "수", "목", "금", "토"];

const toD = (s: string) => new Date(`${s}T00:00:00Z`);
const toS = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(s: string, n: number) {
  const d = toD(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toS(d);
}

export function diffDays(a: string, b: string) {
  return Math.round((toD(b).getTime() - toD(a).getTime()) / 86400000);
}

export function eachDay(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 0=일 … 6=토 */
export const weekday = (s: string) => toD(s).getUTCDay();
export const wdName = (s: string) => WD[weekday(s)];

/** 그 주 월요일 */
export function mondayOf(s: string) {
  const w = weekday(s);
  return addDays(s, w === 0 ? -6 : 1 - w);
}

export const monthKey = (s: string) => s.slice(0, 7);
export const monthStart = (ym: string) => `${ym}-01`;
export function monthEnd(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return toS(new Date(Date.UTC(y, m, 0)));
}
export function prevMonth(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return toS(new Date(Date.UTC(y, m - 2, 1))).slice(0, 7);
}

/** '11/25 (수)' */
export const md = (s: string) => `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
export const mdw = (s: string) => `${md(s)} (${wdName(s)})`;
/** '2026년 11월' */
export const ymLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월`;
