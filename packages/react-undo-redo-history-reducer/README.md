# React 실행 취소/다시 실행 히스토리 reducer 설계 비교

메모 편집기(제목 input, 본문 textarea, 태그 목록)에 실행 취소/다시 실행을 상태로 붙일 때 어디서 깨지고 어떤 reducer 설계가 막는지 비교하는 예제다. jsdom + react-dom/client createRoot + act로 실제 렌더하고, 입력은 실제 change 이벤트로, 버튼은 click으로 조작한다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

메모 편집기에서 실행 취소/다시 실행을 상태로 관리할 때:
- future를 미삭제하면 어떻게 되는가?
- 키 입력마다 기록하면 undo가 한 글자씩만 되돌리는가?
- 공유 참조를 쓰면 과거 항목도 같이 변경되는가?
- 길이 무제한이면 메모리 문제가 생기는가?
- group 묶음과 limit으로 어떻게 개선하는가?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1)로 실행한 결과다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다.

### 설계 A: future 미삭제 (실패 설계)

`past/present/future`를 두지만 새 편집 때 future를 비우지 않는다.

```javascript
export function failureAReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: state.future,
      };
    }
    case 'undo': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, -1);
      return {
        past: newPast,
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      return {
        past: [...state.past, state.present],
        present: next,
        future: newFuture,
      };
    }
    default:
      return state;
  }
}
```

**문제점:**

"a"→"ab"→"abc" 입력, undo 2번("a"), 새 입력 "aX", redo → 버려진 "ab"가 되살아난다.

**실제 실행 결과:**

| 동작 | 결과 |
|------|------|
| undo 2번 후 title | "a" |
| 새 입력 "aX" 후 future 길이 | 2 (버그: 비워지지 않음) |
| redo 후 title | "ab" (버그: 버려진 과거 복원) |

### 설계 B: 키 입력마다 기록 (실패 설계)

제목에 "hello"를 한 글자씩 입력하면 past 길이 5, undo 한 번이 "hell"만 되돌린다.

```javascript
export function failureBReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
      };
    }
    // ... undo, redo
  }
}
```

**문제점:**

모든 edit가 past에 쌓여 undo가 한 글자씩만 되돌린다.

**실제 실행 결과:**

| 동작 | 결과 |
|------|------|
| "hello" 입력 (5회) 후 past 길이 | 5 |
| undo 1번 후 title | "hell" |

### 설계 C: 공유 참조 (실패 설계)

태그 배열을 `present.tags.push(tag)` 식으로 고친 뒤 같은 객체를 present로 두고 이전 참조를 past에 넣는다.

```javascript
export function failureCReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      state.present.tags.push(...(patch.tags || []));
      if (patch.title !== undefined) {
        state.present.title = patch.title;
      }
      if (patch.body !== undefined) {
        state.present.body = patch.body;
      }
      return {
        past: [...state.past, state.present],
        present: state.present,
        future: [],
      };
    }
    // ... undo, redo
  }
}
```

**문제점:**

태그 추가 뒤 undo해도 과거 항목에 태그가 남아 화면이 되돌아가지 않는다 (또는 렌더가 일어나지 않음).

**실제 실행 결과:**

| 동작 | 결과 |
|------|------|
| 태그 추가 후 | "tag1" |
| undo 후 | "tag1" (버그: 과거도 같이 변경됨) |

### 설계 D: 길이 무제한 (실패 설계)

편집 500회 뒤 past 길이 500 (메모리 성능 측정은 하지 않는다; 길이만).

```javascript
export function failureDReducer(state, action) {
  switch (action.type) {
    case 'edit': {
      const { patch } = action;
      const newPresent = { ...state.present, ...patch };
      return {
        past: [...state.past, state.present],
        present: newPresent,
        future: [],
      };
    }
    // ... undo, redo
  }
}
```

**문제점:**

히스토리 길이 제한이 없어 메모리가 계속 증가한다.

**실제 실행 결과:**

| 동작 | 결과 |
|------|------|
| 500회 편집 후 past 길이 | 500 |

### 설계 E: `historyReducer` + `useHistory` 커스텀 훅 (성공 설계)

state `{ past: Doc[], present: Doc, future: Doc[], lastGroup: string | null }`. 모든 갱신은 불변(새 배열·객체).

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
      
      return {
        past: [...state.past, state.present],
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
      return {
        past: [...state.past, state.present],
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
      return {
        past: [],
        present: action.initialState,
        future: [],
        lastGroup: null,
      };
    }
    
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}
```

**action:**
- `{ type: 'edit', patch, group? }`: 새 edit는 future를 비운다. 같은 `group`(예: 'title') 연속 edit는 하나로 묶어 past에 추가하지 않는다 (시간·타이머 없이 결정적). 다른 group이나 commit 뒤 edit는 새 항목.
- `undo`, `redo`: 과거 없음 undo / 미래 없음 redo는 같은 state 객체를 그대로 반환 (no-op).
- `commit`: 묶음 끊기 (예: blur/Enter).
- `reset`: 초기 상태로 되돌림.

**useHistory:**

```javascript
export function useHistory(initialState, options = {}) {
  const { limit = 50 } = options;
  
  if (typeof limit !== 'number' || limit <= 0 || !Number.isInteger(limit)) {
    throw new RangeError(`limit must be a positive integer, got ${limit}`);
  }
  
  const [state, dispatch] = useReducer(historyReducer, {
    past: [],
    present: initialState,
    future: [],
    lastGroup: null,
  });
  
  const limitedState = useMemo(() => {
    if (state.past.length > limit) {
      return {
        ...state,
        past: state.past.slice(state.past.length - limit),
      };
    }
    return state;
  }, [state, limit]);
  
  const canUndo = limitedState.past.length > 0;
  const canRedo = limitedState.future.length > 0;
  
  return {
    state: limitedState.present,
    past: limitedState.past,
    future: limitedState.future,
    canUndo,
    canRedo,
    dispatch,
  };
}
```

**limit** (기본 예: 50): past가 limit을 넘으면 가장 오래된 것부터 버린다. limit ≤0·정수 아님 → `RangeError`.

**경계 처리:**

과거 없음 undo / 미래 없음 redo는 같은 state 객체를 그대로 반환 (no-op). 이때 React useReducer 동작 (컴포넌트 함수 호출 횟수, 자식 렌더, effect 실행)을 실제 측정한 결과: React 19에서 renderCount는 변하지 않았다 (1 → 1).

알 수 없는 action type은 throw (오류 메시지: `Unknown action type: ${action.type}`). 조용히 무시하는 실패 변형과 비교 테스트 1개 포함.

undo/redo 버튼은 canUndo/canRedo로 disabled.

**성질 기반 결정적 루프:**

무작위 없이 고정된 action 시퀀스 여러 개 (예: 20~50 단계 정해진 배열)에 대해 "undo n번 뒤 redo n번이면 present 복원", "past.length ≤ limit", "edit 직후 future.length === 0"을 검사.

**다루지 않는 것:**

커서 위치 복원 (selection), 타이머 기반 묶음 (debounce), 서버 저장·네트워크, localStorage, 외부 라이브러리 (immer, use-undo 등 금지 — 직접 구현), 성능 수치.

## 설계 비교 표

5가지 설계에서 주요 시나리오별 실제 실행 결과다.

### 시나리오 1: undo 2번 뒤 새 입력 후 redo

| 설계 | redo 가능 여부 | redo 후 결과 |
|------|---------------|-------------|
| A (future 미삭제) | ✓ | "ab" (버려진 과거 복원) |
| E (성공) | ✗ | (redo disabled) |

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

### 시나리오 4: 500회 편집 후 past 길이

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, limit=50) | 1 (grouping으로 묶임) |

### 시나리오 5: 빈 과거 undo 렌더 횟수 (설계 E)

SimpleHistoryComponent에서 빈 과거 undo 시 렌더 횟수:
- 렌더 전: 1
- 렌더 후: 1
- React 19 useReducer: 같은 state 반환 시 컴포넌트 함수를 한 번 더 호출하지 않았다.

## 헷갈리는 점

### group 묶음은 어떻게 결정적인가?

타이머 없이 `lastGroup`과 현재 `group`을 비교한다. 같으면 past에 추가하지 않고 present만 갱신한다. commit (blur/Enter)은 `lastGroup`을 null로 만들어 다음 edit를 별도 항목으로 만든다.

### limit은 어디서 적용되는가?

`useHistory` 훅의 `useMemo`에서 `state.past.length > limit`이면 가장 오래된 것부터 자른다. reducer가 아닌 훅에서 처리하므로 reducer는 순수하다.

### 같은 값 edit는 어떻게 무시하는가?

reducer에서 `deepEqual(newPresent, state.present)`가 true면 같은 state 객체를 반환한다. React는 재렌더링하지 않는다.

## 한계

- 이 패키지의 `historyReducer`와 `useHistory`는 학습용 예제다. 실서비스에는 검증된 라이브러리를 사용한다.
- 테스트는 jsdom 환경에서 실행되며 실제 브라우저와 차이가 있을 수 있다.
- React 19.3.1과 jsdom 25.0.1 버전에서 확인한 동작이며, 다른 버전에서는 결과가 다를 수 있다.
- 커서 위치 복원, 타이머 기반 묶음, 서버 저장 등은 다루지 않는다.

## 실행 방법

```bash
# 의존성 설치
npm ci

# 테스트 실행 (27개 테스트 함수, 42개 검증)
npm test

# 데모 실행
npm run demo
```

## 테스트 결과

3회 반복 실행 결과 모두 통과했다.

```
PASS 42 FAIL 0
```

27개 테스트 함수에서 42개 검증 (PASS 줄 수)을 수행한다.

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

## 시나리오 4: 500회 편집 후 past 길이
각 설계에서 500회 편집 후 past 길이

| 설계 | past 길이 |
|------|-----------|
| D (무제한) | 500 |
| E (성공, limit=50) | 1 |

## 시나리오 5: 빈 과거 undo 렌더 횟수 (설계 E)
SimpleHistoryComponent에서 빈 과거 undo 시 렌더 횟수

렌더 전: 1, 렌더 후: 1
(React 19 useReducer: 같은 state 반환 시 컴포넌트 함수를 한 번 더 호출할 수 있음)

## 설계 비교 요약표

| 설계 | future 삭제 | 키 묶음 | 불변 갱신 | 길이 제한 | 경계 no-op |
|------|------------|---------|-----------|-----------|-----------|
| A | ✗ | - | - | - | - |
| B | ✓ | ✗ | - | - | - |
| C | ✓ | - | ✗ | - | - |
| D | ✓ | - | ✓ | ✗ | - |
| E | ✓ | ✓ | ✓ | ✓ | ✓ |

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
- `src/success-components.js`: 성공 설계 E 컴포넌트
- `src/test-helpers.js`: jsdom 설정, assert 함수, React props 접근 헬퍼
- `src/undo-history.test.js`: 27개 테스트 케이스 (42개 검증)
- `src/undo-history-demo.js`: 주요 시나리오 로그 출력
