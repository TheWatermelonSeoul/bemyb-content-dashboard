/**
 * 카카오톡 채널 통계 자동 수집 (Playwright) — 회사 휴대전화 인증이 가능해진 뒤 사용
 *   npm run kakao:login     최초 1회: 열린 창에서 직접 카카오 로그인(휴대전화 인증 포함) → 로그인 상태 저장
 *   npm run kakao:collect   최근 14일 친구 통계 + 최근 2개월 메시지 통계 수집
 * 파트너센터 인사이트 화면이 쓰는 주소를 같은 방식으로 호출한다. 비밀번호는 저장하지 않는다.
 *
 * 로그인 상태는 쿠키 몇 개를 내보내는 방식(storageState) 대신, 실제 크롬 프로필 폴더를 그대로
 * .secrets/kakao-profile 에 유지하는 방식으로 저장한다 — 로그인 유지에 필요한 모든 저장소
 * (쿠키·로컬스토리지·IndexedDB 등)가 그대로 남아 세션이 쿠키 스냅샷보다 오래 간다.
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

// 멈추면 10분 뒤 스스로 종료 (자동 갱신 전체가 멈추지 않게)
if (process.argv[2] === "collect") setTimeout(() => { console.error("시간 초과로 종료합니다."); process.exit(3); }, 10 * 60 * 1000).unref();

const ROOT = process.cwd();
const PROFILE_DIR = path.join(ROOT, ".secrets", "kakao-profile");
const OUT = path.join(ROOT, "data", "kakao");
const SPACE = process.env.KAKAO_SPACE_ID || "10285427";
const PROFILE = process.env.KAKAO_PROFILE_ID || "_xlZxlQT";
const REPORT_URL = `https://business.kakao.com/space/${SPACE}/channel/${PROFILE}/statistics/reports`;
const mode = process.argv[2];

// Chrome을 먼저 쓰고, 없으면 Edge, 그것도 없으면 Playwright 기본 브라우저 — 영구 프로필 폴더를 그대로 사용
async function launchCtx(headless) {
  fs.mkdirSync(PROFILE_DIR, { recursive: true });
  for (const channel of ["chrome", "msedge"]) {
    try {
      return await chromium.launchPersistentContext(PROFILE_DIR, { channel, headless });
    } catch {}
  }
  return await chromium.launchPersistentContext(PROFILE_DIR, { headless });
}
const read = (f, d) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(OUT, f), "utf8"));
  } catch {
    return d;
  }
};
const hasProfile = () => fs.existsSync(PROFILE_DIR) && fs.readdirSync(PROFILE_DIR).length > 0;

if (mode === "login") {
  const ctx = await launchCtx(false);
  const page = await ctx.newPage();
  await page.goto(REPORT_URL);
  console.log("열린 창에서 카카오 계정으로 직접 로그인하세요. (최대 10분 대기)");
  await page.waitForURL((u) => u.hostname === "business.kakao.com" && u.pathname.includes("/statistics"), { timeout: 10 * 60 * 1000 });
  console.log("로그인 상태를 저장했습니다 (브라우저 프로필):", path.relative(ROOT, PROFILE_DIR));
  await ctx.close();
} else if (mode === "collect") {
  if (!hasProfile()) {
    console.error("로그인 기록이 없습니다. 먼저 `npm run kakao:login` 을 실행하세요.");
    process.exit(1);
  }
  const ctx = await launchCtx(true);
  const page = await ctx.newPage();
  await page.goto(REPORT_URL);
  await page.waitForLoadState("networkidle").catch(() => {});
  if (!page.url().startsWith("https://business.kakao.com")) {
    console.error("로그인 세션이 만료됐습니다. `npm run kakao:login` 을 다시 실행하세요.");
    await ctx.close();
    process.exit(2);
  }
  const data = await page.evaluate(async (profile) => {
    // 최근 14일 친구 통계 + 이번 달·지난달 메시지 통계
    const base = `/api/statistics/profiles/${profile}/`;
    const ymd = (d) => d.toISOString().slice(0, 10);
    const today = new Date(Date.now() + 9 * 3600e3);
    const end = new Date(today); end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end); start.setUTCDate(start.getUTCDate() - 13);
    const f = await (await fetch(`${base}friends?startAt=${ymd(start)}&endAt=${ymd(end)}`, { credentials: "include" })).json();
    if (!Array.isArray(f.items)) throw new Error("친구 통계 응답이 예상과 다릅니다: " + JSON.stringify(f).slice(0, 200));
    const msgs = {};
    for (let back = 1; back >= 0; back--) {
      const y = end.getUTCFullYear(), m = end.getUTCMonth() - back;
      const s = new Date(Date.UTC(y, m, 1)), e = new Date(Date.UTC(y, m + 1, 0));
      const j = await (await fetch(`${base}messages?startAt=${ymd(s)}&endAt=${ymd(e)}&since=0&limit=50`, { credentials: "include" })).json();
      for (const i of j.items ?? []) {
        msgs[i.message_id] = {
          id: i.message_id,
          at: i.message?.send_start_at || i.message?.created_at || 0,
          send: i.send_count, imp: i.impress_count, click: i.click_count, share: i.share_count,
          title: (i.message?.text_message || "").replace(/\s+/g, " ").slice(0, 100),
        };
      }
    }
    return { friends: f.items, messages: Object.values(msgs) };
  }, PROFILE);

  const friends = read("friends.json", {});
  const messages = read("messages.json", {});
  for (const r of data.friends) friends[r.date] = { date: r.date, friendCount: r.friend_count, friendAdd: r.friend_add_count };
  for (const m of data.messages) messages[m.id] = m;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "friends.json"), JSON.stringify(friends, null, 1));
  fs.writeFileSync(path.join(OUT, "messages.json"), JSON.stringify(messages, null, 1));
  fs.writeFileSync(path.join(OUT, "meta.json"), JSON.stringify({ importedAt: new Date().toISOString(), source: "kakao:collect" }, null, 1));
  console.log(`수집 완료: 친구 ${data.friends.length}일 · 메시지 ${data.messages.length}건`);
  await ctx.close();
} else {
  console.log("사용법: npm run kakao:login | npm run kakao:collect");
}
