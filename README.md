# React Atelier

컴포넌트를 짜 보면서 남긴 코드다. 폴더를 열면 README에 어디부터 보면 되는지 적혀 있다.

## 목록

- [react-counter-basics](packages/react-counter-basics/README.md): 증가, 감소 버튼으로 숫자를 바꾼다.
- [usecallback-memo-child-rerender](packages/usecallback-memo-child-rerender/README.md): useCallback으로 감싼 함수를 React.memo 자식에 넘겼을 때 리렌더링 여부를 console.log로 확인하는 예제
- [react-usereducer-unknown-action-default](packages/react-usereducer-unknown-action-default/README.md): useReducer에 정의되지 않은 액션 타입을 dispatch했을 때 default 분기가 실행되고 상태가 유지되는지 console.log로 확인한다.
- [react-number-input-empty-to-zero](packages/react-number-input-empty-to-zero/README.md): number 입력의 onChange에서 빈 문자열이 Number('')로 변환되어 0이 되는 경계 동작을 console.log로 확인한다.
- [react-context-provider-value-rerender](packages/react-context-provider-value-rerender/README.md): Context Provider의 value 객체를 매 렌더마다 새로 만들면 소비자 컴포넌트가 몇 번 리렌더링되는지 console.log로 확인하는 예제
- [react-use-optimistic-failed-action-rollback](packages/react-use-optimistic-failed-action-rollback/README.md): React 19 useOptimistic에서 비동기 액션이 성공하면 낙관적 값이 확정되고 실패하면 롤백되는지, 연속 액션·리스트 추가 등 6가지 케이스를 jsdom 환경의 실행 가능한 테스트로 확인하는 예제
- [react-use-promise-suspense-cache-retry](packages/react-use-promise-suspense-cache-retry/README.md): React 19 use(promise)와 Suspense에서 Promise 식별성에 따른 캐시 동작, 거부된 Promise의 Error Boundary 처리, key 재설정과 캐시 제거를 통한 재시도 등 7가지 케이스를 jsdom 환경의 실행 가능한 테스트로 확인하는 예제
- [react-callback-ref-cleanup-reattach](packages/react-callback-ref-cleanup-reattach/README.md): React 19 콜백 ref의 cleanup 반환과 식별성에 따른 연결·해제 시점, 구독 누수 메커니즘(null 호출 시에도 subscribe 실행) 등 7가지 케이스를 jsdom 환경의 실행 가능한 테스트로 확인하는 예제
- [react-effect-order-parent-child](packages/react-effect-order-parent-child/README.md): 부모와 자식 간 useLayoutEffect와 useEffect 실행 순서를 관찰하고, 순서에 기대는 설계(실패)와 렌더 중 초기화 또는 effect 기반 등록 패턴(성공)을 비교하는 8가지 테스트 케이스 (104개 검증)
- [react-reducer-purity-strictmode-double-invoke](packages/react-reducer-purity-strictmode-double-invoke/README.md): useReducer의 순수성과 StrictMode에서 reducer와 init의 이중 호출 동작을 확인하고, 불순한 reducer(실패)와 순수 reducer + 이벤트 핸들러 id 생성, useEffect 부수효과 분리 설계를 비교하는 24개 테스트 케이스
- [react-html-injection-dangerously-set-inner-html](packages/react-html-injection-dangerously-set-inner-html/README.md): 사용자 입력 HTML을 DOM에 넣는 4가지 설계 (텍스트 자식, 원본 주입, 정화, 구조화 데이터)의 XSS 취약점 차이를 jsdom에서 실제 실행하여 비교하는 21개 테스트 (73개 검증)
- [react-debounce-recreated-timer-unmount-cancel](packages/react-debounce-recreated-timer-unmount-cancel/README.md): 검색 입력 디바운스에서 렌더마다 재생성·stale closure·언마운트 정리 누락 등 실패 설계 3개와 latest ref+cleanup, effect 타이머 성공 설계 2개를 가짜 시계로 비교하는 24개 테스트 (53개 검증)
- [react-undo-redo-history-reducer](packages/react-undo-redo-history-reducer/README.md): 메모 편집기 실행 취소/다시 실행 히스토리에서 future 미삭제·키 입력마다 기록·공유 참조·무제한 길이 등 실패 설계 4개와 group 묶음·reducer 수준 limit·불변 갱신·경계 no-op 성공 설계 1개를 비교하는 37개 테스트 (66개 검증)
- [react-persisted-state-localstorage-sync](packages/react-persisted-state-localstorage-sync/README.md): localStorage 영속 상태 훅에서 마운트 덮어쓰기·첫 커밋 깜빡임·손상 JSON·같은 탭 비동기화·용량 초과 등 실패 설계 5개와 store+useSyncExternalStore 성공 설계 1개를 비교하는 41개 테스트 (119개 검증)
- [react-url-search-state-history-sync](packages/react-url-search-state-history-sync/README.md): URL 쿼리 검색 상태에서 뒤로 가기 stale·pushState without popstate·쓰기 effect history·파싱 실패 설계 4개(+입력 push 선택)와 store+useSyncExternalStore 성공 설계 1개를 비교하는 42개 테스트 (96개 검증)
- [react-drag-drop-zone-state-sync](packages/react-drag-drop-zone-state-sync/README.md): HTML5 Drag & Drop 드롭존에서 boolean 깜빡임·preventDefault 누락·depth 미리셋/음수·무검증 덮어쓰기 실패 설계 4개와 hasFiles·depth 클램프·dropEffect·blur/dragend 리셋·파일 검증 성공 설계 1개를 비교하는 17개 테스트 (77개 검증)
- [react-dirty-form-snapshot-sync](packages/react-dirty-form-snapshot-sync/README.md): 폼 dirty 판정·스냅샷 불변성·props/reset 동기화·비동기 저장 경합·beforeunload 정리에서 boolean flag·mutable baseline·prop overwrite·naive JSON 실패 설계 4개와 recordId 재초기화·정규화 equal·submittedSnapshot baseline 성공 설계 1개를 비교하는 18개 테스트 (102개 검증)
- [react-polling-overlap-visibility-backoff](packages/react-polling-overlap-visibility-backoff/README.md): 폴링 훅에서 setInterval 겹침·순서 역전·hidden 계속 폴링·고정 재시도·언마운트 후 setState 실패 설계 2개와 AbortController·sequence·visibility pause·capped backoff·stop 조건 성공 설계 1개를 가짜 시계로 비교하는 27개 테스트 (82개 검증)
- [react-color-contrast-luminance-composite](packages/react-color-contrast-luminance-composite/README.md): 배지/테마 전경 선택과 WCAG 2 대비에서 RGB 평균·평균차 가독 판정 실패 설계와 sRGB 휘도·알파 합성·정규화 캐시 성공 설계를 비교하는 22개 테스트 (143개 검증)
