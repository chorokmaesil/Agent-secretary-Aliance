# Agent Alliance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 여러 AI 서비스(Pickle, Dots/ChatGPT, Muse/Meta AI, Claude Duet)에 로그인해 두고, 한 프롬프트로 지침을 붙여 동시에 명령을 보내는 Windows 데스크톱 앱.

**Architecture:** 핵심 로직(`src/core`)은 Electron과 무관한 순수 TypeScript로 만들고 Vitest로 테스트한다. 서비스마다 어댑터 하나를 두며, 1차는 서비스별 세션이 분리된 웹뷰에 입력을 주입하는 `WebviewAdapter`다. Electron main이 웹뷰와 IPC를 연결하고, React renderer가 프로토타입 UI를 구현한다.

**Tech Stack:** Electron, TypeScript, React, Vite, Vitest, @testing-library/react, electron-builder (NSIS + AppX/MSIX for Microsoft Store)

**Spec:** `docs/superpowers/specs/2026-12-21-agent-alliance-design.md` (UI 프로토타입: https://claude.ai/artifact/EPpNVqc7AzcnEZny3prwG3)

## Global Constraints

- 목표는 상용 버전과 Microsoft Store 배포. 플랫폼은 Windows(스토어용 MSIX, 직접 배포용 NSIS exe). 개발 컨테이너는 Linux이므로 `core`와 renderer는 여기서 테스트하고, Electron 실행과 exe 빌드는 Windows에서 확인한다.
- 서버, 계정, 클라우드 저장 없음. 로컬에는 지침 파일(JSON)과 대화 바로가기 인덱스(서비스, 제목, 시각, 대화 주소)만 저장한다.
- 로그인 비밀번호는 앱이 받지 않는다. 서비스별 세션은 `persist:<agentId>` 파티션으로 분리한다.
- 답변 내용은 수집·저장하지 않는다(결과는 서비스 화면에서 확인).
- 전송 내용 순서는 `공통 지침 → 에이전트 지침 → 명령`.
- 상태는 `IDLE` / `RUNNING` / `로그인 필요`만 사용한다(진행률 % 없음).
- 삭제된 대화 안내 문구는 정확히 `원본 대화가 삭제되어 불러올 수 없습니다`.
- UI 문구는 한국어. 에이전트 id는 `pickle` | `dots` | `muse` | `duet`.

## Review Focus

테스트가 없으면 가장 잘 깨질 입력과 상황이다. 각 항목의 테스트는 담당 Task에 들어 있다.

1. 명령이 비어 있거나 공백뿐이면 아무 곳에도 전송하지 않는다. (Task 1)
2. 지침 파일 JSON이 깨졌으면 앱이 죽지 않고 기본 지침으로 복구하며, 깨진 원본은 `.bak`으로 보존한다. (Task 2)
3. 명령에 따옴표, 백틱, `${}`, 줄바꿈이 있어도 입력창에 글자 그대로 들어간다. (Task 4)
4. 세션 만료로 로그인이 풀려 있으면 그 에이전트만 `not-logged-in`으로 건너뛰고 나머지는 계속 전송한다. (Task 4, 5)
5. 서비스 화면이 바뀌어 selector를 못 찾으면 `selector-missing` 오류를 에이전트별로 표시하고 다른 에이전트는 계속한다. (Task 4, 6)

---

## File Structure

```
agent-alliance/
  package.json  tsconfig.json  vite.config.ts  vitest.config.ts  electron-builder.yml
  src/core/types.ts                  공용 타입
  src/core/compose.ts                지침 합치기
  src/core/instructions-store.ts     지침 JSON 로드/저장/복구
  src/core/conversation-index.ts     대화 바로가기 인덱스
  src/core/adapters/adapter.ts       AgentAdapter 인터페이스
  src/core/adapters/webview-adapter.ts  웹뷰 주입 어댑터 (WebviewDriver 주입)
  src/core/adapters/selectors.json   서비스별 주소/selector
  src/core/dispatch.ts               여러 에이전트에 전송, 결과 취합
  src/main/main.ts  src/main/ipc.ts  src/main/electron-driver.ts   Electron 쪽
  src/preload/preload.ts             renderer에 노출하는 API
  src/renderer/  index.html  main.tsx  App.tsx  screens/*.tsx  Console 등
  tests/core/*.test.ts  tests/renderer/*.test.tsx
```

### Task 1: 프로젝트 골격과 지침 합치기

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `src/core/types.ts`, `src/core/compose.ts`
- Test: `tests/core/compose.test.ts`

**Interfaces:**
- Produces (`types.ts`): `type AgentId = 'pickle'|'dots'|'muse'|'duet'`; `interface InstructionEntry { on: boolean; text: string }`; `type InstructionSet = Record<'common'|AgentId, InstructionEntry>`; `interface PromptPart { label: string; text: string }`
- Produces (`compose.ts`): `composeParts(set: InstructionSet, agent: AgentId, command: string): PromptPart[]` — 켜져 있고 비어 있지 않은 공통 지침, 에이전트 지침, 명령 순으로 반환. 라벨은 `공통 지침`, `<Name> 지침`, `명령`. `flatten(parts: PromptPart[]): string` — 텍스트를 빈 줄 하나(`\n\n`)로 이어 붙임.
- Produces: `isBlankCommand(command: string): boolean`

- [ ] **Step 1: 골격 만들기.** `git init`, `npm init`, `typescript`, `vitest`를 dev 의존성으로 설치하고 `npm test`가 `vitest run`을 실행하게 한다. 이후 Task에서 쓰는 Electron, React, Vite 의존성도 이 단계에서 함께 설치한다.
- [ ] **Step 2: 실패하는 테스트 작성** (`tests/core/compose.test.ts`)
  - `composeParts_orders_common_agent_command`: 공통 켜짐, dots 켜짐이면 라벨 순서가 `['공통 지침','Dots 지침','명령']`
  - `composeParts_skips_disabled_or_empty`: 공통이 `on:false`이고 dots 텍스트가 공백이면 결과는 `['명령']`뿐
  - `flatten_joins_with_blank_line`: `flatten([{label:'a',text:'X'},{label:'b',text:'Y'}]) === 'X\n\nY'`
  - `isBlankCommand`: `''`, `'   '`, `'\n'`은 true, `'a'`는 false
- [ ] **Step 3: 실패 확인.** Run: `npx vitest run tests/core/compose.test.ts` → FAIL (모듈 없음)
- [ ] **Step 4: 구현.** 위 시그니처대로 `types.ts`, `compose.ts` 작성.
- [ ] **Step 5: 통과 확인.** 같은 명령 → PASS
- [ ] **Step 6: 커밋.** `git add . && git commit -m "scaffold project and prompt composition"`

### Task 2: 지침 저장소

**Files:**
- Create: `src/core/instructions-store.ts`
- Test: `tests/core/instructions-store.test.ts`

**Interfaces:**
- Consumes: `InstructionSet` (Task 1)
- Produces: `DEFAULT_INSTRUCTIONS: InstructionSet` (프로토타입의 지침 5개 기본 문구, 전부 `on:true`); `class InstructionsStore { constructor(filePath: string); load(): InstructionSet; save(set: InstructionSet): void }` — Node `fs` 사용. 파일이 없으면 기본값 반환.

- [ ] **Step 1: 실패하는 테스트 작성** (임시 폴더 사용)
  - `load_returns_defaults_when_file_missing`
  - `save_then_load_roundtrip`
  - `load_recovers_from_corrupt_json`: 파일 내용이 `{broken`이면 `load()`가 `DEFAULT_INSTRUCTIONS`를 반환하고(던지지 않음), `<filePath>.bak`에 깨진 원본이 남는다. **(Review Focus 2)**
  - `load_fills_missing_agent_keys`: 파일에 `common`만 있으면 나머지 4개는 기본값으로 채워진다.
- [ ] **Step 2: 실패 확인.** Run: `npx vitest run tests/core/instructions-store.test.ts` → FAIL
- [ ] **Step 3: 구현.** 저장은 임시 파일에 쓴 뒤 rename으로 교체해 저장 중 손상을 막는다.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋.** `git commit -am "add instructions store with corrupt-file recovery"`

### Task 3: 대화 바로가기 인덱스

**Files:**
- Create: `src/core/conversation-index.ts`
- Test: `tests/core/conversation-index.test.ts`

**Interfaces:**
- Consumes: `AgentId` (Task 1)
- Produces: `interface ConversationRef { id: string; agent: AgentId; title: string; url: string; at: string }` (`at`은 ISO 시각); `class ConversationIndex { constructor(filePath: string); list(): ConversationRef[]` (최신순); `add(ref: Omit<ConversationRef,'id'>): ConversationRef` (같은 `agent`+`url`이면 새로 만들지 않고 기존 항목의 `at`만 갱신); `remove(id: string): void }`
- Produces: `const GONE_MESSAGE = '원본 대화가 삭제되어 불러올 수 없습니다'`

- [ ] **Step 1: 실패하는 테스트 작성**
  - `add_assigns_id_and_lists_newest_first`
  - `add_same_agent_and_url_updates_instead_of_duplicating`
  - `remove_deletes_ref_and_persists`: 새 인스턴스로 다시 읽어도 삭제 상태 유지
  - `store_contains_no_message_content`: 저장 파일의 JSON 키가 `id, agent, title, url, at`뿐이다(답변 본문 비저장 제약).
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현.** JSON 파일 저장. 손상 시 빈 목록으로 복구하고 `.bak`을 남기는 방식은 Task 2와 같다(공용 헬퍼가 필요하면 `src/core/json-file.ts`로 뽑는다).
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋.** `git commit -am "add conversation shortcut index"`

### Task 4: 어댑터 인터페이스와 웹뷰 어댑터

**Files:**
- Create: `src/core/adapters/adapter.ts`, `src/core/adapters/webview-adapter.ts`, `src/core/adapters/selectors.json`
- Test: `tests/core/webview-adapter.test.ts`

**Interfaces:**
- Consumes: `AgentId`
- Produces (`adapter.ts`):
  - `type SendResult = { ok: true; conversationUrl: string } | { ok: false; reason: 'not-logged-in' | 'selector-missing' | 'error'; detail?: string }`
  - `type OpenResult = 'ok' | 'gone'`
  - `interface AgentAdapter { readonly id: AgentId; isLoggedIn(): Promise<boolean>; send(text: string): Promise<SendResult>; isRunning(): Promise<boolean>; openConversation(url: string): Promise<OpenResult> }`
- Produces (`webview-adapter.ts`): `interface WebviewDriver { loadURL(url: string): Promise<void>; currentURL(): string; execute<T>(script: string): Promise<T> }`; `interface ServiceSelectors { homeUrl: string; loggedInProbe: string; input: string; sendButton: string; generating: string; notFoundProbe: string }`; `class WebviewAdapter implements AgentAdapter { constructor(id: AgentId, driver: WebviewDriver, selectors: ServiceSelectors) }`
- Produces (`selectors.json`): `Record<AgentId, ServiceSelectors>`. 이 Task에서는 형식이 맞는 임시 값(`TODO-verify`)을 넣는다. 실제 값은 Task 7에서 채운다.

동작 규칙: `send`는 먼저 `loggedInProbe`로 로그인 여부를 확인한다. 로그인이 안 되어 있으면 입력하지 않고 `not-logged-in`을 반환한다. 입력창을 찾지 못하면 `selector-missing`을 반환한다. 텍스트는 주입 스크립트에 `JSON.stringify(text)`로만 넣고 문자열 이어 붙이기는 하지 않는다. 입력은 `value` 대입과 `input` 이벤트 발생으로 처리한다. 전송 후 `currentURL()`을 `conversationUrl`로 반환한다. `openConversation`은 `loadURL` 뒤 `notFoundProbe`가 참이면 `'gone'`을 반환한다.

- [ ] **Step 1: 실패하는 테스트 작성** (`FakeDriver`: `execute`가 스크립트 문자열을 기록하고 미리 정한 응답을 반환)
  - `send_returns_not_logged_in_without_injecting`: 프로브 응답이 false이면 `{ok:false,reason:'not-logged-in'}`이고 입력 스크립트가 실행되지 않았다. **(Review Focus 4)**
  - `send_returns_selector_missing_when_input_not_found` **(Review Focus 5)**
  - `send_embeds_text_via_json_stringify`: 명령이 ``a"b`c${x}\n줄`` 일 때 실행된 스크립트에 `JSON.stringify` 결과가 그대로 들어 있고, 스크립트를 파싱했을 때 구문 오류가 없다. **(Review Focus 3)**
  - `send_ok_returns_current_url`
  - `openConversation_returns_gone_when_not_found_probe_true`, `openConversation_returns_ok_otherwise`
  - `isRunning_reflects_generating_selector`
- [ ] **Step 2: 실패 확인.** Run: `npx vitest run tests/core/webview-adapter.test.ts` → FAIL
- [ ] **Step 3: 구현.** 인터페이스와 규칙대로 작성.
- [ ] **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋.** `git commit -am "add agent adapter interface and webview adapter"`

### Task 5: 전송 오케스트레이션

**Files:**
- Create: `src/core/dispatch.ts`
- Test: `tests/core/dispatch.test.ts`

**Interfaces:**
- Consumes: `AgentAdapter`, `SendResult`, `InstructionSet`, `composeParts`, `flatten`, `isBlankCommand`, `ConversationIndex`
- Produces: `interface DispatchDeps { adapters: Record<AgentId, AgentAdapter>; instructions: () => InstructionSet; conversations: ConversationIndex; now: () => string }`; `type DispatchOutcome = { agent: AgentId; result: SendResult }`; `dispatch(deps: DispatchDeps, targets: AgentId[], command: string): Promise<DispatchOutcome[]>`

규칙: 빈 명령이면 아무 어댑터도 호출하지 않고 `[]`을 반환한다. 대상별 전송은 병렬로 하고, 한 에이전트가 실패하거나 예외를 던져도 다른 에이전트 전송은 계속한다(예외는 `{ok:false,reason:'error'}`로 변환). 성공하면 `conversations.add`로 `{agent,title: 명령 앞 22자, url: conversationUrl, at: now()}`를 저장한다.

- [ ] **Step 1: 실패하는 테스트 작성** (가짜 어댑터)
  - `blank_command_calls_no_adapter` **(Review Focus 1)**
  - `sends_flattened_prompt_in_order`: 어댑터가 받은 텍스트가 `flatten(composeParts(...))`와 같다.
  - `one_failure_does_not_stop_others`: pickle은 `not-logged-in`, dots는 성공 → 결과 2개, dots 대화가 인덱스에 추가됨 **(Review Focus 4)**
  - `adapter_throw_becomes_error_result`
  - `title_is_first_22_chars`
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 구현** → **Step 4: 통과 확인** → PASS
- [ ] **Step 5: 커밋.** `git commit -am "add multi-agent dispatch"`

### Task 6: Electron 셸과 IPC

**Files:**
- Create: `src/main/main.ts`, `src/main/ipc.ts`, `src/main/electron-driver.ts`, `src/preload/preload.ts`, `electron-builder.yml`
- Modify: `package.json` (`main`, `dev`, `build`, `dist` 스크립트)
- Test: `tests/main/ipc.test.ts` (IPC 핸들러는 Electron 없이 테스트할 수 있게 함수로 분리)

**Interfaces:**
- Consumes: Task 2~5의 모든 공개 API
- Produces (`electron-driver.ts`): `class ElectronDriver implements WebviewDriver` — 에이전트별 `WebContentsView`(파티션 `persist:<agentId>`)를 감싼다. `loadURL`, `currentURL`, `execute`는 `webContents`의 같은 이름 메서드에 위임.
- Produces (`ipc.ts`): `createHandlers(deps): { 'agents:status': () => Promise<AgentStatus[]>; 'agents:send': (targets: AgentId[], command: string) => Promise<DispatchOutcome[]>; 'agents:show': (id: AgentId) => void; 'instructions:get': () => InstructionSet; 'instructions:set': (s: InstructionSet) => void; 'conversations:list': () => ConversationRef[]; 'conversations:open': (id: string) => Promise<'ok'|'gone'>; 'conversations:remove': (id: string) => void }`; `interface AgentStatus { id: AgentId; loggedIn: boolean; running: boolean }`
- Produces (`preload.ts`): `window.api`에 위 핸들러를 같은 이름·시그니처로 노출(`contextIsolation: true`, `nodeIntegration: false`).

- [ ] **Step 1: 실패하는 테스트 작성** (`tests/main/ipc.test.ts`, 가짜 deps)
  - `agents_status_reports_login_and_running_per_agent`
  - `conversations_open_returns_gone_and_does_not_remove_automatically`: `'gone'`이어도 인덱스 항목은 사용자가 `remove`할 때까지 유지
  - `instructions_set_persists_via_store`
- [ ] **Step 2: 실패 확인** → FAIL
- [ ] **Step 3: 핸들러 구현.** 이후 `main.ts`에서 창 하나와 에이전트별 `WebContentsView`를 만들고, `agents:show`는 해당 뷰를 창 오른쪽 영역에 표시하며, 저장 파일은 `app.getPath('userData')` 아래 `instructions.json`과 `conversations.json`에 둔다.
- [ ] **Step 4: 통과 확인.** Run: `npx vitest run tests/main` → PASS. 그리고 `npx tsc --noEmit`이 오류 없이 끝나는지 확인.
- [ ] **Step 5: 커밋.** `git commit -am "add electron shell and ipc handlers"`
- [ ] **Step 6: Windows 수동 확인 (여기서는 자동화 불가).** `npm run dev`로 창이 뜨고 카드가 나타나며, 서비스 1개의 로그인 창이 열려 로그인되는지 사용자가 확인한다. 결과를 사용자에게 받아 다음 Task로 진행한다.

### Task 7: Renderer UI (프로토타입 이식)

**Files:**
- Create: `src/renderer/index.html`, `src/renderer/main.tsx`, `src/renderer/App.tsx`, `src/renderer/screens/Overview.tsx`, `Agents.tsx`, `Instructions.tsx`, `Conversations.tsx`, `Console.tsx`, `src/renderer/api.ts`
- Modify: `vite.config.ts`
- Test: `tests/renderer/overview.test.tsx`, `tests/renderer/conversations.test.tsx`

**Interfaces:**
- Consumes: `window.api` (Task 6 시그니처). `src/renderer/api.ts`는 `window.api`를 타입과 함께 꺼내 주는 얇은 래퍼이며 테스트에서 가짜로 교체한다.
- Produces: `<App />`. 화면 구성·문구·색은 프로토타입(링크)과 같게 한다.

- [ ] **Step 1: 실패하는 테스트 작성**
  - `overview_send_calls_api_with_selected_agents`: 대상 2명 선택 후 보내기 → `api.send`가 선택한 id 배열과 입력한 명령으로 호출됨
  - `overview_blank_command_shows_message_and_does_not_call_api`: `명령을 입력해 주세요.` **(Review Focus 1)**
  - `overview_shows_per_agent_failure_reason`: `not-logged-in` → 해당 카드에 `로그인 필요`, `selector-missing` → `서비스 화면이 바뀌어 입력창을 찾지 못했습니다`를 표시하고 나머지 결과는 정상 표시 **(Review Focus 4, 5)**
  - `conversations_gone_shows_exact_notice_and_offers_cleanup`: `api.open`이 `'gone'`이면 `원본 대화가 삭제되어 불러올 수 없습니다`와 `바로가기 정리` 버튼이 보이고, 버튼을 누르면 `api.remove` 호출
- [ ] **Step 2: 실패 확인.** Run: `npx vitest run tests/renderer` → FAIL
- [ ] **Step 3: 구현.** 프로토타입의 상태·레이아웃을 React로 옮긴다. 상태 칩은 `agents:status`를 2초 간격으로 폴링해서 갱신한다. 미리보기 영역은 `composeParts`를 renderer에서 직접 호출한다.
- [ ] **Step 4: 통과 확인** → PASS. 그리고 `npx tsc --noEmit` 오류 없음.
- [ ] **Step 5: 커밋.** `git commit -am "port prototype UI to React renderer"`

### Task 8: 실서비스 selector 채우기와 exe 빌드

**Files:**
- Modify: `src/core/adapters/selectors.json`
- Create: `docs/windows-checklist.md`

이 Task는 서비스별 실제 화면에서만 확인할 수 있어 Windows에서 사용자와 함께 진행한다. (서비스 약관상 자동 입력이 허용되는지는 사용자가 먼저 확인한다.)

- [ ] **Step 1: 서비스 1개 선택(권장: Dots/ChatGPT).** 앱에서 로그인한 뒤, 개발자 도구로 `loggedInProbe`, `input`, `sendButton`, `generating`, `notFoundProbe`를 찾아 `selectors.json`에 넣는다.
- [ ] **Step 2: 수동 확인.** 명령 전송 → 입력창에 지침과 명령이 그대로 들어가고 전송됨 → 대화 바로가기가 생김 → 새 창에서 불러오기 → 대화를 서비스에서 지운 뒤 불러오면 삭제 안내가 나옴. 결과를 `docs/windows-checklist.md`에 기록한다.
- [ ] **Step 3: 나머지 3개 서비스에 같은 절차 반복.** 서비스별로 한 번에 하나씩, 각각 커밋한다. 공식 API가 확인된 서비스는 별도 계획으로 어댑터를 추가한다.
- [ ] **Step 4: exe 빌드.** Windows에서 `npm run dist` → `release/` 안에 설치 파일이 생기고 설치 후 실행되는지 확인.
- [ ] **Step 5: 커밋.** `git commit -am "fill service selectors and add windows checklist"`

### Task 9: Microsoft Store 패키징과 상용 준비

**Files:**
- Modify: `electron-builder.yml` (`appx` 타깃 추가), `package.json` (`dist:store` 스크립트)
- Create: `docs/privacy-policy.md`, `docs/store-listing.md`, `build/appx/` 아이콘 세트

**Interfaces:**
- Consumes: Task 6의 빌드 설정
- Produces: `npm run dist:store` → `release/*.appx` (MSIX). 스토어 빌드에서는 자체 자동 업데이트를 넣지 않는다.

- [ ] **Step 1: 사용자에게 받을 값.** Partner Center에서 예약한 `identityName`, `publisher`(CN=...), `publisherDisplayName`. 값이 오기 전에는 `electron-builder.yml`에 `TODO-partner-center`로 두고 빌드 스크립트가 이 값을 발견하면 실패하게 한다.
- [ ] **Step 2: 실패하는 테스트 작성** (`tests/build/store-config.test.ts`): `electron-builder.yml`을 읽어 `appx.identityName`, `appx.publisher`, `appx.publisherDisplayName`이 비어 있지 않고 `TODO`를 포함하지 않으면 통과. 값이 올 때까지 이 테스트는 `it.skip`이 아니라 `dist:store` 사전 점검 스크립트(`scripts/check-store-config.mjs`)로 실행한다.
- [ ] **Step 3: 개인정보처리방침과 스토어 소개 초안 작성.** 앱이 서버로 아무것도 보내지 않는다는 점, 로컬 저장 항목, 타사 상표 고지(제휴 아님)를 포함한다.
- [ ] **Step 4: Windows에서 `npm run dist:store` 실행 후 Windows App Certification Kit(WACK) 통과 확인.** 결과를 `docs/windows-checklist.md`에 기록한다.
- [ ] **Step 5: 커밋.** `git commit -am "add microsoft store packaging and listing drafts"`

### 상용화 전 사용자 결정 항목 (구현 전 확인)
- 서비스별 약관 확인 결과, 공식 API로 바꿀 서비스
- 고유한 앱 이름과 캐릭터(참고 영상의 이름·캐릭터 사용 금지)
- 수익 모델(유료/무료/구독)
