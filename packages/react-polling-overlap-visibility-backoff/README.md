# React 폴링 겹침·visibility·backoff 설계 비교

주문 상태/잡 진행률처럼 주기적으로 fetch하는 폴링 훅이 어디서 깨지는지를 비교하는 예제다. 가짜 시계(`createFakeClock`)와 응답을 수동으로 해석하는 `createControllableFetch`로 latency·순서를 통제하고, jsdom + react-dom/client createRoot + act로 실제 렌더한다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

- `setInterval(fetch, interval)`은 latency > interval일 때 왜 요청이 겹치고, 느린 응답이 최신 상태를 덮어쓰는가?
- 이전 요청이 끝난 뒤에만 `setTimeout`으로 다음을 잡는 체인은 겹침을 막지만, hidden 탭·에러 재시도에서는 무엇이 남는가?
- AbortController·요청 sequence·visibility pause·capped exponential backoff·stop 조건을 넣으면 위 실패를 어떻게 막는가?
- `intervalMs`가 0 또는 음수일 때 이 패키지는 어떻게 하나? → **거부(throw). 클램프하지 않는다.**

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 A: `NaiveIntervalPolling`

`useEffect` + `setInterval(fetch, interval)`이고 응답마다 `setState`한다.

- latency 2500 / interval 1000이면 maxConcurrent=3까지 겹친다.
- 느린 1번 응답이 빠른 2번 뒤에 도착하면 stale overwrite=1로 최신 상태를 덮는다.
- `document.visibilityState === 'hidden'`이어도 폴링이 계속된다.
- 에러가 나도 start-to-start 간격은 그대로 1000ms다 (backoff 없음).
- 언마운트 후 늦은 응답이 `trackApply`/`setState` 경로를 타 setStateAfterUnmount=1이 관측된다.
- latency === interval 경계에서는 동일 시각 settle이 interval tick보다 먼저라 maxConcurrent=1이 될 수 있다. 확실한 겹침은 latency > interval에서 나타난다.

### 실패 B: `ChainedTimeoutPolling`

이전 요청이 settle된 뒤에만 `setTimeout`으로 다음을 예약하고, cleanup에서 `cancelled` 플래그를 켠다.

- maxConcurrent=1, staleOverwrites=0.
- hidden이어도 스케줄을 멈추지 않아 hidden 요청이 생긴다.
- 에러 재시도는 settle(100)+interval(1000)=1100ms로 고정이다.
- 언마운트 후 `setState`는 cancelled로 막히지만 `late` observer는 1회 관찰된다.

### 성공 C: `RobustPolling`

chained timeout + 요청별 `AbortController` + 단조 증가 sequence id + visibility pause/resume + capped exponential backoff + optional `shouldStop`.

- 상태 노출: `{ data, error, isPolling, attempt }`.
- 겹침/stale overwrite 없음. hidden이면 스케줄 중지, 다시 visible이면 즉시 1회.
- 마운트 시 hidden이면 요청 0. param/`url` 변경·언마운트 시 진행 중 요청 abort.
- 연속 에러 백오프: 1000 → 2000 → 4000 … cap 30000. 성공 후 interval로 리셋.
- `shouldStop(payload)`가 true면 폴링 중지 (`isPolling=false`).
- 언마운트 후 setStateAfterUnmount=0.

## 설계 비교 표

`npm run demo` 실제 출력이다.

| 설계 | totalRequests | maxConcurrent | staleOverwrites | hidden요청 | errorRetryDelays | setStateAfterUnmount |
|------|---------------|---------------|-----------------|------------|------------------|----------------------|
| A | 11 | 3 | 1 | 2 | [1000, 1000, 1000] | 1 |
| B | 7 | 1 | 0 | 2 | [1100, 1100, 1100] | 0 |
| C | 6 | 1 | 0 | 0 | [1000, 2000, 4000] | 0 |

## 헷갈리는 점

- interval 타이머와 요청 수명은 다르다. 타이머만 clear해도 in-flight fetch는 남는다.
- cancelled 플래그는 setState를 막아도, AbortController가 없으면 네트워크/타이머 쪽 일은 계속될 수 있다.
- hidden에서 “아예 안 보내기”와 “보내되 UI만 갱신 안 하기”는 다르다. 이 성공 설계는 스케줄 자체를 멈춘다.
- latency === interval은 시계 타이머 정렬에 따라 겹침이 안 보일 수 있다. 겹침 재현은 latency > interval이 안전하다.

## 한계

- 학습용 구현이며 jsdom + 가짜 시계 기준이다. 실제 브라우저 타이머/네트워크 스케줄링과 다를 수 있다.
- jitter는 넣지 않았다 (비결정성 방지). 필요하면 injectable random로만 확장한다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 파일 구성

```
src/
  polling.js         # createFakeClock, createControllableFetch, A/B/C 설계
  polling.test.js    # jsdom + act 테스트 (27개 함수, 82개 검증)
  polling-demo.js    # 설계 비교 요약 출력
```

주요 export: `createFakeClock`, `createControllableFetch`, `NaiveIntervalPolling`, `ChainedTimeoutPolling`, `RobustPolling`, `computeBackoffMs`, `normalizeInterval`.

## 실행 방법

```bash
npm install
npm test
npm run demo
```

## 테스트 결과

PASS 82 FAIL 0 (테스트 함수 27개, 검증 82개). 예상하지 못한 console.error는 0이다. `npm ci` 후 동일.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
