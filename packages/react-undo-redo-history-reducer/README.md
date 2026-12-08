# React 실행 취소/다시 실행 히스토리 reducer 설계 비교

메모 편집기(제목 input, 본문 textarea, 태그 목록)에 실행 취소/다시 실행을 상태로 붙일 때 어디서 깨지고 어떤 reducer 설계가 막는지 비교하는 예제다. jsdom + react-dom/client createRoot + act로 실제 렌더하고, 입력은 React 이벤트 핸들러 직접 호출로, 버튼은 click으로 조작한다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

메모 편집기에서 실행 취소/다시 실행을 상태로 관리할 때:
- future를 미삭제하면 어떻게 되는가?
- 키 입력마다 기록하면 undo가 한 글자씩만 되돌리는가?
- 공유 참조를 쓰면 과거 항목도 같이 변경되는가?
- 길이 무제한이면 메모리 문제가 생기는가?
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
1. **limit을 reducer에서 처리**: edit/redo로 past에 추가할 때 `past.slice(-limit)`으로 자른다. useMemo 기반 화면용 잘라내기가 아닌, reducer 수준 제한이다.
2. **group 묶음**: 같은 group 연속 edit는 past에 추가하지 않고 present만 갱신한다.
3. **불변 갱신**: 모든 state 변경은 새 객체·배열을 만든다.
4. **경계 no-op**: 빈 과거 undo/빈 미래 redo는 같은 state 객체를 그대로 반환한다. React 19에서 실측 결과, 컴포넌트 재호출·자식 재렌더·effect 재실행이 없었다.

```javascript
export function historyReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch, group } = action;
      const newPresent = applyPatch(state.present, patch);
      
      if (deepEqual(newPresent, state.present)) {
        return state;
      }
      
      if (group && state.lastGroup === group) {
        return {
          ...state,
          present: newPresent,
          future: [],
        };
      }
      
      let newPast = [...state.past, state.present];
      if (newPast.length > state.limit) {
        newPast = newPast.slice(newPast.length - state.limit);
      }
      
      return {
        ...state,
        past: newPast,
        present: newPresent,
        future: [],
        lastGroup: group || null,
      };
    }
    
    case 'undo': {
      if (state.past.length === 0) {
        return state;
      }
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, -1);
      return {
        ...state,
        past: newPast,
        present: previous,
        future: [state.present, ...state.future],
        lastGroup: null,
      };
    }
    
    case 'redo': {
      if (state.future.length === 0) {
        return state;
      }
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      
      let newPast = [...state.past, state.present];
      if (newPast.length > state.limit) {
        newPast = newPast.slice(newPast.length - state.limit);
      }
      
      return {
        ...state,
        past: newPast,
        present: next,
        future: newFuture,
        lastGroup: null,
      };
    }
    
    case 'commit': {
      return {
        ...state,
        lastGroup: null,
      };
    }
    
    case 'reset': {
      if (action.initialState === undefined) {
        throw new TypeError('reset action requires initialState');
      }
      return {
        ...state,
        past: [],
        present: action.initialState,
        future: [],
        lastGroup: null,
      };
    }
    
    default:
      throw new Error(\`Unknown action type: \${action.type}\`);
  }
}
```

**useHistory:**

```javascript
export function useHistory(initialState, options = {}) {
  const { limit = 50 } = options;
  
  if (typeof limit !== 'number' || limit <= 0 || !Number.isInteger(limit)) {
    throw new RangeError(\`limit must be a positive integer, got \${limit}\`);
  }
  
  const [state, dispatch] = useReducer(historyReducer, {
    past: [],
    present: initialState,
    future: [],
    lastGroup: null,
    limit,
  });
  
  const canUndo = state.past.length > 0;
  const canRedo = state.future.length > 0;
  
  return {
    state: state.present,
    past: state.past,
    future: state.future,
    canUndo,
    canRedo,
    dispatch,
  };
}
```

**action:**
- `{ type: 'edit', patch, group? }`: 새 edit는 future를 비운다. 같은 `group`(예: 'title') 연속 edit는 하나로 묶어 past에 추가하지 않는다 (시간·타이머 없이 결정적). 다른 group이나 commit 뒤 edit는 새 항목.
- `undo`, `redo`: 과거 없음 undo / 미래 없음 redo는 같은 state 객체를 그대로 반환 (no-op).
- `commit`: 묶음 끊기 (예: blur/Enter).
- `reset`: 초기 상태로 되돌림. initialState가 undefined면 TypeError.

**limit** (기본 50): edit/redo로 past에 추가할 때 길이가 limit을 넘으면 가장 오래된 것부터 버린다. reducer 수준에서 처리하므로 실제 state.past.length ≤ limit이다.

**경계 처리:**

과거 없음 undo / 미래 없음 redo는 같은 state 객체를 그대로 반환 (no-op). React 19 development 빌드, StrictMode 없음에서 실측한 결과:
- 컴포넌트 함수 호출: 1→1 (재호출 없음)
- memo 없는 자식 렌더: 1→1 (재렌더 없음)
- useEffect (deps 없음) 실행: 1→1 (재실행 없음)

알 수 없는 action type은 throw (오류 메시지: `Unknown action type: ${action.type}`). 조용히 무시하는 실패 변형과 비교 테스트 1개 포함.

undo/redo 버튼은 canUndo/canRedo로 disabled.

**성질 기반 결정적 루프:**

무작위 없이 고정된 action 시퀀스 여러 개에 대해 "undo n번 뒤 redo n번이면 present 복원", "past.length ≤ limit", "edit 직후 future.length === 0"을 검사.

**다루지 않는 것:**

커서 위치 복원 (selection), 타이머 기반 묶음 (debounce), 서버 저장·네트워크, localStorage, 외부 라이브러리 (immer, use-undo 등 금지 — 직접 구현), 성능 수치.

## 설계 비교 표

5가지 설계에서 주요 시나리오별 실제 실행 결과다.

### 시나리오 1: undo 2번 뒤 새 입력 후 redo

| 설계 | redo 가능 여부 | redo 후 결과 |
|------|---------------|-------------|
| A (future 미삭제) | O | "ab" (버려진 과거 복원) |
| E (성공) | X | (redo disabled) |

### 시나리오 2: "hello" 입력 후 undo 1번

| 설계 | past 길이 | undo 1번 후 |
|------|-----------|------------|
| B (키 입력마다 기록) | 5 | "hell" |
| E (성공, grouping) | 1 | "" (전체 되돌림) |

### 시나리오 3: 태그 추가 후 undo

| 설계 | undo 후 태그 |
|------|-------------|
| C (공유 참조) | "tag1" (버그: 남아있음) |
| E (성공, 불변) | "" (사라짐) |

### 시나리오 4a: 500회 편집 (group 묶음)

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, group 묶음) | 1 |

### 시나리오 4b: 500회 편집 (매 편집 commit)

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, limit=50) | 50 |

### 시나리오 5: 빈 과거 undo 렌더 측정 (설계 E)

React 19 development 빌드, StrictMode 없음:
- 컴포넌트 함수 호출: 1→1
- memo 없는 자식 렌더: 1→1
- useEffect (deps 없음) 실행: 1→1

빈 과거 undo는 같은 state 객체 반환으로 컴포넌트 재호출·자식 재렌더·effect 재실행이 모두 발생하지 않았다.

## 설계 비교 요약

| 설계 | future 삭제 | 키 묶음 | 불변 갱신 | 길이 제한 | 경계 no-op |
|------|------------|---------|-----------|-----------|-----------|
| A | X | - | - | - | - |
| B | O | X | - | - | - |
| C | O | - | X | - | - |
| D | O | - | O | X | - |
| E | O | O | O | O | O |

**권장 사항:**
- reducer는 항상 순수 함수여야 한다.
- limit은 reducer에서 처리한다 (useMemo 기반 화면용 잘라내기는 실제 state를 제한하지 않음).
- group 묶음은 타이머 없이 lastGroup 비교로 결정적으로 처리한다.
- 경계 케이스(빈 과거/미래)는 같은 state 객체 반환으로 불필요한 렌더를 방지한다.

## 헷갈리는 점

### limit은 어디서 적용되는가?

edit/redo로 past에 추가할 때 `newPast.slice(newPast.length - state.limit)`으로 자른다. reducer 수준에서 처리하므로 실제 state.past.length ≤ limit이다. useMemo 기반 화면용 잘라내기가 아니다.

### group 묶음은 어떻게 결정적인가?

타이머 없이 `lastGroup`과 현재 `group`을 비교한다. 같으면 past에 추가하지 않고 present만 갱신한다. commit (blur/Enter)은 `lastGroup`을 null로 만들어 다음 edit를 별도 항목으로 만든다.

### 같은 값 edit는 어떻게 무시하는가?

reducer에서 `deepEqual(newPresent, state.present)`가 true면 같은 state 객체를 반환한다. React는 재렌더링하지 않는다.

## 한계

- 이 패키지의 `historyReducer`와 `useHistory`는 학습용 예제다. 실서비스에는 검증된 라이브러리를 사용한다.
- 테스트는 jsdom 환경에서 실행되며 실제 브라우저와 차이가 있을 수 있다.
- React 19.3.1과 jsdom 25.0.1 버전에서 확인한 동작이며, 다른 버전에서는 결과가 다를 수 있다.
- 커서 위치 복원, 타이머 기반 묶음, 서버 저장 등은 다루지 않는다.
- `deepEqual`은 JSON.stringify 기반이므로 undefined, 함수, Symbol은 비교할 수 없고, 키 순서에 의존한다.

## 실행 방법

```bash
# 의존성 설치
npm ci

# 테스트 실행 (33개 테스트 함수, 57개 검증)
npm test

# 데모 실행
npm run demo
```

## 테스트 결과

3회 반복 실행 결과 모두 통과했다.

```
PASS 57 FAIL 0
```

33개 테스트 함수에서 57개 검증 (PASS 줄 수)을 수행한다.

## 데모 출력 예시

```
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

컴포넌트 호출: 1→1
자식 렌더: 1→1
effect 실행: 1→1
(React 19 useReducer: 같은 state 반환 시 컴포넌트 재호출 없음)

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

## 실행 환경

- Node.js: v22.23.5
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: 'development' (모든 스크립트)

## 파일 구성

- `src/history-reducer.js`: historyReducer, useHistory 구현
- `src/failure-designs.js`: 실패 설계 A, B, C, D 컴포넌트
- `src/success-components.js`: 성공 설계 E 컴포넌트, 렌더 카운터
- `src/test-helpers.js`: jsdom 설정, assert 함수, React 이벤트 핸들러 접근 헬퍼
- `src/undo-history.test.js`: 33개 테스트 케이스 (57개 검증)
- `src/undo-history-demo.js`: 주요 시나리오 로그 출력
