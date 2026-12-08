'use strict';

const fs = require('fs');
const path = require('path');
const { SERVICES, DEFAULT_ACCOUNT_ID, slugify } = require('./services');

const MAX_RECENT = 8;

// 설정 파일(JSON) 하나로 계정 목록, 서비스별 실행 명령, 최근 폴더를 관리한다.
class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.accountsRoot = path.join(dataDir, 'accounts');
    this.file = path.join(dataDir, 'settings.json');
    this.data = this._load();
  }

  _load() {
    let data = {};
    try {
      data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (_) {
      data = {};
    }
    data.accounts = data.accounts || {};
    data.commands = data.commands || {};
    data.recentFolders = Array.isArray(data.recentFolders) ? data.recentFolders : [];
    for (const id of Object.keys(SERVICES)) {
      if (!Array.isArray(data.accounts[id])) data.accounts[id] = [];
    }
    return data;
  }

  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  // 기본 계정(시스템 설정 그대로) + 사용자가 추가한 계정들
  listAccounts(serviceId) {
    const custom = this.data.accounts[serviceId] || [];
    return [{ id: DEFAULT_ACCOUNT_ID, name: '기본', dir: null }, ...custom];
  }

  getAccount(serviceId, accountId) {
    return this.listAccounts(serviceId).find(a => a.id === accountId) || null;
  }

  addAccount(serviceId, name) {
    const service = SERVICES[serviceId];
    if (!service) throw new Error('알 수 없는 서비스입니다: ' + serviceId);
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('계정 이름을 입력하세요.');
    const list = this.data.accounts[serviceId];
    if (trimmed === '기본' || list.some(a => a.name === trimmed)) {
      throw new Error('같은 이름의 계정이 이미 있습니다.');
    }
    const base = slugify(trimmed);
    let folder = base;
    let n = 2;
    const serviceRoot = path.join(this.accountsRoot, serviceId);
    while (list.some(a => a.id === folder) || fs.existsSync(path.join(serviceRoot, folder))) {
      folder = `${base}-${n++}`;
    }
    const dir = path.join(serviceRoot, folder);
    const account = { id: folder, name: trimmed, dir };
    list.push(account);
    this._save();
    return account;
  }

  renameAccount(serviceId, accountId, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) throw new Error('계정 이름을 입력하세요.');
    const list = this.data.accounts[serviceId] || [];
    if (trimmed === '기본' || list.some(a => a.name === trimmed && a.id !== accountId)) {
      throw new Error('같은 이름의 계정이 이미 있습니다.');
    }
    const acc = list.find(a => a.id === accountId);
    if (!acc) throw new Error('계정을 찾을 수 없습니다.');
    acc.name = trimmed;
    this._save();
    return acc;
  }

  // 목록에서만 지운다. 로그인 정보가 든 폴더는 실수 방지를 위해 남겨 둔다.
  removeAccount(serviceId, accountId) {
    const list = this.data.accounts[serviceId] || [];
    const idx = list.findIndex(a => a.id === accountId);
    if (idx === -1) return null;
    const [removed] = list.splice(idx, 1);
    this._save();
    return removed;
  }

  getCommand(serviceId) {
    return this.data.commands[serviceId] || SERVICES[serviceId].command;
  }

  setCommand(serviceId, command) {
    const trimmed = String(command || '').trim();
    if (!trimmed || trimmed === SERVICES[serviceId].command) {
      delete this.data.commands[serviceId];
    } else {
      this.data.commands[serviceId] = trimmed;
    }
    this._save();
  }

  getRecentFolders() {
    return this.data.recentFolders.slice();
  }

  pushRecentFolder(folder) {
    if (!folder) return;
    const list = this.data.recentFolders.filter(f => f.toLowerCase() !== folder.toLowerCase());
    list.unshift(folder);
    this.data.recentFolders = list.slice(0, MAX_RECENT);
    this._save();
  }

  // 계정 폴더를 만들고, 서비스가 요구하는 초기 설정 파일을 (없을 때만) 넣는다.
  prepareAccountDir(serviceId, account) {
    if (!account || !account.dir) return;
    fs.mkdirSync(account.dir, { recursive: true });
    const seeds = SERVICES[serviceId].seedFiles || {};
    for (const [name, content] of Object.entries(seeds)) {
      const p = path.join(account.dir, name);
      if (!fs.existsSync(p)) fs.writeFileSync(p, content, 'utf8');
    }
  }
}

module.exports = { Store };
