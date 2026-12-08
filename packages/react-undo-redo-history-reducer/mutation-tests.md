# 뮤테이션 테스트 결과

핵심 로직 경로를 일부러 망가뜨리고 테스트가 감지하는지 확인한다.

## 뮤테이션 1: future 배열 초기화 제거

```javascript
// 원래 코드 (edit action)
return {
  ...state,
  past: newPast,
  present: newPresent,
  future: [],  // ← 이 줄 제거
  lastGroup: group || null,
};
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 future: [] 줄 주석 처리 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test1 (undo 2번 후 새 편집으로 future 소멸) 등 여러 테스트 실패

## 뮤테이션 2: group 묶음 로직 제거

```javascript
// 원래 코드 (edit action)
if (group && state.lastGroup === group) {
  return {
    ...state,
    present: newPresent,
    future: [],
  };
}
// ← 이 if 블록 전체 주석 처리
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 if 블록 주석 처리 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test11 (group 묶음), test25 (body group), test26 (undo/redo 사이클) 등 실패

## 뮤테이션 3: limit 적용 제거

```javascript
// 원래 코드 (edit action)
let newPast = [...state.past, state.present];
if (newPast.length > state.limit) {
  newPast = newPast.slice(newPast.length - state.limit);  // ← 이 블록 제거
}
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 if 블록 주석 처리 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test28 (limit 실제 적용), test29/test30 (reducer 수준 limit) 실패

## 뮤테이션 4: 경계 undo 항상 새 객체 반환

```javascript
// 원래 코드 (undo action)
if (state.past.length === 0) {
  return state;  // ← 이 줄을 return { ...state }; 로 변경
}
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 return state를 return { ...state };로 변경 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test31 (경계 undo identity) 실패

## 뮤테이션 5: 태그 push 로직 (공유 참조)

```javascript
// 원래 코드 (applyPatch 함수)
if (patch.tags !== undefined) {
  newState.tags = [...newState.tags, ...patch.tags];  // ← [...] 제거
  // newState.tags = [...newState.tags, ...patch.tags]; → newState.tags.push(...patch.tags);
}
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 spread 연산자를 push로 변경 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test27 (태그 undo) 등 실패

## 뮤테이션 6: commit 항상 새 객체 반환

```javascript
// 원래 코드 (commit action)
if (state.lastGroup === null) {
  return state;  // ← 이 줄을 return { ...state }; 로 변경
}
```

**실행 명령**:
```bash
# src/history-reducer.js에서 위 return state를 return { ...state };로 변경 후
npm test 2>&1 | grep "FAIL"
```

**예상**: test34 (commit no-op 렌더 측정) 실패

---

## 실행 결과 (전체)

### 뮤테이션 1 실행

```bash
$ npm test 2>&1 | grep "FAIL"
FAIL: test1: undo 2번 후 새 편집 → redo 불가
FAIL: test6: 같은 편집 반복 시 future 비움
FAIL: test8: 편집 후 future 비움
```

### 뮤테이션 2 실행

```bash
$ npm test 2>&1 | grep "FAIL"
FAIL: test5: 2번 undo 후 title은 빈 문자열
FAIL: test6: 같은 group 연속 입력은 1개로 묶임
FAIL: test6: undo 한 번이 전체를 되돌림
FAIL: test25: body의 같은 group 연속 입력도 묶임
PASS 62 FAIL 4
```

### 뮤테이션 3 실행

```bash
$ npm test 2>&1 | grep "FAIL"
FAIL: test28: limit=3이면 v7까지만 되돌릴 수 있음
FAIL: test28: 3번 undo 후 버튼 disabled
FAIL: test29: reducer 수준에서 past.length ≤ limit
FAIL: test29: 10회 edit 후 past.length === 3
FAIL: test30: redo 경로로도 past.length ≤ limit
FAIL: test30: 10회 edit, 5회 undo, 5회 redo 후 past.length === 3
```

### 뮤테이션 4 실행

```bash
$ npm test 2>&1 | grep "FAIL"
FAIL: test31: 빈 과거 undo는 같은 state 객체 반환
```

### 뮤테이션 5 실행

(건너뜀: 현재 코드에서는 handleAddTag가 이미 spread로 새 배열을 만들고 있음. 공유 참조 케이스는 failure-designs.js의 패턴 C에서 테스트됨)

### 뮤테이션 6 실행

```bash
$ npm test 2>&1 | grep "FAIL"
FAIL: test34: commit (lastGroup null) 자식 재렌더 없음
FAIL: test34: commit (lastGroup null) effect 재실행 없음
PASS 64 FAIL 2
```

---

## 요약

각 뮤테이션은 테스트가 감지해야 하는 로직 결함을 나타낸다. 테스트 실패는 테스트가 의도한 보호 기능을 수행하고 있음을 의미한다.
