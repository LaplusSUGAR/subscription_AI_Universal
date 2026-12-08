'use strict';

(() => {
  const api = window.api;
  const $ = id => document.getElementById(id);

  const state = {
    cards: [],
    services: [],
    homeDir: '',
    editing: null, // 편집 중인 카드 id (없으면 새로 추가)
    pendingApp: null, // 추가하려는 앱 정보 (직접 추가 / 끌어다 놓기)
    pendingIcon: undefined,
    cliService: null,
    candidates: []
  };

  // ---------- 공통 ----------

  let toastTimer = null;
  function toast(msg, isError = false) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('error', isError);
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), isError ? 7000 : 2500);
  }

  function cleanError(err) {
    return String(err && err.message ? err.message : err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  }

  function iconEl(icon, label, color, size = '') {
    const box = document.createElement('div');
    box.className = 'card-icon' + (size ? ' ' + size : '');
    if (icon) {
      const img = document.createElement('img');
      img.src = icon;
      img.alt = '';
      box.appendChild(img);
    } else {
      box.style.background = color || '#6b7280';
      box.textContent = (label || '?').trim().charAt(0).toUpperCase();
    }
    return box;
  }

  function serviceById(id) {
    return state.services.find(s => s.id === id);
  }

  // ---------- 카드 목록 ----------

  function render() {
    const grid = $('grid');
    grid.textContent = '';
    $('empty').classList.toggle('hidden', state.cards.length > 0);
    for (const card of state.cards) {
      const el = document.createElement('div');
      el.className = 'card';
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      const title = card.name || card.appName;
      el.setAttribute('aria-label', `${card.appName} ${card.name || ''} 실행`);
      el.title = `${card.appName}${card.name ? ' · ' + card.name : ''}\n클릭해서 실행`;

      if (card.kind === 'cli') {
        const badge = document.createElement('span');
        badge.className = 'badge';
        badge.textContent = 'CLI';
        el.appendChild(badge);
      }

      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'card-edit';
      edit.textContent = '⋯';
      edit.title = '편집';
      edit.setAttribute('aria-label', `${title} 편집`);
      edit.addEventListener('click', e => {
        e.stopPropagation();
        openEdit(card.id);
      });
      el.appendChild(edit);

      el.appendChild(iconEl(card.icon, card.appName, card.color));
      const name = document.createElement('div');
      name.className = 'card-name';
      name.textContent = title;
      el.appendChild(name);
      if (card.name) {
        const sub = document.createElement('div');
        sub.className = 'card-app';
        sub.textContent = card.appName;
        el.appendChild(sub);
      }

      const go = () => launch(card, el);
      el.addEventListener('click', go);
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      });
      el.addEventListener('contextmenu', e => {
        e.preventDefault();
        openEdit(card.id);
      });
      grid.appendChild(el);
    }
  }

  async function launch(card, el) {
    el.classList.add('launching');
    const r = await api.launch(card.id);
    setTimeout(() => el.classList.remove('launching'), 600);
    const label = card.name ? `${card.appName} · ${card.name}` : card.appName;
    if (r.ok) toast(`${label} 실행`);
    else toast(r.error, true);
  }

  function openEdit(id) {
    const card = state.cards.find(c => c.id === id);
    if (!card) return;
    if (card.kind === 'cli') openCliDialog(card);
    else openAppDialog({ card });
  }

  async function refreshCards(cards) {
    state.cards = cards || (await api.init()).cards;
    render();
  }

  // ---------- 설치된 앱 찾기 ----------

  async function openDiscover() {
    const dlg = $('dlg-discover');
    $('discover-list').textContent = '';
    $('discover-status').textContent = '설치된 앱을 찾는 중…';
    $('discover-add').disabled = true;
    if (!dlg.open) dlg.showModal();
    let list = [];
    try {
      list = await api.discover();
    } catch (err) {
      $('discover-status').textContent = cleanError(err);
      return;
    }
    state.candidates = list;
    renderCandidates();
  }

  function renderCandidates() {
    const box = $('discover-list');
    box.textContent = '';
    const list = state.candidates;
    if (list.length === 0) {
      $('discover-status').textContent = '찾은 AI 앱이 없습니다. "직접 추가"로 exe나 바로가기를 골라 주세요.';
      $('discover-add').disabled = true;
      return;
    }
    $('discover-status').textContent = `${list.length}개를 찾았습니다.`;
    list.forEach((c, i) => {
      const row = document.createElement('label');
      row.className = 'discover-row' + (c.added ? ' added' : '');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.dataset.index = String(i);
      check.disabled = c.added;
      check.checked = !c.added;
      const text = document.createElement('div');
      text.className = 'discover-text';
      const n = document.createElement('div');
      n.className = 'discover-name';
      n.textContent = c.displayName + (c.added ? ' (이미 추가됨)' : '');
      const d = document.createElement('div');
      d.className = 'discover-detail';
      d.textContent = c.detail;
      d.title = c.detail;
      text.append(n, d);
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = '계정 / 이름';
      input.maxLength = 40;
      input.dataset.index = String(i);
      input.disabled = c.added;
      input.addEventListener('click', e => e.preventDefault());
      input.addEventListener('input', () => {
        if (input.value.trim()) check.checked = true;
      });
      row.append(check, iconEl(c.icon, c.appName, c.color, 'small'), text, input);
      box.appendChild(row);
    });
    updateDiscoverButton();
    box.addEventListener('change', updateDiscoverButton);
  }

  function updateDiscoverButton() {
    const any = [...$('discover-list').querySelectorAll('input[type=checkbox]')].some(c => c.checked && !c.disabled);
    $('discover-add').disabled = !any;
  }

  async function addSelectedCandidates(e) {
    e.preventDefault();
    const rows = [...$('discover-list').querySelectorAll('.discover-row')];
    let cards = null;
    let count = 0;
    for (const row of rows) {
      const check = row.querySelector('input[type=checkbox]');
      if (!check.checked || check.disabled) continue;
      const c = state.candidates[Number(check.dataset.index)];
      const name = row.querySelector('input[type=text]').value.trim();
      await api.addApp({ name, appName: c.appName, color: c.color, app: c.app, icon: c.icon });
      count++;
    }
    if (count) {
      cards = (await api.init()).cards;
      await refreshCards(cards);
      toast(`${count}개 앱을 추가했습니다.`);
    }
    $('dlg-discover').close();
  }

  // ---------- 앱 카드 추가/편집 ----------

  async function pickAndAddApp() {
    const p = await api.pickApp();
    if (p) await addFromPath(p);
  }

  async function addFromPath(p) {
    try {
      const info = await api.inspectPath(p);
      if (info.added) toast('이미 추가된 앱입니다. 같은 앱의 다른 계정은 따로 설치된 앱을 골라 주세요.', true);
      openAppDialog({ info });
    } catch (err) {
      toast(cleanError(err), true);
    }
  }

  // { card } 편집 또는 { info } 새로 추가
  function openAppDialog({ card, info }) {
    state.editing = card ? card.id : null;
    state.pendingApp = info || null;
    state.pendingIcon = undefined;
    const src = card || info;
    $('app-title').textContent = card ? '앱 편집' : '앱 추가';
    $('app-name').value = card ? card.name : '';
    $('app-appname').value = src.appName;
    const app = card ? card.app : info.app;
    $('app-path').textContent = card ? app.target : info.detail;
    $('app-args-row').classList.toggle('hidden', app.type !== 'exe');
    $('app-args').value = app.args || '';
    $('app-delete').classList.toggle('hidden', !card);
    $('app-error').textContent = '';
    setAppIcon(src.icon, src.appName, src.color);
    $('dlg-app').showModal();
    $('app-name').focus();
  }

  function setAppIcon(icon, label, color) {
    const box = $('app-icon');
    const fresh = iconEl(icon, label, color, 'big');
    box.replaceWith(fresh);
    fresh.id = 'app-icon';
  }

  async function saveApp(e) {
    e.preventDefault();
    try {
      const name = $('app-name').value.trim();
      const appName = $('app-appname').value.trim();
      if (state.editing) {
        const patch = { name, appName, args: $('app-args').value };
        if (state.pendingIcon !== undefined) patch.icon = state.pendingIcon;
        await api.updateCard(state.editing, patch);
      } else {
        const info = state.pendingApp;
        await api.addApp({
          name,
          appName: appName || info.appName,
          color: info.color,
          app: { ...info.app, args: $('app-args').value },
          icon: state.pendingIcon !== undefined ? state.pendingIcon : info.icon
        });
      }
      $('dlg-app').close();
      await refreshCards();
    } catch (err) {
      $('app-error').textContent = cleanError(err);
    }
  }

  async function deleteCard(id, dlg) {
    const card = state.cards.find(c => c.id === id);
    if (!card) return;
    const label = card.name ? `${card.appName} · ${card.name}` : card.appName;
    const extra = card.kind === 'cli' && card.cli.dir ? '\n이 카드 전용 로그인 정보 폴더는 지우지 않고 남겨 둡니다.' : '\n설치된 앱 자체는 지워지지 않습니다.';
    if (!window.confirm(`'${label}' 카드를 지울까요?${extra}`)) return;
    await api.removeCard(id);
    dlg.close();
    await refreshCards();
  }

  // ---------- CLI 카드 ----------

  function openCliDialog(card) {
    state.editing = card ? card.id : null;
    const isEdit = Boolean(card);
    $('cli-title').textContent = isEdit ? 'CLI 편집' : 'CLI 추가';
    $('cli-name').value = card ? card.name : '';
    $('cli-cwd').value = card ? card.cli.cwd : state.homeDir;
    $('cli-service-row').classList.toggle('hidden', isEdit);
    $('cli-account-row').classList.toggle('hidden', isEdit);
    $('cli-delete').classList.toggle('hidden', !isEdit);
    $('cli-open-folder').classList.toggle('hidden', !(isEdit && card.cli.dir));
    $('cli-error').textContent = '';
    document.querySelector('input[name=cli-account][value=default]').checked = true;
    selectCliService(card ? card.cli.serviceId : state.cliService || state.services[0].id);
    $('cli-account-info').textContent = isEdit
      ? card.cli.dir
        ? `이 카드 전용 계정 · 설정 폴더: ${card.cli.dir}`
        : 'PC에 이미 로그인된 계정을 씁니다.'
      : '';
    $('dlg-cli').showModal();
    $('cli-name').focus();
  }

  function selectCliService(id) {
    state.cliService = id;
    const box = $('cli-services');
    box.textContent = '';
    for (const s of state.services) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(s.id === id));
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = s.color;
      b.append(dot, document.createTextNode(s.name));
      b.addEventListener('click', () => selectCliService(s.id));
      box.appendChild(b);
    }
    const svc = serviceById(id);
    $('cli-service-note').textContent = svc.note || '';
    $('cli-command').value = svc.command;
  }

  async function saveCli(e) {
    e.preventDefault();
    try {
      const svc = serviceById(state.cliService);
      const cmd = $('cli-command').value.trim();
      if (cmd && cmd !== svc.command) svc.command = await api.setCommand(svc.id, cmd);
      const name = $('cli-name').value.trim();
      const cwd = $('cli-cwd').value.trim();
      if (state.editing) {
        await api.updateCard(state.editing, { name, cwd });
      } else {
        const isolated = document.querySelector('input[name=cli-account]:checked').value === 'isolated';
        await api.addCli({ name, serviceId: svc.id, isolated, cwd });
      }
      $('dlg-cli').close();
      await refreshCards();
    } catch (err) {
      $('cli-error').textContent = cleanError(err);
    }
  }

  // ---------- 끌어다 놓기 ----------

  let dragDepth = 0;
  function setupDrop() {
    window.addEventListener('dragenter', e => {
      if (!e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return;
      dragDepth++;
      $('drop-overlay').classList.remove('hidden');
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) $('drop-overlay').classList.add('hidden');
    });
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', async e => {
      e.preventDefault();
      dragDepth = 0;
      $('drop-overlay').classList.add('hidden');
      const file = e.dataTransfer.files[0];
      if (!file) return;
      await addFromPath(api.pathForFile(file));
    });
  }

  // ---------- 시작 ----------

  async function init() {
    const info = await api.init();
    state.cards = info.cards;
    state.services = info.services;
    state.homeDir = info.homeDir;
    render();

    $('btn-discover').addEventListener('click', openDiscover);
    $('empty-discover').addEventListener('click', openDiscover);
    $('btn-add-app').addEventListener('click', pickAndAddApp);
    $('btn-add-cli').addEventListener('click', () => openCliDialog(null));

    $('form-discover').addEventListener('submit', addSelectedCandidates);
    $('discover-cancel').addEventListener('click', () => $('dlg-discover').close());
    $('discover-manual').addEventListener('click', () => {
      $('dlg-discover').close();
      pickAndAddApp();
    });

    $('form-app').addEventListener('submit', saveApp);
    $('app-cancel').addEventListener('click', () => $('dlg-app').close());
    $('app-delete').addEventListener('click', () => deleteCard(state.editing, $('dlg-app')));
    $('app-change-icon').addEventListener('click', async () => {
      const icon = await api.pickIcon();
      if (icon) {
        state.pendingIcon = icon;
        setAppIcon(icon);
      }
    });

    $('form-cli').addEventListener('submit', saveCli);
    $('cli-cancel').addEventListener('click', () => $('dlg-cli').close());
    $('cli-delete').addEventListener('click', () => deleteCard(state.editing, $('dlg-cli')));
    $('cli-open-folder').addEventListener('click', () => api.openCliFolder(state.editing));
    $('cli-browse').addEventListener('click', async () => {
      const p = await api.pickFolder($('cli-cwd').value);
      if (p) $('cli-cwd').value = p;
    });
    $('cli-command-reset').addEventListener('click', async () => {
      const svc = serviceById(state.cliService);
      svc.command = await api.setCommand(svc.id, '');
      $('cli-command').value = svc.command;
    });

    setupDrop();
  }

  init();
})();
