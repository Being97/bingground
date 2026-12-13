import { readFileSync } from "node:fs";
import { join } from "node:path";
import Script from "next/script";

function readCompatibilityMarkup(): string {
  return readFileSync(join(process.cwd(), "public", "legacy", "body.html"), "utf8");
}

/**
 * 기존 MQTT 게임 런타임을 그대로 구동하는 마이그레이션 호환 경계입니다.
 * 내부 게임 화면은 도메인별 React 컴포넌트로 교체하되, MQTT 프로토콜은 이
 * 경계와 상호 운용되는 동안 변경하지 않습니다.
 */
export function BingGroundShell() {
  return (
    <>
      <main dangerouslySetInnerHTML={{ __html: readCompatibilityMarkup() }} />
      <Script id="bingground-runtime" src="/legacy/runtime.js" strategy="afterInteractive" />
    </>
  );
}
