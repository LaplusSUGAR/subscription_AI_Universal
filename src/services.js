'use strict';

// 서비스별 실행 명령과 "계정 분리" 방법.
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
    isolation: { type: 'env', envVar: 'CLAUDE_CONFIG_DIR' },
    resumeArgs: '--resume',
    actions: {
      resume: { type: 'send', text: '/resume', desc: '세션 선택 목록을 엽니다.' },
      new: { type: 'send', text: '/clear', desc: '빈 대화로 새로 시작합니다. 이전 대화는 세션 목록에 남습니다.' },
      model: { type: 'send', text: '/model', desc: '모델을 고릅니다(좌우 화살표로 effort 조절).' },
      usage: { type: 'send', text: '/usage', desc: '구독 사용량 한도와 이번 세션 비용을 봅니다.' },
      login: { type: 'send', text: '/login', desc: 'Anthropic 계정으로 로그인합니다.' },
      logout: { type: 'send', text: '/logout', desc: '이 계정에서 로그아웃합니다.' }
    }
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
    },
    resumeArgs: 'resume --all',
    actions: {
      resume: { type: 'send', text: '/resume', desc: '세션 목록을 엽니다. 목록 안에서 범위를 All로 바꾸면 다른 폴더의 세션도 보입니다.' },
      new: { type: 'send', text: '/new', desc: '같은 창에서 새 대화를 시작합니다.' },
      model: { type: 'send', text: '/model', desc: '모델과 추론 강도를 고릅니다.' },
      usage: { type: 'send', text: '/status', desc: '세션 설정과 토큰 사용량을 봅니다.' },
      login: { type: 'relaunch', args: 'login', desc: '탭을 다시 시작해 codex login(ChatGPT 계정 로그인)을 실행합니다.' },
      logout: { type: 'send', text: '/logout', desc: 'Codex에서 로그아웃합니다.' }
    }
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini (Antigravity CLI)',
    short: 'Gemini',
    color: '#4285f4',
    command: 'agy',
    isolation: { type: 'home' },
    note: '2026-06-18부터 Google AI Pro/Ultra 구독은 Gemini CLI 대신 Antigravity CLI(agy)로 사용합니다.',
    resumeArgs: null,
    actions: {
      resume: { type: 'send', text: '/resume', desc: '이전 대화 선택 목록을 엽니다.' },
      new: { type: 'send', text: '/clear', desc: '화면과 대화 맥락을 비우고 새로 시작합니다.' },
      model: { type: 'send', text: '/model', desc: '모델을 고릅니다.' },
      usage: { type: 'send', text: '/usage', desc: '모델 쿼터 사용량을 봅니다.' },
      login: { type: 'none', desc: 'agy는 처음 실행할 때 로그인을 안내합니다. 로그아웃 후 탭을 다시 시작하세요.' },
      logout: { type: 'send', text: '/logout', desc: '로그아웃하고 저장된 토큰을 지웁니다.' }
    }
  },
  'gemini-cli': {
    id: 'gemini-cli',
    name: 'Gemini CLI (기존)',
    short: 'Gemini CLI',
    color: '#8ab4f8',
    command: 'gemini',
    isolation: { type: 'env', envVar: 'GEMINI_CLI_HOME' },
    note: 'Code Assist Standard/Enterprise 등 기존 Gemini CLI 로그인이 가능한 계정용입니다.',
    resumeArgs: '--resume',
    actions: {
      resume: { type: 'send', text: '/resume', desc: '세션 브라우저를 엽니다.' },
      new: { type: 'send', text: '/clear', desc: '화면과 대화 맥락을 비웁니다.' },
      model: { type: 'send', text: '/model', desc: '모델을 고릅니다.' },
      usage: { type: 'send', text: '/stats', desc: '세션 사용량 통계를 봅니다.' },
      login: { type: 'send', text: '/auth', desc: '로그인 방식을 고르거나 바꿉니다.' },
      logout: { type: 'send', text: '/auth', desc: '로그인 방식을 바꾸는 화면을 엽니다.' }
    }
  },
  copilot: {
    id: 'copilot',
    name: 'GitHub Copilot CLI',
    short: 'Copilot',
    color: '#a371f7',
    command: 'copilot',
    isolation: { type: 'env', envVar: 'COPILOT_HOME' },
    resumeArgs: '--resume',
    actions: {
      resume: { type: 'send', text: '/resume', desc: '세션 선택 목록을 엽니다(s 키로 정렬 변경).' },
      new: { type: 'send', text: '/clear', desc: '대화 기록과 맥락을 비웁니다.' },
      model: { type: 'send', text: '/model', desc: '모델을 고릅니다.' },
      usage: { type: 'send', text: '/usage', desc: '현재 세션과 사용량 통계를 봅니다.' },
      login: { type: 'send', text: '/login', desc: 'GitHub 계정으로 로그인합니다.' },
      logout: { type: 'send', text: '/logout', desc: '로그아웃합니다.' }
    }
  }
};

const DEFAULT_ACCOUNT_ID = 'default';

// 버튼 줄 순서와 이름. 서비스마다 실제 명령은 달라도 이름은 같게 보인다.
const ACTION_ORDER = [
  { id: 'resume', label: '세션 이어하기' },
  { id: 'new', label: '새 대화' },
  { id: 'model', label: '모델 바꾸기' },
  { id: 'usage', label: '사용량·상태' },
  { id: 'login', label: '로그인' },
  { id: 'logout', label: '로그아웃' }
];

// 계정 이름으로 폴더 이름을 만든다(Windows에서 쓸 수 없는 문자는 제거).
function slugify(name) {
  const cleaned = String(name)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/\.+$/, '');
  return cleaned || 'account';
}

// 계정 하나에 대해 자식 프로세스에 줄 환경변수를 만든다.
// account.dir 가 비어 있으면(=기본 계정) 아무것도 바꾸지 않아 시스템에 이미 로그인된 상태를 그대로 쓴다.
function buildEnv(service, account, baseEnv) {
  const env = { ...baseEnv };
  // 구독 로그인만 쓰도록 API 키 계열 변수는 자식 프로세스에 넘기지 않는다.
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY']) {
    delete env[key];
  }
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';

  if (!account || !account.dir) return env;

  const iso = service.isolation;
  if (iso.type === 'env') {
    env[iso.envVar] = account.dir;
  } else if (iso.type === 'home') {
    env.USERPROFILE = account.dir;
    env.HOME = account.dir;
  }
  return env;
}

function tabLabel(service, account) {
  const accountName = account ? account.name : '기본';
  return `${service.short} · ${accountName}`;
}

module.exports = { SERVICES, ACTION_ORDER, DEFAULT_ACCOUNT_ID, slugify, buildEnv, tabLabel };
