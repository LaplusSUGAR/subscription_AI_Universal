'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SERVICES } = require('./services');

// 카드(앱 + 계정 이름표) 목록을 JSON 파일 하나에 저장한다.
//
// 앱 카드: { id, kind: 'app', name, appName, color, app: { type, target, args }, icon }
// CLI 카드: { id, kind: 'cli', name, appName, color, cli: { serviceId, isolated, dir, cwd } }
class Store {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.accountsRoot = path.join(dataDir, 'accounts');
    this.scriptsDir = path.join(dataDir, 'scripts');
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
    if (!Array.isArray(data.cards)) data.cards = [];
    data.commands = data.commands || {};
    return data;
  }

  _save() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  _newId() {
    let id;
    do id = crypto.randomBytes(4).toString('hex');
    while (this.data.cards.some(c => c.id === id));
    return id;
  }

  listCards() {
    return this.data.cards.map(c => ({ ...c }));
  }

  getCard(id) {
    return this.data.cards.find(c => c.id === id) || null;
  }

  addAppCard({ name, appName, color, app, icon }) {
    if (!app || !app.type || !app.target) throw new Error('실행할 앱이 없습니다.');
    const card = {
      id: this._newId(),
      kind: 'app',
      name: String(name || '').trim(),
      appName: String(appName || '').trim() || '앱',
      color: color || '#6b7280',
      app: { type: app.type, target: app.target, args: app.args || '' },
      icon: icon || null
    };
    this.data.cards.push(card);
    this._save();
    return { ...card };
  }

  // isolated 가 true 면 이 카드만의 설정 폴더(=별도 계정)를 쓴다. false 면 PC 기본 로그인.
  addCliCard({ name, serviceId, isolated, cwd }) {
    const service = SERVICES[serviceId];
    if (!service) throw new Error('알 수 없는 CLI입니다.');
    const id = this._newId();
    const card = {
      id,
      kind: 'cli',
      name: String(name || '').trim(),
      appName: service.name,
      color: service.color,
      cli: {
        serviceId,
        isolated: Boolean(isolated),
        // 한글 경로 문제를 피하려고 폴더 이름은 영문 id 로 만든다.
        dir: isolated ? path.join(this.accountsRoot, serviceId, id) : null,
        cwd: cwd || ''
      }
    };
    this.data.cards.push(card);
    this._save();
    return { ...card };
  }

  updateCard(id, patch) {
    const card = this.getCard(id);
    if (!card) throw new Error('카드를 찾을 수 없습니다.');
    if (patch.name !== undefined) card.name = String(patch.name).trim();
    if (patch.appName !== undefined && String(patch.appName).trim()) card.appName = String(patch.appName).trim();
    if (patch.color) card.color = patch.color;
    if (patch.icon !== undefined) card.icon = patch.icon;
    if (card.kind === 'app' && patch.args !== undefined) card.app.args = String(patch.args);
    if (card.kind === 'cli' && patch.cwd !== undefined) card.cli.cwd = String(patch.cwd);
    this._save();
    return { ...card };
  }

  // 목록에서만 지운다. CLI 계정 폴더(로그인 정보)는 실수 방지를 위해 남긴다.
  removeCard(id) {
    const idx = this.data.cards.findIndex(c => c.id === id);
    if (idx === -1) return null;
    const [removed] = this.data.cards.splice(idx, 1);
    this._save();
    return removed;
  }

  moveCard(id, toIndex) {
    const idx = this.data.cards.findIndex(c => c.id === id);
    if (idx === -1) return;
    const [card] = this.data.cards.splice(idx, 1);
    const to = Math.max(0, Math.min(this.data.cards.length, toIndex));
    this.data.cards.splice(to, 0, card);
    this._save();
  }

  hasTarget(target) {
    const t = String(target).toLowerCase();
    return this.data.cards.some(c => c.kind === 'app' && c.app.target.toLowerCase() === t);
  }

  getCommand(serviceId) {
    return this.data.commands[serviceId] || SERVICES[serviceId].command;
  }

  setCommand(serviceId, command) {
    const trimmed = String(command || '').trim();
    if (!trimmed || trimmed === SERVICES[serviceId].command) delete this.data.commands[serviceId];
    else this.data.commands[serviceId] = trimmed;
    this._save();
  }

  // CLI 계정 폴더를 만들고, 서비스가 요구하는 초기 설정 파일을 (없을 때만) 넣는다.
  prepareCliDir(card) {
    const dir = card.cli && card.cli.dir;
    if (!dir) return;
    fs.mkdirSync(dir, { recursive: true });
    const seeds = SERVICES[card.cli.serviceId].seedFiles || {};
    for (const [name, content] of Object.entries(seeds)) {
      const p = path.join(dir, name);
      if (!fs.existsSync(p)) fs.writeFileSync(p, content, 'utf8');
    }
  }
}

module.exports = { Store };
