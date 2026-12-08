'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

// 찾을 AI 앱 목록. 이름(바로가기/시작 메뉴 이름)으로 맞춘다.
const KNOWN_APPS = [
  { key: 'claude', label: 'Claude', re: /\bclaude\b/i, color: '#d97757' },
  { key: 'chatgpt', label: 'ChatGPT', re: /chatgpt/i, color: '#10a37f' },
  { key: 'codex', label: 'Codex', re: /\bcodex\b/i, color: '#10a37f' },
  { key: 'copilot', label: 'Copilot', re: /copilot/i, color: '#a371f7' },
  { key: 'gemini', label: 'Gemini', re: /gemini/i, color: '#4285f4' },
  { key: 'antigravity', label: 'Antigravity', re: /antigravity/i, color: '#4285f4' },
  { key: 'perplexity', label: 'Perplexity', re: /perplexity/i, color: '#20b8cd' },
  { key: 'cursor', label: 'Cursor', re: /^cursor\b/i, color: '#8e8e8e' },
  { key: 'windsurf', label: 'Windsurf', re: /windsurf/i, color: '#2ec4b6' },
  { key: 'grok', label: 'Grok', re: /\bgrok\b/i, color: '#8e8e8e' },
  { key: 'deepseek', label: 'DeepSeek', re: /deepseek/i, color: '#4d6bfe' },
  { key: 'lmstudio', label: 'LM Studio', re: /lm ?studio/i, color: '#6b7280' },
  { key: 'ollama', label: 'Ollama', re: /ollama/i, color: '#6b7280' }
];

const EXCLUDE = /uninstall|제거|readme|help|도움말|website|홈페이지/i;

function matchKnown(name) {
  if (!name || EXCLUDE.test(name)) return null;
  return KNOWN_APPS.find(k => k.re.test(name)) || null;
}

function walkLnk(dir, out = [], depth = 0) {
  if (depth > 4) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkLnk(p, out, depth + 1);
    else if (/\.lnk$/i.test(e.name)) out.push(p);
  }
  return out;
}

function startMenuDirs(env) {
  const dirs = [];
  if (env.APPDATA) dirs.push(path.join(env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  if (env.ProgramData || env.PROGRAMDATA) {
    dirs.push(path.join(env.ProgramData || env.PROGRAMDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs'));
  }
  return dirs;
}

// PowerShell Get-StartApps: 시작 메뉴의 모든 앱(Store 앱 포함)의 이름과 AppID
function getStartApps() {
  return new Promise(resolve => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json -Compress'],
      { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => resolve(err ? [] : parseStartApps(stdout))
    );
  });
}

function parseStartApps(text) {
  try {
    const data = JSON.parse(String(text || '').trim() || '[]');
    const list = Array.isArray(data) ? data : [data];
    return list.filter(x => x && x.Name && x.AppID).map(x => ({ name: String(x.Name), appId: String(x.AppID) }));
  } catch (_) {
    return [];
  }
}

// 후보 합치기 (테스트를 위해 입출력과 분리)
//   shortcuts: [{ lnkPath, name, target }]  (target: 바로가기가 가리키는 exe)
//   startApps: [{ name, appId }]
// 일반 앱은 시작 메뉴 바로가기로, Store 앱(AppID 에 '!' 포함)은 AppID 로 실행한다.
function mergeCandidates(shortcuts, startApps) {
  const out = [];
  const seenTargets = new Set();
  for (const s of shortcuts) {
    const known = matchKnown(s.name);
    if (!known) continue;
    const key = (s.target || s.lnkPath).toLowerCase();
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    out.push({
      appKey: known.key,
      appName: known.label,
      color: known.color,
      displayName: s.name,
      app: { type: 'lnk', target: s.lnkPath },
      iconPath: s.target || s.lnkPath,
      detail: s.target || s.lnkPath
    });
  }
  for (const a of startApps) {
    if (!a.appId.includes('!')) continue;
    const known = matchKnown(a.name);
    if (!known) continue;
    const key = a.appId.toLowerCase();
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    out.push({
      appKey: known.key,
      appName: known.label,
      color: known.color,
      displayName: a.name,
      app: { type: 'aumid', target: a.appId },
      iconPath: null,
      detail: `Microsoft Store 앱 · ${a.appId}`
    });
  }
  return out;
}

// readShortcutLink: Electron shell.readShortcutLink (Windows 전용)
async function discover({ env = process.env, readShortcutLink, platform = process.platform } = {}) {
  if (platform !== 'win32') return [];
  const shortcuts = [];
  for (const dir of startMenuDirs(env)) {
    for (const lnkPath of walkLnk(dir)) {
      const name = path.basename(lnkPath, path.extname(lnkPath));
      if (!matchKnown(name)) continue;
      let target = null;
      try {
        target = readShortcutLink(lnkPath).target || null;
      } catch (_) { /* 읽을 수 없는 바로가기 */ }
      shortcuts.push({ lnkPath, name, target });
    }
  }
  const startApps = await getStartApps();
  return mergeCandidates(shortcuts, startApps);
}

module.exports = { KNOWN_APPS, matchKnown, parseStartApps, mergeCandidates, discover };
