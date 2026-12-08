# AI 앱 런처로 방향 전환 - 확정된 의도 (2026-12-09)

이 문서는 docs/intent/ai-launcher.md(CLI 탭 실행기)와 docs/intent/cli-menu-buttons.md를 대체한다.

## 목표 (Why)
여러 AI 앱과 계정을 한눈에 보고, 원하는 계정의 앱을 바로 켜기.
CLI 탭 방식은 어떤 계정인지 잘 안 보여서 방향을 바꿈. 사용자: 본인. Windows 10/11.

## 핵심 기능
- 화면: 앱 아이콘 카드 목록. 카드마다 사용자가 붙인 이름(예: "Claude · 회사")이 보이고, 누르면 그 앱이 켜짐.
- 등록(자동 기반 + 수동):
  - 실행기가 PC에 설치된 AI 앱(Claude, ChatGPT, Codex, Copilot 등)을 찾아 후보로 보여 주고, 사용자가 골라서 이름을 붙임.
  - 못 찾은 앱은 exe 또는 바로가기(.lnk)를 직접 골라 추가. 아이콘은 자동으로 가져옴.
  - 같은 앱이 2개 설치돼 있으면(사용자는 Claude 앱 2개가 설치돼 있음, 각각 다른 계정) 각각 따로 카드가 됨.
- CLI: Claude Code, Codex 같은 CLI도 카드로 등록 가능. 누르면 Windows Terminal 창에서 열림.
  계정별 설정 폴더 분리(CLAUDE_CONFIG_DIR, CODEX_HOME, COPILOT_HOME 등)는 기존 구현 유지.

## 완료 기준 (Success)
설치 없이 실행되는 exe에서, Claude 2개를 포함한 여러 앱 카드를 이름별로 구분해 각각 켤 수 있음.

## 하지 않을 것 (Out of scope)
- 실행기 안에 터미널 탭 넣기 (지금의 xterm 탭 방식은 제거)
- 앱 하나에 계정을 여러 개 넣어 주는 기능 (계정 분리는 설치본이 따로 있어야 함)
- 자체 채팅 화면
- 계정 정보 클라우드 동기화
- PR 2(CLI 메뉴 버튼)는 닫음

## 구현 시 확인할 것
- Windows에서 설치된 앱 찾는 방법: 시작 메뉴 바로가기(.lnk), 레지스트리 Uninstall 항목, %LOCALAPPDATA% 설치 경로 등. Claude/ChatGPT 데스크톱 앱은 MSIX/Store 설치일 수 있음(shell:AppsFolder 실행 고려).
- exe/lnk에서 아이콘 추출 (Electron app.getFileIcon 등).
- 기존 코드: LaplusSUGAR/subscription_AI_Universal (main 브랜치, Electron).
