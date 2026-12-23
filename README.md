# Agent Alliance

여러 AI 에이전트(Pickle, Dots/ChatGPT, Muse/Meta AI, Duet/Claude, Gemini)를 한 화면에서 관리하는 **오픈소스 Windows 데스크톱 앱**입니다. 명령 하나를 여러 에이전트에 보내고, 지침과 할 일을 한곳에서 관리합니다.

> **현재 상태:** 흉내 낸 도구와 서버로 전체 흐름을 검증했습니다. 실제 계정으로는 아직 연결해 보지 않았습니다. 첫 연결 순서는 [`docs/windows-checklist.md`](docs/windows-checklist.md)에 있습니다.

## 연결 방식

**연동하기**를 누르고 자기 계정으로 한 번 로그인하면 명령과 답변이 모두 앱 안에서 오갑니다.

| 에이전트 | 연결 | 비고 |
|---|---|---|
| Dots | OpenAI 공식 도구 Codex CLI | ChatGPT 요금제에 포함된 사용량 |
| Duet | Anthropic 공식 도구 Claude Code | Claude 유료 구독에 포함된 사용량 |
| Muse | Meta 공식 도구 Muse Code | 유료일 수 있음. 실제 도구로는 확인 전 |
| Gemini | Google 공식 도구 Antigravity CLI | 개인 구글 계정. 무료 사용량 있음 |
| Pickle | 이용자의 구글 시트를 거쳐 휴대폰의 Pickle과 주고받음 | 답변까지 몇 분 이상 |

답변은 각 회사의 **AI 모델**이 만들고, 장기 기억은 이 앱이 관리해 모든 에이전트에 똑같이 알려 줍니다. 휴대폰이나 웹의 에이전트에 쌓인 기억은 자동으로 가져오지 못합니다. 유료 API 키 연결은 선택 기능이며 추후 다듬을 예정입니다. 약관과 판매 시 주의할 점은 [`docs/service-terms.md`](docs/service-terms.md)에 있습니다.

## 문서

- **사용자 이용 가이드: [`docs/user-guide.md`](docs/user-guide.md)**
- 서비스별 약관과 연결 방식: [`docs/service-terms.md`](docs/service-terms.md)
- Windows 확인 목록: [`docs/windows-checklist.md`](docs/windows-checklist.md)
- 스토어 등록 준비: [`docs/store-listing.md`](docs/store-listing.md), [`docs/privacy-policy.md`](docs/privacy-policy.md)
- 설계와 계획: [`docs/superpowers/`](docs/superpowers)

## 기능

| 메뉴 | 하는 일 |
|---|---|
| Overview | 에이전트를 골라 명령 전송, Output 창에 먼저 온 답변부터 표시, 중지 |
| To-do | 할 일 관리. 자료조사가 필요한 일은 관련 문서를 미리 찾아 링크로 표시하고, 에이전트에게 조사를 맡김 |
| Agents | 버튼 하나로 연동(공식 도구 준비와 로그인), Pickle 시트 연결, (선택) API 키 |
| Instructions | 공통 지침과 에이전트별 지침 |
| Memory | 모든 에이전트가 함께 쓰는 장기 기억. 직접 적거나 답변의 제안에서 골라 저장 |
| Output | 모든 명령과 답변을 이 PC에 저장해 보여 줌. 검색, 에이전트별 보기, 삭제, 일일 리포트(바로 받기·매일 자동) |
| Console | 이번 실행의 전송 기록 |

## 개발 (Windows 10/11, Node.js 22 이상)

```bash
npm install
npm test             # 단위·화면 테스트
npm run test:e2e     # 빌드한 앱을 실제 Electron으로 실행해 흉내 낸 도구·서버와 끝까지 검증
npm run typecheck
npm run build        # dist/
npm start            # 앱 실행 (build 후)
npm run dist         # 설치 파일(exe) → release/
npm run dist:store   # Microsoft Store용 패키지 → release/ (Partner Center 값 필요)
npm run notices      # 의존성이 바뀌면 오픈소스 고지 갱신
```

**GitHub Actions(선택):** 빌려 쓰는 Windows PC에서 자동으로 시험하고 설치 파일을 만드는 기능입니다. 앱을 쓰는 데는 필요 없고, 수동으로만 실행됩니다. Actions 탭 → **Windows 검증** → **Run workflow**. 실제 Windows에서 테스트하고 설치 파일을 만들어 설치·실행·삭제까지 확인한 뒤, 설치 파일을 7일간 보관합니다. 이 버튼은 워크플로 파일이 기본 브랜치에 병합된 뒤에 보입니다.

## 구조

| 경로 | 역할 |
|---|---|
| `src/core` | Electron과 무관한 로직: 지침 합치기, 저장, 동시 전송, 할 일, 자료 찾기 |
| `src/core/providers.ts` | 서비스별 공식 사이트, 기본 모델, 키 발급 주소 |
| `src/core/adapters` | 연결 방식별 어댑터: 공식 도구 실행(`cli-*`), Pickle 시트, 유료 API, 직접 열기 |
| `src/core/link-tool.ts` | 연동하기: 공식 도구 준비 → 로그인 |
| `src/core/cli-process.ts` | 도구를 찾고, 창 없이 실행하고, 중지하는 부분 |
| `src/main` | 메인 프로세스: 창, 키 암호화, 권한 규칙, IPC |
| `src/preload` | 앱 화면에 `window.api`만 노출 |
| `src/renderer` | React 화면 |
| `tests/e2e` | 실제 Electron 검증과 모의 API |

## 데이터와 보안

- **이 PC에만 저장** (`%APPDATA%\agent-alliance`): 명령과 답변(`history` 폴더, 하루에 파일 하나), 지침, 장기 기억, 할 일과 찾은 링크, 리포트 설정, 이어서 묻기 위한 대화 번호, 암호화한 Pickle 시트 주소와 API 키
- **로그인 정보:** 공식 도구가 직접 관리합니다. 앱은 읽거나 저장하지 않습니다.
- **연결 도구:** 명령은 실행 인자가 아닌 입력으로만 넘기고, 파일을 읽고 쓰거나 명령을 실행하는 기능을 끈 채 빈 폴더에서 실행합니다. 도구는 대화 기록을 자기 폴더(`%USERPROFILE%\.codex`, `.claude`, `.gemini`)에 남깁니다.
- **API 키:** Windows 계정으로 암호화(DPAPI)하며 화면 코드에는 돌려주지 않습니다. 해당 회사의 API 주소로만 보냅니다.
- **외부로 나가는 것:** 고른 에이전트에게 보내는 명령, 지침, 장기 기억, 일일 리포트를 받을 때 고른 에이전트에게 보내는 오늘 기록과 할 일, "자료 미리 찾기"를 켠 할 일의 검색어(위키백과). 운영자 서버는 없습니다.
- 답변은 HTML로 해석하지 않고 글자로만 보이며, `https` 링크만 기본 브라우저로 엽니다.
- 설치된 앱은 Node 실행·디버그 통로를 끄고 앱 파일 변조를 검사합니다. 명령과 답변·지침·기억·할 일 파일은 암호화되지 않은 일반 파일입니다.

## 라이선스

[MIT](LICENSE). 포함된 오픈소스는 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)에 있습니다.

ChatGPT는 OpenAI, Meta AI는 Meta Platforms, Claude는 Anthropic의 상표이며 Pickle은 해당 회사의 서비스 이름입니다. Agent Alliance는 이들 회사와 제휴하거나 보증을 받지 않은 독립 프로젝트입니다.
