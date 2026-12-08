'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const os = require('os');
const pty = require('@lydell/node-pty');
const { SERVICES, ACTION_ORDER, buildEnv, tabLabel } = require('./services');
const { Store } = require('./store');
const { resolveLaunch, freshWindowsPath } = require('./resolve');

// 단일 실행: 두 번째로 실행하면 기존 창을 앞으로 가져온다.
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let win = null;
let store = null;
const sessions = new Map(); // tabId -> { proc, label }

function baseEnv() {
  const env = { ...process.env };
  if (process.platform === 'win32') {
    const fresh = freshWindowsPath(env);
    for (const k of Object.keys(env)) if (k.toLowerCase() === 'path') delete env[k];
    env.Path = fresh;
  }
  return env;
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 640,
    minHeight: 400,
    backgroundColor: '#1e1e1e',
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

  // 링크는 앱 안에서 열지 않고 기본 브라우저로 보낸다.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', e => e.preventDefault());

  win.on('close', e => {
    const running = [...sessions.values()].filter(s => s.proc);
    if (running.length === 0) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'warning',
      buttons: ['종료', '취소'],
      defaultId: 1,
      cancelId: 1,
      title: '종료 확인',
      message: `실행 중인 탭 ${running.length}개가 모두 종료됩니다. 계속할까요?`
    });
    if (choice !== 0) e.preventDefault();
  });
  win.on('closed', () => {
    killAll();
    win = null;
  });
}

function openExternalSafe(url) {
  if (/^https?:\/\//i.test(url)) shell.openExternal(url);
}

function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args);
}

function killAll() {
  for (const s of sessions.values()) {
    try {
      if (s.proc) s.proc.kill();
    } catch (_) { /* 이미 종료됨 */ }
  }
  sessions.clear();
}

const INSTALL_HINTS = {
  claude: 'PowerShell: irm https://claude.ai/install.ps1 | iex   (또는 npm i -g @anthropic-ai/claude-code)',
  codex: 'npm i -g @openai/codex',
  gemini: 'Antigravity CLI(agy) 공식 설치 안내를 따르세요: https://antigravity.google/docs/cli',
  'gemini-cli': 'npm i -g @google/gemini-cli',
  copilot: 'npm i -g @github/copilot   (또는 winget install GitHub.Copilot)'
};

function registerIpc() {
  ipcMain.handle('app:init', () => ({
    services: Object.values(SERVICES).map(s => ({
      id: s.id, name: s.name, short: s.short, color: s.color, note: s.note || null,
      defaultCommand: s.command, command: store.getCommand(s.id),
      resumeArgs: s.resumeArgs || null, actions: s.actions || {}
    })),
    actionOrder: ACTION_ORDER,
    accounts: Object.fromEntries(Object.keys(SERVICES).map(id => [id, store.listAccounts(id)])),
    recentFolders: store.getRecentFolders(),
    homeDir: os.homedir(),
    dataDir: store.dataDir,
    platform: process.platform
  }));

  ipcMain.handle('account:add', (_e, serviceId, name) => store.addAccount(serviceId, name));
  ipcMain.handle('account:rename', (_e, serviceId, accountId, name) => store.renameAccount(serviceId, accountId, name));
  ipcMain.handle('account:remove', (_e, serviceId, accountId) => store.removeAccount(serviceId, accountId));
  ipcMain.handle('account:list', (_e, serviceId) => store.listAccounts(serviceId));
  ipcMain.handle('account:openFolder', (_e, serviceId, accountId) => {
    const acc = store.getAccount(serviceId, accountId);
    if (acc && acc.dir) {
      store.prepareAccountDir(serviceId, acc);
      return shell.openPath(acc.dir);
    }
    return '';
  });
  ipcMain.handle('command:set', (_e, serviceId, command) => {
    store.setCommand(serviceId, command);
    return store.getCommand(serviceId);
  });

  ipcMain.handle('folder:pick', async (_e, current) => {
    const r = await dialog.showOpenDialog(win, {
      title: '작업 폴더 선택',
      defaultPath: current || os.homedir(),
      properties: ['openDirectory', 'createDirectory']
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('shell:openExternal', (_e, url) => openExternalSafe(url));

  // 탭 하나에 CLI 하나를 띄운다.
  ipcMain.handle('pty:spawn', (_e, opts) => {
    const { tabId, serviceId, accountId, cwd, cols, rows, extraArgs } = opts;
    const service = SERVICES[serviceId];
    if (!service) return { ok: false, error: '알 수 없는 서비스입니다.' };
    const account = store.getAccount(serviceId, accountId);
    if (!account) return { ok: false, error: '계정을 찾을 수 없습니다.' };

    const label = tabLabel(service, account);
    const workDir = cwd || os.homedir();
    const env = buildEnv(service, account, baseEnv());
    const baseCommand = store.getCommand(serviceId);
    const command = extraArgs ? `${baseCommand} ${extraArgs}` : baseCommand;
    const launch = resolveLaunch(command, env);
    if (!launch) {
      return {
        ok: false,
        label,
        error: `'${baseCommand}' 명령을 찾을 수 없습니다. ${service.name}가 설치되어 있는지 확인하세요.\r\n설치: ${INSTALL_HINTS[serviceId] || ''}\r\n이미 설치했다면 + 화면의 '실행 명령'에 실행 파일 전체 경로를 넣을 수 있습니다.`
      };
    }

    try {
      store.prepareAccountDir(serviceId, account);
      store.pushRecentFolder(workDir);
      const proc = pty.spawn(launch.file, launch.args, {
        name: 'xterm-256color',
        cols: Math.max(cols || 120, 20),
        rows: Math.max(rows || 30, 5),
        cwd: workDir,
        env,
        useConpty: true
      });
      // 같은 탭을 다시 시작한 경우 이전 프로세스의 출력/종료 알림은 버린다.
      const old = sessions.get(tabId);
      if (old && old.proc) {
        try {
          old.proc.kill();
        } catch (_) { /* 이미 종료됨 */ }
      }
      sessions.set(tabId, { proc, label });
      const isCurrent = () => {
        const s = sessions.get(tabId);
        return s && s.proc === proc;
      };
      proc.onData(data => {
        if (isCurrent()) send('pty:data', tabId, data);
      });
      proc.onExit(({ exitCode }) => {
        if (!isCurrent()) return;
        sessions.get(tabId).proc = null;
        send('pty:exit', tabId, exitCode);
      });
      return { ok: true, label, resolved: launch.resolved, accountDir: account.dir };
    } catch (err) {
      return { ok: false, label, error: `실행 실패: ${err.message}` };
    }
  });

  ipcMain.on('pty:write', (_e, tabId, data) => {
    const s = sessions.get(tabId);
    if (s && s.proc) s.proc.write(data);
  });

  ipcMain.on('pty:resize', (_e, tabId, cols, rows) => {
    const s = sessions.get(tabId);
    if (s && s.proc && cols > 0 && rows > 0) {
      try {
        s.proc.resize(cols, rows);
      } catch (_) { /* 종료 직후 resize 는 무시 */ }
    }
  });

  ipcMain.handle('pty:kill', (_e, tabId) => {
    const s = sessions.get(tabId);
    if (s && s.proc) {
      try {
        s.proc.kill();
      } catch (_) { /* 이미 종료됨 */ }
    }
    sessions.delete(tabId);
    return true;
  });

  ipcMain.handle('tab:confirmClose', (_e, label) => {
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['닫기', '취소'],
      defaultId: 0,
      cancelId: 1,
      title: '탭 닫기',
      message: `'${label}' 탭의 CLI가 아직 실행 중입니다. 닫을까요?`
    });
    return choice === 0;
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

app.on('window-all-closed', () => {
  killAll();
  app.quit();
});
