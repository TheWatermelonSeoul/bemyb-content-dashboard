"use client";

import { useState } from "react";
import { addDays, mdw } from "@/lib/dates";

export type LetterSeries = {
  label: string;
  color: string;
  publishDate: string;
  /** 이전 기록(아임웹 기준)이면 점선 */
  dashed: boolean;
  /** 수요일이 아닌 날 발행이면 빈 원 */
  nonWed: boolean;
  points: { d: number; v: number }[];
};

const W = 900;
const H = 270;
const PAD = { top: 26, right: 24, bottom: 30, left: 52 };
const MAX_D = 27;

/** 발행 후 일수(D+1~D+27) 기준 누적 조회수. 점에 마우스를 올리면 실제 날짜·요일을 보여준다 */
export default function LetterCumulativeChart({ series }: { series: LetterSeries[] }) {
  const [hover, setHover] = useState<{ s: number; p: number } | null>(null);
  const all = series.flatMap((s) => s.points.map((p) => p.v));
  const max = Math.max(...all, 100) * 1.12;
  const x = (d: number) => PAD.left + ((d - 1) / (MAX_D - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const step = max > 3000 ? 1000 : max > 1200 ? 400 : 200;
  const grid: number[] = [];
  for (let v = 0; v <= max; v += step) grid.push(v);

  const hs = hover ? series[hover.s] : null;
  const hp = hs && hover ? hs.points[hover.p] : null;

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="발행 후 일수별 누적 조회수">
        {grid.map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={PAD.left - 8} y={y(v) + 4} fontSize={11} textAnchor="end" fill="var(--text-muted)">{v.toLocaleString("ko-KR")}</text>
          </g>
        ))}
        {Array.from({ length: MAX_D }, (_, k) => k + 1).map((d) => (
          <line key={`t${d}`} x1={x(d)} x2={x(d)} y1={H - PAD.bottom} y2={H - PAD.bottom + 3} stroke="var(--series-prev)" />
        ))}
        {[1, 7, 14, 21, 27].map((d) => (
          <g key={`l${d}`}>
            <line x1={x(d)} x2={x(d)} y1={PAD.top} y2={H - PAD.bottom} stroke="#eeede9" />
            <text x={x(d)} y={H - 8} fontSize={11} textAnchor="middle" fill="var(--text-secondary)">D+{d}</text>
          </g>
        ))}
        {series.map((s, si) => (
          <g key={s.label}>
            <path
              d={s.points.map((p, k) => `${k ? "L" : "M"}${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join("")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeDasharray={s.dashed ? "6 4" : undefined}
            />
            {s.points.map((p, pi) => (
              <circle
                key={p.d}
                cx={x(p.d)}
                cy={y(p.v)}
                r={hover?.s === si && hover.p === pi ? 5 : 3.5}
                fill={s.nonWed ? "var(--surface-1)" : s.color}
                stroke={s.color}
                strokeWidth={1.5}
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHover({ s: si, p: pi })}
                onMouseLeave={() => setHover(null)}
              />
            ))}
          </g>
        ))}
        {series.map((s) => {
          const last = s.points[s.points.length - 1];
          if (!last) return null;
          return (
            <text key={`n${s.label}`} x={x(last.d)} y={y(last.v) - 10} fontSize={11} fontWeight={600} fill={s.color} textAnchor="middle" paintOrder="stroke" stroke="var(--surface-1)" strokeWidth={3} style={{ pointerEvents: "none" }}>
              {s.label}
            </text>
          );
        })}
      </svg>
      {hs && hp && (
        <div className="tooltip" style={{ left: `${(x(hp.d) / W) * 100}%`, top: `${(y(hp.v) / H) * 100}%` }}>
          {hs.label} · D+{hp.d} · {mdw(addDays(hs.publishDate, hp.d))}
          <br />
          누적 {hp.v.toLocaleString("ko-KR")}
          {hs.dashed ? " (아임웹 기준)" : ""}
        </div>
      )}
    </div>
  );
}
