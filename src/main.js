'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const { SERVICES } = require('./services');
const { Store } = require('./store');
const { which, splitCommand, freshWindowsPath } = require('./resolve');
const { discover, matchKnown } = require('./discover');
const { appLaunchSpec, cliEnvOverrides, cliScript, wtArgs } = require('./launch');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let win = null;
let store = null;

const INSTALL_HINTS = {
  claude: 'PowerShell: irm https://claude.ai/install.ps1 | iex   (또는 npm i -g @anthropic-ai/claude-code)',
  codex: 'npm i -g @openai/codex',
  gemini: 'Antigravity CLI(agy) 공식 설치 안내를 따르세요: https://antigravity.google/docs/cli',
  'gemini-cli': 'npm i -g @google/gemini-cli',
  copilot: 'npm i -g @github/copilot   (또는 winget install GitHub.Copilot)'
};

function createWindow() {
  win = new BrowserWindow({
    width: 1040,
    height: 720,
    minWidth: 520,
    minHeight: 420,
    backgroundColor: '#16171b',
    title: 'AI Universal Launcher',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('closed', () => {
    win = null;
  });
}

// ---------- 아이콘 ----------

async function iconFor(filePath) {
  if (!filePath) return null;
  try {
    let p = filePath;
    if (process.platform === 'win32' && /\.lnk$/i.test(p)) {
      const link = shell.readShortcutLink(p);
      // 바로가기에 아이콘 파일이 지정돼 있으면 그걸, 아니면 대상 exe 의 아이콘을 쓴다.
      p = link.icon && fs.existsSync(link.icon) ? link.icon : link.target || p;
    }
    if (/\.(png|jpe?g|ico|webp)$/i.test(p)) {
      const img = nativeImage.createFromPath(p);
      return img.isEmpty() ? null : img.resize({ width: 64, height: 64 }).toDataURL();
    }
    const img = await app.getFileIcon(p, { size: 'large' });
    return img.isEmpty() ? null : img.toDataURL();
  } catch (_) {
    return null;
  }
}

// ---------- 실행 ----------

function spawnDetached(file, args, opts = {}) {
  return new Promise(resolve => {
    let child;
    try {
      child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: false, ...opts });
    } catch (err) {
      resolve(err);
      return;
    }
    let done = false;
    child.once('error', err => {
      if (!done) {
        done = true;
        resolve(err);
      }
    });
    child.once('spawn', () => {
      if (!done) {
        done = true;
        child.unref();
        resolve(null);
      }
    });
  });
}

async function launchApp(card) {
  const spec = appLaunchSpec(card.app);
  if (spec.kind === 'open') {
    if (!fs.existsSync(spec.target)) return `바로가기를 찾을 수 없습니다: ${spec.target}`;
    const err = await shell.openPath(spec.target);
    return err || null;
  }
  if (spec.file !== 'explorer.exe' && !fs.existsSync(spec.file)) return `실행 파일을 찾을 수 없습니다: ${spec.file}`;
  const err = await spawnDetached(spec.file, spec.args, spec.cwd ? { cwd: spec.cwd } : {});
  return err ? `실행 실패: ${err.message}` : null;
}

function childEnv() {
  const env = { ...process.env };
  if (process.platform === 'win32') {
    const fresh = freshWindowsPath(env);
    for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k];
    env.Path = fresh;
  }
  return env;
}

async function launchCli(card) {
  const service = SERVICES[card.cli.serviceId];
  const command = store.getCommand(service.id);
  const env = childEnv();
  if (!which(splitCommand(command).exe, env)) {
    return `'${command}' 명령을 찾을 수 없습니다. ${service.name}가 설치되어 있는지 확인하세요.\n설치: ${INSTALL_HINTS[service.id] || ''}\n이미 설치했다면 카드 편집의 '실행 명령'에 전체 경로를 넣을 수 있습니다.`;
  }
  store.prepareCliDir(card);
  const cwd = card.cli.cwd && fs.existsSync(card.cli.cwd) ? card.cli.cwd : os.homedir();
  const title = card.name ? `${service.short} · ${card.name}` : service.short;
  fs.mkdirSync(store.scriptsDir, { recursive: true });
  const scriptPath = path.join(store.scriptsDir, `${card.id}.cmd`);
  fs.writeFileSync(scriptPath, cliScript({ title, vars: cliEnvOverrides(service.id, card.cli.dir), cwd, command }), 'utf8');

  if (process.platform !== 'win32') return null; // 개발용: Windows 가 아니면 스크립트만 만든다.

  // Windows Terminal 이 있으면 새 창으로, 없으면 cmd 콘솔 창으로 연다.
  const wtErr = await spawnDetached('wt.exe', wtArgs({ title, cwd, scriptPath }), { env, cwd });
  if (!wtErr) return null;
  const cmdErr = await spawnDetached(env.ComSpec || 'cmd.exe', ['/k', scriptPath], { env, cwd });
  return cmdErr ? `실행 실패: ${cmdErr.message}` : null;
}

// ---------- IPC ----------

function servicesForRenderer() {
  return Object.values(SERVICES).map(s => ({
    id: s.id, name: s.name, short: s.short, color: s.color, note: s.note || null,
    defaultCommand: s.command, command: store.getCommand(s.id)
  }));
}

function registerIpc() {
  ipcMain.handle('app:init', () => ({
    cards: store.listCards(),
    services: servicesForRenderer(),
    homeDir: os.homedir(),
    dataDir: store.dataDir,
    platform: process.platform
  }));

  ipcMain.handle('cards:discover', async () => {
    const found = await discover({ readShortcutLink: p => shell.readShortcutLink(p) });
    const out = [];
    for (const c of found) {
      out.push({ ...c, icon: await iconFor(c.iconPath), added: store.hasTarget(c.app.target) });
    }
    return out;
  });

  // 파일 경로(.exe/.lnk)를 앱 정보로 바꾼다 (직접 추가, 끌어다 놓기)
  ipcMain.handle('cards:inspectPath', async (_e, filePath) => {
    const ext = path.extname(filePath || '').toLowerCase();
    if (!['.exe', '.lnk'].includes(ext)) throw new Error('.exe 파일이나 바로가기(.lnk)만 추가할 수 있습니다.');
    if (!fs.existsSync(filePath)) throw new Error('파일을 찾을 수 없습니다.');
    const base = path.basename(filePath, ext);
    let detail = filePath;
    if (ext === '.lnk' && process.platform === 'win32') {
      try {
        detail = shell.readShortcutLink(filePath).target || filePath;
      } catch (_) { /* 무시 */ }
    }
    const known = matchKnown(base) || matchKnown(path.basename(detail));
    return {
      app: { type: ext === '.lnk' ? 'lnk' : 'exe', target: filePath },
      appName: known ? known.label : base,
      color: known ? known.color : '#6b7280',
      displayName: base,
      detail,
      icon: await iconFor(filePath),
      added: store.hasTarget(filePath)
    };
  });

  ipcMain.handle('cards:addApp', (_e, input) => store.addAppCard(input));
  ipcMain.handle('cards:addCli', (_e, input) => store.addCliCard(input));
  ipcMain.handle('cards:update', (_e, id, patch) => store.updateCard(id, patch));
  ipcMain.handle('cards:remove', (_e, id) => store.removeCard(id));
  ipcMain.handle('cards:move', (_e, id, toIndex) => {
    store.moveCard(id, toIndex);
    return store.listCards();
  });

  ipcMain.handle('cards:launch', async (_e, id) => {
    const card = store.getCard(id);
    if (!card) return { ok: false, error: '카드를 찾을 수 없습니다.' };
    try {
      const err = card.kind === 'cli' ? await launchCli(card) : await launchApp(card);
      return err ? { ok: false, error: err } : { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('cards:openCliFolder', async (_e, id) => {
    const card = store.getCard(id);
    if (!card || card.kind !== 'cli' || !card.cli.dir) return '';
    store.prepareCliDir(card);
    return shell.openPath(card.cli.dir);
  });

  ipcMain.handle('command:set', (_e, serviceId, command) => {
    store.setCommand(serviceId, command);
    return store.getCommand(serviceId);
  });

  ipcMain.handle('dialog:pickApp', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '앱 실행 파일 또는 바로가기 선택',
      properties: ['openFile'],
      filters: [{ name: '앱 (exe, 바로가기)', extensions: ['exe', 'lnk'] }]
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('dialog:pickFolder', async (_e, current) => {
    const r = await dialog.showOpenDialog(win, {
      title: '작업 폴더 선택',
      defaultPath: current || os.homedir(),
      properties: ['openDirectory', 'createDirectory']
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('dialog:pickIcon', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '아이콘으로 쓸 이미지나 exe 선택',
      properties: ['openFile'],
      filters: [{ name: '이미지 또는 exe', extensions: ['png', 'jpg', 'jpeg', 'ico', 'webp', 'exe', 'lnk'] }]
    });
    if (r.canceled) return null;
    return iconFor(r.filePaths[0]);
  });
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  store = new Store(path.join(app.getPath('appData'), 'AI-Universal-Launcher'));
  registerIpc();
  createWindow();
});

app.on('window-all-closed', () => app.quit());
