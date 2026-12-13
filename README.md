# Bing Ground

Next.js App Router와 TypeScript로 구성한 실시간 멀티플레이 파티 게임입니다.

## 실행

```shell
npm install
npm run dev
```

브라우저에서 `http://localhost:3000`으로 접속합니다. 한 브라우저에서 방을 만든 뒤 초대 링크를 다른 브라우저나 기기에서 열면 기존과 동일한 공개 MQTT 방에 참여합니다.

## 품질 검사

```shell
npm run typecheck
npm run lint
npm run build
```

## 구조

- `app`: Next.js 레이아웃, 페이지, 전역 스타일
- `components`: React 화면 경계
- `types`: 방 상태와 MQTT 메시지 타입
- `lib/games`: UI와 분리된 게임 규칙
- `lib/mqtt`: 토픽 및 상태 수렴 규칙
- `public/legacy`: 기존 기능을 손실 없이 유지하는 마이그레이션 호환 런타임
- `docs/MIGRATION.md`: 이관 전략과 다중 사용자 호환성 검토

## 배포 시 주의사항

실시간 통신은 Next.js 서버가 아니라 브라우저와 공개 MQTT 브로커 사이에서 이루어집니다. 따라서 정적 호스팅 또는 Vercel 배포에서도 별도 WebSocket 서버 없이 작동하지만, 공개 브로커의 가용성과 보안 정책에 영향을 받습니다. 운영 서비스로 확장할 때는 인증 가능한 전용 MQTT 또는 WebSocket 인프라로 교체하는 것이 좋습니다.
