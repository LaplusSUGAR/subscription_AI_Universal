# CLI별 계정 분리 근거 (2026-12 확인)

| 서비스 | 공식 근거 | 비고 |
| --- | --- | --- |
| Claude Code | [Authentication 문서](https://code.claude.com/docs/en/authentication): "To stay signed in to multiple accounts at once … give each account its own configuration directory … set the `CLAUDE_CONFIG_DIR` environment variable". Windows 자격 증명은 `.credentials.json` 파일이며, `CLAUDE_CONFIG_DIR`을 쓰면 그 폴더 아래에 저장됨. | 확실 |
| Codex | [Codex 인증 문서](https://developers.openai.com/codex/auth): `file`은 `CODEX_HOME` 아래 `auth.json`에 저장, `auto`는 OS 자격 증명 저장소를 먼저 씀. | OS 저장소에서 계정이 섞일 가능성을 없애려고 계정 폴더 `config.toml`에 `cli_auth_credentials_store = "file"`을 처음 한 번 넣음(이미 있으면 건드리지 않음). |
| Gemini CLI (기존) | [설정 문서](https://geminicli.com/docs/reference/configuration): `GEMINI_CLI_HOME` — "Specifies the root directory for Gemini CLI's user-level configuration and storage." | 2026-06-18부터 AI Pro/Ultra 구독은 사용 불가([Google 공지](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/)). |
| Gemini (Antigravity CLI `agy`) | 공식 다중 계정/설정 폴더 환경변수 문서 없음. [마이그레이션 문서](https://antigravity.google/docs/cli/gcli-migration)상 설정은 `~/.gemini/...`, 토큰은 OS 키링으로 옮길 수 있음. | `USERPROFILE`/`HOME`을 계정 폴더로 바꿔 `~/.gemini`를 분리. **OS 키링(Windows 자격 증명 관리자)에 토큰이 저장되는 경우 두 계정이 같은 항목을 쓸 수 있어 실제 PC에서 확인 필요.** |
| Copilot CLI | [설정 폴더 문서](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference): 기본 `~/.copilot`, `COPILOT_HOME`으로 변경. [인증 문서](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/authenticate-copilot-cli): 토큰은 Windows 자격 증명 관리자에 계정별로 저장되고, CLI가 "last-used account"를 기억. | 계정 폴더마다 마지막 사용 계정이 따로 기억되므로 탭별로 다른 GitHub 계정 사용 가능. CLI 자체의 `/user switch`도 사용 가능. |
