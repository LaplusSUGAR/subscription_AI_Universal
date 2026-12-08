# AI Universal Launcher

PC에 설치된 AI 앱(Claude, ChatGPT, Codex, Copilot, Gemini 등)을 **아이콘 카드**로 모아 두고, 카드마다 **계정 이름**을 붙여서 원할 때 바로 켜는 Windows 10/11용 런처입니다. 설치 없이 exe 하나로 실행됩니다.

같은 앱을 계정별로 따로 설치해 두었다면(예: Claude 앱 2개) 각각 카드로 등록해 "Claude · 회사", "Claude · 개인"처럼 구분해서 켤 수 있습니다.

## 사용법

1. [Actions](../../actions) 또는 Releases에서 `AI-Universal-Launcher-x.y.z-portable.exe`를 받아 실행합니다.
2. **앱 찾기**: 시작 메뉴에 있는 AI 앱(일반 설치 앱 + Microsoft Store 앱)을 찾아 목록으로 보여 줍니다. 추가할 앱을 체크하고 오른쪽 칸에 계정이나 이름을 적은 뒤 **선택한 앱 추가**.
3. **직접 추가**: 목록에 없는 앱은 exe나 바로가기(.lnk)를 고르거나, 창에 **끌어다 놓으면** 추가됩니다. 아이콘은 자동으로 가져옵니다.
4. 카드를 클릭하면 앱이 켜집니다. 카드의 `⋯` 버튼(또는 우클릭)으로 이름, 아이콘, 실행 인자를 바꾸거나 삭제할 수 있습니다. 카드를 지워도 설치된 앱은 그대로입니다.

## CLI 카드

**CLI 추가**로 Claude Code, Codex, Gemini(Antigravity `agy`), Gemini CLI, GitHub Copilot CLI를 카드로 등록할 수 있습니다. 누르면 Windows Terminal 새 창(없으면 명령 프롬프트 창)에서 열립니다.

- **PC에 이미 로그인된 계정 사용**: 평소처럼 실행합니다.
- **이 카드 전용 계정**: 카드마다 별도 설정 폴더를 써서 로그인이 분리됩니다. 처음 실행할 때 새로 로그인합니다.

| CLI | 분리 방법 |
| --- | --- |
| Claude Code | `CLAUDE_CONFIG_DIR` |
| Codex | `CODEX_HOME` (+ `config.toml`에 `cli_auth_credentials_store = "file"`) |
| Gemini (Antigravity `agy`) | `USERPROFILE`/`HOME`을 계정 폴더로 변경 |
| Gemini CLI | `GEMINI_CLI_HOME` |
| Copilot CLI | `COPILOT_HOME` |

근거는 [docs/account-isolation.md](docs/account-isolation.md)에 있습니다. 구독 로그인만 쓰도록 `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` 같은 API 키 환경변수는 CLI에 넘기지 않습니다.

## 저장 위치

카드 목록과 CLI 계정 폴더는 `%APPDATA%\AI-Universal-Launcher\`에 저장됩니다.

## 개발

```bash
npm install
npm start          # 개발 실행
npm test           # 단위 테스트
npm run dist:win   # Windows 포터블 exe (dist/)
```

Electron으로 만들었습니다. 앱 찾기는 시작 메뉴 바로가기(.lnk)와 PowerShell `Get-StartApps`(Store 앱)를 씁니다. `main`/`claude/**` 브랜치에 푸시하면 GitHub Actions(windows-latest)가 exe를 빌드해 아티팩트로 올리고, `v*` 태그를 달면 Release에 첨부합니다.
