"use client";

import { useState } from "react";
import { md, mdw, monthStart, weekday } from "@/lib/dates";

export type DailyPoint = { date: string; value: number | null; estimate?: number | null };
export type Marker = { date: string; label: string; nonWed: boolean };

const W = 1040;
const H = 270;
const PAD = { top: 44, right: 16, bottom: 30, left: 48 };

/**
 * 일별 방문수: 이번 기간(실선) · 비교 기간(회색 점선) · 수집 공백 추정치(점선 + 빈 원)
 * 눈금은 월요일(기간이 길면 매월 1일), 레터 발행일은 주황 점선과 이름으로 표시
 */
export default function DailyVisitsChart({ current, previous, markers }: { current: DailyPoint[]; previous: DailyPoint[]; markers: Marker[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = current.length;
  const vals = [...current.map((p) => p.value ?? p.estimate ?? 0), ...previous.map((p) => p.value ?? 0)];
  const max = Math.max(...vals, 10) * 1.12;
  const x = (i: number) => PAD.left + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD.left - PAD.right));
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const step = max / 1.12 > 1500 ? 500 : max / 1.12 > 600 ? 200 : 100;
  const grid: number[] = [];
  for (let v = 0; v <= max; v += step) grid.push(v);

  // 끊긴 구간을 나눠 그린다
  const segs = (pts: (number | null)[]) => {
    const out: string[] = [];
    let cur = "";
    pts.forEach((v, i) => {
      if (v === null) {
        if (cur) out.push(cur);
        cur = "";
        return;
      }
      cur += `${cur ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    if (cur) out.push(cur);
    return out;
  };
  const curLine = segs(current.map((p) => p.value));
  const prevLine = segs(previous.slice(0, n).map((p) => p.value));
  // 추정 구간: 공백 앞뒤 실제 점까지 이어서 점선으로
  const estPts = current.map((p, i) => {
    if (p.estimate != null) return p.estimate;
    const near = current[i - 1]?.estimate != null || current[i + 1]?.estimate != null;
    return near && p.value !== null ? p.value : null;
  });
  const estLine = segs(estPts);

  const long = n > 62;
  const ticks = current.map((p, i) => ({ i, d: p.date })).filter(({ d }) => (long ? d === monthStart(d.slice(0, 7)) : weekday(d) === 1));
  const idxOf = new Map(current.map((p, i) => [p.date, i]));
  const placed = markers
    .filter((m) => idxOf.has(m.date))
    .map((m, k, arr) => {
      const i = idxOf.get(m.date)!;
      const close = arr.slice(0, k).some((o) => Math.abs((idxOf.get(o.date) ?? -99) - i) < (long ? 6 : 3));
      return { ...m, i, row: close ? 1 : 0 };
    });

  function onMove(e: React.MouseEvent<SVGRectElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const rel = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((rel - PAD.left) / (W - PAD.left - PAD.right)) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  const h = hover !== null ? current[hover] : null;
  const hv = h ? h.value ?? h.estimate ?? 0 : 0;
  const hPrev = hover !== null ? previous[hover] : undefined;
  const hLetters = h ? markers.filter((m) => m.date === h.date) : [];

  return (
    <div className="chart">
      <div className="legend">
        <span><i style={{ background: "var(--series-1)" }} />이번 기간</span>
        <span><i style={{ background: "var(--series-prev)" }} />비교 기간</span>
        <span><i style={{ background: "var(--letter)" }} />레터 발행일</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="일별 방문수 추이">
        {grid.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={PAD.left - 8} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--text-muted)">{v.toLocaleString("ko-KR")}</text>
          </g>
        ))}
        {current.map((p, i) =>
          p.estimate != null ? (
            <rect key={`g${p.date}`} x={x(i) - (W - PAD.left - PAD.right) / Math.max(n - 1, 1) / 2} y={PAD.top} width={(W - PAD.left - PAD.right) / Math.max(n - 1, 1)} height={H - PAD.top - PAD.bottom} fill="var(--sample-bg)" />
          ) : null,
        )}
        {placed.map((m) => (
          <g key={`m${m.date}${m.label}`}>
            <line x1={x(m.i)} x2={x(m.i)} y1={PAD.top - 6 - m.row * 14} y2={H - PAD.bottom} stroke="var(--letter)" strokeDasharray="3 3" />
            <text x={x(m.i)} y={PAD.top - 12 - m.row * 14} fontSize={11} fontWeight={600} fill="var(--letter-text)" textAnchor="middle">
              {m.label}
            </text>
          </g>
        ))}
        {prevLine.map((d, k) => <path key={`p${k}`} d={d} fill="none" stroke="var(--series-prev)" strokeWidth={2} strokeDasharray="5 4" />)}
        {estLine.map((d, k) => <path key={`e${k}`} d={d} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeDasharray="2 4" />)}
        {curLine.map((d, k) => <path key={`c${k}`} d={d} fill="none" stroke="var(--series-1)" strokeWidth={2.5} strokeLinejoin="round" />)}
        {current.map((p, i) => (p.estimate != null ? <circle key={`ec${p.date}`} cx={x(i)} cy={y(p.estimate)} r={3} fill="var(--surface-1)" stroke="var(--series-1)" strokeWidth={1.5} /> : null))}
        {ticks.map(({ i, d }) => (
          <g key={`t${d}`}>
            <line x1={x(i)} x2={x(i)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} stroke="var(--text-muted)" />
            <text x={x(i)} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--text-secondary)">{long ? `${Number(d.slice(5, 7))}월` : mdw(d)}</text>
          </g>
        ))}
        {h && (
          <g>
            <line x1={x(hover!)} x2={x(hover!)} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--text-muted)" />
            <circle cx={x(hover!)} cy={y(hv)} r={4.5} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        )}
        <rect x={PAD.left} y={PAD.top} width={W - PAD.left - PAD.right} height={H - PAD.top - PAD.bottom} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div className="tooltip" style={{ left: `${(x(hover!) / W) * 100}%`, top: `${(y(hv) / H) * 100}%` }}>
          {mdw(h.date)} · 방문수 {h.value !== null ? h.value.toLocaleString("ko-KR") : `${(h.estimate ?? 0).toLocaleString("ko-KR")} (추정)`}
          {hPrev && <><br />비교 {md(hPrev.date)} {hPrev.value !== null ? hPrev.value.toLocaleString("ko-KR") : "—"}</>}
          {hLetters.map((l) => <span key={l.label}><br />레터 발행: {l.label}</span>)}
        </div>
      )}
    </div>
  );
}
