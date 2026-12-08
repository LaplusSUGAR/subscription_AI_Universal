'use strict';

const path = require('path');
const { SERVICES } = require('./services');

// 구독 로그인만 쓰도록 CLI에 넘기지 않을 API 키 변수
const API_KEY_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_API_KEY', 'CODEX_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY'];

// 앱 카드 하나를 실행하는 방법을 정한다.
//   lnk   : 바로가기를 그대로 연다(탐색기에서 더블클릭한 것과 같음)
//   exe   : 실행 파일을 직접 실행
//   aumid : Microsoft Store/MSIX 앱. explorer.exe shell:AppsFolder\<AppID> 로 실행
function appLaunchSpec(app) {
  if (!app || !app.target) throw new Error('실행할 대상이 없습니다.');
  switch (app.type) {
    case 'lnk':
      return { kind: 'open', target: app.target };
    case 'exe':
      return { kind: 'spawn', file: app.target, args: splitArgs(app.args), cwd: path.win32.dirname(app.target) };
    case 'aumid':
      return { kind: 'spawn', file: 'explorer.exe', args: [`shell:AppsFolder\\${app.target}`] };
    default:
      throw new Error('알 수 없는 앱 종류입니다: ' + app.type);
  }
}

function splitArgs(s) {
  const out = [];
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(String(s || '')))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

// CLI 카드가 계정 분리를 위해 설정할 환경변수 (값이 '' 이면 지움)
function cliEnvOverrides(serviceId, accountDir) {
  const service = SERVICES[serviceId];
  if (!service) throw new Error('알 수 없는 CLI입니다: ' + serviceId);
  const vars = {};
  for (const k of API_KEY_VARS) vars[k] = '';
  if (accountDir) {
    if (service.isolation.type === 'env') {
      vars[service.isolation.envVar] = accountDir;
    } else if (service.isolation.type === 'home') {
      vars.USERPROFILE = accountDir;
      vars.HOME = accountDir;
    }
  }
  return vars;
}

// CLI 카드를 실행할 배치 파일 내용.
// 명령줄 인용 문제를 피하려고 환경변수와 폴더 이동을 배치 파일 안에서 처리한다.
// 한글 경로를 위해 UTF-8 코드 페이지로 바꾼 뒤 읽는다.
function cliScript({ title, vars, cwd, command }) {
  const lines = ['@echo off', 'chcp 65001 >nul'];
  if (title) lines.push(`title ${title.replace(/[&|<>^]/g, '')}`);
  for (const [k, v] of Object.entries(vars)) lines.push(`set "${k}=${v}"`);
  if (cwd) lines.push(`cd /d "${cwd}"`);
  lines.push(command);
  return lines.join('\r\n') + '\r\n';
}

// Windows Terminal 새 창에서 배치 파일을 실행하는 인자
function wtArgs({ title, cwd, scriptPath }) {
  const args = ['-w', 'new', 'new-tab', '--title', title.replace(/;/g, ' ')];
  if (cwd) args.push('-d', cwd);
  args.push('cmd.exe', '/k', scriptPath);
  return args;
}

module.exports = { appLaunchSpec, splitArgs, cliEnvOverrides, cliScript, wtArgs, API_KEY_VARS };
