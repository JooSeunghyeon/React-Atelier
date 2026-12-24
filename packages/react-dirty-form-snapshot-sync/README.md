# React 폼 dirty 스냅샷 동기화·비동기 저장 설계 비교

폼의 dirty 판정, 스냅샷 불변성, props/reset 동기화, 비동기 저장 경합, `beforeunload` 정리를 어디서 놓치고 어떤 설계가 막는지를 비교하는 예제다. jsdom + react-dom/client createRoot + act로 실제 렌더한다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

- 변경 핸들러에서 `isDirty = true`만 올리면 필드를 초기값으로 되돌려도 왜 dirty가 남는가?
- `initialValues` 참조를 baseline으로 두고 nested 필드를 제자리 변경하면 왜 dirty가 false로 보이는가?
- `useEffect(..., [initialValues])`로 draft를 맞추면 같은 `recordId`의 inline 객체 재렌더에서 미저장 편집이 왜 사라지는가?
- `JSON.stringify` dirty 판정과 저장 완료 시 최신 draft로 baseline을 덮으면 키 순서·저장 중 편집에서 무엇이 깨지는가?
- recordId 기준 재초기화 + 정규화 equal + submittedSnapshot baseline + beforeunload 가드는 위 문제를 어떻게 막나?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 1: `BooleanFlagDirtyForm`

변경 핸들러에서 `isDirty = true`만 설정한다. title을 바꾼 뒤 초기값으로 되돌려도 `isDirty === true`가 남는다. 실제 값 동등성과 flag가 어긋난다.

### 실패 2: `MutableSnapshotRefForm`

`initialValues` 참조를 ref/state에 그대로 두고 `notifications.email` 토글·`tags.push(...)`처럼 제자리 변경한다. baseline이 함께 오염되어 편집 후에도 `isDirty === false`로 보인다. 원본 `initialValues` 배열/객체도 함께 바뀐다.

### 실패 3: `PropOverwriteDirtyForm`

`useEffect(..., [initialValues])`에서 draft와 baseline을 항상 덮어쓴다. 부모가 같은 `recordId`로 새 inline `initialValues` 객체를 넘기면 미저장 편집이 조용히 사라진다.

### 실패 4: `NaiveJsonStringifyDirtyForm`

`JSON.stringify(draft) !== JSON.stringify(baseline)`로 dirty를 본다. 키 순서만 달라도 오탐하고, 배열의 `undefined`는 `null`로 직렬화되어 생략과 달라진다. 비동기 저장이 끝나면 제출 스냅샷이 아니라 완료 시점의 최신 draft로 baseline을 덮어, 저장 중 추가 편집까지 clean으로 처리한다.

### 성공: `SafeDirtyFormSync`

- 마운트 시 `initialValues`를 깊은 복사해 baseline/draft를 만들고, `recordId`(또는 `serverVersion`)가 바뀔 때만 재초기화한다. 같은 recordId의 inline 객체 재렌더는 draft를 유지한다.
- `isDirty = !areFormSnapshotsEqual(draft, baseline)`로 파생한다. 스칼라·중첩 email·tags를 되돌리면 즉시 clean이다.
- 외부에서 `initialValues`를 변이해도 draft/baseline은 격리된다. 키 순서·`undefined` 키는 정규화로 동등 처리한다.
- `save()`는 중복 저장을 막고, `submittedSnapshot = cloneFormSnapshot(draft)`를 만든 뒤 `onSave`를 기다린다. 성공 시 baseline은 submittedSnapshot만 반영한다. 저장 중 추가 편집이 있으면 dirty가 유지된다. 거부 시 draft/baseline을 보존하고 `saveError`를 노출한다.
- `isDirty === true`일 때만 `window` `beforeunload` 리스너를 등록하고, clean이 되거나 언마운트되면 제거한다.

## 설계 비교 표

같은 시나리오의 실제 결과다 (`npm run demo`).

### 필드 되돌리기

| 설계 | 결과 |
|------|------|
| BooleanFlagDirtyForm | dirty=true (되돌린 뒤에도 true) |
| SafeDirtyFormSync | dirty=false (되돌리면 false) |

### nested 제자리 변경

| 설계 | 결과 |
|------|------|
| MutableSnapshotRefForm | dirty=false, originalTags 오염 |
| SafeDirtyFormSync | dirty=true, originalTags 유지 |

### 같은 recordId inline initialValues 재렌더

| 설계 | 결과 |
|------|------|
| PropOverwriteDirtyForm | title=Draft!, dirty=false (편집 소실) |
| SafeDirtyFormSync | title=Keep me, dirty=true (편집 유지) |

### JSON.stringify / 저장 중 편집

| 설계 | 결과 |
|------|------|
| Naive JSON.stringify | 키 순서 equal=false / normalize equal=true |
| NaiveJsonStringifyDirtyForm | mid-save 후 dirty=false |
| SafeDirtyFormSync | mid-save 후 dirty=true |

## 헷갈리는 점

- dirty flag를 이벤트로만 올리면 “값이 같은지”와 어긋난다. 파생 값으로 비교하는 편이 안전하다.
- baseline에 props 참조를 그대로 두면 nested mutate가 기준선까지 바꾼다. 항상 clone이 필요하다.
- `initialValues` 객체 정체성 변화와 “서버 레코드가 바뀜”은 다르다. 재초기화 키는 `recordId`/`serverVersion`이어야 한다.
- 비동기 저장 완료 시 최신 draft로 baseline을 덮으면 저장 중 입력이 유실된 것처럼 clean이 된다. 제출 스냅샷만 확정해야 한다.

## 한계

- 학습용 구현이며 jsdom 기준이다. 실제 브라우저의 native beforeunload UX·확인 대화상자는 OS/브라우저마다 다르다.
- 필드 단위 에러, 스키마 검증, 충돌 병합 UI, 오프라인 큐는 다루지 않는다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 파일 구성

```
src/
  dirty-form-sync.js        # clone/normalize/equal + 실패 4 + 성공 1 설계
  dirty-form-sync.test.js   # jsdom + act 테스트
  dirty-form-sync-demo.js   # 설계 비교 요약 출력
```

## 실행 방법

```bash
npm install
npm test
npm run demo
```

## 테스트 결과

PASS 102 FAIL 0 (테스트 함수 18개, 검증 102개). 예상하지 못한 console.error는 0이다. 연속 2회 실행 결과가 동일하다.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
