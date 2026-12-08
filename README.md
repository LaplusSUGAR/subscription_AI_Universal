# AI Universal Launcher

Claude Code, ChatGPT Codex, Gemini(Antigravity CLI), GitHub Copilot CLI를 **브라우저 탭처럼** 한 창에 열어 두고 전환하며 쓰는 Windows 10/11용 실행기입니다.
각 탭은 실제 터미널(ConPTY)에서 CLI를 그대로 실행하므로, 로그인은 각 CLI의 구독 로그인 방식을 그대로 씁니다(API 키 불필요).

## 사용법

1. [Actions](../../actions) 또는 Releases에서 `AI-Universal-Launcher-x.y.z-portable.exe`를 받아 더블클릭합니다. 설치 과정은 없습니다.
2. 처음 뜨는 **새 탭** 창에서 서비스 → 계정 → 작업 폴더를 고르고 **열기**.
3. 같은 서비스의 계정을 여러 개 쓰려면 **계정 추가**로 이름(예: 개인, 회사)을 만듭니다. 새 계정으로 처음 연 탭에서 CLI가 로그인 절차를 안내합니다.
4. 탭 이름은 `서비스 · 계정 — 폴더` 형식입니다.

| 단축키 | 동작 |
| --- | --- |
| `Ctrl+Shift+T` / ＋ 버튼 | 새 탭 |
| `Ctrl+Shift+W` / 가운데 클릭 | 탭 닫기 |
| `Ctrl+Tab`, `Ctrl+Shift+Tab` | 다음/이전 탭 |
| `Ctrl+1`…`Ctrl+9` | n번째 탭 |
| `Ctrl+C` (선택 영역 있을 때), `Ctrl+Shift+C` | 복사 |
| `Ctrl+V`, 우클릭(선택 없음) | 붙여넣기 |

### 메뉴 버튼 줄

터미널 위에 서비스와 상관없이 같은 이름의 버튼이 있습니다. 누르면 그 CLI의 명령을 대신 입력하고, 버튼 아래에 실제 명령이 작게 보여서 자연스럽게 외울 수 있습니다. 마우스를 올리면 설명이 나옵니다.

| 버튼 | Claude | Codex | Gemini(agy) | Gemini CLI | Copilot |
| --- | --- | --- | --- | --- | --- |
| 세션 이어하기 | `/resume` | `/resume` (목록에서 범위 All) | `/resume` | `/resume` | `/resume` |
| 새 대화 | `/clear` | `/new` | `/clear` | `/clear` | `/clear` |
| 모델 바꾸기 | `/model` | `/model` | `/model` | `/model` | `/model` |
| 사용량·상태 | `/usage` | `/status` | `/usage` | `/stats` | `/usage` |
| 로그인 | `/login` | 탭 재시작 후 `codex login` | (첫 실행 시 안내) | `/auth` | `/login` |
| 로그아웃 | `/logout` | `/logout` | `/logout` | `/auth` | `/logout` |

**명령 전체 보기**는 입력창에 `/`를 넣어 그 CLI의 명령 목록을 엽니다.

새 탭 창의 **이전 세션 이어서 시작**을 켜면 처음부터 세션 선택 화면으로 시작합니다. Codex는 `codex resume --all`로 시작해 **모든 폴더**의 세션이 보입니다(Codex 기본 목록은 현재 작업 폴더의 세션만 보여 줍니다). 새로 추가한 계정은 설정 폴더가 따로라서, 예전 세션은 **기본** 계정에서 보입니다.

CLI가 끝나면 탭은 남아 있고, 그 탭에서 `Enter`를 누르면 같은 설정으로 다시 시작합니다.

## 미리 설치해야 하는 CLI

실행기는 PC에 설치된 CLI를 실행만 합니다. 쓰려는 CLI를 먼저 설치하세요.

| 서비스 | 명령 | 설치 예 |
| --- | --- | --- |
| Claude Code | `claude` | PowerShell: `irm https://claude.ai/install.ps1 \| iex` |
| ChatGPT Codex | `codex` | `npm i -g @openai/codex` |
| Gemini (Antigravity CLI) | `agy` | Antigravity 공식 문서 참고 |
| Gemini CLI (기존) | `gemini` | `npm i -g @google/gemini-cli` |
| GitHub Copilot CLI | `copilot` | `npm i -g @github/copilot` |

명령을 못 찾으면 새 탭 창의 **고급: 실행 명령**에 실행 파일 전체 경로를 넣을 수 있습니다(서비스별 저장).

> **Gemini 참고**: Google은 2026-06-18부터 Google AI Pro/Ultra 구독자의 Gemini CLI 사용을 중단하고 Antigravity CLI(`agy`)로 옮겼습니다. 그래서 구독 계정용 기본 Gemini 항목은 `agy`를 실행하고, 기존 `gemini` 명령은 Code Assist Standard/Enterprise 같은 계정용으로 따로 남겨 두었습니다.

## 계정 분리 방식

계정마다 별도 설정 폴더를 만들어 CLI에 넘깁니다. 로그인 토큰도 그 폴더에 저장되므로 계정끼리 섞이지 않습니다. 자세한 근거는 [docs/account-isolation.md](docs/account-isolation.md)에 있습니다.

| 서비스 | 분리 방법 |
| --- | --- |
| Claude Code | `CLAUDE_CONFIG_DIR` |
| Codex | `CODEX_HOME` (+ 계정 폴더 `config.toml`에 `cli_auth_credentials_store = "file"`) |
| Gemini (Antigravity) | `USERPROFILE`/`HOME`을 계정 폴더로 변경 |
| Gemini CLI (기존) | `GEMINI_CLI_HOME` |
| Copilot CLI | `COPILOT_HOME` |

- **기본** 계정은 아무것도 바꾸지 않아, PC에서 이미 로그인한 상태를 그대로 씁니다.
- 설정과 계정 폴더는 `%APPDATA%\AI-Universal-Launcher\` 아래에 저장됩니다.
- 구독 로그인만 쓰도록 `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` 같은 API 키 환경변수는 CLI에 넘기지 않습니다.
- 계정을 목록에서 지워도 로그인 정보가 든 폴더는 남겨 둡니다(📂 버튼으로 위치 확인).

## 개발

```bash
npm install
npm start          # 개발 실행
npm test           # 단위 테스트
npm run dist:win   # Windows 포터블 exe (dist/)
```

구성: Electron + xterm.js + `@lydell/node-pty`(ConPTY, 미리 빌드된 바이너리 포함). `main`/`claude/**` 브랜치에 푸시하면 GitHub Actions(windows-latest)가 exe를 빌드해 아티팩트로 올리고, `v*` 태그를 달면 Release에 첨부합니다.
