'use strict';

// CLI 카드용: 서비스별 실행 명령과 "계정 분리" 방법.
// 각 CLI는 설정 폴더를 바꾸는 공식 환경변수를 제공하며, 계정마다 다른 폴더를 주면
// 로그인 정보(토큰)도 그 폴더에 따로 저장된다. 근거는 docs/account-isolation.md 참고.
//
// isolation.type
//   'env'  : envVar 에 계정 폴더 경로를 넣는다.
//   'home' : USERPROFILE/HOME 을 계정 폴더로 바꾼다(전용 환경변수가 없는 CLI용).

const SERVICES = {
  claude: {
    id: 'claude',
    name: 'Claude Code',
    short: 'Claude',
    color: '#d97757',
    command: 'claude',
    isolation: { type: 'env', envVar: 'CLAUDE_CONFIG_DIR' }
  },
  codex: {
    id: 'codex',
    name: 'ChatGPT Codex',
    short: 'Codex',
    color: '#10a37f',
    command: 'codex',
    isolation: { type: 'env', envVar: 'CODEX_HOME' },
    // OS 자격 증명 저장소를 쓰면 계정끼리 섞일 수 있으므로 auth.json 파일 저장을 강제한다.
    seedFiles: {
      'config.toml': 'cli_auth_credentials_store = "file"\n'
    }
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini (Antigravity CLI)',
    short: 'Gemini',
    color: '#4285f4',
    command: 'agy',
    isolation: { type: 'home' },
    note: '2026-06-18부터 Google AI Pro/Ultra 구독은 Gemini CLI 대신 Antigravity CLI(agy)로 사용합니다.'
  },
  'gemini-cli': {
    id: 'gemini-cli',
    name: 'Gemini CLI (기존)',
    short: 'Gemini CLI',
    color: '#8ab4f8',
    command: 'gemini',
    isolation: { type: 'env', envVar: 'GEMINI_CLI_HOME' },
    note: 'Code Assist Standard/Enterprise 등 기존 Gemini CLI 로그인이 가능한 계정용입니다.'
  },
  copilot: {
    id: 'copilot',
    name: 'GitHub Copilot CLI',
    short: 'Copilot',
    color: '#a371f7',
    command: 'copilot',
    isolation: { type: 'env', envVar: 'COPILOT_HOME' }
  }
};

module.exports = { SERVICES };
