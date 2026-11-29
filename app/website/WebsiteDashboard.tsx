"use client";

import { useMemo, useState } from "react";
import type { AceLetter, HistoryLetter, LetterType, WebsiteBundle } from "@/lib/data/website";
import { addDays, diffDays, eachDay, md, mdw, mondayOf, monthEnd, monthKey, monthStart, prevMonth, weekday, ymLabel } from "@/lib/dates";
import { fmt } from "@/lib/format";
import DailyVisitsChart, { type DailyPoint, type Marker } from "./DailyVisitsChart";
import LetterCumulativeChart, { type LetterSeries } from "./LetterCumulativeChart";

const ACE_POST_START = "2026-11-21";
type Preset = "thisWeek" | "lastWeek" | "thisMonth" | "lastMonth" | "custom";
type Period = { kind: "week" | "month" | "custom"; start: string; end: string };
const TYPES: LetterType[] = ["브랜드 큐레이션", "이달의브랜드", "인터뷰", "특집"];
const COLORS = ["#2a78d6", "#d9480f", "#0a7a3d", "#6b4fbb", "#b3256e", "#5f5e5a"];

const pct = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : ((a - b) / b) * 100);

function Delta({ v, suffix = "%" }: { v: number | null; suffix?: string }) {
  if (v === null) return <span>—</span>;
  return <span className={v >= 0 ? "up" : "down"}>{v >= 0 ? "▲" : "▼"} {Math.abs(v).toFixed(1)}{suffix}</span>;
}

function TypeTag({ t }: { t: LetterType | "기타" }) {
  return <span className={`ttag t-${TYPES.indexOf(t as LetterType)}`}>{t}</span>;
}

export default function WebsiteDashboard({ b }: { b: WebsiteBundle }) {
  const last = b.lastDate;
  const [preset, setPreset] = useState<Preset>("thisMonth");
  const [month, setMonth] = useState(monthKey(last));
  const [custom, setCustom] = useState({ from: addDays(last, -29), to: last });
  const [typeFilter, setTypeFilter] = useState<LetterType | "전체">("전체");
  const [showAll, setShowAll] = useState(false);

  const months = useMemo(() => [...new Set(b.days.map((d) => monthKey(d.date)))].reverse(), [b.days]);
  const dayMap = useMemo(() => new Map(b.days.map((d) => [d.date, d])), [b.days]);

  // 수집 공백: 방문수 0 이거나, 앞뒤 주 같은 요일 평균의 10% 미만인 날 → 같은 요일 평균으로 추정
  const { gaps, estimate } = useMemo(() => {
    const gaps = new Set<string>();
    const estimate = new Map<string, number>();
    const vis = (d: string) => dayMap.get(d)?.visits;
    for (const d of b.days) {
      const near = [vis(addDays(d.date, -7)), vis(addDays(d.date, 7)), vis(addDays(d.date, -14)), vis(addDays(d.date, 14))].filter(
        (v): v is number => typeof v === "number" && v > 0,
      );
      const ref = near.length ? near.slice(0, 2).reduce((a, c) => a + c, 0) / Math.min(2, near.length) : 0;
      if (d.visits === 0 || (ref > 50 && d.visits < ref * 0.1)) {
        gaps.add(d.date);
        if (ref) estimate.set(d.date, Math.round(ref));
      }
    }
    return { gaps, estimate };
  }, [b.days, dayMap]);

  const period: Period = useMemo(() => {
    const thisMon = mondayOf(last);
    switch (preset) {
      case "thisWeek":
        return { kind: "week", start: thisMon, end: last };
      case "lastWeek":
        return { kind: "week", start: addDays(thisMon, -7), end: addDays(thisMon, -1) };
      case "lastMonth": {
        const ym = prevMonth(monthKey(last));
        return { kind: "month", start: monthStart(ym), end: monthEnd(ym) };
      }
      case "custom": {
        const from = custom.from <= custom.to ? custom.from : custom.to;
        const to = custom.from <= custom.to ? custom.to : custom.from;
        return { kind: "custom", start: from, end: to > last ? last : to };
      }
      default: {
        const end = monthEnd(month) > last ? last : monthEnd(month);
        return { kind: "month", start: monthStart(month), end };
      }
    }
  }, [preset, month, custom, last]);

  const partial = (period.kind === "month" && period.end < monthEnd(monthKey(period.start))) || (period.kind === "week" && period.end < addDays(period.start, 6));

  // 비교 기간: 주 → 지난주 같은 요일까지, 월 → 지난달 같은 날짜까지(끝난 달이면 지난달 전체), 직접 지정 → 바로 앞 같은 길이
  const compare = useMemo(() => {
    const len = diffDays(period.start, period.end);
    if (period.kind === "week") return { start: addDays(period.start, -7), end: addDays(period.end, -7) };
    if (period.kind === "month") {
      const pm = prevMonth(monthKey(period.start));
      if (!partial) return { start: monthStart(pm), end: monthEnd(pm) };
      const e = addDays(monthStart(pm), len);
      return { start: monthStart(pm), end: e > monthEnd(pm) ? monthEnd(pm) : e };
    }
    return { start: addDays(period.start, -len - 1), end: addDays(period.start, -1) };
  }, [period, partial]);

  const days = eachDay(period.start, period.end);
  const cdays = eachDay(compare.start, compare.end);
  const sum = (ds: string[], k: "visits" | "pageviews" | "newVisits" | "pc" | "mobile") => ds.reduce((a, d) => a + (gaps.has(d) ? 0 : dayMap.get(d)?.[k] ?? 0), 0);
  const has = (ds: string[]) => ds.some((d) => dayMap.has(d) && !gaps.has(d));
  const gapIn = days.filter((d) => gaps.has(d));

  const v = sum(days, "visits"), pv = sum(days, "pageviews"), nv = sum(days, "newVisits");
  const cv = has(cdays) ? sum(cdays, "visits") : null, cpv = has(cdays) ? sum(cdays, "pageviews") : null, cnv = has(cdays) ? sum(cdays, "newVisits") : null;

  // 순방문수: 월 = MAU, 주 = WAU, 직접 지정 = 일평균 방문수
  let unique: { label: string; value: number | null; prev: number | null; note: string };
  if (period.kind === "month") {
    const ym = monthKey(period.start);
    const pm = prevMonth(ym);
    unique = {
      label: "MAU (월간 순방문수)",
      value: b.uv.month[ym] ?? null,
      prev: b.uv.month[pm] ?? null,
      note: partial ? `지난달 전체 ${fmt(b.uv.month[pm] ?? null)} 대비 · 이번 달은 ${md(period.end)}까지` : `${ymLabel(pm)} 대비`,
    };
  } else if (period.kind === "week") {
    const pw = addDays(period.start, -7);
    unique = {
      label: "WAU (주간 순방문수)",
      value: b.uv.week[period.start] ?? null,
      prev: b.uv.week[pw] ?? null,
      note: partial ? `지난주 전체 ${fmt(b.uv.week[pw] ?? null)} 대비 · 이번 주는 ${mdw(period.end)}까지` : "지난주 대비",
    };
  } else {
    const n = days.filter((d) => dayMap.has(d) && !gaps.has(d)).length;
    const cn = cdays.filter((d) => dayMap.has(d) && !gaps.has(d)).length;
    unique = {
      label: "일평균 방문수",
      value: n ? Math.round(v / n) : null,
      prev: cv !== null && cn ? Math.round(cv / cn) : null,
      note: "직접 지정 기간은 순방문수를 중복 없이 셀 수 없어 일평균으로 표시",
    };
  }
  const compareLabel = period.kind === "custom" ? `${md(compare.start)}~${md(compare.end)}` : period.kind === "week" ? "지난주" : partial ? "지난달 같은 날짜까지" : "지난달";
  const kpis = [
    { label: unique.label, value: fmt(unique.value), d: pct(unique.value, unique.prev), note: unique.note },
    { label: period.kind === "month" ? "월간 방문수" : period.kind === "week" ? "주간 방문수" : "기간 방문수", value: fmt(v), d: pct(v, cv), note: `${compareLabel} ${fmt(cv)}` },
    { label: "페이지뷰", value: fmt(pv), d: pct(pv, cpv), note: `${compareLabel} ${fmt(cpv)}` },
    { label: "방문당 페이지뷰", value: v ? (pv / v).toFixed(2) : "—", d: cv && cpv ? pct(pv / v, cpv / cv) : null, note: `${compareLabel} ${cv && cpv ? (cpv / cv).toFixed(2) : "—"}` },
    {
      label: "신규 방문 비율",
      value: v ? `${((nv / v) * 100).toFixed(1)}%` : "—",
      d: cv && cnv !== null ? (nv / v) * 100 - (cnv / cv) * 100 : null,
      note: `${compareLabel} ${cv && cnv !== null ? ((cnv / cv) * 100).toFixed(1) + "%" : "—"}`,
      pp: true,
    },
  ];

  // 레터 (에이스카운터 기준 + 이전 기록)
  const cum = (l: AceLetter, n: number) => {
    const until = addDays(l.publishDate, n);
    if (until > last) return null;
    return Object.entries(l.daily).reduce((a, [d, x]) => (d <= until ? a + x : a), 0);
  };
  const aceTotal = (l: AceLetter) => Object.values(l.daily).reduce((a, x) => a + x, 0);
  const aceD1s = b.aceLetters.map((l) => ({ l, d1: cum(l, 1) })).filter((x) => x.d1 !== null);
  const latestHist = b.history[0]?.publishDate;
  const histWindow = b.history.filter((h) => latestHist && h.publishDate >= addDays(latestHist, -92));
  const avg = (xs: (number | null)[]) => {
    const ok = xs.filter((x): x is number => typeof x === "number");
    return ok.length ? Math.round(ok.reduce((a, c) => a + c, 0) / ok.length) : null;
  };
  const histAvg = { d1: avg(histWindow.map((h) => h.d1)), d7: avg(histWindow.map((h) => h.d7)), d14: avg(histWindow.map((h) => h.d14)), n: histWindow.length };

  const inPeriod = (d: string) => d >= period.start && d <= period.end;
  const byType = <T extends { type: LetterType }>(xs: T[]) => (typeFilter === "전체" ? xs : xs.filter((x) => x.type === typeFilter));
  let aceRows = byType(b.aceLetters);
  let histRows = byType(b.history);
  if (!showAll) {
    const a = aceRows.filter((l) => inPeriod(l.publishDate));
    const h = histRows.filter((l) => inPeriod(l.publishDate));
    if (a.length + h.length) {
      aceRows = a;
      histRows = h;
    } else {
      aceRows = aceRows.slice(0, 4);
      histRows = histRows.slice(0, Math.max(0, 4 - aceRows.length));
    }
  }
  const allLetterCount = byType(b.aceLetters).length + byType(b.history).length;

  const pending = (pub: string, n: number) => <span className="muted">{md(addDays(pub, n))} 예정</span>;
  const DateCell = ({ d, est, sent }: { d: string; est?: boolean; sent?: string }) => (
    <>
      <span title={sent ? `카카오톡 발송 ${sent}` : "카카오톡 발송 기록 없음 (자동 추정)"}>{mdw(d)}</span>
      {weekday(d) !== 3 ? <span className="wd-flag" title="수요일이 아닌 날 발행">*</span> : null}
      {est ? <span className="est" title="카카오톡 발송 기록을 찾지 못해 추정한 발행일 (data/letters/overrides.json 에서 수정)">추정</span> : null}
    </>
  );

  // 누적 그래프: 표에 보이는 레터 중 최근 6건
  const chartLetters: LetterSeries[] = [
    ...aceRows.map((l) => ({ kind: "ace" as const, l, pub: l.publishDate })),
    ...histRows.map((h) => ({ kind: "hist" as const, h, pub: h.publishDate })),
  ]
    .sort((a, b2) => b2.pub.localeCompare(a.pub))
    .slice(0, 6)
    .map((x, k) => {
      if (x.kind === "ace") {
        const pts: { d: number; v: number }[] = [];
        for (let n = 1; n <= 27; n++) {
          const c = cum(x.l, n);
          if (c === null) break;
          pts.push({ d: n, v: c });
        }
        return { label: x.l.label, color: COLORS[k], publishDate: x.pub, dashed: false, nonWed: weekday(x.pub) !== 3, points: pts };
      }
      const h = x.h as HistoryLetter;
      // 이전 기록은 성과 시트에 기록한 D+1·D+7·D+14만 그린다 (아임웹 자동 저장값은 기록 시각이 달라 섞지 않음)
      const m = new Map<number, number>();
      if (h.d1 !== null) m.set(1, h.d1);
      if (h.d7 !== null) m.set(7, h.d7);
      if (h.d14 !== null) m.set(14, h.d14);
      const pts = [...m.entries()].sort((a, c) => a[0] - c[0]).map(([d, val]) => ({ d, v: val }));
      return { label: h.label, color: COLORS[k], publishDate: h.publishDate, dashed: true, nonWed: weekday(h.publishDate) !== 3, points: pts };
    })
    .filter((s) => s.points.length);

  // 일별 방문수 + 레터 발행 표시
  const current: DailyPoint[] = days.map((d) => ({ date: d, value: gaps.has(d) || !dayMap.has(d) ? null : dayMap.get(d)!.visits, estimate: gaps.has(d) ? estimate.get(d) ?? null : null }));
  const previous: DailyPoint[] = cdays.map((d) => ({ date: d, value: gaps.has(d) || !dayMap.has(d) ? null : dayMap.get(d)!.visits }));
  const markers: Marker[] = [
    ...b.aceLetters.map((l) => ({ date: l.publishDate, label: l.label, nonWed: weekday(l.publishDate) !== 3 })),
    ...b.history.map((h) => ({ date: h.publishDate, label: h.label, nonWed: weekday(h.publishDate) !== 3 })),
  ];

  // 많이 본 콘텐츠 (게시물 구분 집계 시작 이후만)
  const postFrom = period.start < ACE_POST_START ? ACE_POST_START : period.start;
  const postDays = postFrom <= period.end ? eachDay(postFrom, period.end) : [];
  const postSum = new Map<string, number>();
  for (const d of postDays) for (const [idx, x] of b.detail[d]?.posts ?? []) postSum.set(idx, (postSum.get(idx) ?? 0) + x);
  const topPosts = [...postSum.entries()].sort((a, c) => c[1] - a[1]).slice(0, 10);

  // 유입 (수집 공백일 제외)
  const srcSum = new Map<string, number>();
  const domSum = new Map<string, number>();
  for (const d of days) {
    if (gaps.has(d)) continue;
    for (const [k, x] of b.detail[d]?.sources ?? []) srcSum.set(k, (srcSum.get(k) ?? 0) + x);
    for (const [k, x] of b.detail[d]?.domains ?? []) domSum.set(k, (domSum.get(k) ?? 0) + x);
  }
  const srcTop = [...srcSum.entries()].sort((a, c) => c[1] - a[1]).slice(0, 6);
  const domTop = [...domSum.entries()].filter(([k]) => !/직접유입|내부유입/.test(k)).sort((a, c) => c[1] - a[1]).slice(0, 8);
  const pcV = sum(days, "pc"), moV = sum(days, "mobile");

  const Bars = ({ items }: { items: [string, number][] }) => {
    const max = Math.max(...items.map((i) => i[1]), 1);
    return (
      <div className="bars">
        {items.map(([k, x]) => (
          <div className="bar-row" key={k} title={`${k}: ${fmt(x)}`}>
            <span className="bar-label">{k === "kakao.com" ? "kakao.com (카톡 레터 등)" : k}</span>
            <div className="bar-track"><div className="bar-fill" style={{ width: `${(x / max) * 100}%` }} /></div>
            <span className="bar-value">{fmt(x)}</span>
          </div>
        ))}
      </div>
    );
  };

  const periodText = `${period.start.replace(/-/g, ".")} ~ ${period.end.replace(/-/g, ".")}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>홈페이지</h1>
          <p>에이스카운터 기준 (PC dub.imweb.me + 모바일 bemyb.kr) · {periodText} · 비교: {compareLabel}{period.kind === "custom" || partial ? ` (${md(compare.start)}~${md(compare.end)})` : ""}</p>
        </div>
        <div className="period-bar">
          <div className="tabs" role="tablist" aria-label="기간 선택">
            {([
              ["thisWeek", "이번 주"],
              ["lastWeek", "지난주"],
              ["thisMonth", "이번 달"],
              ["lastMonth", "지난달"],
              ["custom", "직접 지정"],
            ] as [Preset, string][]).map(([k, t]) => (
              <a
                key={k}
                href="#"
                className={preset === k && !(k === "thisMonth" && month !== monthKey(last)) ? "active" : ""}
                onClick={(e) => {
                  e.preventDefault();
                  setPreset(k);
                  if (k === "thisMonth") setMonth(monthKey(last));
                }}
              >
                {t}
              </a>
            ))}
          </div>
          <label className="field">
            월 선택
            <select
              value={preset === "thisMonth" ? month : ""}
              onChange={(e) => {
                setMonth(e.target.value);
                setPreset("thisMonth");
              }}
            >
              <option value="" disabled>—</option>
              {months.map((m) => <option key={m} value={m}>{ymLabel(m)}</option>)}
            </select>
          </label>
          {preset === "custom" && (
            <span className="field">
              <input type="date" aria-label="시작일" min={b.firstDate} max={last} value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
              ~
              <input type="date" aria-label="종료일" min={b.firstDate} max={last} value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </span>
          )}
        </div>
      </div>

      <div className="banner live">
        <strong>실제 데이터</strong> — 에이스카운터 · 마지막 수집 {b.collectedAt ? new Date(b.collectedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "기록 없음"} · 수집된 마지막 날짜 {mdw(last)}
      </div>
      {gapIn.length ? (
        <div className="banner">
          <strong>확인 필요</strong> — 에이스카운터 수집 공백 {gapIn.map(md).join(", ")} ({gapIn.length}일). 그래프에는 앞뒤 주 같은 요일 평균을 추정치(점선)로 표시하고, 지표 합계에는 넣지 않았습니다.
          {period.kind !== "custom" ? ` ${unique.label.split(" ")[0]}에는 공백일 방문자가 빠져 있습니다.` : ""}
        </div>
      ) : null}

      <div className="kpi-row">
        {kpis.map((k) => (
          <div className="card" key={k.label}>
            <div className="kpi-label">{k.label}</div>
            <div className="kpi-value">{k.value}</div>
            <div className="kpi-delta">
              {"pp" in k && k.pp ? (k.d === null ? "—" : <span className={k.d >= 0 ? "up" : "down"}>{k.d >= 0 ? "+" : "−"}{Math.abs(k.d).toFixed(1)}%p</span>) : <Delta v={k.d} />} {k.note}
            </div>
          </div>
        ))}
      </div>

      <section className="card letter-card" style={{ marginTop: 16 }}>
        <div className="sec-head">
          <div>
            <h2>마이비레터 성과</h2>
            <p className="sub">익일·1주일·2주일 뒤 기록 · 발행일부터 N일째 되는 날까지의 페이지뷰 합계(D+1 = 발행일 + 다음 날)</p>
          </div>
          <div className="chips">
            {(["전체", ...TYPES] as const).map((t) => (
              <button key={t} type="button" className={typeFilter === t ? "on" : ""} onClick={() => setTypeFilter(t)}>{t}</button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table className="letters">
            <thead>
              <tr><th>발행일</th><th>구분</th><th>레터</th><th>익일</th><th>1주일 뒤</th><th>2주일 뒤</th><th>현재 누적</th><th>익일 평균 대비</th></tr>
            </thead>
            <tbody>
              {aceRows.length ? (
                <tr className="grp"><td colSpan={8}>에이스카운터 기준 · 게시물별 집계 {md(ACE_POST_START)}부터</td></tr>
              ) : null}
              {aceRows.map((l) => {
                const d1 = cum(l, 1), d7 = cum(l, 7), d14 = cum(l, 14);
                const others = aceD1s.filter((x) => x.l.idx !== l.idx).map((x) => x.d1);
                const base = others.length >= 3 ? avg(others) : null;
                return (
                  <tr key={l.idx}>
                    <td><DateCell d={l.publishDate} est={l.dateStatus === "auto"} sent={l.kakaoSentAt} /></td>
                    <td><TypeTag t={l.type} /></td>
                    <td className="title" title={l.title}>{l.title.replace(/^(Brand Curation|Brand of the Month|Interview)\s*/i, "")}</td>
                    <td>{d1 === null ? pending(l.publishDate, 1) : fmt(d1)}{l.imwebD1 !== null ? <div className="ref">아임웹 {fmt(l.imwebD1)}</div> : null}</td>
                    <td>{d7 === null ? pending(l.publishDate, 7) : fmt(d7)}</td>
                    <td>{d14 === null ? pending(l.publishDate, 14) : fmt(d14)}</td>
                    <td className="strong">{fmt(aceTotal(l))}</td>
                    <td>{base === null || d1 === null ? <span className="muted">기준 쌓는 중</span> : <Delta v={pct(d1, base)} />}</td>
                  </tr>
                );
              })}
              {histRows.length ? (
                <tr className="grp"><td colSpan={8}>이전 기록 · 아임웹 조회수 (성과 시트) · 에이스카운터 값과 직접 비교하지 않음</td></tr>
              ) : null}
              {histRows.map((h) => (
                <tr key={h.title + h.publishDate}>
                  <td><DateCell d={h.publishDate} est={h.dateStatus === "estimated"} sent={h.kakaoSentAt} /></td>
                  <td><TypeTag t={h.type} /></td>
                  <td className="title" title={h.title}>{h.title}</td>
                  <td>{fmt(h.d1)}</td>
                  <td>{fmt(h.d7)}</td>
                  <td>{fmt(h.d14)}</td>
                  <td className="strong">{fmt(h.imwebNow)}</td>
                  <td><Delta v={pct(h.d1, histAvg.d1)} /></td>
                </tr>
              ))}
              {histRows.length && histAvg.n ? (
                <tr className="avg"><td colSpan={3}>아임웹 기준 평균 (최근 3개월, {histAvg.n}건)</td><td>{fmt(histAvg.d1)}</td><td>{fmt(histAvg.d7)}</td><td>{fmt(histAvg.d14)}</td><td /><td /></tr>
              ) : null}
              {!aceRows.length && !histRows.length ? (
                <tr><td colSpan={8} className="empty">이 구분의 레터가 없습니다.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="sub" style={{ marginTop: 10 }}>
          {showAll ? "전체 레터를 보고 있습니다. " : "선택한 기간에 발행된 레터 (없으면 최근 4건). "}
          <a href="#" onClick={(e) => { e.preventDefault(); setShowAll(!showAll); }}>{showAll ? "기간 레터만 보기" : `전체 레터 보기 (${allLetterCount}건)`}</a>
          {" "}· 발행일 = 카카오톡 발송일(마우스를 올리면 발송 시각) · * 수요일이 아닌 날 발행 · 1~6월은 시트에 있는 값(익일)만 표시
        </p>
        {chartLetters.length ? (
          <div className="sub-block">
            <h3>발행 후 누적 조회수 추이</h3>
            <p className="sub">가로축 = 발행 후 일수(D+1~D+27). 점에 마우스를 올리면 날짜·요일이 보입니다. 실선 = 에이스카운터(매일), 점선 = 이전 기록(성과 시트의 D+1·D+7·D+14만) · 빈 원 = 수요일이 아닌 날 발행</p>
            <LetterCumulativeChart series={chartLetters} />
          </div>
        ) : null}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>일별 방문수</h2>
        <p className="sub">{periodText} · 회색 점선 = 비교 기간({md(compare.start)}~{md(compare.end)}) · 눈금 = 월요일 · 주황 점선 = 레터 발행일 · 노란 구간 = 수집 공백(추정치 점선)</p>
        <DailyVisitsChart current={current} previous={previous} markers={markers} />
      </section>

      <div className="grid two" style={{ marginTop: 16 }}>
        <section className="card">
          <h2>많이 본 콘텐츠</h2>
          <p className="sub">
            {postDays.length ? `${postFrom.replace(/-/g, ".")} ~ ${period.end.replace(/-/g, ".")} · ` : ""}게시물 페이지뷰(에이스카운터) · 발행 후 누적: 에이스카운터 {md(b.lastDate)}까지, 아임웹 {b.imwebAsOf ? md(b.imwebAsOf) : "최신"} 수집 기준 · 에이스카운터 게시물 집계는 {md(ACE_POST_START)}부터
          </p>
          {topPosts.length ? (
            <div className="table-wrap">
              <table className="posts">
                <thead>
                  <tr>
                    <th>구분</th>
                    <th>콘텐츠</th>
                    <th title="선택한 기간의 에이스카운터 페이지뷰">이 기간<br />페이지뷰</th>
                    <th title={`게시 후 ${md(b.lastDate)}까지 에이스카운터 페이지뷰 합계. ${md(ACE_POST_START)} 이전 게시물은 ${md(ACE_POST_START)}부터만 집계됨`}>발행 후 누적<br />에이스카운터</th>
                    <th title={`게시 후 ${b.imwebAsOf ? md(b.imwebAsOf) : "최신"} 수집 시점까지 아임웹 조회수`}>발행 후 누적<br />아임웹</th>
                  </tr>
                </thead>
                <tbody>
                  {topPosts.map(([idx, x]) => {
                    const p = b.posts[idx];
                    return (
                      <tr key={idx}>
                        <td>{p?.type && p.type !== "기타" ? <TypeTag t={p.type} /> : <span className="muted">기타</span>}</td>
                        <td className="title" title={p?.title}>{(p?.title ?? `게시물 ${idx}`).replace(/^(Brand Curation|Brand of the Month|Interview)\s*/i, "")}</td>
                        <td className="strong">{fmt(x)}</td>
                        <td title={p?.aceComplete ? undefined : `${md(ACE_POST_START)} 이전 게시물 — ${md(ACE_POST_START)}부터 집계한 값`}>
                          {p ? (p.aceComplete ? fmt(p.aceTotal) : <span className="muted">{fmt(p.aceTotal)}<span className="partial">{md(ACE_POST_START)}~</span></span>) : "–"}
                        </td>
                        <td className="muted">{fmt(p?.imwebNow ?? null)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">이 기간에는 게시물별 집계가 없습니다 ({md(ACE_POST_START)} 이전).</p>
          )}
        </section>
        <section className="card">
          <h2>유입</h2>
          <p className="sub">{periodText} · 방문수 기준 · 수집 공백일 제외</p>
          {srcTop.length ? <Bars items={srcTop} /> : <p className="empty">유입 데이터 없음</p>}
          <hr />
          <p className="sub">유입 도메인 (직접·내부 유입 제외)</p>
          {domTop.length ? <Bars items={domTop} /> : <p className="empty">유입 도메인 데이터 없음</p>}
          <hr />
          <div className="split">
            <span>PC {fmt(pcV)} ({pcV + moV ? Math.round((pcV / (pcV + moV)) * 100) : 0}%)</span>
            <span>모바일 {fmt(moV)} ({pcV + moV ? 100 - Math.round((pcV / (pcV + moV)) * 100) : 0}%)</span>
          </div>
          <div className="split-bar"><i style={{ width: `${pcV + moV ? (pcV / (pcV + moV)) * 100 : 50}%` }} /></div>
        </section>
      </div>
    </>
  );
}
