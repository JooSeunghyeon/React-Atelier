# React 디바운스 타이머 식별성과 언마운트 취소 설계 비교

검색 입력처럼 키 입력마다 바뀌는 값을 디바운스해서 함수를 호출할 때, 컴포넌트 안에서 debounce를 어떻게 만들면 깨지고 어떤 설계가 안전한지 비교하는 예제다. 5가지 설계(실패 3개, 성공 2개)를 jsdom 환경에서 실제로 실행하며 검증한다.

## 질문

검색 입력에서 `query`와 `category`를 받아 `onSearch(query, category)`를 디바운스로 부를 때, 렌더마다 debounce를 재생성하면 어떤 문제가 생기는가? 빈 deps로 고정하면 stale closure가 발생하는가? 언마운트 시 타이머를 취소하지 않으면 불필요한 요청이나 부수 효과가 발생하는가?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 디바운스 구현

이 패키지는 lodash 같은 외부 라이브러리 없이 debounce를 직접 구현한다.

```javascript
function createDebounce(fn, wait, timerFunctions) {
  let timeoutId = null;
  let pendingArgs = null;

  function debounced(...args) {
    pendingArgs = args;
    if (timeoutId !== null) {
      timerFunctions.clearTimeout(timeoutId);
    }
    timeoutId = timerFunctions.setTimeout(() => {
      timeoutId = null;
      const argsToCall = pendingArgs;
      pendingArgs = null;
      fn(...argsToCall);
    }, wait);
  }

  debounced.cancel = function() { /* 타이머 취소 */ };
  debounced.flush = function() { /* 즉시 실행 */ };
  debounced.pending = function() { /* 대기 중 여부 */ };

  return debounced;
}
```

타이머 함수(`setTimeout`, `clearTimeout`)를 주입 가능하게 만들어 테스트에서 가짜 시계를 사용한다. 실제 시간에 의존하지 않으므로 테스트가 결정적이다.

### 가짜 시계

테스트를 결정적으로 만들기 위해 실제 `setTimeout`/`clearTimeout` 대신 가짜 시계를 사용한다.

```javascript
export function createFakeClock() {
  let currentTime = 0;
  let timers = [];
  let nextId = 1;

  return {
    setTimeout(callback, ms) {
      const id = nextId++;
      timers.push({
        id,
        callback,
        executeAt: currentTime + ms,
        cancelled: false,
      });
      return id;
    },

    clearTimeout(id) {
      const timer = timers.find(t => t.id === id);
      if (timer) {
        timer.cancelled = true;
      }
    },

    advance(ms) {
      const targetTime = currentTime + ms;
      currentTime = targetTime;
      
      while (true) {
        const pending = timers.filter(t => !t.cancelled && t.executeAt <= targetTime);
        if (pending.length === 0) break;
        
        pending.sort((a, b) => {
          if (a.executeAt !== b.executeAt) return a.executeAt - b.executeAt;
          return a.id - b.id;
        });
        
        const timer = pending[0];
        const index = timers.indexOf(timer);
        if (index !== -1) {
          timers.splice(index, 1);
        }
        
        try {
          timer.callback();
        } catch (err) {
          timers = timers.filter(t => !t.cancelled);
          throw err;
        }
      }
      
      timers = timers.filter(t => !t.cancelled);
    },

    now() {
      return currentTime;
    },

    reset() {
      currentTime = 0;
      timers = [];
      nextId = 1;
    },
  };
}
```

**advance 동작:**

- `clock.advance(300)`으로 300ms를 진행하고 대기 중인 타이머를 즉시 실행한다.
- 실행 순서는 executeAt(동률이면 id) 순으로 정렬된다.
- 콜백 안에서 새로 등록된 타이머도 같은 advance 범위 안이면 실행된다.
- 콜백이 throw하면 해당 타이머를 제거하고 에러를 재전파한다. 다른 타이머는 영향받지 않는다.
- 실행된 타이머와 취소된 타이머는 배열에서 제거된다.

### 설계 A: 렌더마다 재생성 (실패 설계)

컴포넌트 본문에서 `createDebounce`를 호출한다.

```javascript
function useDesignARecreated(onSearch, category, clock) {
  const [query, setQuery] = useState('');
  const debounced = createDebounce((q) => onSearch(q, category), 300, {
    setTimeout: clock.setTimeout.bind(clock),
    clearTimeout: clock.clearTimeout.bind(clock),
  });

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  return { query, handleChange, debounced };
}
```

**문제점:**

렌더마다 새 `debounced` 함수가 만들어지므로 이전 타이머가 취소되지 않는다. 100ms 간격으로 "a" → "ab" → "abc"를 입력하면 각각 독립적인 타이머가 시작되어 300ms 후 3회 모두 호출된다. 디바운스가 무력화된다.

**실제 실행 결과:**

| 입력 | 호출 횟수 | 호출 내용 |
|------|-----------|-----------|
| a → ab → abc (100ms 간격) | 3회 | a, ab, abc 모두 호출됨 |

### 설계 B: 빈 deps로 고정, stale closure (실패 설계)

`useMemo`로 debounced를 고정하되 deps를 빈 배열로 둔다.

```javascript
function useDesignBStaleClosure(onSearch, category, clock) {
  const [query, setQuery] = useState('');
  const debounced = useMemo(
    () => createDebounce((q) => onSearch(q, category), 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  return { query, handleChange, debounced };
}
```

**문제점:**

debounced 함수가 클로저로 최초 `onSearch`와 `category`를 캡처한다. 이후 `category` prop이 'books' → 'music'으로 바뀌어도 debounced 내부에서는 여전히 'books'를 참조한다 (stale closure).

**실제 실행 결과:**

| 시나리오 | 호출 횟수 | category |
|----------|-----------|----------|
| 'test' 입력 중 category를 'books' → 'music'으로 변경 | 1회 | 'books' (옛 값) |

### 설계 C: 언마운트 정리 누락 (실패 설계)

latest ref로 stale closure는 해결했지만 언마운트 시 타이머를 취소하지 않는다.

```javascript
function useDesignCNoCleanup(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  const latestRef = useRef();
  useLayoutEffect(() => {
    latestRef.current = { onSearch, category };
  });

  const debouncedWithLatest = useMemo(
    () => createDebounce((q) => {
      const { onSearch, category } = latestRef.current;
      onSearch(q, category);
    }, 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debouncedWithLatest(value);
    }
  };

  return { query, handleChange, debounced: debouncedWithLatest };
}
```

**문제점:**

입력 후 대기 중에 컴포넌트를 unmount하면 타이머가 여전히 돌아가서 300ms 후 `onSearch`가 호출된다. unmount 후 불필요한 요청이나 부수 효과가 발생할 수 있다.

**실제 실행 결과:**

| 시나리오 | 호출 횟수 | 타이머 취소 |
|----------|-----------|-------------|
| 'test' 입력 후 대기 중 unmount | 1회 | ✗ (언마운트 후 호출됨) |

### 설계 D: latest ref + 안정 debounce + cleanup cancel (성공 설계)

`useRef`로 최신 값을 추적하고, `useMemo`로 debounced를 1개로 고정하고, `useEffect` cleanup에서 `debounced.cancel()`을 호출한다.

```javascript
function useDesignDLatestRefWithCleanup(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  const latestRef = useRef();
  useLayoutEffect(() => {
    latestRef.current = { onSearch, category };
  });

  const debounced = useMemo(
    () => createDebounce((q) => {
      const { onSearch, category } = latestRef.current;
      onSearch(q, category);
    }, 300, {
      setTimeout: clock.setTimeout.bind(clock),
      clearTimeout: clock.clearTimeout.bind(clock),
    }),
    []
  );

  useEffect(() => {
    return () => {
      debounced.cancel();
    };
  }, [debounced]);

  const handleChange = (value) => {
    setQuery(value);
    if (value) {
      debounced(value);
    }
  };

  const handleSubmit = () => {
    debounced.flush();
  };

  return { query, handleChange, handleSubmit, debounced };
}
```

**장점:**

- 렌더마다 debounced를 재생성하지 않으므로 디바운스가 정상 작동한다.
- latestRef로 최신 `onSearch`와 `category`를 참조하므로 stale closure가 없다.
- cleanup에서 `debounced.cancel()`을 호출하므로 unmount 시 타이머가 취소된다.
- `flush()`로 Enter 키 제출 시 즉시 호출할 수 있다.

**실제 실행 결과:**

| 시나리오 | 호출 횟수 | 호출 내용 |
|----------|-----------|-----------|
| a → ab → abc (100ms 간격) | 1회 | abc, books |
| 입력 중 category 변경 | 1회 | test, music (최신 값) |
| 입력 후 대기 중 unmount | 0회 | 타이머 취소됨 |
| Enter로 flush | 1회 | 즉시 호출, 이후 타이머 진행해도 추가 호출 없음 |

### 설계 E: effect 타이머 (성공 설계)

`useEffect` 내부에서 `setTimeout`을 사용하고 deps에 `query`, `category`, `onSearch`를 모두 넣는다.

```javascript
function useDesignEEffectTimer(onSearch, category, clock) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!query) return;
    const id = clock.setTimeout(() => {
      onSearch(query, category);
    }, 300);
    return () => clock.clearTimeout(id);
  }, [query, category, onSearch, clock]);

  const handleChange = (value) => {
    setQuery(value);
  };

  return { query, handleChange };
}
```

**장점:**

- effect deps에 모든 의존성이 포함되어 stale closure가 없다.
- effect cleanup에서 `clearTimeout(id)`을 호출하므로 unmount 시 타이머가 취소된다.
- 디바운스 함수를 직접 만들지 않고 effect로만 구현한다.

**동작 차이:**

- `query`, `category`, `onSearch`가 변경되면 effect가 재실행되어 타이머가 다시 시작된다.
- 설계 D는 category 변경 시 대기 중인 타이머가 그대로 유지되지만, 설계 E는 타이머가 재시작된다.
- 부모가 렌더마다 새 `onSearch` 함수(인라인 함수)를 넘기면 effect가 재실행되어 타이머가 재시작된다.

**실제 실행 결과:**

| 시나리오 | 호출 횟수 | 호출 내용 |
|----------|-----------|-----------|
| a → ab → abc (100ms 간격) | 1회 | abc, books |
| 입력 중 category 변경 | 1회 | 변경 시점부터 300ms 후 호출, 최신 category |
| 입력 후 대기 중 unmount | 0회 | 타이머 취소됨 |
| 부모 리렌더로 onSearch 재생성 | 1회 | 리렌더 시점부터 300ms 후 호출 |

## 설계 비교 표

5가지 설계에서 주요 시나리오별 실제 실행 결과다.

### 3회 연속 입력 (100ms 간격)

| 설계 | 호출 횟수 | 마지막 query | category |
|------|-----------|--------------|----------|
| A | 3 | abc | books |
| B | 1 | abc | books |
| C | 1 | abc | books |
| D | 1 | abc | books |
| E | 1 | abc | books |

### category 변경 (입력 중 'books' → 'music')

| 설계 | 200ms 시점 | 300ms 시점 | category | 비고 |
|------|-----------|-----------|----------|------|
| B | 1 | 1 | books | stale closure |
| D | 1 | 1 | music | 최신 값 참조 |
| E | 0 | 1 | music | 타이머 재시작 |

**설계 E**: category 변경 시 effect deps 재실행으로 타이머가 재시작된다. 변경 시점부터 300ms 후 호출된다.

### 언마운트 (대기 중 unmount)

| 설계 | 호출 횟수 | 타이머 취소 |
|------|-----------|-------------|
| C | 1 | ✗ (언마운트 후 호출됨) |
| D | 0 | ✓ |
| E | 0 | ✓ |

### Enter 제출 (flush)

설계 D만 `flush()` 메서드를 제공한다.

- 즉시 호출: 1회
- 타이머 진행 후 추가 호출: 0회

### 부모 인라인 onSearch 재렌더 (설계 E)

부모가 렌더마다 새 `onSearch` 인라인 함수를 넘기면:

- 200ms 시점: 0회 (타이머 재시작)
- 300ms 시점: 1회
- 마지막 렌더의 onSearch로 호출됨

## 경계 케이스

### 빈 문자열 입력

설계 D와 E 모두 빈 문자열에서는 debounce를 호출하지 않는다.

- 설계 D: `handleChange` 내부에서 `if (value)` 체크
- 설계 E: effect 내부에서 `if (!query) return` early return

### 같은 값 반복 입력

같은 값을 3회 반복 입력해도 1회만 호출된다. 디바운스는 타이머를 재설정할 뿐 중복 제거를 하지 않는다.

### wait=0

`wait=0`으로 디바운스를 만들면 `advance(0)`으로 즉시 호출된다.

### cancel 후 flush

`cancel()` 후 `flush()`를 호출하면 대기 중인 호출이 없으므로 아무것도 실행되지 않는다.

### StrictMode에서 cleanup cancel

development 빌드에서 StrictMode는 effect를 2회 실행한다 (mount → cleanup → mount). 설계 D의 cleanup에서 `debounced.cancel()`을 호출하지만 이는 첫 번째 mount의 타이머만 취소하고, 두 번째 mount에서 새 타이머가 시작되므로 최종 1회 호출된다.

### 디바운스 함수가 throw

디바운스된 함수가 throw하면 에러가 전파되고, 이후 호출은 정상 동작한다. 가짜 시계의 advance에서 콜백이 throw하면 해당 타이머만 제거하고 에러를 재전파한다. 다른 타이머는 영향받지 않는다.

## 헷갈리는 점

### 설계 D의 cleanup cancel이 이후 입력을 막지 않는가?

StrictMode의 cleanup은 첫 번째 mount의 effect만 정리하고, 두 번째 mount에서 새 effect가 실행된다. cleanup에서 `debounced.cancel()`을 호출해도 debounced 함수 자체는 `useMemo`로 고정되어 있으므로 이후 호출에서 다시 타이머를 시작할 수 있다. `cancel()`은 현재 대기 중인 타이머만 취소할 뿐 함수를 무력화하지 않는다.

### 설계 E는 effect deps에 onSearch를 넣어야 하는가?

React의 exhaustive-deps 규칙에 따르면 effect 내부에서 사용하는 모든 props와 state를 deps에 넣어야 한다. `onSearch`를 deps에 넣지 않으면 부모가 `onSearch` 함수를 바꿔도 effect가 재실행되지 않아 stale closure가 발생할 수 있다. 실제 프로젝트에서는 `onSearch`를 `useCallback`으로 감싸거나, 설계 D처럼 ref로 추적하는 것이 더 안정적이다.

### wait=0은 디바운스인가?

`wait=0`은 디바운스가 아니라 배치(batch)에 가깝다. 동일한 이벤트 루프 내에서 여러 호출을 1개로 묶는다. React에서는 대부분 불필요하다.

## 설계 권장 사항

| 설계 | 사용 사례 | 장점 | 단점 |
|------|-----------|------|------|
| A | 사용 금지 | - | 디바운스 무력화 |
| B | 사용 금지 | - | stale closure |
| C | 사용 금지 | - | 언마운트 후 불필요한 호출 |
| D | 커스텀 훅으로 추출 | flush 지원, 세밀한 제어 | 코드 복잡 |
| E | 간단한 케이스 | 코드 간결 | flush 미지원, deps 재시작 |

**권장 순서:**

1. 간단한 디바운스만 필요하다면 설계 E를 사용한다.
2. Enter 키로 즉시 제출하거나 타이머 취소/강제 실행이 필요하다면 설계 D를 커스텀 훅으로 추출한다.
3. 설계 A, B, C는 절대 사용하지 않는다.

## 실행 방법

```bash
# 의존성 설치
npm ci

# 테스트 실행 (24개 테스트, 49개 검증)
npm test

# 데모 실행
npm run demo
```

## 테스트 결과

3회 반복 실행 결과 모두 통과했다.

```
ALL_CHECKS_PASSED
```

24개 테스트 함수에서 49개 검증 (PASS 줄 수)을 수행한다.

## 데모 출력 예시

```
=== React 디바운스 타이머 식별성·언마운트 취소 설계 비교 ===

## 시나리오: 3회 연속 입력 (100ms 간격)
각 설계에서 "a" → "ab" → "abc"를 100ms 간격으로 입력 후 충분한 시간 경과

| 설계 | 호출 횟수 | 마지막 인자 |
|------|-----------|-------------|
| A | 3 | q="abc", cat="books" |
| B | 1 | q="abc", cat="books" |
| C | 1 | q="abc", cat="books" |
| D | 1 | q="abc", cat="books" |
| E | 1 | q="abc", cat="books" |

## 시나리오: category 변경
입력 중 category를 "books" → "music"으로 변경

| 설계 | 200ms 시점 | 300ms 시점 | category | 비고 |
|------|-----------|-----------|----------|------|
| B | 1 | 1 | books |  |
| D | 1 | 1 | music |  |
| E | 0 | 1 | music | 타이머 재시작 |

## 시나리오: 언마운트
입력 후 대기 중 컴포넌트 언마운트

| 설계 | 호출 횟수 | 타이머 취소 |
|------|-----------|-------------|
| C | 1 | ✗ |
| D | 0 | ✓ |
| E | 0 | ✓ |

## 시나리오: Enter 제출 (flush)
설계 D에서 Enter 키로 즉시 제출

즉시 호출: 1회
타이머 진행 후 추가 호출: 0회

## 경계 케이스

### 빈 문자열
설계 D에서 빈 문자열 입력 시 호출 횟수: 0

### 같은 값 반복
같은 값 3회 입력 시 호출 횟수: 1

### wait=0
advance(0) 전 호출 횟수: 0
advance(0) 후 호출 횟수: 1, 마지막 인자: ab

### cancel 후 flush
cancel 후 flush 호출 횟수: 0 (대기 없으므로 0)

### 부모 인라인 onSearch 재렌더 (설계 E)
200ms 시점: 0회, 300ms 시점: 1회
렌더 카운트: 3 (타이머 재시작됨)

=== 비교 완료 ===
```

## 한계

- 이 패키지의 `createDebounce` 함수는 학습용 예제다. 실서비스에는 lodash의 `_.debounce` 같은 검증된 라이브러리를 사용한다.
- 테스트는 jsdom 환경에서 실행되며 실제 브라우저와 차이가 있을 수 있다.
- React 19.3.1과 jsdom 25.0.1 버전에서 확인한 동작이며, 다른 버전에서는 결과가 다를 수 있다.
- 가짜 시계는 `setTimeout`과 `clearTimeout`만 대체하고 `Date.now()`나 `performance.now()`는 대체하지 않는다.

## 실행 환경

- Node.js: v22.23.5 (Node v24.22.1 / npm 11.21.1에서도 49개 검증 모두 통과 확인)
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
- process.env.NODE_ENV: 'development' (모든 스크립트)

## 파일 구성

- `src/debounce.js`: 가짜 시계와 debounce 함수 구현
- `src/debounce-components.js`: 5가지 설계의 커스텀 훅 정의
- `src/test-helpers.js`: jsdom 설정, assert 함수
- `src/debounce.test.js`: 24개 테스트 케이스
- `src/demo.js`: 주요 시나리오 로그 출력
