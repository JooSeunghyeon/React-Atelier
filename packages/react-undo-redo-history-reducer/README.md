# React 실행 취소/다시 실행 히스토리 reducer 설계 비교

메모 편집기(제목 input, 본문 textarea, 태그 목록)에 실행 취소/다시 실행을 상태로 붙일 때 어디서 깨지고 어떤 reducer 설계가 막는지 비교하는 예제다. jsdom + react-dom/client createRoot + act로 실제 렌더하고, 입력은 네이티브 이벤트 (value setter + input 이벤트 발송)로, 버튼은 click으로 조작한다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

메모 편집기에서 실행 취소/다시 실행을 상태로 관리할 때:
- future를 미삭제하면 어떻게 되는가?
- 키 입력마다 기록하면 undo가 한 글자씩만 되돌리는가?
- 공유 참조를 쓰면 과거 항목도 같이 변경되는가?
- 기록이 끝없이 늘어나는가?
- group 묶음과 limit으로 어떻게 개선하는가?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1)로 실행한 결과다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다.

### 설계 A~D: 실패 설계 (상세 생략, 테스트에서 재현)

- 설계 A: future 미삭제 → undo 2번 후 새 입력, redo로 버려진 과거 복원
- 설계 B: 키 입력마다 기록 → "hello" 5번 입력, past 길이 5, undo 한 번이 "hell"만
- 설계 C: 공유 참조 → 태그 추가 후 undo해도 태그가 남음
- 설계 D: 무제한 길이 → 500회 편집 후 past 길이 500

### 설계 E: `historyReducer` + `useHistory` 커스텀 훅 (성공 설계)

state `{ past: Doc[], present: Doc, future: Doc[], lastGroup: string | null, limit: number }`. 모든 갱신은 불변(새 배열·객체).

**핵심 개선:**
1. **limit을 reducer에서 처리**: edit/redo로 past에 추가할 때 `past.slice(-limit)`으로 자른다. reducer 수준 제한이다.
2. **group 묶음**: 같은 group 연속 edit는 past에 추가하지 않고 present만 갱신한다.
3. **불변 갱신**: 모든 state 변경은 새 객체·배열을 만든다.
4. **경계 no-op**: 빈 과거 undo/빈 미래 redo는 같은 state 객체를 반환한다. commit도 lastGroup이 이미 null이면 같은 state를 반환한다. React 19.3.1 development 빌드에서 실측 결과, 같은 state 반환 시 컴포넌트 함수는 한 번 더 호출되지만 memo 없는 자식 렌더·deps 없는 useEffect는 재실행되지 않았다.

(reducer 코드는 src/history-reducer.js 참조)

**action:**
- `{ type: 'edit', patch, group? }`: 새 edit는 future를 비운다. 같은 `group` 연속 edit는 하나로 묶는다.
- `undo`, `redo`: 경계 케이스(빈 과거/미래)는 같은 state 객체 반환.
- `commit`: lastGroup을 null로. 이미 null이면 같은 state 반환.
- `reset`: 초기 상태로. initialState가 undefined면 TypeError.

**limit** (기본 50): edit/redo로 past에 추가할 때 길이가 limit을 넘으면 가장 오래된 것부터 버린다. reducer 수준 처리.

**경계 처리 (React 19.3.1 development 실측):**

같은 state 객체 반환 시:
- 컴포넌트 함수 호출: +1 (한 번 더 호출됨)
- memo 없는 자식 렌더: 0 (재렌더 없음)
- deps 없는 useEffect: 0 (재실행 없음)

## 설계 비교 표

### 시나리오 1: undo 2번 뒤 새 입력 후 redo
각 설계에서 "a" → "ab" → "abc" 입력, undo 2번 ("a"), 새 입력 "aX", redo

| 설계 | redo 후 결과 |
|------|-------------|
| A (future 미삭제) | ab |
| E (성공) | (redo disabled) |

### 시나리오 2: "hello" 입력 후 undo 1번
각 설계에서 "h" → "he" → "hel" → "hell" → "hello" 입력 후 undo 1번

| 설계 | past 길이 | undo 1번 후 |
|------|-----------|------------|
| B (키 입력마다 기록) | 5 | hell |
| E (성공, grouping) | 1 |  |

### 시나리오 3: 태그 추가 후 undo
각 설계에서 태그 추가 후 undo

| 설계 | undo 후 태그 |
|------|-------------|
| C (공유 참조) | tag1 |
| E (성공, 불변) | (empty) |

### 시나리오 4a: 500회 편집 후 past 길이 (group 묶음)
각 설계에서 같은 group으로 500회 편집

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, group 묶음) | 1 |

### 시나리오 4b: 500회 편집 후 past 길이 (매 편집 commit)
각 설계에서 매 편집마다 commit

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, limit=50) | 50 |

### 시나리오 5: 빈 과거 undo 렌더 횟수 (설계 E)
SimpleHistoryComponent에서 빈 과거 undo 시 컴포넌트 호출/자식 렌더/effect 실행 횟수

컴포넌트 호출: 1→2
자식 렌더: 1→1
effect 실행: 1→1
(React 19 useReducer: 같은 state 반환 시 컴포넌트 +1 호출, 자식·effect 0)

## 설계 비교 요약

| 설계 | future 삭제 | 키 묶음 | 불변 갱신 | 길이 제한 | 경계 no-op |
|------|------------|---------|-----------|-----------|-----------|
| A | X | - | - | - | - |
| B | O | X | - | - | - |
| C | O | - | X | - | - |
| D | O | - | O | X | - |
| E | O | O | O | O | O |

## 한계

- 학습용 구현이며 undo/redo 기본 동작과 렌더 최적화 범위만 다룬다.
- jsdom 환경 테스트이며 실제 브라우저와 차이가 있을 수 있다.
- React 19.3.1과 jsdom 25.0.1 버전 기준이며, 다른 버전에서는 결과가 다를 수 있다.
- 커서 위치 복원, 타이머 기반 묶음, 서버 저장 등은 다루지 않는다.
- `deepEqual`은 JSON.stringify 기반이므로 undefined, 함수, Symbol은 비교할 수 없고, 키 순서에 의존한다.
- `limit`은 useReducer 초기값에만 들어가므로 이후 prop 변경은 무시된다.

## 실행 방법

```bash
npm ci
npm test  # 37개 테스트 함수, 66개 검증
npm run demo
```

## 테스트 결과

3회 반복 실행 모두 통과: PASS 66 FAIL 0

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.23.5
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: 'development'

## 데모 출력 예시

```
> node src/undo-history-demo.js

=== React 실행 취소/다시 실행 히스토리 reducer 설계 비교 ===

## 시나리오 1: undo 2번 뒤 새 입력 후 redo
각 설계에서 "a" → "ab" → "abc" 입력, undo 2번 ("a"), 새 입력 "aX", redo

| 설계 | redo 후 결과 |
|------|-------------|
| A (future 미삭제) | ab |
| E (성공) | (redo disabled) |

## 시나리오 2: "hello" 입력 후 undo 1번
각 설계에서 "h" → "he" → "hel" → "hell" → "hello" 입력 후 undo 1번

| 설계 | past 길이 | undo 1번 후 |
|------|-----------|------------|
| B (키 입력마다 기록) | 5 | hell |
| E (성공, grouping) | 1 |  |

## 시나리오 3: 태그 추가 후 undo
각 설계에서 태그 추가 후 undo

| 설계 | undo 후 태그 |
|------|-------------|
| C (공유 참조) | tag1 |
| E (성공, 불변) | (empty) |

## 시나리오 4a: 500회 편집 후 past 길이 (group 묶음)
각 설계에서 같은 group으로 500회 편집

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, group 묶음) | 1 |

## 시나리오 4b: 500회 편집 후 past 길이 (매 편집 commit)
각 설계에서 매 편집마다 commit

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, limit=50) | 50 |

## 시나리오 5: 빈 과거 undo 렌더 횟수 (설계 E)
SimpleHistoryComponent에서 빈 과거 undo 시 컴포넌트 호출/자식 렌더/effect 실행 횟수

컴포넌트 호출: 1→2
자식 렌더: 1→1
effect 실행: 1→1
(React 19 useReducer: 같은 state 반환 시 컴포넌트 +1 호출, 자식·effect 0)

## 설계 비교 요약표

| 설계 | future 삭제 | 키 묶음 | 불변 갱신 | 길이 제한 | 경계 no-op |
|------|------------|---------|-----------|-----------|-----------|
| A | X | - | - | - | - |
| B | O | X | - | - | - |
| C | O | - | X | - | - |
| D | O | - | O | X | - |
| E | O | O | O | O | O |

=== 비교 완료 ===
```

## 뮤테이션 테스트 요약

핵심 로직을 일부러 망가뜨리고 테스트가 감지하는지 확인했다:
- future 비우기 제거 (edit action): 3개 실패
- group 묶음 제거 (edit action if 블록): 4개 실패
- limit 적용 제거 (edit action slice): 6개 실패
- 경계 undo 항상 새 객체 (return state → return {...state}): 5개 실패
- 태그 공유 참조 (handleAddTag spread → push): 2개 실패
- commit 항상 새 객체 (return state → return {...state}): 2개 실패
- 경계 redo 항상 새 객체 (return state → return {...state}): 3개 실패
- 같은 값 무시 제거 (deepEqual 조기 반환 블록): 2개 실패

모든 뮤테이션이 테스트로 감지되었다.

## 파일 구성

- `src/history-reducer.js`: historyReducer, useHistory
- `src/failure-designs.js`: 실패 설계 A~D
- `src/success-components.js`: 성공 설계 E, 렌더 카운터
- `src/test-helpers.js`: jsdom 설정, 네이티브 이벤트 헬퍼 (ESM import 순서: react-dom보다 먼저 평가되어 jsdom 전역 설정)
- `src/undo-history.test.js`: 36개 테스트 (66개 검증)
- `src/undo-history-demo.js`: 주요 시나리오 출력
