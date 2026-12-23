# 서비스별 약관과 연결 방식

확인일: 2026-12-22. 법률 자문이 아닙니다. 약관은 바뀔 수 있으니 출시 전에 원문을 다시 확인하세요.

## 결론

- **기본 연결은 각 회사가 배포하는 공식 도구입니다.** 이용자가 **연동하기**를 누르면 앱이 각 회사의 공식 설치 명령과 로그인 명령을 실행하고, 로그인은 공식 도구가 연 브라우저에서 이용자가 직접 합니다. 이후 앱이 그 도구를 고치지 않고 실행해 답변을 보여 줍니다. 앱은 로그인 정보를 읽거나 저장하지 않습니다.
- **서비스 웹 화면에 자동으로 입력하는 방식은 쓰지 않습니다.** 약관이 자동화된 접근이나 수집을 금지합니다.
- **이 앱은 판매하지 않는 오픈소스입니다.** 나중에 유료로 바꾸려면 아래 "판매하려면"을 먼저 끝내야 합니다.

## 공식 도구 연결

| 앱 이름 | 도구 | 근거 | 확인 수준 |
|---|---|---|---|
| Dots | Codex CLI (Apache-2.0) | ChatGPT 로그인을 지원하는 공식 도구. OpenAI는 Codex 로그인을 쓰는 로컬·오픈소스 앱은 계속 쓸 수 있고, 상용·호스팅 서비스에는 허용한 적이 없다고 안내함 | 도구는 직접 실행해 확인, 안내문은 **검색 발췌** |
| Duet | Claude Code | 이용자가 수정하지 않은 Claude Code에 자기 구독으로 로그인하는 것은 막지 않음. 다른 앱이 Claude 로그인을 대신 제공하거나 로그인 정보를 다루는 것은 금지 | 안내문 **원문 확인**, 도구도 직접 실행 |
| Muse | Muse Code | `muse exec`로 자동 실행하는 방법을 공식 문서가 안내함 | **검색 발췌**만. 도구는 실행해 보지 못함 |
| Gemini | Antigravity CLI | 약관이 수정하지 않은 도구를 다른 회사의 화면에서 실행하거나 자동 실행(headless)하는 것을 허용함. 로그인 정보를 다른 앱에서 직접 쓰는 것은 금지 | 약관·안내문 **원문 확인**. 실제 로그인은 확인 전 |
| Pickle | 이용자의 구글 시트 | 공개 API가 없어 이용자가 Pickle에게 시트 확인을 부탁하는 방식 | 공식 앱 밖의 접근 금지(아래) |

### 판매하려면
- **Anthropic:** Claude Code를 제품 안에서 실행하려면 상용 약관에 동의해야 합니다. 다른 앱이 이용자의 Claude Code를 자동으로 실행하는 경우를 문서가 직접 다루지는 않으므로 회사에 문의하세요.
- **OpenAI:** 상용 앱은 "Sign in with ChatGPT" 파트너 신청이 필요합니다.
- **Meta:** 다른 앱이 실행하거나 연동하는 것에 관한 조건을 확인하지 못했습니다.
- 허락을 받지 못한 서비스는 판매용 앱에서 유료 API 방식으로 바꾸면 됩니다. 코드는 이미 들어 있습니다.

## 그 밖의 약관 확인

### Claude
- 소비자 약관(2025-10-08 시행)은 "bot, script, or otherwise" 등 자동화된 방법의 접근을 금지하고, API 키로 접근하는 경우와 Anthropic이 명시적으로 허용한 경우를 예외로 둡니다.
- 로그인 정보와 API 키를 남과 공유할 수 없습니다. Anthropic의 이름과 로고는 서면 허락 없이 쓸 수 없습니다.
- 상용 약관(2025-06-17 시행)은 API로 최종 이용자용 제품을 만드는 것을 허용합니다.
- 기본 모델(`claude-opus-5-6`)은 Anthropic이 데이터를 30일 보관하는 조건으로 제공됩니다.

### OpenAI
- 데이터나 답변을 자동으로 추출하는 것, 이용 제한을 우회하는 것, 계정을 공유하는 것을 금지합니다.
- API 답변은 OpenAI에 저장해(`store`) 나중에 다시 불러옵니다. 공식 SDK 설명으로는 최소 30일 보관됩니다.

### Meta
- 허가 없이 자동화된 방법으로 데이터에 접근하거나 수집하는 것을 금지합니다(자동화 데이터 수집 약관, 2024-10-07 시행).
- Meta Model API가 **한국에서 가입되는지는 확인하지 못했습니다.** 가입할 때 확인해야 합니다.

### Google (Gemini)
- Antigravity 약관은 보낸 내용과 답변을 Google이 서비스 개선에 쓰고 직원이 볼 수 있다고 밝힙니다. 설정에서 끌 수 있습니다.
- Gemini Tasks는 만 18세 이상 개인 구글 계정에서 쓸 수 있고 한국에서도 제공됩니다. 다른 앱이 Tasks를 직접 부르는 공개 방법은 찾지 못했습니다.

### Pickle
- 한국 이용약관(2026-12-19 시행)은 "회사가 제공하는 앱 외의 수단으로 서비스에 접근"하는 것, 역설계, 보안이나 이용 한도 우회, 서비스나 산출물로 경쟁 제품을 만드는 것을 금지합니다. 그래서 PC 앱의 화면을 조작하거나 통신을 흉내 내지 않습니다. 앱은 설치된 Pickle을 여는 것과, 이용자가 Pickle에게 부탁해 자기 구글 시트의 스크립트 주소를 부르게 하는 방법만 씁니다.
- 공개 API는 찾지 못했습니다. 사업자는 [커넥터 등록](https://pickle.com/connectors)으로 자기 서비스를 Pickle에 연결할 수 있습니다(사업자등록번호와 심사 필요).

## 되는 것과 안 되는 것

공식 도구와 API는 모두 각 회사의 **AI 모델**에 연결됩니다. Dots, Muse, Duet, Gemini Tasks **앱 안의 에이전트**와는 다릅니다. 그 에이전트를 직접 부르는 공개 방법은 찾지 못했습니다.

| | 공식 도구(기본) | 유료 API(선택) | Pickle 시트 |
|---|---|---|---|
| 답변을 앱에서 보기 | 됨 | 됨 | 됨(몇 분 이상 뒤) |
| 앱의 장기 기억(Memory) | 됨 | 됨 | 됨 |
| 서비스에 쌓인 기억, 연결된 앱 | 안 됨 | 안 됨 | 됨 |
| 요금 | 기존 구독의 사용량 | 쓴 만큼 별도 | Pickle 요금제 |

## 상표와 이미지
- 서비스 이름은 연결 대상을 알리는 데만 씁니다. 회사 로고와 공식 이미지 파일은 허락 없이 넣을 수 없어 쓰지 않습니다.
- 에이전트 캐릭터는 직접 그린 그림입니다. 다만 각 서비스의 대표 캐릭터를 떠올리게 하는 모양이라, 스토어에 올리기 전에 회사의 허락을 받거나 고유한 모양으로 바꾸는 것이 안전합니다.
- 글꼴은 네이버 나눔스퀘어 네오(OFL-1.1)이며 원본 파일을 수정 없이 넣었습니다. 글꼴 파일만 따로 팔 수는 없습니다. 목록은 [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)에 있습니다.

## 출처
- 공식 도구: https://code.claude.com/docs/en/legal-and-compliance , https://learn.chatgpt.com/docs/app-server , https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan , https://dev.meta.ai/docs/muse-code/extending
- Google: https://antigravity.google/terms , https://antigravity.google/docs/faq/ , https://antigravity.google/docs/cli/headless/ , https://support.google.com/gemini/answer/17094507
- Claude: https://www.anthropic.com/legal/consumer-terms , https://www.anthropic.com/legal/commercial-terms
- OpenAI: https://openai.com/policies/row-terms-of-use/ , https://developers.openai.com/api/docs/models
- Meta: https://www.facebook.com/legal/automated_data_collection_terms , https://dev.meta.ai/legal/terms-of-service , https://dev.meta.ai/docs/protocols/responses
- Pickle: https://pickle.com/ko/terms-of-service , https://pickle.com/connectors , https://pickle.com/connectors/terms
