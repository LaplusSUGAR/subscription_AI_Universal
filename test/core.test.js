'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Store } = require('../src/store');
const { splitCommand, which, resolveLaunch } = require('../src/resolve');
const { matchKnown, parseStartApps, mergeCandidates, discover } = require('../src/discover');
const { appLaunchSpec, splitArgs, cliEnvOverrides, cliScript, wtArgs } = require('../src/launch');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aiu-'));
}

// ---------- 앱 찾기 ----------

test('AI 앱 이름을 알아보고, 제거 프로그램 같은 바로가기는 뺀다', () => {
  assert.strictEqual(matchKnown('Claude').key, 'claude');
  assert.strictEqual(matchKnown('Claude (회사)').key, 'claude');
  assert.strictEqual(matchKnown('ChatGPT').key, 'chatgpt');
  assert.strictEqual(matchKnown('Codex').key, 'codex');
  assert.strictEqual(matchKnown('Microsoft Copilot').key, 'copilot');
  assert.strictEqual(matchKnown('Uninstall Claude'), null);
  assert.strictEqual(matchKnown('Notepad'), null);
});

test('Get-StartApps JSON 을 읽는다 (항목 1개면 배열이 아님)', () => {
  assert.deepStrictEqual(parseStartApps('{"Name":"ChatGPT","AppID":"OpenAI.ChatGPT_abc!App"}'), [{ name: 'ChatGPT', appId: 'OpenAI.ChatGPT_abc!App' }]);
  assert.strictEqual(parseStartApps('[{"Name":"a","AppID":"b"},{"Name":"c","AppID":"d"}]').length, 2);
  assert.deepStrictEqual(parseStartApps(''), []);
  assert.deepStrictEqual(parseStartApps('garbage'), []);
});

test('같은 앱이 2개 설치돼 있으면 후보도 2개, Store 앱은 AppID 로, 중복 바로가기는 하나로', () => {
  const shortcuts = [
    { lnkPath: 'C:\\U\\Start\\Claude.lnk', name: 'Claude', target: 'C:\\U\\AppData\\Local\\AnthropicClaude\\claude.exe' },
    { lnkPath: 'C:\\P\\Start\\Claude.lnk', name: 'Claude', target: 'C:\\U\\AppData\\Local\\AnthropicClaude\\claude.exe' },
    { lnkPath: 'C:\\U\\Start\\Claude 2.lnk', name: 'Claude 2', target: 'D:\\Apps\\Claude2\\claude.exe' },
    { lnkPath: 'C:\\U\\Start\\Notepad++.lnk', name: 'Notepad++', target: 'C:\\npp.exe' }
  ];
  const startApps = [
    { name: 'ChatGPT', appId: 'OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0!ChatGPT' },
    { name: 'Claude', appId: 'com.squirrel.AnthropicClaude.claude' }, // 일반 앱: 바로가기로 이미 다룸
    { name: 'Calculator', appId: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App' }
  ];
  const c = mergeCandidates(shortcuts, startApps);
  assert.deepStrictEqual(c.map(x => x.displayName), ['Claude', 'Claude 2', 'ChatGPT']);
  assert.deepStrictEqual(c[2].app, { type: 'aumid', target: 'OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0!ChatGPT' });
  assert.strictEqual(c[0].app.type, 'lnk');
  assert.strictEqual(c[0].iconPath, shortcuts[0].target);
});

test('Windows 가 아니면 찾기는 빈 목록', async () => {
  assert.deepStrictEqual(await discover({ platform: 'linux', readShortcutLink: () => ({}) }), []);
});

// ---------- 실행 방법 ----------

test('앱 실행 방법: 바로가기는 열기, exe 는 직접, Store 앱은 shell:AppsFolder', () => {
  assert.deepStrictEqual(appLaunchSpec({ type: 'lnk', target: 'C:\\a\\Claude.lnk' }), { kind: 'open', target: 'C:\\a\\Claude.lnk' });
  const exe = appLaunchSpec({ type: 'exe', target: 'C:\\Apps\\Claude\\claude.exe', args: '--profile "work two"' });
  assert.strictEqual(exe.file, 'C:\\Apps\\Claude\\claude.exe');
  assert.deepStrictEqual(exe.args, ['--profile', 'work two']);
  assert.strictEqual(exe.cwd, 'C:\\Apps\\Claude');
  assert.deepStrictEqual(appLaunchSpec({ type: 'aumid', target: 'X_abc!App' }), { kind: 'spawn', file: 'explorer.exe', args: ['shell:AppsFolder\\X_abc!App'] });
  assert.throws(() => appLaunchSpec({ type: 'lnk' }));
  assert.deepStrictEqual(splitArgs(''), []);
});

test('CLI 계정 분리: 서비스별 환경변수, API 키는 비움, 기본 계정은 폴더 변수 없음', () => {
  const dir = 'C:\\data\\accounts\\claude\\ab12';
  assert.strictEqual(cliEnvOverrides('claude', dir).CLAUDE_CONFIG_DIR, dir);
  assert.strictEqual(cliEnvOverrides('codex', dir).CODEX_HOME, dir);
  assert.strictEqual(cliEnvOverrides('gemini-cli', dir).GEMINI_CLI_HOME, dir);
  assert.strictEqual(cliEnvOverrides('copilot', dir).COPILOT_HOME, dir);
  const agy = cliEnvOverrides('gemini', dir);
  assert.strictEqual(agy.USERPROFILE, dir);
  assert.strictEqual(agy.HOME, dir);
  const def = cliEnvOverrides('claude', null);
  assert.ok(!('CLAUDE_CONFIG_DIR' in def));
  assert.strictEqual(def.ANTHROPIC_API_KEY, '');
});

test('CLI 배치 파일: UTF-8, 변수 설정, 폴더 이동, 명령 순서', () => {
  const s = cliScript({ title: 'Claude · 회사 & x', vars: { CLAUDE_CONFIG_DIR: 'C:\\d', ANTHROPIC_API_KEY: '' }, cwd: 'C:\\프로젝트', command: 'claude' });
  const lines = s.split('\r\n');
  assert.deepStrictEqual(lines.slice(0, 2), ['@echo off', 'chcp 65001 >nul']);
  assert.ok(lines.includes('title Claude · 회사  x'));
  assert.ok(lines.includes('set "CLAUDE_CONFIG_DIR=C:\\d"'));
  assert.ok(lines.includes('set "ANTHROPIC_API_KEY="'));
  assert.ok(lines.indexOf('cd /d "C:\\프로젝트"') < lines.indexOf('claude'));
  assert.ok(s.endsWith('claude\r\n'));
});

test('Windows Terminal 인자: 새 창, 제목, 폴더, 배치 파일', () => {
  const a = wtArgs({ title: 'Codex · 개인;x', cwd: 'C:\\p', scriptPath: 'C:\\s\\ab.cmd' });
  assert.deepStrictEqual(a, ['-w', 'new', 'new-tab', '--title', 'Codex · 개인 x', '-d', 'C:\\p', 'cmd.exe', '/k', 'C:\\s\\ab.cmd']);
});

// ---------- 저장 ----------

test('Store: 앱 카드 추가/수정/삭제, 다시 열어도 유지', () => {
  const dir = tmpDir();
  const store = new Store(dir);
  const a = store.addAppCard({ name: '회사', appName: 'Claude', app: { type: 'lnk', target: 'C:\\a\\Claude.lnk' }, icon: 'data:x' });
  const b = store.addAppCard({ name: '개인', appName: 'Claude', app: { type: 'lnk', target: 'C:\\b\\Claude 2.lnk' } });
  assert.notStrictEqual(a.id, b.id);
  assert.ok(store.hasTarget('c:\\A\\claude.lnk'));
  store.updateCard(a.id, { name: '회사 계정', appName: 'Claude Desktop', icon: null });
  const reloaded = new Store(dir);
  const cards = reloaded.listCards();
  assert.deepStrictEqual(cards.map(c => c.name), ['회사 계정', '개인']);
  assert.strictEqual(cards[0].appName, 'Claude Desktop');
  assert.strictEqual(cards[0].icon, null);
  reloaded.moveCard(b.id, 0);
  assert.deepStrictEqual(reloaded.listCards().map(c => c.name), ['개인', '회사 계정']);
  reloaded.removeCard(a.id);
  assert.strictEqual(new Store(dir).listCards().length, 1);
  assert.throws(() => store.addAppCard({ name: 'x', app: { type: 'lnk' } }));
});

test('Store: CLI 카드는 전용 계정일 때만 영문 id 폴더를 쓰고, Codex 는 파일 저장 설정을 넣는다', () => {
  const store = new Store(tmpDir());
  const shared = store.addCliCard({ name: '기본', serviceId: 'claude', isolated: false, cwd: '' });
  assert.strictEqual(shared.cli.dir, null);
  const iso = store.addCliCard({ name: '회사', serviceId: 'codex', isolated: true, cwd: 'C:\\p' });
  assert.match(path.basename(iso.cli.dir), /^[0-9a-f]{8}$/);
  store.prepareCliDir(iso);
  const cfg = path.join(iso.cli.dir, 'config.toml');
  assert.match(fs.readFileSync(cfg, 'utf8'), /cli_auth_credentials_store = "file"/);
  fs.writeFileSync(cfg, 'model = "x"\n');
  store.prepareCliDir(iso);
  assert.strictEqual(fs.readFileSync(cfg, 'utf8'), 'model = "x"\n');
  store.removeCard(iso.id);
  assert.ok(fs.existsSync(iso.cli.dir), '삭제해도 로그인 폴더는 남김');
  assert.throws(() => store.addCliCard({ serviceId: 'nope' }));
});

test('Store: CLI 실행 명령 저장과 기본값 복원', () => {
  const store = new Store(tmpDir());
  store.setCommand('claude', 'C:\\tools\\claude.exe');
  assert.strictEqual(store.getCommand('claude'), 'C:\\tools\\claude.exe');
  store.setCommand('claude', '');
  assert.strictEqual(store.getCommand('claude'), 'claude');
});

// ---------- 명령 찾기 ----------

test('splitCommand 는 따옴표 경로와 인자를 나눈다', () => {
  assert.deepStrictEqual(splitCommand('claude'), { exe: 'claude', rest: '' });
  assert.deepStrictEqual(splitCommand('"C:\\Program Files\\x\\agy.exe" --a b'), { exe: 'C:\\Program Files\\x\\agy.exe', rest: '--a b' });
});

test('which/resolveLaunch: PATH 에서 실행 파일을 찾는다 (현재 OS 기준)', () => {
  const dir = tmpDir();
  const isWin = process.platform === 'win32';
  const bin = path.join(dir, isWin ? 'fakecli.CMD' : 'fakecli');
  fs.writeFileSync(bin, isWin ? '@echo hi\r\n' : '#!/bin/sh\necho hi\n', { mode: 0o755 });
  const env = { PATH: [path.join(dir, 'none'), dir].join(path.delimiter), PATHEXT: '.COM;.EXE;.BAT;.CMD' };
  assert.strictEqual(which('fakecli', env), bin);
  assert.strictEqual(which('nope', env), null);
  assert.ok(resolveLaunch('fakecli', env));
});
