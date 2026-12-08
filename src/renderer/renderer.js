'use strict';

/* global Terminal, FitAddon, WebLinksAddon */

(() => {
const api = window.api;
const $ = id => document.getElementById(id);

const state = {
  services: [],
  actionOrder: [],
  accounts: {},
  recentFolders: [],
  homeDir: '',
  tabs: [], // { id, serviceId, accountId, cwd, label, color, term, fit, el, tabEl, running }
  activeId: null,
  nextId: 1,
  picker: { serviceId: null, accountId: 'default' }
};

const TERM_THEME = {
  background: '#1e1e1e',
  foreground: '#e6e6e6',
  cursor: '#e6e6e6',
  selectionBackground: '#264f78'
};

function serviceById(id) {
  return state.services.find(s => s.id === id);
}

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem('picker') || '{}');
  } catch (_) {
    return {};
  }
}

function savePrefs(p) {
  localStorage.setItem('picker', JSON.stringify(p));
}

// ---------- 탭 ----------

function createTab({ serviceId, accountId, cwd, extraArgs }) {
  const service = serviceById(serviceId);
  const id = `t${state.nextId++}`;

  const el = document.createElement('div');
  el.className = 'term';
  $('terminals').appendChild(el);

  const term = new Terminal({
    fontFamily: '"Cascadia Mono", "Cascadia Code", Consolas, "D2Coding", "Malgun Gothic", monospace',
    fontSize: 14,
    cursorBlink: true,
    scrollback: 10000,
    allowProposedApi: true,
    theme: TERM_THEME
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.loadAddon(new WebLinksAddon.WebLinksAddon((_e, uri) => api.openExternal(uri)));
  term.open(el);

  const tab = { id, serviceId, accountId, cwd, label: service.short, color: service.color, term, fit, el, tabEl: null, running: false };
  state.tabs.push(tab);

  term.attachCustomKeyEventHandler(e => handleTermKey(tab, e));
  term.onData(data => {
    if (tab.running) {
      api.write(id, data);
    } else if (data === '\r') {
      startProcess(tab); // 종료된 탭에서 Enter → 다시 시작
    }
  });
  term.onResize(({ cols, rows }) => api.resize(id, cols, rows));

  el.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (term.hasSelection()) {
      api.clipboardWrite(term.getSelection());
      term.clearSelection();
    } else {
      pasteInto(tab);
    }
  });

  renderTabs();
  activate(id);
  startProcess(tab, extraArgs);
  return tab;
}

async function startProcess(tab, extraArgs) {
  fitTab(tab);
  const r = await api.spawn({
    extraArgs: extraArgs || null,
    tabId: tab.id,
    serviceId: tab.serviceId,
    accountId: tab.accountId,
    cwd: tab.cwd,
    cols: tab.term.cols,
    rows: tab.term.rows
  });
  if (r.label) tab.label = r.label;
  if (!r.ok) {
    tab.running = false;
    tab.term.writeln(`\x1b[31m${r.error}\x1b[0m`);
    tab.term.writeln('\x1b[90mEnter 키를 누르면 다시 시도합니다.\x1b[0m');
    renderTabs();
    return;
  }
  tab.running = true;
  tab.label = r.label;
  renderTabs();
  renderActionBar();
}

// ---------- 메뉴 버튼 줄 ----------

function renderActionBar() {
  const bar = $('actionbar');
  const tab = state.tabs.find(t => t.id === state.activeId);
  if (!tab) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const svc = serviceById(tab.serviceId);

  const title = $('action-title');
  title.textContent = '';
  const dot = document.createElement('span');
  dot.className = 'tab-dot';
  dot.style.background = svc.color;
  title.append(dot, document.createTextNode(tab.label));

  const box = $('action-buttons');
  box.textContent = '';
  for (const { id, label } of state.actionOrder) {
    const action = svc.actions[id];
    if (!action) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'action-btn';
    const l = document.createElement('span');
    l.className = 'action-label';
    l.textContent = label;
    const c = document.createElement('code');
    if (action.type === 'send') c.textContent = action.text;
    else if (action.type === 'relaunch') c.textContent = `${svc.command} ${action.args}`;
    else c.textContent = '—';
    b.append(l, c);
    const how = action.type === 'send' ? `입력: ${action.text}`
      : action.type === 'relaunch' ? `탭을 다시 시작: ${svc.command} ${action.args}` : '';
    b.title = how ? `${action.desc}\n${how}` : action.desc;
    if (action.type === 'none') b.disabled = true;
    else if (action.type === 'send' && !tab.running) {
      b.disabled = true;
      b.title += '\n(CLI가 실행 중일 때 쓸 수 있습니다)';
    }
    b.addEventListener('click', () => runAction(tab, action, b));
    box.appendChild(b);
  }
  $('action-all').disabled = !tab.running;
}

// 슬래시 명령을 CLI 입력창에 대신 입력한다.
// 명령과 Enter 를 한 번에 보내면 붙여넣기로 인식하는 CLI가 있어 Enter 는 조금 뒤에 보낸다.
function sendCommand(tab, text, submit = true) {
  if (!tab.running) return;
  api.write(tab.id, text);
  if (submit) setTimeout(() => api.write(tab.id, '\r'), 80);
  tab.term.focus();
}

async function runAction(tab, action, button) {
  if (action.type === 'send') {
    sendCommand(tab, action.text);
  } else if (action.type === 'relaunch') {
    if (tab.running && !window.confirm(`지금 대화를 끝내고 탭을 다시 시작해 '${serviceById(tab.serviceId).command} ${action.args}'를 실행할까요?`)) return;
    restartTab(tab, action.args);
  }
  if (button) {
    button.classList.add('flash');
    setTimeout(() => button.classList.remove('flash'), 300);
  }
}

function restartTab(tab, extraArgs) {
  tab.running = false;
  tab.term.reset();
  startProcess(tab, extraArgs);
}

function onExit(tabId, code) {
  const tab = state.tabs.find(t => t.id === tabId);
  if (!tab) return;
  tab.running = false;
  tab.term.writeln('');
  tab.term.writeln(`\x1b[90m[프로세스 종료 · 코드 ${code}] Enter 키를 누르면 다시 시작합니다.\x1b[0m`);
  renderTabs();
  renderActionBar();
}

function fitTab(tab) {
  if (!tab.el.classList.contains('active')) return;
  try {
    tab.fit.fit();
  } catch (_) { /* 크기가 0일 때 무시 */ }
}

function activate(id) {
  state.activeId = id;
  for (const t of state.tabs) t.el.classList.toggle('active', t.id === id);
  $('empty').classList.toggle('hidden', state.tabs.length > 0);
  const tab = state.tabs.find(t => t.id === id);
  if (tab) {
    requestAnimationFrame(() => {
      fitTab(tab);
      tab.term.focus();
    });
    document.title = `${tab.label} — AI Universal Launcher`;
  } else {
    document.title = 'AI Universal Launcher';
  }
  renderTabs();
  renderActionBar();
}

async function closeTab(id) {
  const tab = state.tabs.find(t => t.id === id);
  if (!tab) return;
  if (tab.running && !(await api.confirmClose(tab.label))) return;
  await api.kill(id);
  tab.term.dispose();
  tab.el.remove();
  const idx = state.tabs.indexOf(tab);
  state.tabs.splice(idx, 1);
  if (state.activeId === id) {
    const next = state.tabs[idx] || state.tabs[idx - 1];
    activate(next ? next.id : null);
  } else {
    renderTabs();
  }
}

function cycleTab(delta) {
  if (state.tabs.length < 2) return;
  const idx = state.tabs.findIndex(t => t.id === state.activeId);
  const next = state.tabs[(idx + delta + state.tabs.length) % state.tabs.length];
  activate(next.id);
}

function folderName(p) {
  if (!p) return '';
  const parts = p.replace(/[\\/]+$/, '').split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

function renderTabs() {
  const box = $('tabs');
  box.textContent = '';
  for (const t of state.tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (t.id === state.activeId ? ' active' : '') + (t.running ? '' : ' exited');
    el.setAttribute('role', 'tab');
    el.setAttribute('aria-selected', String(t.id === state.activeId));
    el.title = `${t.label}\n${t.cwd}`;

    const dot = document.createElement('span');
    dot.className = 'tab-dot';
    dot.style.background = t.color;

    const label = document.createElement('span');
    label.className = 'tab-label';
    label.textContent = `${t.label} — ${folderName(t.cwd)}`;

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.textContent = '×';
    close.title = '탭 닫기 (Ctrl+Shift+W)';
    close.setAttribute('aria-label', `${t.label} 탭 닫기`);
    close.addEventListener('click', e => {
      e.stopPropagation();
      closeTab(t.id);
    });

    el.append(dot, label, close);
    el.addEventListener('click', () => activate(t.id));
    el.addEventListener('auxclick', e => {
      if (e.button === 1) closeTab(t.id);
    });
    box.appendChild(el);
    t.tabEl = el;
  }
}

// ---------- 키보드 / 클립보드 ----------

function pasteInto(tab) {
  const text = api.clipboardRead();
  if (text && tab.running) tab.term.paste(text);
}

// true 를 반환하면 xterm 이 키를 CLI 로 보낸다.
function handleTermKey(tab, e) {
  if (e.type !== 'keydown') return true;
  const key = e.key.toLowerCase();
  if (e.ctrlKey && e.shiftKey && key === 't') { openPicker(); return false; }
  if (e.ctrlKey && e.shiftKey && key === 'w') { closeTab(tab.id); return false; }
  if (e.ctrlKey && key === 'tab') { cycleTab(e.shiftKey ? -1 : 1); return false; }
  if (e.ctrlKey && !e.shiftKey && !e.altKey && /^[1-9]$/.test(e.key)) {
    const target = state.tabs[Number(e.key) - 1];
    if (target) activate(target.id);
    return false;
  }
  // 선택 영역이 있으면 Ctrl+C 는 복사, 없으면 CLI 로 ^C 전달
  if (e.ctrlKey && !e.shiftKey && key === 'c' && tab.term.hasSelection()) {
    api.clipboardWrite(tab.term.getSelection());
    tab.term.clearSelection();
    return false;
  }
  if (e.ctrlKey && e.shiftKey && key === 'c') {
    if (tab.term.hasSelection()) api.clipboardWrite(tab.term.getSelection());
    return false;
  }
  if (e.ctrlKey && key === 'v') {
    e.preventDefault();
    pasteInto(tab);
    return false;
  }
  return true;
}

document.addEventListener('keydown', e => {
  if (!$('picker-backdrop').classList.contains('hidden')) {
    if (e.key === 'Escape') closePicker();
    return;
  }
  // 터미널에 포커스가 없을 때도 단축키가 동작하도록
  if (e.target.closest && e.target.closest('.xterm')) return;
  const key = e.key.toLowerCase();
  if (e.ctrlKey && e.shiftKey && key === 't') { e.preventDefault(); openPicker(); }
  else if (e.ctrlKey && e.shiftKey && key === 'w' && state.activeId) { e.preventDefault(); closeTab(state.activeId); }
  else if (e.ctrlKey && key === 'tab') { e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); }
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const tab = state.tabs.find(t => t.id === state.activeId);
    if (tab) fitTab(tab);
  }, 50);
});

// ---------- 새 탭 대화상자 ----------

function setError(msg) {
  $('picker-error').textContent = msg || '';
}

function renderServices() {
  const box = $('service-list');
  box.textContent = '';
  for (const s of state.services) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(s.id === state.picker.serviceId));
    const dot = document.createElement('span');
    dot.className = 'tab-dot';
    dot.style.background = s.color;
    chip.append(dot, document.createTextNode(s.name));
    chip.addEventListener('click', () => selectService(s.id));
    box.appendChild(chip);
  }
  const svc = serviceById(state.picker.serviceId);
  $('service-note').textContent = svc && svc.note ? svc.note : '';
  $('command').value = svc ? svc.command : '';
  const canResume = Boolean(svc && svc.resumeArgs);
  $('resume-row').classList.toggle('hidden', !canResume);
  $('start-resume').checked = false;
  $('resume-args').textContent = canResume ? `${svc.command} ${svc.resumeArgs}` : '';
}

function selectService(id) {
  state.picker.serviceId = id;
  const prefs = loadPrefs();
  const lastAccount = (prefs.lastAccount || {})[id];
  const list = state.accounts[id] || [];
  state.picker.accountId = list.some(a => a.id === lastAccount) ? lastAccount : 'default';
  setError('');
  renderServices();
  renderAccounts();
}

function renderAccounts() {
  const box = $('account-list');
  box.textContent = '';
  const serviceId = state.picker.serviceId;
  for (const a of state.accounts[serviceId] || []) {
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.tabIndex = 0;
    chip.setAttribute('role', 'radio');
    chip.setAttribute('aria-checked', String(a.id === state.picker.accountId));
    chip.title = a.dir ? `설정 폴더: ${a.dir}` : 'PC의 기본 설정 폴더 사용';

    const name = document.createElement('span');
    name.textContent = a.name;
    chip.appendChild(name);

    const select = () => {
      state.picker.accountId = a.id;
      renderAccounts();
    };
    chip.addEventListener('click', select);
    chip.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); select(); }
    });

    if (a.dir) {
      const actions = document.createElement('span');
      actions.className = 'chip-actions';
      actions.append(
        miniButton('✎', '이름 바꾸기', () => startRename(chip, a)),
        miniButton('📂', '설정 폴더 열기', () => api.openAccountFolder(serviceId, a.id)),
        miniButton('✕', '목록에서 삭제', () => removeAccount(a))
      );
      chip.appendChild(actions);
    }
    box.appendChild(chip);
  }
}

function miniButton(text, title, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.addEventListener('click', e => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

function startRename(chip, account) {
  const input = document.createElement('input');
  input.type = 'text';
  input.value = account.name;
  input.maxLength = 40;
  input.style.width = '120px';
  chip.textContent = '';
  chip.appendChild(input);
  input.focus();
  input.select();
  let done = false;
  const finish = async commit => {
    if (done) return;
    done = true;
    if (commit && input.value.trim() && input.value.trim() !== account.name) {
      try {
        await api.renameAccount(state.picker.serviceId, account.id, input.value);
        state.accounts[state.picker.serviceId] = await api.listAccounts(state.picker.serviceId);
        setError('');
      } catch (err) {
        setError(cleanError(err));
      }
    }
    renderAccounts();
  };
  input.addEventListener('click', e => e.stopPropagation());
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

async function removeAccount(account) {
  const ok = window.confirm(`'${account.name}' 계정을 목록에서 지울까요?\n로그인 정보가 든 설정 폴더는 지우지 않고 남겨 둡니다:\n${account.dir}`);
  if (!ok) return;
  const serviceId = state.picker.serviceId;
  await api.removeAccount(serviceId, account.id);
  state.accounts[serviceId] = await api.listAccounts(serviceId);
  if (state.picker.accountId === account.id) state.picker.accountId = 'default';
  renderAccounts();
}

function cleanError(err) {
  return String(err && err.message ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

async function addAccount() {
  const input = $('new-account-name');
  const name = input.value.trim();
  if (!name) {
    input.focus();
    return;
  }
  try {
    const serviceId = state.picker.serviceId;
    const acc = await api.addAccount(serviceId, name);
    state.accounts[serviceId] = await api.listAccounts(serviceId);
    state.picker.accountId = acc.id;
    input.value = '';
    setError('');
    renderAccounts();
  } catch (err) {
    setError(cleanError(err));
  }
}

function renderRecent() {
  const box = $('recent-folders');
  box.textContent = '';
  for (const f of state.recentFolders) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = f;
    b.title = f;
    b.addEventListener('click', () => {
      $('folder').value = f;
    });
    box.appendChild(b);
  }
}

function openPicker() {
  const prefs = loadPrefs();
  if (!state.picker.serviceId) {
    state.picker.serviceId = serviceById(prefs.lastService) ? prefs.lastService : state.services[0].id;
  }
  selectService(state.picker.serviceId);
  $('folder').value = prefs.lastFolder || state.recentFolders[0] || state.homeDir;
  $('new-account-name').value = '';
  renderRecent();
  setError('');
  $('picker-backdrop').classList.remove('hidden');
  $('picker-open').focus();
}

function closePicker() {
  $('picker-backdrop').classList.add('hidden');
  const tab = state.tabs.find(t => t.id === state.activeId);
  if (tab) tab.term.focus();
}

async function submitPicker(e) {
  e.preventDefault();
  const serviceId = state.picker.serviceId;
  const accountId = state.picker.accountId;
  const cwd = $('folder').value.trim() || state.homeDir;
  const svc = serviceById(serviceId);

  const cmd = $('command').value.trim();
  if (cmd && cmd !== svc.command) {
    svc.command = await api.setCommand(serviceId, cmd);
  }

  const prefs = loadPrefs();
  prefs.lastService = serviceId;
  prefs.lastFolder = cwd;
  prefs.lastAccount = { ...(prefs.lastAccount || {}), [serviceId]: accountId };
  savePrefs(prefs);

  state.recentFolders = [cwd, ...state.recentFolders.filter(f => f.toLowerCase() !== cwd.toLowerCase())].slice(0, 8);
  const extraArgs = $('start-resume').checked && svc.resumeArgs ? svc.resumeArgs : null;
  closePicker();
  createTab({ serviceId, accountId, cwd, extraArgs });
}

// ---------- 시작 ----------

async function init() {
  const info = await api.init();
  state.services = info.services;
  state.actionOrder = info.actionOrder;
  state.accounts = info.accounts;
  state.recentFolders = info.recentFolders;
  state.homeDir = info.homeDir;

  api.onData((tabId, data) => {
    const tab = state.tabs.find(t => t.id === tabId);
    if (tab) tab.term.write(data);
  });
  api.onExit(onExit);

  $('new-tab').addEventListener('click', openPicker);
  $('empty-new').addEventListener('click', openPicker);
  $('picker-cancel').addEventListener('click', closePicker);
  $('picker').addEventListener('submit', submitPicker);
  $('picker-backdrop').addEventListener('mousedown', e => {
    if (e.target === $('picker-backdrop')) closePicker();
  });
  $('add-account').addEventListener('click', addAccount);
  $('new-account-name').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addAccount(); }
  });
  $('browse').addEventListener('click', async () => {
    const picked = await api.pickFolder($('folder').value);
    if (picked) $('folder').value = picked;
  });
  $('action-all').addEventListener('click', () => {
    const tab = state.tabs.find(t => t.id === state.activeId);
    if (tab) sendCommand(tab, '/', false);
  });
  $('reset-command').addEventListener('click', async () => {
    const svc = serviceById(state.picker.serviceId);
    svc.command = await api.setCommand(svc.id, '');
    $('command').value = svc.command;
  });

  activate(null);
  openPicker();
}

init();
})();
