"use client";
import { useEffect, useState } from "react";

/** 마지막 수집이 오래됐으면 보는 시점 기준으로 경고 (사이트는 수집할 때만 다시 만들어지므로 브라우저에서 계산) */
export default function StaleNote({ collectedAt }: { collectedAt: string | null }) {
  const [days, setDays] = useState<number | null>(null);
  useEffect(() => {
    if (!collectedAt) return;
    const d = Math.floor((Date.now() - Date.parse(collectedAt)) / 86400e3);
    setDays(d);
  }, [collectedAt]);
  if (days === null || days < 2) return null;
  return (
    <div className="banner" style={{ marginTop: -8 }}>
      <strong>확인 필요</strong> — 마지막 수집 후 {days}일이 지났습니다. 회사 PC가 꺼져 있었거나 로그인이 만료됐을 수 있습니다. 회사 PC에서 <code>지금갱신.bat</code>을 실행하세요.
    </div>
  );
}
