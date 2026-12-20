# React HTML5 Drag & Drop 드롭존 상태 동기화·파일 검증 설계 비교

파일 드롭존에서 HTML5 Drag & Drop 이벤트로 `isDragging`을 맞추고 드롭 파일을 받을 때, 어디서 상태가 어긋나고 어떤 설계가 막는지를 비교하는 예제다. jsdom + react-dom/client createRoot + act로 실제 렌더한다. `DragEvent` 대신 cancelable `Event`에 `dataTransfer`를 붙여 디스패치한다. process.env.NODE_ENV는 development, globalThis.IS_REACT_ACT_ENVIRONMENT는 true다. 각 결과는 실제 실행 값으로 테스트에 고정했다.

## 질문

- boolean `isDragging`만 `dragenter`/`dragleave`로 토글하면 자식 요소로 들어갈 때 왜 깜빡이는가?
- `onDragOver`에서 `preventDefault()`를 빼면 드롭이 왜 안 되는가?
- depth 카운터를 `drop`에서 리셋하지 않거나 0 미만으로 내려가면 무엇이 깨지는가?
- 파일 여부와 MIME/확장자/크기/개수를 검증하지 않으면 어떤 상태가 남는가?
- `hasFiles` + depth 클램프 + `preventDefault`/`dropEffect` + drop/dragend/blur 리셋 + 검증은 위 문제를 어떻게 막나?

## 확인한 내용

jsdom 환경에서 React 19 (react 19.3.1, react-dom 19.3.1, jsdom 25.0.1)로 실행한 결과다.

### 실패 1: `BooleanDragZone`

`onDragEnter`에서 `isDragging=true`, `onDragLeave`에서 `false`만 토글한다.

포인터가 드롭존 컨테이너에서 중첩 자식(`span`/`p`)으로 들어가면 `dragenter(child)` 다음 `dragleave(parent)`가 온다. boolean만 쓰면 leave에서 바로 `false`가 되어, 아직 존 안인데도 하이라이트가 꺼진다.

### 실패 2: `NoPreventDefaultDropZone`

`onDragOver`에서 `e.preventDefault()`를 호출하지 않는다. 디스패치한 `dragover`의 `defaultPrevented === false`다. 브라우저는 드롭을 허용하지 않고 파일 열기/탐색 같은 기본 동작으로 갈 수 있다.

### 실패 3: `CounterNoDropResetZone`

`dragenter`/`dragleave`로 depth를 올리거나 내리지만,

- `drop`에서 `depthRef`를 0으로 돌리지 않는다. 중첩(`depth === 2`)에서 drop하면 `isDragging`이 true에 남는다.
- leave 때 `Math.max(0, …)`로 클램프하지 않는다. enter 없는 `dragleave`는 depth를 `-1`로 만들고, 다음 `dragenter`는 depth `0`이라 `depth === 1` 활성화에 실패한다.

### 실패 4: `UnvalidatedDropZone`

`dataTransfer.types: ['text/plain']`, `files: []` 같은 비파일 드래그에도 `isDragging`을 켠다. 드롭 시 MIME/확장자/크기/개수를 보지 않고 `files`를 그대로 넣어, 이전에 받은 유효 파일을 잘못된 파일로 덮어쓴다.

### 성공: `SafeDropZone`

- `hasFiles(dataTransfer)`로 `types`에 `'Files'`가 있을 때만 드래그 상태를 켠다.
- `depthRef`는 leave 때 `Math.max(0, depthRef.current - 1)`로 클램프한다.
- `onDragOver`에서 `e.preventDefault()`를 호출하고 `dataTransfer.dropEffect`를 `'copy'`(비파일/disabled면 `'none'`)로 둔다.
- `drop`, window `dragend`, window `blur`에서 `depthRef=0`·`isDragging=false`로 즉시 리셋한다. effect cleanup으로 리스너를 제거해 StrictMode 이중 마운트에도 최종 리스너 순증분이 1이다.
- `accept`(MIME/확장자), `maxSizeBytes`, `maxFiles`로 검증한다. 거부 시 구조화 `rejections`만 갱신하고 이전에 수용한 `files`는 유지한다. 빈 files 드롭은 `reason: 'empty'`다.

## 설계 비교 표

같은 시나리오의 실제 결과다 (`npm run demo`).

### 자식 요소로 포인터 이동

| 설계 | 결과 |
|------|------|
| BooleanDragZone | dragging=false (깜빡임) |
| SafeDropZone | dragging=true, depth=1 |

### dragover preventDefault

| 설계 | 결과 |
|------|------|
| NoPreventDefaultDropZone | defaultPrevented=false |
| SafeDropZone | defaultPrevented=true, dropEffect=copy |

### 중첩(depth=2)에서 drop

| 설계 | 결과 |
|------|------|
| CounterNoDropResetZone | depth=2, dragging=true (고착) |
| SafeDropZone | depth=0, dragging=false, files 수용 |

### stray dragleave 후 enter

| 설계 | 결과 |
|------|------|
| CounterNoDropResetZone | depth=0, dragging=false (활성화 실패) |
| SafeDropZone | depth=1, dragging=true |

### text/plain + 잘못된 파일

| 설계 | 결과 |
|------|------|
| UnvalidatedDropZone | text에도 dragging=true, evil.exe로 덮어씀 |
| SafeDropZone | text 무시, 거부 후 기존 ok.png 유지 |

## 헷갈리는 점

- HTML5 DnD에서 자식으로 들어가면 leave(parent)가 먼저 보이는 것처럼 정상이다. boolean 토글이 아니라 depth(또는 `relatedTarget` 포함 여부)가 필요하다.
- `dragover`에서 `preventDefault`를 해야 드롭 타깃이 된다. `drop`만 prevent해도 부족하다.
- `pushState`와 달리 DnD의 `dragend`/`blur`는 창 포커스 이탈·드래그 취소 시 하이라이트 잔상을 지우는 용도다.
- jsdom의 네이티브 `DataTransfer`/`DragEvent`는 제한적이라, 테스트는 mock `dataTransfer`를 이벤트에 붙여 검증한다.

## 한계

- 학습용 구현이며 jsdom mock DnD 기준이다. 실제 브라우저의 OS 파일 드래그 UI·커서 모양은 확인하지 않았다.
- `relatedTarget` 기반 contains 검사, 키보드 접근성, 클릭 파일 선택 input, 업로드 네트워크는 다루지 않는다.
- 외부 라이브러리는 react, react-dom, jsdom만 사용한다.

## 파일 구성

```
src/
  drag-drop-zone.js        # 실패 4 + 성공 1 설계, hasFiles/validate 헬퍼
  drag-drop-zone.test.js   # jsdom + act 테스트
  drag-drop-zone-demo.js   # 설계 비교 요약 출력
```

## 실행 방법

```bash
npm install
npm test
npm run demo
```

## 테스트 결과

PASS 77 FAIL 0 (테스트 함수 17개). 예상하지 못한 console.error는 0이다.

## 실행 환경

에이전트 환경에서 확인:
- Node.js: v22.24.0
- npm: 10.9.9
- react: 19.3.1
- react-dom: 19.3.1
- jsdom: 25.0.1
