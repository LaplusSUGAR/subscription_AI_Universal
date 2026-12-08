'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// "claude --model opus" / "\"C:\\Program Files\\x\\agy.exe\" --flag" 형태의 명령 문자열을
// 실행 파일과 나머지 인자 문자열로 나눈다.
function splitCommand(command) {
  const s = String(command || '').trim();
  if (!s) return { exe: '', rest: '' };
  if (s[0] === '"') {
    const end = s.indexOf('"', 1);
    if (end === -1) return { exe: s.slice(1), rest: '' };
    return { exe: s.slice(1, end), rest: s.slice(end + 1).trim() };
  }
  const sp = s.search(/\s/);
  if (sp === -1) return { exe: s, rest: '' };
  return { exe: s.slice(0, sp), rest: s.slice(sp + 1).trim() };
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch (_) {
    return false;
  }
}

// PATH 와 PATHEXT 로 실행 파일 위치를 찾는다(Windows의 where 와 같은 방식).
function which(exe, env, platform = process.platform) {
  // 경로 결합은 실행 중인 OS 기준(platform 인자는 PATHEXT/분리자 규칙 테스트용)
  const exts = platform === 'win32'
    ? (env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)
    : [''];
  const hasExt = platform === 'win32' && exts.some(e => exe.toLowerCase().endsWith(e.toLowerCase()));
  const candidatesFor = base => (hasExt ? [base] : platform === 'win32' ? exts.map(e => base + e) : [base]);

  if (exe.includes('/') || exe.includes('\\')) {
    for (const c of candidatesFor(exe)) if (isFile(c)) return c;
    return null;
  }
  const pathVar = env.PATH || env.Path || '';
  const sep = platform === 'win32' ? ';' : ':';
  for (const dir of pathVar.split(sep)) {
    if (!dir) continue;
    for (const c of candidatesFor(path.join(dir.replace(/^"|"$/g, ''), exe))) {
      if (isFile(c)) return c;
    }
  }
  return null;
}

// node-pty 에 넘길 { file, args } 를 만든다. 찾지 못하면 null.
// .exe 는 직접 실행하고, npm 이 만드는 .cmd/.bat 같은 스크립트는 cmd.exe 로 실행한다.
function resolveLaunch(command, env, platform = process.platform) {
  const { exe, rest } = splitCommand(command);
  if (!exe) return null;
  const found = which(exe, env, platform);
  if (!found) return null;
  if (platform !== 'win32') {
    return { file: found, args: rest ? rest.split(/\s+/) : [], resolved: found };
  }
  if (/\.(exe|com)$/i.test(found)) {
    // Windows 의 node-pty 는 문자열 인자를 명령줄 그대로 전달한다.
    return { file: found, args: rest, resolved: found };
  }
  const comspec = env.ComSpec || env.COMSPEC || 'cmd.exe';
  const line = `"${found}"${rest ? ' ' + rest : ''}`;
  return { file: comspec, args: `/d /s /c "${line}"`, resolved: found };
}

// 탐색기에서 실행한 프로그램은 오래된 PATH 를 물려받을 수 있다.
// (CLI 를 막 설치한 뒤 로그아웃하지 않은 경우 등) 레지스트리에서 최신 PATH 를 읽어 합친다.
function freshWindowsPath(env) {
  const read = key => {
    try {
      const out = execFileSync('reg', ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true });
      const m = out.match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i);
      return m ? m[1].trim() : '';
    } catch (_) {
      return '';
    }
  };
  const expand = s => s.replace(/%([^%]+)%/g, (all, name) => {
    const key = Object.keys(env).find(k => k.toLowerCase() === name.toLowerCase());
    return key ? env[key] : all;
  });
  const machine = expand(read('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'));
  const user = expand(read('HKCU\\Environment'));
  const current = env.PATH || env.Path || '';
  const seen = new Set();
  const parts = [];
  for (const p of [...current.split(';'), ...machine.split(';'), ...user.split(';')]) {
    const k = p.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    parts.push(p.trim());
  }
  return parts.join(';');
}

module.exports = { splitCommand, which, resolveLaunch, freshWindowsPath };
