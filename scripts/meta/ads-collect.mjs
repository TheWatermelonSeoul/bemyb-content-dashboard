/**
 * 인스타그램 광고(Meta Marketing API) 수집 — 회사 PC에서 실행
 *   npm run meta:ads                 최근 35일 집행분 갱신
 *   npm run meta:ads -- --days 90    최근 90일까지 채움
 * .env.local 의 META_GRAPH_API_VERSION, META_ACCESS_TOKEN, META_AD_ACCOUNT_ID 를 사용한다.
 * 토큰에는 ads_read 권한이 있어야 한다 (Business Suite > 설정 > 시스템 사용자 > 비마이비 > 권한에서 광고 계정 추가).
 *
 * 저장 위치: data/instagram/ads.json
 *   { campaigns: { <ad_id>: { name, objective, status, effective_status,
 *       days: { "YYYY-MM-DD": { spend, impressions, reach, clicks, link_clicks, ctr, cpc } },
 *       spendTotal, impressionsTotal, reachTotal, linkClicksTotal, cpcAvg, creative } },
 *     collectedAt }
 * 집행 기간 전체 합계(spendTotal 등)는 광고가 집행된 모든 기간을 더한 값이고,
 * days 는 날짜별 일일 집행 수치라 그래프의 "캘린더 내 mark"에 그대로 쓸 수 있다.
 */
import fs from "node:fs";
import path from "node:path";

setTimeout(() => { console.error("시간 초과로 종료합니다."); process.exit(3); }, 15 * 60 * 1000).unref();

const version = process.env.META_GRAPH_API_VERSION?.trim();
const token = process.env.META_ACCESS_TOKEN?.trim();
const adAccountId = process.env.META_AD_ACCOUNT_ID?.trim(); // 예: act_1234567890
if (!version || !token || !adAccountId) {
  console.error(".env.local 에 META_GRAPH_API_VERSION, META_ACCESS_TOKEN, META_AD_ACCOUNT_ID 를 입력하세요.");
  console.error("META_AD_ACCOUNT_ID 는 'act_' 로 시작하는 광고 계정 ID 입니다 (Business Suite > 광고 관리자 > 설정에서 확인).");
  process.exit(1);
}
const OUT = path.join(process.cwd(), "data", "instagram");
fs.mkdirSync(OUT, { recursive: true });

const scrub = (s) => String(s).split(token).join("[토큰 숨김]");
const opt = (k) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
async function get(p, params = {}) {
  const url = `https://graph.facebook.com/${version}/${p}?${new URLSearchParams(params)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) throw new Error(scrub(body.error?.message ?? `HTTP ${res.status}`));
  return body;
}
async function getAll(p, params) {
  let out = [];
  let next = await get(p, params);
  out.push(...(next.data ?? []));
  while (next.paging?.next) {
    const url = new URL(next.paging.next);
    next = await get(p, Object.fromEntries(url.searchParams));
    out.push(...(next.data ?? []));
  }
  return out;
}
const readJson = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
  } catch {
    return d;
  }
};
const writeJson = (f, v) => fs.writeFileSync(path.join(OUT, f), JSON.stringify(v, null, 1));

const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const today = ymd(Date.now());
const backfillDays = Number(opt("days") || 35);
const since = addDays(today, -backfillDays);

// 1) Instagram 게재지면이 포함된 광고(ad) 목록 — 집행 기간 내 활동이 있던 것만
const insightFields = [
  "ad_id",
  "ad_name",
  "campaign_name",
  "adset_name",
  "spend",
  "impressions",
  "reach",
  "clicks",
  "inline_link_clicks",
  "ctr",
  "cpc",
  "objective",
].join(",");

const rows = await getAll(`${adAccountId}/insights`, {
  level: "ad",
  time_range: JSON.stringify({ since, until: today }),
  time_increment: "1",
  publisher_platforms: JSON.stringify(["instagram"]),
  fields: insightFields,
  limit: "500",
});

const prev = readJson("ads.json", { campaigns: {} }).campaigns ?? {};
const campaigns = { ...prev };
for (const r of rows) {
  const id = r.ad_id;
  if (!campaigns[id]) {
    campaigns[id] = { name: r.ad_name, campaignName: r.campaign_name, adsetName: r.adset_name, objective: r.objective, days: {} };
  }
  campaigns[id].days[r.date_start] = {
    spend: Number(r.spend ?? 0),
    impressions: Number(r.impressions ?? 0),
    reach: Number(r.reach ?? 0),
    clicks: Number(r.clicks ?? 0),
    linkClicks: Number(r.inline_link_clicks ?? 0),
    ctr: r.ctr ? Number(r.ctr) : null,
    cpc: r.cpc ? Number(r.cpc) : null,
  };
}

// 2) 소재(크리에이티브) 요약 — 썸네일/제목 참고용 (실패해도 수집 자체는 계속 진행)
for (const id of Object.keys(campaigns)) {
  if (campaigns[id].creative) continue;
  try {
    const ad = await get(id, { fields: "creative{object_story_spec,effective_object_story_id}" });
    const spec = ad.creative?.object_story_spec;
    campaigns[id].creative = {
      title: spec?.link_data?.message?.split("\n")[0]?.slice(0, 60) ?? spec?.video_data?.message?.split("\n")[0]?.slice(0, 60) ?? null,
      mediaId: ad.creative?.effective_object_story_id ?? null,
    };
  } catch {
    campaigns[id].creative = null;
  }
}

// 3) 합계 재계산
for (const c of Object.values(campaigns)) {
  const ds = Object.values(c.days);
  c.spendTotal = ds.reduce((a, d) => a + d.spend, 0);
  c.impressionsTotal = ds.reduce((a, d) => a + d.impressions, 0);
  c.reachTotal = Math.max(...ds.map((d) => d.reach), 0); // reach는 날짜 합산이 아니라 기간 내 최댓값에 근접
  c.linkClicksTotal = ds.reduce((a, d) => a + d.linkClicks, 0);
  c.cpcAvg = c.linkClicksTotal ? c.spendTotal / c.linkClicksTotal : null;
  c.dateStart = Object.keys(c.days).sort()[0];
  c.dateEnd = Object.keys(c.days).sort().slice(-1)[0];
}

writeJson("ads.json", { collectedAt: new Date().toISOString(), campaigns });
console.log(`광고 ${Object.keys(campaigns).length}건, ${since} ~ ${today} 저장`);
