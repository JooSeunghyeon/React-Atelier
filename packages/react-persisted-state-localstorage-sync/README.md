# React localStorage 영속 상태 훅 실패 지점·설계 비교

테마·초안처럼 localStorage에 값을 남기는 상태 훅을 만들 때, 어디서 값이 사라지거나 화면이 깨지는지와 어떤 설계가 막는지를 비교하는 예제다. jsdom(`url: 'http://localhost/'`, 용량 실험은 `storageQuota`) + react-dom/client createRoot + act로 실제 렌더한다. 버튼은 click, 입력은 네이티브 value setter + input 이벤트로 조작한다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다. 테스트마다 새 JSDOM으로 격리한다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

localStorage에 테마·초안을 저장하는 상태 훅에서:
- 쓰기 effect를 읽기보다 먼저 두면 저장값이 사라지는가?
- 읽기 effect로 늦게 읽으면 첫 화면이 기본값으로 깜빡이는가?
- 검사 없는 JSON.parse lazy 초기화는 손상 문자열에서 루트를 비우는가?
- 컴포넌트마다 독립 useState면 같은 탭에서 서로 모르는가?
- setItem을 setState 앞에서 호출하면 용량 초과 시 화면이 안 바뀌는가?
- undefined/Date/Set을 JSON으로 그대로 저장하면 무엇이 남는가?
- store + useSyncExternalStore 설계는 위 문제를 어떻게 막나?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 A: 쓰기 effect를 읽기 effect보다 먼저 선언

저장값 `"dark"`, 기본값 `"light"`로 마운트하면 로그는 `[render light, write light, read "light"]`이고 화면·저장 모두 light로 바뀐다. 저장값이 기본값으로 덮인다.

### 실패 B: 읽기 effect로 늦게 읽기

로그는 `[render light, read "dark", write light, render dark, write dark]`다. 첫 커밋 DOM 텍스트는 useLayoutEffect로 기록하며 `light` 다음 `dark`다. 저장소에 기본값 light가 잠깐 쓰인다.

### 실패 C: 검사 없는 JSON.parse lazy 초기화

저장값이 `{bad` 또는 `undefined` 문자열이면 act가 SyntaxError를 다시 던지고 root 컨테이너 innerHTML은 `""`다.

### 실패 D: 컴포넌트마다 독립 useState + 쓰기

같은 키를 쓰는 헤더 토글과 설정 패널이 같은 탭에서 서로 갱신을 모른다. panel을 dark로 바꿔도 header는 light를 유지하고, 마지막에 쓴 쪽이 저장 문자열을 덮는다.

### 실패 E: setItem을 setState 앞에서 호출 (예외 처리 없음)

`storageQuota: 20`에서 30자 저장을 클릭하면 window `error` 이벤트로 `QuotaExceededError`가 관측되고, act는 예외를 다시 던지지 않으며 화면 값은 기존 `ok`로 남는다. getItem은 null이다.

### 직렬화 손실

| 입력 | 저장 문자열 | 다시 읽은 값 |
|------|-------------|--------------|
| undefined | undefined | JSON.parse SyntaxError |
| Date | ISO 문자열 | string |
| Set | {} | {} |
| Map | {} | {} |
| NaN | null | null |

같은 window에서 setItem해도 그 window의 storage 이벤트는 0회다.

### 설계 S: `createStorageStore` + `usePersistedState`

`createStorageStore(storage, key, { fallback, parse?, serialize?, validate? })`와 `usePersistedState(store)`(useSyncExternalStore)다.

- 읽기: getItem → 안전 파싱(try/catch) + validate 실패 시 fallback. 손상 원문은 status.raw에 남기고 덮어쓰지 않는다.
- getSnapshot은 raw 문자열이 같으면 같은 파싱 결과 객체를 반환(캐시)해 무한 렌더를 막는다.
- 같은 탭: store 내부 listener 집합으로 set 시 모든 구독자에 알린다.
- 다른 탭: window `storage` 이벤트(key 일치 또는 key null, storageArea 일치)만 반영한다. 테스트는 `StorageEvent` dispatch로 재현한다. 구독 해제 시 storage 리스너를 제거한다.
- 쓰기: 메모리 값을 먼저 갱신하고 setItem은 try/catch. 실패 시 `{ ok:false, error:'QuotaExceededError' }`를 노출해 UI가 저장 실패를 표시할 수 있고 화면 값은 유지된다. undefined 저장은 removeItem이다. serialize가 문자열을 못 만들면(예: Set → undefined) 거부하고, 배열 변환 serialize/parse 쌍 예를 둔다.
- 첫 렌더부터 저장값을 쓰며, 실패 B와 같이 useLayoutEffect로 커밋 DOM 텍스트를 기록하면 `dark`만 남는다.
- getServerSnapshot은 fallback만 반환한다.

## 설계 비교 표

같은 시나리오의 실제 결과다.

### 저장값 dark로 마운트 후 화면/저장값

| 설계 | 화면 | 저장 | 첫 커밋 텍스트 |
|------|------|------|----------------|
| A | light | "light" | (기본값으로 소실) |
| B | dark | "dark" | light → dark |
| S | dark | "dark" | dark |

### 손상 값 `{bad` 마운트

| 설계 | 결과 |
|------|------|
| C | SyntaxError, innerHTML "" |
| S | 화면 light, 원문 `{bad` 유지, status SyntaxError |

### 같은 탭 두 컴포넌트 (panel → dark)

| 설계 | header | panel |
|------|--------|-------|
| D | light | dark |
| S | dark | dark |

### 용량 초과 클릭

| 설계 | 화면 | 관측 |
|------|------|------|
| E | ok 유지 | window error QuotaExceededError |
| S | 새 값 유지(길이 30) | status QuotaExceededError |

### undefined 저장 후 다시 읽기

| 설계 | 결과 |
|------|------|
| 직렬화 손실 | 저장 문자열 "undefined", JSON.parse SyntaxError |
| S | removeItem, 재읽기 fallback |

## 헷갈리는 점

- 실패 B는 읽기 effect를 먼저 둬도 첫 페인트는 기본값이다. effect는 커밋 뒤에 실행된다.
- 같은 탭의 setItem은 storage 이벤트를 만들지 않으므로, 같은 탭 동기화는 store listener가 필요하다.
- JSON.stringify(undefined)는 값이 undefined라 setItem이 문자열 "undefined"를 저장한다. 이후 JSON.parse는 SyntaxError다.
- 설계 S는 손상 원문을 고치지 않는다. 다음 성공 쓰기 전까지 원문이 남는다.

## 한계

- 학습용 구현이며 jsdom localStorage 기준이다. 실제 브라우저 용량·이벤트는 확인하지 않았다.
- sessionStorage 차이, IndexedDB, 암호화, 성능 수치, 하이드레이션은 다루지 않는다.
- key prop이 바뀌는 상황(사용자 전환 등)은 다루지 않는다.
- getServerSnapshot은 fallback 반환만 구현했다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 실행 방법

```bash
npm ci
npm test
npm run demo
```

## 테스트 결과

3회 반복 실행 모두 통과: PASS 119 FAIL 0

예상하지 못한 console.error는 실패로 집계한다. FAIL: 접두와 허용한 QuotaExceededError/React 오류 경계 안내 문구는 제외한다.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: development

## 데모 출력 예시

```
> node src/persisted-state-demo.js

=== React localStorage 영속 상태 훅 실패 지점·설계 비교 ===

## 시나리오: 저장값 dark로 마운트 후 화면/저장값
| A | 화면=light 저장="light" 로그=["render light","write light","read \"light\""] |
| B | 화면=dark 저장="dark" 첫커밋=light 로그=["render light","read \"dark\"","write light","render dark","write dark"] |
| S | 화면=dark 저장="dark" 첫커밋=dark |

## 시나리오: 손상 값 "{bad" 마운트
| C | 예외=SyntaxError innerHTML="" |
| S | 화면=light 원문={bad statusError=SyntaxError |

## 시나리오: 같은 탭 두 컴포넌트 (panel이 dark로 변경)
| D | header=light panel=dark |
| S | header=dark panel=dark |

## 시나리오: 용량 초과 클릭
| E | 화면=ok windowError=QuotaExceededError |
| S | 화면길이=30 status=QuotaExceededError |

## 시나리오: undefined/Date/Set 직렬화 손실
| undefined | stored=undefined parseError=SyntaxError |
| Date | stored="2020-01-01T00:00:00.000Z" parsedType=string |
| Set | stored={} parsed={} |

## 시나리오: 설계S cross-tab storage 이벤트와 undefined removeItem
| storage event | 화면=dark |
| undefined set | 저장=null 화면=light |

=== 비교 완료 ===
```

## 뮤테이션 테스트 요약

설계 S 핵심 로직을 일부러 망가뜨리고 테스트가 감지하는지 확인한 뒤 되돌렸다(커밋하지 않음).

| 뮤테이션 | 결과 |
|----------|------|
| 안전 파싱 try/catch 제거 | SyntaxError로 프로세스 종료 |
| 같은 탭 listener 알림 제거 | PASS 103 FAIL 45 |
| storage 이벤트 key 비교 제거 | PASS 117 FAIL 5 |
| setItem try/catch 제거 | PASS 112 FAIL 18 |
| 언마운트 시 리스너 제거 누락 | PASS 118 FAIL 3 |
| getSnapshot 캐시 제거 | 무한 렌더로 프로세스 종료 |

## 파일 구성

- `src/storage-store.js`: createStorageStore
- `src/use-persisted-state.js`: usePersistedState
- `src/failure-designs.js`: 실패 설계 A~E 훅·컴포넌트
- `src/serialization-loss.js`: undefined/Date/Set 등 직렬화 손실 실측
- `src/success-components.js`: 설계 S 컴포넌트
- `src/test-helpers.js`: jsdom 설정, assert, StorageEvent 헬퍼
- `src/persisted-state.test.js`: 41개 테스트 함수 (119개 검증)
- `src/persisted-state-demo.js`: 주요 시나리오 출력
