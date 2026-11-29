import { loadWebsiteBundle } from "@/lib/data/website";
import WebsiteDashboard from "./WebsiteDashboard";

/** 홈페이지 탭: 에이스카운터 데이터를 묶어 넘기고, 기간 계산은 브라우저에서 한다 (정적 사이트) */
export default function WebsitePage() {
  const bundle = loadWebsiteBundle();
  if (!bundle) {
    return (
      <>
        <div className="page-head"><div><h1>홈페이지</h1></div></div>
        <p className="empty">에이스카운터 데이터가 없습니다. npm run ace:login → npm run ace:collect 를 실행하세요.</p>
      </>
    );
  }
  return <WebsiteDashboard b={bundle} />;
}
