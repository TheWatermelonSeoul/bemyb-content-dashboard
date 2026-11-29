# 비마이비 콘텐츠 성과 대시보드

인스타그램·홈페이지(에이스카운터)·카카오톡 채널 성과를 한곳에서 보는 웹 대시보드.

## 현재 상태 (2026-11-21)

| 화면 | 데이터 |
|---|---|
| 통합 요약 `/` | 샘플 |
| 홈페이지 `/website` | 샘플 (에이스카운터 연결 예정) |
| 인스타그램 `/instagram` | 샘플 (Meta 계정 확인 후 연결) |
| 카카오톡 `/kakao` | 샘플 (연동 방법 조사 전) |
| Meta 연결 상태 `/instagram/connect` | 환경 변수 입력 여부 |
| `/api/meta/test` | 실제 Meta API 호출 시험 (토큰 입력 후) |

모든 샘플 화면에는 노란색 "샘플 데이터" 안내가 표시된다. 샘플 수치는 `lib/data/sample.ts` 한 곳에만 있다.

## 실행

Node.js 20.9 이상 필요.

```bash
npm install
npm run dev
```

브라우저에서 http://localhost:3000

## 폴더 구조

- `app/` 화면과 API 경로
- `app/components/` 공통 화면 요소 (KPI 카드, 선 그래프, 막대 목록)
- `lib/data/source.ts` 화면이 데이터를 가져오는 유일한 입구 (샘플/실제 전환 지점)
- `lib/data/sample.ts` 샘플 수치
- `lib/meta/graph.ts` Meta Graph API 서버 전용 클라이언트

## 비밀값

- `.env.example` 을 복사해 `.env.local` 을 만들고 값을 채운다.
- `.env.local` 은 이 PC에만 두고 채팅·메일로 보내지 않는다. git에도 올라가지 않는다.
- 토큰이 노출되면 Business Suite > 시스템 사용자 > `토큰 취소` 후 새로 발급한다.

## 에이스카운터 수집 (Playwright)

비밀번호는 저장하지 않고, 직접 로그인한 세션만 `.secrets/` 에 저장한다.

```bash
npm run ace:login                                   # 최초 1회 · 세션 만료 시: 열린 창에서 직접 로그인
npm run ace:collect -- --from 2026-06-18           # 과거 전체 수집 (처음 한 번, 10~20분)
npm run ace:collect                                 # 매일: 최근 3일 다시 수집
```

- 수집 대상: `[Pro] dub.imweb.me`(PC) 와 `[mWeb] bemyb.kr`(모바일) 둘 다. 하나만: `-- --site pc` 또는 `-- --site mobile`
- 저장 위치: `data/acecounter/pc/`, `data/acecounter/mobile/` (`daily.json` 일별 방문·페이지뷰, `by-date/` 날짜별 페이지·유입, `raw/` 원본) · `data/acecounter/sync_runs.json` 수집 기록
- 대시보드는 PC·모바일을 합산해 보여주고, 비중을 따로 표시한다.
- 순방문수도 함께 받는다: 월간기준(MAU)·주간기준(WAU, 월~일) → `data/acecounter/pc|mobile/uv.json` (최근 3개월을 매번 다시 받음)
- 데이터가 있으면 홈페이지 화면이 자동으로 실제 데이터로 바뀐다.
- 에이스카운터 공식 데이터 API 계약 시 이 스크립트를 API 방식으로 교체한다.

## 게시물 제목 목록

```bash
npm run posts:sync      # bemyb.kr/contents 공개 목록에서 게시물 번호·제목 수집 → data/bemyb/posts.json
npm run sync            # 게시물 목록 + 에이스카운터 최근 3일 수집을 한 번에 (매일 실행용)
```

게시물별 조회수는 에이스카운터가 게시물 주소의 `idx` 값을 구분하도록(동적페이지) 설정된 날부터 집계된다.

## 카카오톡 채널 통계

```bash
npm run kakao:import     # 다운로드 폴더의 kakao-export*.json 을 data/kakao/ 로 가져오기
npm run kakao:login      # (회사 휴대전화 인증 가능해진 뒤) 직접 로그인 → 세션 저장
npm run kakao:collect    # 최근 14일 친구 + 최근 2개월 메시지 통계 수집
```

- 출처: 카카오비즈니스 파트너센터 인사이트 화면이 쓰는 주소 (`/api/statistics/profiles/_xlZxlQT/friends`, `/messages`)
- 공식 외부 API 가 아니므로 화면이 바뀌면 수집기를 고쳐야 할 수 있다.

## 아임웹 게시물별 누적 조회수

```bash
npm run imweb:login      # 최초 1회: 열린 창에서 직접 아임웹 관리자 로그인 → 세션 저장
npm run imweb:collect    # 관리자 > 게시물 목록(100개씩)에서 조회수·좋아요 읽기 → data/imweb/snapshots/날짜.json
```

- 매일 스냅샷을 비교해 기간 중 조회수 증가분을 계산한다.
- `npm run sync` 에 포함되어 있다 (게시물 목록 → 에이스카운터 → 아임웹 순).

## 홈페이지 탭 (2026-11-29 개편)

- 기간: 이번 주 / 지난주 / 이번 달(기본) / 지난달 / 직접 지정 / 월 선택. 계산은 브라우저에서 한다 (`app/website/WebsiteDashboard.tsx`).
- 비교: 주 → 지난주, 이번 달 → 지난달 같은 날짜까지, 끝난 달 → 지난달 전체, 직접 지정 → 바로 앞 같은 길이.
- 순방문수: 월 모드 MAU, 주 모드 WAU, 직접 지정은 일평균 방문수 (임의 기간은 중복 없이 셀 수 없음).
- 수집 공백: 방문수 0 이거나 앞뒤 주 같은 요일 평균의 10% 미만인 날. 그래프에는 같은 요일 평균을 추정치(점선)로, 합계에서는 제외.
- 마이비레터 지표는 에이스카운터로 일원화: D+N = 발행일부터 N일째 되는 날까지의 페이지뷰 합계 (D+1 = 발행일 + 다음 날).
  - 게시물별 집계가 2026-11-21부터라, 그 이전 레터는 성과 시트(아임웹 조회수) 기록을 `data/letters/history.json` 에 옮겨 '이전 기록'으로 따로 보여준다.
  - `history.json` 의 `dateStatus: "estimated"` 발행일은 아임웹 작성일로 추정한 값. 확인 후 고치고 `confirmed` 로 바꾼다.
  - 새 레터는 공개 목록(posts.json)에 처음 보인 날 기준으로 자동 인식한다. 발행일·이름·구분이 틀리면 `data/letters/overrides.json` 에 게시물 번호(idx)로 적는다.

## 인스타그램 게시물 D+N 기록 (2026-11-29)

```bash
npm run meta:collect    # 계정·게시물 지표 수집 (기존) + 게시물별 수집일 스냅샷 저장
npm run meta:ads        # 광고(Meta Marketing API) 수집
```

- 성과 시트처럼 게시물별 익일·+7일 조회수를 자동으로 기록한다. 매일 09:30 수집 기준이라 D+1 = 다음날 09:30, D+7 = 7일 뒤 09:30 누적값. 시트의 '익일 오후 / +6일 오후'와는 기록 시각이 달라 값이 조금 다를 수 있다 (D+6 오전은 아직 1주일이 안 지나 시트와 기준일이 달라짐 → D+7을 쓴다).
- 저장 위치: `data/instagram/media.json` 의 각 게시물에 `history: { "YYYY-MM-DD": { at, views, reach, likes, comments, saves, shares, interactions } }` 로 날짜별 스냅샷이 쌓인다. 그날 이미 값이 있으면 덮어쓰지 않는다 (하루 중 여러 번 돌려도 09:30 값 유지).
- 콘텐츠 구분: 브랜드뉴스 / 마이비레터 연계 / 세션·이벤트 세 가지.
- 광고: Meta 광고 계정(`act_...`)을 연결해 자동 수집한다 (`META_AD_ACCOUNT_ID`, 토큰에 `ads_read` 권한 필요). 저장 위치: `data/instagram/ads.json` — 광고(ad)별 일자별 집행 수치(지출·노출·도달·클릭·CTR·CPC)와 기간 합계. 인스타그램 게재지면만 모은다 (`publisher_platforms: ["instagram"]`).
- 광고가 걸린 게시물은 일반 게시물 평균(참여율 등)에서 제외해 오가닉 수치가 광고로 왜곡되지 않게 한다.
