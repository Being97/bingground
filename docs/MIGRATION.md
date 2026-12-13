# Bing Ground Next.js 마이그레이션

## 목표

기존 단일 HTML의 동작과 공개 MQTT 프로토콜을 변경하지 않으면서 Next.js App Router와 TypeScript 기반으로 이동한다.

## 현재 단계

기존 화면과 런타임은 회귀 위험을 최소화하기 위해 호환 계층으로 분리했다.

- 화면 마크업: `public/legacy/body.html`
- 기존 실시간 런타임: `public/legacy/runtime.js`
- 공통 스타일: `app/globals.css`
- Next.js 진입점: `app/page.tsx`
- 신규 타입과 순수 도메인 로직: `types`, `lib/games`, `lib/mqtt`

`index.html`은 원본 동작을 대조하기 위한 마이그레이션 기준본이며 배포 진입점으로 사용하지 않는다.

## 다중 사용자 호환성

다음 프로토콜 요소는 기존 값과 형식을 유지한다.

- 토픽 접두사 `bingground/v1/`
- 방별 retained 상태 토픽 `{room}/state`
- 이벤트 토픽 `{room}/msg`
- 영상 청크 토픽 `{room}/vid/#`
- 방 코드, 브로커 힌트 쿼리, 세션·로컬 저장소 키
- 호스트의 authoritative state 발행 방식
- 참가자의 제출 재전송 및 상태 동기화 요청
- 브로커 장애 시 EMQX, HiveMQ, Mosquitto 순환 재연결
- 상태의 epoch, seq, updatedAt 신선도 비교
- 방 종료 retained 상태 전파

방의 생명주기는 presence 추정과 분리한다. 브라우저 새로고침·탭 닫기·일반 나가기에서는 방을 자동 종료하지 않으며, 현재 방장과 일치하는 명시적 종료 신호만 retained 종료 상태로 인정한다.

Next.js는 정적 페이지와 클라이언트 런타임을 제공할 뿐 MQTT 메시지를 서버에서 중계하지 않는다. 따라서 기존과 동일하게 서로 다른 기기와 네트워크에서 같은 방 코드를 사용해 접속할 수 있다.

## 생성 자산 갱신

기준본을 수정한 경우 다음 명령으로 호환 자산을 다시 만든다.

```shell
node scripts/extract-legacy.mjs
```

## 검증 명령

```shell
npm run typecheck
npm run lint
npm run build
```

## 다음 리팩터링 경계

호환 계층에서 React로 옮길 때는 MQTT 프로토콜을 먼저 바꾸지 않는다. 화면 단위로 하나씩 교체하고, 동일한 두 브라우저 시나리오로 기존 런타임과 상호 운용되는지 확인한 뒤 다음 화면을 교체한다.
