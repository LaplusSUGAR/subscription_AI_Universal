'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SERVICES, buildEnv, slugify, tabLabel } = require('../src/services');
const { Store } = require('../src/store');
const { splitCommand, which, resolveLaunch } = require('../src/resolve');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aiu-'));
}

test('각 서비스의 계정 폴더가 올바른 환경변수로 들어간다', () => {
  const acc = { id: 'work', name: '회사', dir: 'C:\\data\\work' };
  assert.strictEqual(buildEnv(SERVICES.claude, acc, {}).CLAUDE_CONFIG_DIR, acc.dir);
  assert.strictEqual(buildEnv(SERVICES.codex, acc, {}).CODEX_HOME, acc.dir);
  assert.strictEqual(buildEnv(SERVICES['gemini-cli'], acc, {}).GEMINI_CLI_HOME, acc.dir);
  assert.strictEqual(buildEnv(SERVICES.copilot, acc, {}).COPILOT_HOME, acc.dir);
  const agy = buildEnv(SERVICES.gemini, acc, { USERPROFILE: 'C:\\Users\\me' });
  assert.strictEqual(agy.USERPROFILE, acc.dir);
  assert.strictEqual(agy.HOME, acc.dir);
});

test('기본 계정은 환경을 바꾸지 않고, API 키 변수는 제거한다', () => {
  const base = { CLAUDE_CONFIG_DIR: 'x', ANTHROPIC_API_KEY: 'k', OPENAI_API_KEY: 'k', USERPROFILE: 'C:\\Users\\me' };
  const env = buildEnv(SERVICES.claude, { id: 'default', name: '기본', dir: null }, base);
  assert.strictEqual(env.CLAUDE_CONFIG_DIR, 'x');
  assert.strictEqual(env.USERPROFILE, 'C:\\Users\\me');
  assert.ok(!('ANTHROPIC_API_KEY' in env));
  assert.ok(!('OPENAI_API_KEY' in env));
  assert.strictEqual(base.ANTHROPIC_API_KEY, 'k', '원본 env 는 건드리지 않음');
});

test('slugify 는 Windows 에서 못 쓰는 문자를 지운다', () => {
  assert.strictEqual(slugify('회사 계정'), '회사-계정');
  assert.strictEqual(slugify('a/b:c*?'), 'abc');
  assert.strictEqual(slugify('   '), 'account');
  assert.strictEqual(slugify('name...'), 'name');
});

test('탭 이름에 서비스와 계정이 함께 표시된다', () => {
  assert.strictEqual(tabLabel(SERVICES.claude, { name: '회사' }), 'Claude · 회사');
});

test('Store: 같은 서비스에 계정 2개를 서로 다른 폴더로 만든다', () => {
  const dir = tmpDir();
  const store = new Store(dir);
  const a = store.addAccount('claude', '개인');
  const b = store.addAccount('claude', '회사');
  assert.notStrictEqual(a.dir, b.dir);
  assert.throws(() => store.addAccount('claude', '회사'), /이미/);
  assert.throws(() => store.addAccount('claude', '기본'), /이미/);
  const reloaded = new Store(dir);
  assert.deepStrictEqual(reloaded.listAccounts('claude').map(x => x.name), ['기본', '개인', '회사']);
  assert.deepStrictEqual(reloaded.listAccounts('gemini').map(x => x.name), ['기본']);
});

test('Store: 이름 바꾸기/삭제, 삭제해도 폴더는 남는다', () => {
  const store = new Store(tmpDir());
  const a = store.addAccount('codex', '개인');
  store.prepareAccountDir('codex', a);
  store.renameAccount('codex', a.id, '메인');
  assert.strictEqual(store.getAccount('codex', a.id).name, '메인');
  store.removeAccount('codex', a.id);
  assert.strictEqual(store.getAccount('codex', a.id), null);
  assert.ok(fs.existsSync(a.dir));
});

test('Store: Codex 계정 폴더에 파일 저장 설정을 한 번만 넣는다', () => {
  const store = new Store(tmpDir());
  const a = store.addAccount('codex', '개인');
  store.prepareAccountDir('codex', a);
  const cfg = path.join(a.dir, 'config.toml');
  assert.match(fs.readFileSync(cfg, 'utf8'), /cli_auth_credentials_store = "file"/);
  fs.writeFileSync(cfg, 'model = "x"\n');
  store.prepareAccountDir('codex', a);
  assert.strictEqual(fs.readFileSync(cfg, 'utf8'), 'model = "x"\n', '사용자 설정을 덮어쓰지 않음');
});

test('Store: 실행 명령 저장과 기본값 복원, 최근 폴더', () => {
  const store = new Store(tmpDir());
  store.setCommand('claude', 'C:\\tools\\claude.exe');
  assert.strictEqual(store.getCommand('claude'), 'C:\\tools\\claude.exe');
  store.setCommand('claude', '');
  assert.strictEqual(store.getCommand('claude'), 'claude');
  store.pushRecentFolder('C:\\a');
  store.pushRecentFolder('C:\\b');
  store.pushRecentFolder('c:\\A');
  assert.deepStrictEqual(store.getRecentFolders(), ['c:\\A', 'C:\\b']);
});

test('splitCommand 는 따옴표 경로와 인자를 나눈다', () => {
  assert.deepStrictEqual(splitCommand('claude'), { exe: 'claude', rest: '' });
  assert.deepStrictEqual(splitCommand('codex --full-auto'), { exe: 'codex', rest: '--full-auto' });
  assert.deepStrictEqual(splitCommand('"C:\\Program Files\\x\\agy.exe" --a b'), { exe: 'C:\\Program Files\\x\\agy.exe', rest: '--a b' });
});

test('which/resolveLaunch: PATH 에서 실행 파일을 찾는다 (현재 OS 기준)', () => {
  const dir = tmpDir();
  const isWin = process.platform === 'win32';
  const bin = path.join(dir, isWin ? 'fakecli.CMD' : 'fakecli');
  fs.writeFileSync(bin, isWin ? '@echo hi\r\n' : '#!/bin/sh\necho hi\n', { mode: 0o755 });
  const missing = path.join(dir, 'nonexistent');
  const env = { PATH: [missing, dir].join(path.delimiter), PATHEXT: '.COM;.EXE;.BAT;.CMD' };
  assert.strictEqual(which('fakecli', env), bin);
  assert.strictEqual(which('nope', env), null);
  const l = resolveLaunch('fakecli --x y', env);
  if (isWin) {
    assert.match(l.args, /fakecli\.CMD" --x y"$/);
  } else {
    assert.deepStrictEqual(l.args, ['--x', 'y']);
  }
  assert.strictEqual(resolveLaunch('nope', env), null);
});

test('resolveLaunch: Windows 에서 .exe 는 직접, .cmd 는 cmd.exe 로 실행', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'claude.EXE'), '');
  fs.writeFileSync(path.join(dir, 'codex.CMD'), '');
  const env = { PATH: dir, PATHEXT: '.COM;.EXE;.BAT;.CMD', ComSpec: 'C:\\Windows\\system32\\cmd.exe' };
  const a = resolveLaunch('claude', env, 'win32');
  assert.ok(a.file.endsWith('claude.EXE'));
  assert.strictEqual(a.args, '');
  const b = resolveLaunch('codex --full-auto', env, 'win32');
  assert.strictEqual(b.file, 'C:\\Windows\\system32\\cmd.exe');
  assert.match(b.args, /^\/d \/s \/c ".*codex\.CMD" --full-auto"$/);
});

test('모든 서비스가 같은 이름의 메뉴 버튼 6개를 갖고, 명령 형식이 올바르다', () => {
  const { ACTION_ORDER } = require('../src/services');
  for (const svc of Object.values(SERVICES)) {
    for (const { id } of ACTION_ORDER) {
      const a = svc.actions[id];
      assert.ok(a, `${svc.id} 에 ${id} 버튼이 없음`);
      assert.ok(['send', 'relaunch', 'none'].includes(a.type), `${svc.id}.${id} type`);
      assert.ok(a.desc, `${svc.id}.${id} 설명 없음`);
      if (a.type === 'send') assert.match(a.text, /^\/[a-z]+$/, `${svc.id}.${id} 명령`);
      if (a.type === 'relaunch') assert.ok(a.args);
    }
  }
  assert.strictEqual(SERVICES.codex.resumeArgs, 'resume --all', 'Codex 는 모든 폴더 세션을 보여줘야 함');
});
