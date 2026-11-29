import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * 홈페이지 탭 전용 데이터 묶음.
 * 정적 사이트라 기간 계산은 브라우저에서 한다. 여기서는 필요한 원자료만 작게 모아 넘긴다.
 *  - 에이스카운터 일별 방문·페이지뷰 (PC·모바일 합산)
 *  - 에이스카운터 순방문수 (월간기준 = MAU, 주간기준 = WAU)
 *  - 날짜별 유입출처·유입도메인·게시물(idx)별 페이지뷰
 *  - 마이비레터: 에이스카운터 기준(게시물 구분 집계 시작 이후) + 이전 기록(성과 시트, 아임웹 기준)
 */

const ROOT = process.cwd();
const ACE = path.join(ROOT, "data", "acecounter");
const SITES = ["pc", "mobile"] as const;

/** 에이스카운터가 게시물 주소(idx)를 구분해 집계하기 시작한 날 (동적페이지 설정일) */
export const ACE_POST_START = "2026-11-21";

export type LetterType = "브랜드 큐레이션" | "이달의브랜드" | "인터뷰" | "특집";

export type DayRow = { date: string; visits: number; newVisits: number; pageviews: number; pc: number; mobile: number };
export type DayDetail = { sources: [string, number][]; domains: [string, number][]; posts: [string, number][] };

export type AceLetter = {
  idx: string;
  title: string;
  label: string;
  type: LetterType;
  publishDate: string;
  dateStatus: "auto" | "confirmed" | "kakao";
  /** 카카오톡 발송 시각 (있으면) */
  kakaoSentAt?: string;
  /** 날짜별 페이지뷰 (PC+모바일) */
  daily: Record<string, number>;
  /** 같은 레터의 아임웹 참고값 (성과 시트 익일 또는 아임웹 스냅샷) */
  imwebD1: number | null;
};

export type HistoryLetter = {
  label: string;
  title: string;
  type: LetterType;
  publishDate: string;
  dateStatus: "confirmed" | "estimated";
  kakaoSentAt?: string;
  d1: number | null;
  d7: number | null;
  d14: number | null;
  /** 아임웹 스냅샷 날짜별 누적 조회수 */
  imwebSeries: Record<string, number>;
  imwebNow: number | null;
};

export type ContentPost = {
  idx: string;
  title: string;
  type: LetterType | "기타";
  /** 아임웹 최신 스냅샷의 누적 조회수 (게시 이후 전체) */
  imwebNow: number | null;
  /** 에이스카운터 게시물 페이지뷰 전체 합 (집계 시작 이후) */
  aceTotal: number;
  /** 게시일이 에이스카운터 게시물 집계 시작 이후라 aceTotal이 게시 후 전체를 담는지 */
  aceComplete: boolean;
  /** 아임웹 게시일 */
  postedAt: string | null;
};

export type WebsiteBundle = {
  lastDate: string;
  /** 아임웹 조회수 스냅샷 날짜 */
  imwebAsOf: string | null;
  firstDate: string;
  collectedAt: string | null;
  days: DayRow[];
  detail: Record<string, DayDetail>;
  uv: { month: Record<string, number>; week: Record<string, number> };
  posts: Record<string, ContentPost>;
  aceLetters: AceLetter[];
  history: HistoryLetter[];
};

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return null;
  }
}

function addDays(s: string, n: number) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 비교용으로 제목에서 앞머리·공백·기호를 뺀다 */
const norm = (s: string) =>
  s
    .replace(/^(Brand Curation|Brand of the Month|Interview)\s*/i, "")
    .replace(/[\s|｜·,.'"‘’“”!?()<>[\]-]/g, "")
    .toLowerCase();

export function letterType(title: string): LetterType | null {
  if (/특집/.test(title)) return "특집";
  if (/^Brand of the Month/i.test(title) || /\d+월의브랜드/.test(title)) return "이달의브랜드";
  if (/^Interview/i.test(title)) return "인터뷰";
  if (/^Brand Curation/i.test(title)) return "브랜드 큐레이션";
  return null;
}

/** 자동으로 짧은 이름 만들기: '#287 찹쌀떡', '11월의브랜드', '인터뷰 삼양라운드스퀘어' */
function autoLabel(title: string, type: LetterType) {
  const body = title.replace(/^(Brand Curation|Brand of the Month|Interview)\s*/i, "").trim();
  if (type === "이달의브랜드") return body.match(/\d+월의브랜드/)?.[0] ?? body.slice(0, 12);
  if (type === "특집") return `특집 ${body.replace(/^특집\s*[|｜]?\s*/, "").split(/\s+/).slice(0, 2).join(" ")}`;
  if (type === "인터뷰") return `인터뷰 ${body.split(/\s+/)[0]}`;
  const m = body.match(/^#(\d+)\s+(\S+)/);
  return m ? `#${m[1]} ${m[2].replace(/[,.]$/, "")}` : body.slice(0, 12);
}

export function loadWebsiteBundle(): WebsiteBundle | null {
  type DailyRow = { visits?: number | null; newVisits?: number | null; pageviews?: number | null };
  type DayFile = {
    pages: { url: string; pageviews: number | null }[];
    sources: { source: string; visits: number | null }[];
    domains: { domain: string; visits: number | null }[];
  };

  const perSite = SITES.map((s) => readJson<Record<string, DailyRow>>(path.join(ACE, s, "daily.json")) ?? {});
  const allDates = [...new Set(perSite.flatMap((d) => Object.keys(d)))].sort();
  if (!allDates.length) return null;

  const days: DayRow[] = allDates.map((date) => {
    const [pc, mo] = perSite.map((d) => d[date] ?? {});
    return {
      date,
      visits: (pc.visits ?? 0) + (mo.visits ?? 0),
      newVisits: (pc.newVisits ?? 0) + (mo.newVisits ?? 0),
      pageviews: (pc.pageviews ?? 0) + (mo.pageviews ?? 0),
      pc: pc.visits ?? 0,
      mobile: mo.visits ?? 0,
    };
  });

  // 날짜별 상세: 유입출처·도메인은 상위만, 게시물은 idx 가 있는 주소만
  const detail: Record<string, DayDetail> = {};
  const postDaily: Record<string, Record<string, number>> = {};
  for (const date of allDates) {
    const src = new Map<string, number>();
    const dom = new Map<string, number>();
    const pst = new Map<string, number>();
    for (const s of SITES) {
      const f = readJson<DayFile>(path.join(ACE, s, "by-date", `${date}.json`));
      if (!f) continue;
      for (const x of f.sources ?? []) src.set(x.source, (src.get(x.source) ?? 0) + (x.visits ?? 0));
      for (const x of f.domains ?? []) dom.set(x.domain, (dom.get(x.domain) ?? 0) + (x.visits ?? 0));
      for (const p of f.pages ?? []) {
        const idx = p.url.match(/[?&]idx=(\d+)/)?.[1];
        if (!idx) continue;
        pst.set(idx, (pst.get(idx) ?? 0) + (p.pageviews ?? 0));
      }
    }
    const top = (m: Map<string, number>, n: number) =>
      [...m.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, n) as [string, number][];
    detail[date] = { sources: top(src, 12), domains: top(dom, 25), posts: top(pst, 1000) };
    for (const [idx, v] of pst) (postDaily[idx] ||= {})[date] = v;
  }

  // 순방문수 (PC + 모바일). 서로 다른 기기라 더해서 쓴다
  const uv = { month: {} as Record<string, number>, week: {} as Record<string, number> };
  for (const s of SITES) {
    const u = readJson<{ month?: Record<string, number>; week?: Record<string, number> }>(path.join(ACE, s, "uv.json"));
    for (const k of ["month", "week"] as const) for (const [key, v] of Object.entries(u?.[k] ?? {})) uv[k][key] = (uv[k][key] ?? 0) + v;
  }

  // 게시물 제목 (홈페이지 공개 목록) + 아임웹 최신 누적 조회수
  const postsRaw = readJson<Record<string, { title: string; firstSeen?: string }>>(path.join(ROOT, "data", "bemyb", "posts.json")) ?? {};
  type ImPost = { code: string | null; title: string; views: number | null; date: string | null };
  type Snap = { date: string; posts: ImPost[] };
  const snapDir = path.join(ROOT, "data", "imweb", "snapshots");
  const snaps: Snap[] = fs.existsSync(snapDir)
    ? fs
        .readdirSync(snapDir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
        .sort()
        .map((f) => readJson<Snap>(path.join(snapDir, f)))
        .filter((s): s is Snap => !!s)
    : [];
  const latestSnap = snaps[snaps.length - 1];
  const imwebByNorm = new Map<string, ImPost>();
  for (const p of latestSnap?.posts ?? []) imwebByNorm.set(norm(p.title), p);
  const findImweb = (title: string) => {
    const n = norm(title);
    if (imwebByNorm.has(n)) return imwebByNorm.get(n)!;
    for (const [k, p] of imwebByNorm) if (k.length > 8 && (n.startsWith(k.slice(0, 16)) || k.startsWith(n.slice(0, 16)))) return p;
    return null;
  };
  const imwebSeries = (code: string | null, title: string) => {
    const out: Record<string, number> = {};
    for (const s of snaps) {
      const p = s.posts.find((x) => (code && x.code === code) || norm(x.title) === norm(title));
      if (p && typeof p.views === "number") out[s.date] = p.views;
    }
    return out;
  };

  const posts: Record<string, ContentPost> = {};
  for (const idx of Object.keys(postDaily)) {
    const title = postsRaw[idx]?.title ?? `게시물 ${idx}`;
    const im = findImweb(title);
    const aceTotal = Object.values(postDaily[idx]).reduce((a, v) => a + v, 0);
    const postedAt = im?.date ?? null;
    const aceComplete = postedAt ? postedAt >= ACE_POST_START : (postsRaw[idx]?.firstSeen ?? "") > ACE_POST_START;
    posts[idx] = { idx, title, type: letterType(title) ?? "기타", imwebNow: im?.views ?? null, aceTotal, aceComplete, postedAt };
  }

  // 이전 기록 (성과 시트)
  type HistFile = { letters: (Omit<HistoryLetter, "imwebSeries" | "imwebNow"> & { imwebCode?: string })[] };
  // 카카오톡 메시지 발송 기록 (레터 발행일 = 실제 발송일). 발송 수가 0 이하인 테스트·취소 건은 뺀다
  type KMsg = { at: number; send: number | null; title: string };
  const kakaoSends = Object.values(readJson<Record<string, KMsg>>(path.join(ROOT, "data", "kakao", "messages.json")) ?? {})
    .filter((m) => (m.send ?? 0) > 0)
    .map((m) => {
      const kst = new Date(m.at + 9 * 3600e3).toISOString();
      return { date: kst.slice(0, 10), time: kst.slice(11, 16), title: m.title };
    });
  const histRaw = readJson<HistFile>(path.join(ROOT, "data", "letters", "history.json"))?.letters ?? [];
  const history: HistoryLetter[] = histRaw.map((h) => {
    const series = imwebSeries(h.imwebCode ?? null, h.title);
    const vals = Object.entries(series).sort();
    return {
      label: h.label,
      title: h.title,
      type: h.type,
      publishDate: h.publishDate,
      dateStatus: h.dateStatus,
      kakaoSentAt: h.kakaoSentAt,
      d1: h.d1,
      d7: h.d7,
      d14: h.d14,
      imwebSeries: series,
      imwebNow: vals.length ? vals[vals.length - 1][1] : null,
    };
  });

  // 에이스카운터 기준 레터: 게시물 구분 집계 시작 이후 공개 목록에 새로 나타난 레터
  type Ov = { publishDate?: string; label?: string; type?: LetterType };
  const overrides = readJson<{ letters?: Record<string, Ov> }>(path.join(ROOT, "data", "letters", "overrides.json"))?.letters ?? {};
  const aceLetters: AceLetter[] = [];
  for (const [idx, p] of Object.entries(postsRaw)) {
    const ov = overrides[idx] ?? {};
    const type = ov.type ?? letterType(p.title);
    if (!type) continue;
    const daily = postDaily[idx] ?? {};
    let publishDate = ov.publishDate;
    let status: AceLetter["dateStatus"] = ov.publishDate ? "confirmed" : "auto";
    let kakaoSentAt: string | undefined;
    if (!publishDate) {
      if (!p.firstSeen || p.firstSeen <= ACE_POST_START) continue; // 집계 시작 전부터 있던 글
      // 1순위: 공개 목록에 처음 보인 날 기준 앞 3일~당일 사이의 카카오톡 발송일 (가장 늦은 것)
      const k = kakaoSends.filter((m) => m.date >= addDays(p.firstSeen!, -3) && m.date <= p.firstSeen!).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (k) {
        publishDate = k.date;
        kakaoSentAt = `${k.date} ${k.time}`;
        status = "kakao";
      } else {
        // 2순위: 페이지뷰가 30 이상 처음 나온 날
        publishDate = p.firstSeen;
        for (let d = addDays(p.firstSeen, -3); d <= p.firstSeen; d = addDays(d, 1)) {
          if ((daily[d] ?? 0) >= 30) {
            publishDate = d;
            break;
          }
        }
      }
    }
    if (publishDate < ACE_POST_START) continue;
    const pubDaily: Record<string, number> = {};
    for (const [d, v] of Object.entries(daily)) if (d >= publishDate) pubDaily[d] = v;
    const hist = history.find((h) => norm(h.title) === norm(p.title) || h.publishDate === publishDate && h.type === type);
    let imwebD1: number | null = hist?.d1 ?? null;
    if (imwebD1 === null) {
      const im = findImweb(p.title);
      if (im) imwebD1 = imwebSeries(im.code, im.title)[addDays(publishDate, 1)] ?? null;
    }
    aceLetters.push({
      idx,
      title: p.title,
      label: ov.label ?? autoLabel(p.title, type),
      type,
      publishDate,
      dateStatus: status,
      kakaoSentAt,
      daily: pubDaily,
      imwebD1,
    });
  }
  aceLetters.sort((a, b) => b.publishDate.localeCompare(a.publishDate));
  // 에이스카운터 기준으로 잡힌 레터는 이전 기록 목록에서 뺀다 (같은 레터가 두 번 나오지 않게)
  const historyOnly = history.filter((h) => !aceLetters.some((a) => a.publishDate === h.publishDate && a.type === h.type));

  const logs = readJson<{ finishedAt?: string }[]>(path.join(ACE, "sync_runs.json")) ?? [];

  return {
    firstDate: allDates[0],
    lastDate: allDates[allDates.length - 1],
    imwebAsOf: latestSnap?.date ?? null,
    collectedAt: logs.length ? logs[logs.length - 1].finishedAt ?? null : null,
    days,
    detail,
    uv,
    posts,
    aceLetters,
    history: historyOnly.sort((a, b) => b.publishDate.localeCompare(a.publishDate)),
  };
}
