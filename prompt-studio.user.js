// ==UserScript==
// @name         🧰 AI Studio Prompt Studio
// @author       @Mèo-xù
// @namespace    https://aistudio.google.com/
// @version      2.5.1
// @updateURL    https://raw.githubusercontent.com/CielHaka/promt_studio/main/prompt-studio.user.js
// @downloadURL  https://raw.githubusercontent.com/CielHaka/promt_studio/main/prompt-studio.user.js
// @description  Tiện ích độc lập cho Google AI Studio: Nút mở gọn trong thanh menu trái, Freeze System Prompt siêu nhanh không phá layout, Turbo Render >300k–500k token, Mèo PiP + Âm nền giữ tab, Chuông báo 3 kiểu, Worker nén rác & tách Lorebook, Hàng đợi lệnh ĐẦU/CUỐI, Tin từ tác giả & Tự động cập nhật GitHub.
// @match        https://aistudio.google.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @connect      docs.google.com
// @connect      googleusercontent.com
// @connect      *
// ==/UserScript==

(function () {
  'use strict';
  if (window.__AISTUDIO_PROMPT_STUDIO_ACTIVE__) return;
  window.__AISTUDIO_PROMPT_STUDIO_ACTIVE__ = true;
  try { if (document.documentElement) document.documentElement.setAttribute('data-sph-active', '1'); } catch (e) {}

  const APP_VER = '2.5.1';
  const GH_BASE = 'https://raw.githubusercontent.com/CielHaka/promt_studio/main/';
  const GH_SCRIPT_URL = GH_BASE + 'prompt-studio.user.js';
  const GH_ANN_URL = GH_BASE + 'tin.json';
  const GH_FIX_URL = GH_BASE + 'fix.css';
  const AUTHOR = '@Mèo-xù';
  const LS_CFG = 'sph_cfg_v20';
  const LS_POS = 'sph_fab_pos_v1';
  const LS_PKG_META = 'sph_sys_meta_v20';
  const LS_ORIG_META = 'sph_orig_meta_v20';
  const LS_SNAP_META = 'sph_snap_meta_v25';
  const LS_SHEET_CMDS = 'sph_sheet_cmds_v11';
  const LS_LOCAL_CMDS = 'sph_local_cmds_v11';
  const LS_CMD_QUEUE = 'sph_cmd_queue_v22';
  const LS_CMD_PRESETS = 'sph_cmd_presets_v25';
  const LS_CTRL_CACHE = 'sph_ctrl_cache_v1';
  const AISTUDIO_SYS_LS_KEY = 'aistudio_all_system_instructions';
  const SNAP_MAX_HISTORY = 5;

  /* ======================== 1. LƯU TRỮ REVISION + INDEXEDDB 5 SNAPSHOT ======================== */
  const SPH_GM_ONLY_KEYS = new Set([LS_SHEET_CMDS, LS_LOCAL_CMDS, LS_CMD_QUEUE, LS_CMD_PRESETS, LS_CTRL_CACHE]);
  const SPH_LS_MIRROR_MAX = 80000;

  const Store = {
    hasGM: (typeof GM_getValue === 'function' && typeof GM_setValue === 'function'),
    _rev: 0,
    _unwrap(raw) {
      if (raw == null) return null;
      const p = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      if (p && typeof p === 'object' && p.__sphEnv === 1 && ('v' in p)) {
        return { env: true, ts: Number(p.ts) || 0, rev: Number(p.rev) || 0, v: p.v };
      }
      return { env: false, ts: 0, rev: 0, v: p };
    },
    _isNewer(a, b) {
      if (!b) return true;
      if (!a) return false;
      if (a.env !== b.env) return a.env;
      if (a.ts !== b.ts) return a.ts > b.ts;
      return a.rev >= b.rev;
    },
    get(key, fallback) {
      let gmRec = null, lsRec = null;
      if (this.hasGM) {
        try { const raw = GM_getValue(key, null); if (raw != null) gmRec = this._unwrap(raw); } catch (e) {}
      }
      try { const rawLs = localStorage.getItem(key); if (rawLs != null) lsRec = this._unwrap(rawLs); } catch (e) {}
      if (!gmRec && !lsRec) return fallback;
      if (gmRec && !lsRec) return gmRec.v;
      if (lsRec && !gmRec) {
        if (this.hasGM) {
          try {
            const s = JSON.stringify({ __sphEnv: 1, ts: lsRec.ts || Date.now(), rev: lsRec.rev || 1, v: lsRec.v });
            GM_setValue(key, s);
            if (SPH_GM_ONLY_KEYS.has(key) || s.length > SPH_LS_MIRROR_MAX) {
              try { localStorage.removeItem(key); } catch (e2) {}
            }
          } catch (e) {}
        }
        return lsRec.v;
      }
      const pick = this._isNewer(gmRec, lsRec) ? gmRec : lsRec;
      if (this.hasGM && pick === gmRec && SPH_GM_ONLY_KEYS.has(key)) {
        try { localStorage.removeItem(key); } catch (e) {}
      }
      return pick.v;
    },
    set(key, val) {
      let s = '';
      try {
        s = JSON.stringify({ __sphEnv: 1, ts: Date.now(), rev: ++this._rev, v: val });
      } catch (e) {
        return { ok: false, gmOk: false, lsOk: false, error: 'JSON: ' + (e && e.message || e) };
      }
      let gmOk = false, lsOk = false, err = '';
      if (this.hasGM) {
        try { GM_setValue(key, s); gmOk = true; }
        catch (e) { err = 'GM: ' + (e && e.message || e); }
      }
      const skipLs = this.hasGM && gmOk && (SPH_GM_ONLY_KEYS.has(key) || s.length > SPH_LS_MIRROR_MAX);
      if (skipLs) {
        try { localStorage.removeItem(key); } catch (e) {}
      } else {
        try { localStorage.setItem(key, s); lsOk = true; }
        catch (e) { err = (err ? err + ' | ' : '') + 'LS: ' + (e && e.message || e); }
      }
      return { ok: gmOk || lsOk, gmOk, lsOk, error: (gmOk || lsOk) ? '' : (err || 'Không thể lưu bộ nhớ') };
    }
  };

  let CFG = Object.assign({
    sheetUrl: '',
    insertPos: 'bottom',   // 'top' | 'bottom'
    activeTab: 'ctrl',     // 'ctrl' | 'io' | 'opt' | 'cmds'
    cmdSource: 'sheet',    // 'sheet' | 'local'
    freezeSys: true,       // Khoá hiển thị cứng (display:none) ô System Prompt chống đơ
    turboRender: true,     // Tối ưu hiển thị >300k token
    dedupeMove: true,      // Tự gỡ bản cũ & dời sang vị trí mới nếu lệnh trùng
    stripComments: false,
    collapseLines: false,  // Tùy chọn rút gọn đường kẻ dài (mặc định TẮT để bảo toàn khung UI)
    bellOn: true,          // Chuông báo khi tác vụ hoàn tất
    bellType: 'chime',     // 'chime' | 'pixel' | 'piano'
    bellVol: 0.9,          // 0..1
    bgAudioKeep: true,     // Âm thanh nền siêu tĩnh giữ tab sống khi chuyển app trên mobile
    waitGoogleSave: true,  // Chờ Google hoàn tất Save/CountTokens sau khi nạp prompt/dán lệnh rồi mới reo chuông
    launchMode: 'sidebar', // 'sidebar' | 'fab' | 'both' — mặc định đặt gọn trong thanh menu trái GGAI
    annOn: true            // Tự hiện thông báo mới từ tác giả (tin.json)
  }, Store.get(LS_CFG, Store.get('sph_cfg_v11', {})));
  const saveCfg = () => Store.set(LS_CFG, CFG);

  let SHEET_CMDS = Store.get(LS_SHEET_CMDS, []);
  if (!Array.isArray(SHEET_CMDS)) SHEET_CMDS = [];
  let LOCAL_CMDS = Store.get(LS_LOCAL_CMDS, []);
  if (!Array.isArray(LOCAL_CMDS)) LOCAL_CMDS = [];

  let CMD_QUEUE = Store.get(LS_CMD_QUEUE, []);
  if (!Array.isArray(CMD_QUEUE)) CMD_QUEUE = [];
  CMD_QUEUE = CMD_QUEUE.filter(x => x && x.id && x.text).map(x => ({
    id: String(x.id),
    name: String(x.name || 'Lệnh'),
    text: String(x.text),
    pos: x.pos === 'top' ? 'top' : 'bottom'
  }));
  const saveQueue = () => Store.set(LS_CMD_QUEUE, CMD_QUEUE);

  let CMD_PRESETS = Store.get(LS_CMD_PRESETS, []);
  if (!Array.isArray(CMD_PRESETS)) CMD_PRESETS = [];
  CMD_PRESETS = CMD_PRESETS.filter(p => p && p.id && p.name && Array.isArray(p.items)).map(p => ({
    id: String(p.id),
    name: String(p.name).slice(0, 60),
    ts: Number(p.ts) || Date.now(),
    items: p.items.filter(x => x && x.text).map(x => ({
      id: String(x.id || ('p_' + Math.random().toString(36).slice(2, 7))),
      name: String(x.name || 'Lệnh'),
      text: String(x.text),
      pos: x.pos === 'top' ? 'top' : 'bottom'
    }))
  })).slice(0, 24);
  const savePresets = () => Store.set(LS_CMD_PRESETS, CMD_PRESETS);

  let MEM_PKG = null;
  let MEM_ORIG = null;
  let PKG_META = Store.get(LS_PKG_META, Store.get('sph_sys_meta_v12', null));
  let ORIG_META = Store.get(LS_ORIG_META, null);
  let SNAP_META = Store.get(LS_SNAP_META, []);
  if (!Array.isArray(SNAP_META)) SNAP_META = [];
  const MEM_SNAPS = new Map();

  const BigStore = {
    _open() {
      return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB không khả dụng'));
        const req = indexedDB.open('sph_big_store_v1', 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('Lỗi mở IndexedDB'));
      });
    },
    async putKey(dbKey, pkg) {
      try {
        const db = await this._open();
        await new Promise((resolve, reject) => {
          const tx = db.transaction('kv', 'readwrite');
          const st = tx.objectStore('kv');
          if (pkg) st.put(pkg, dbKey);
          else st.delete(dbKey);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); reject(tx.error || new Error('Lỗi ghi IndexedDB')); };
          tx.onabort = () => { db.close(); reject(tx.error || new Error('IndexedDB bị hủy (hết dung lượng)')); };
        });
        return { ok: true, error: '' };
      } catch (e) {
        return { ok: false, error: (e && e.message) ? String(e.message) : String(e) };
      }
    },
    async getKey(dbKey) {
      try {
        const db = await this._open();
        return await new Promise((resolve, reject) => {
          const tx = db.transaction('kv', 'readonly');
          const req = tx.objectStore('kv').get(dbKey);
          req.onsuccess = () => { db.close(); resolve(req.result || null); };
          req.onerror = () => { db.close(); reject(req.error); };
        });
      } catch (e) { return null; }
    },
    async savePkg(pkg) {
      const r = await this.putKey('sys_pkg', pkg);
      if (r.ok || !pkg) {
        MEM_PKG = pkg;
        PKG_META = pkg ? { title: pkg.title, len: pkg.len, lines: pkg.lines, ts: pkg.ts } : null;
        Store.set(LS_PKG_META, PKG_META);
      } else {
        MEM_PKG = pkg;
        toast('⚠️ IndexedDB không lưu được dài hạn (' + r.error + ') — chỉ giữ tạm trên RAM phiên này!', 4500);
      }
      return r;
    },
    async loadPkg() {
      if (MEM_PKG && MEM_PKG.text) return MEM_PKG;
      const res = await this.getKey('sys_pkg');
      if (res && res.text) {
        MEM_PKG = res;
        PKG_META = { title: res.title, len: res.len, lines: res.lines, ts: res.ts };
        return res;
      }
      return null;
    },
    async saveOrigBackup(pkg, reason = 'Sao lưu tự động') {
      if (!pkg) {
        await this.putKey('sys_orig_backup', null);
        MEM_ORIG = null;
        ORIG_META = null;
        Store.set(LS_ORIG_META, null);
        return { ok: true, error: '' };
      }
      const rOrig = await this.putKey('sys_orig_backup', pkg);
      if (rOrig.ok) {
        MEM_ORIG = pkg;
        ORIG_META = { title: pkg.title, len: pkg.len, lines: pkg.lines, ts: pkg.ts };
        Store.set(LS_ORIG_META, ORIG_META);
      } else {
        MEM_ORIG = pkg;
      }
      // Đồng thời lưu vào lịch sử 5 bản Snapshot gần nhất
      const snapId = 'sn_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
      const snapObj = Object.assign({ id: snapId, reason, cid: pkg.cid || getChatId() }, pkg);
      const rSnap = await this.putKey('sys_snap_' + snapId, snapObj);
      MEM_SNAPS.set(snapId, snapObj);
      if (rSnap.ok) {
        const metaItem = {
          id: snapId,
          title: snapObj.title || 'System Prompt',
          reason: String(reason || 'Snapshot').slice(0, 48),
          cid: snapObj.cid,
          len: snapObj.len,
          lines: snapObj.lines,
          ts: snapObj.ts || Date.now()
        };
        SNAP_META = [metaItem, ...SNAP_META.filter(x => x && x.id !== snapId)];
        while (SNAP_META.length > SNAP_MAX_HISTORY) {
          const old = SNAP_META.pop();
          if (old && old.id) {
            MEM_SNAPS.delete(old.id);
            this.putKey('sys_snap_' + old.id, null);
          }
        }
        Store.set(LS_SNAP_META, SNAP_META);
      }
      return rSnap.ok ? rSnap : rOrig;
    },
    async loadOrigBackup() {
      if (MEM_ORIG && MEM_ORIG.text) return MEM_ORIG;
      const res = await this.getKey('sys_orig_backup');
      if (res && res.text) {
        MEM_ORIG = res;
        ORIG_META = { title: res.title, len: res.len, lines: res.lines, ts: res.ts };
        return res;
      }
      return null;
    },
    async loadSnapshot(id) {
      if (MEM_SNAPS.has(id)) return MEM_SNAPS.get(id);
      const res = await this.getKey('sys_snap_' + id);
      if (res && res.text) {
        MEM_SNAPS.set(id, res);
        return res;
      }
      return null;
    },
    async deleteSnapshot(id) {
      MEM_SNAPS.delete(id);
      await this.putKey('sys_snap_' + id, null);
      SNAP_META = SNAP_META.filter(x => x && x.id !== id);
      Store.set(LS_SNAP_META, SNAP_META);
    }
  };

  /* ======================== 2. TIỆN ÍCH CƠ BẢN ======================== */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const yieldUI = () => new Promise(r => setTimeout(r, 16));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const getChatId = () => (location.pathname.match(/\/prompts\/([^/?#]+)/) || [])[1] || 'root';
  const normEol = s => String(s || '').replace(/\r\n?/g, '\n');

  function countLinesFast(txt) {
    if (!txt) return 0;
    let lines = 1;
    for (let i = 0; i < txt.length; i++) {
      if (txt.charCodeAt(i) === 10) lines++;
    }
    return lines;
  }

  function estTokens(len) {
    return Math.round((len || 0) / 3.4);
  }

  function formatMetaStats(len, lines) {
    return `${(len || 0).toLocaleString('vi-VN')} ký tự · ${(lines || 0).toLocaleString('vi-VN')} dòng · ≈ ${estTokens(len).toLocaleString('vi-VN')} token`;
  }

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'style') n.style.cssText = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else if (k in n && (k === 'value' || k === 'checked' || k === 'disabled')) n[k] = v;
        else n.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of kids.flat()) {
      if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return n;
  }

  let toastTm = 0;
  function toast(msg, ms = 2800) {
    if (!document.body) return;
    let t = $('#sph-toast');
    if (!t) {
      t = el('div', { id: 'sph-toast', 'data-sph': '1' });
      document.body.append(t);
    }
    t.textContent = msg;
    t.classList.add('is-show');
    clearTimeout(toastTm);
    toastTm = setTimeout(() => t.classList.remove('is-show'), ms);
  }

  async function copyText(txt, okMsg = '✓ Đã copy!') {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
        ok = true;
      }
    } catch (e) {}
    if (!ok && typeof GM_setClipboard === 'function') {
      try { GM_setClipboard(txt, 'text'); ok = true; } catch (e) {}
    }
    if (!ok && txt.length <= 80000) {
      try {
        const ta = el('textarea', { 'data-sph': '1', style: 'position:fixed;left:0;top:0;width:2em;height:2em;opacity:0;font-size:16px;' });
        ta.value = txt;
        document.body.append(ta);
        ta.focus({ preventScroll: true });
        ta.select();
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e) {}
    }
    toast(ok ? okMsg : 'Prompt quá lớn không copy trực tiếp được — hãy dùng nút “📥 Hút & Xuất .TXT” nhé!');
    return ok;
  }

  let pendingBgExport = null;
  function showPendingExportBar(item) {
    if (!document.body || !item) return;
    let bar = $('#sph-dl-bar');
    if (!bar) {
      bar = el('div', { id: 'sph-dl-bar', 'data-sph': '1' });
      document.body.append(bar);
    }
    bar.replaceChildren(
      el('span', {}, `📥 Đã hút xong: ${item.fname}`),
      el('div', { style: 'display:flex;gap:5px;' },
        el('button', {
          class: 'sph-btn pri sm', type: 'button',
          onclick: () => {
            downloadTxtFile(item.text, item.baseName, item.suffix, true);
            pendingBgExport = null;
            bar.remove();
          }
        }, '📥 Tải ngay'),
        el('button', {
          class: 'sph-btn sm', type: 'button',
          onclick: () => { pendingBgExport = null; bar.remove(); }
        }, '✕')
      )
    );
  }

  function downloadTxtFile(text, baseName, suffix = '_SysPrompt', forceNow = false) {
    const safe = String(baseName || 'System_Prompt')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 64) || 'System_Prompt';
    const fname = safe.endsWith('.txt') ? safe : `${safe}${suffix}.txt`;
    if (document.hidden && !forceNow) {
      // Trên điện thoại, trình duyệt thường chặn tải file khi tab đang ẩn — lưu sẵn để bấm tải 1 chạm ngay khi quay lại!
      pendingBgExport = { text, baseName, suffix, fname };
    }
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: fname, style: 'display:none;' });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6000);
    } catch (e) {}
    if (!document.hidden || forceNow) toast(`📥 Đã xuất file: ${fname}`);
  }

  function readFileAsText(file) {
    if (file && typeof file.text === 'function') return file.text();
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => reject(new Error('Không đọc được file này!'));
      fr.readAsText(file, 'utf-8');
    });
  }

  function getChatTitle() {
    for (const sel of [
      'ms-prompt-title', '.prompt-title', '[class*="prompt-title" i]',
      'input[aria-label*="prompt name" i]', 'input[aria-label*="title" i]',
      'ms-toolbar h1', 'header h1'
    ]) {
      const n = $(sel);
      if (!n || n.closest('[data-sph], [data-pico], [data-jb], ms-navbar, ms-right-side-panel')) continue;
      const raw = (n.tagName === 'INPUT' ? n.value : n.textContent || '').trim();
      if (raw && !/^(playground|untitled prompt|new prompt|google ai studio)$/i.test(raw)) return raw;
    }
    const dt = (document.title || '')
      .replace(/\s*[|–—-]\s*Google AI Studio.*$/i, '')
      .replace(/^Google AI Studio\s*[|–—-]?\s*/i, '')
      .trim();
    return (dt && !/^(playground|untitled prompt|new prompt)$/i.test(dt)) ? dt : 'System_Prompt';
  }

  /* ======================== 2B. CHUÔNG BÁO + ÂM NỀN GIỮ TAB + CỬA SỔ MÈO PiP ======================== */
  const BELL_STYLES = {
    chime: '🎐 Chuông Chiêm Tinh',
    pixel: '👾 Pixel 8-Bit',
    piano: '🎹 Đàn Cổ Điển'
  };

  let audioCtx = null;
  let keepAudioEl = null;
  let keepAudioUrl = '';
  let keepOsc = null;
  let keepGain = null;
  let bgAudioActive = false;

  function getAudioCtx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  function createSilentWavUrl() {
    if (keepAudioUrl) return keepAudioUrl;
    // Tạo file WAV PCM 8kHz mono im lặng 1 giây (~8KB) để giữ tiến trình trình duyệt sống ở nền trên Mobile
    const sampleRate = 8000;
    const numSamples = sampleRate;
    const buf = new ArrayBuffer(44 + numSamples);
    const view = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // Mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate, true);
    view.setUint16(32, 1, true);
    view.setUint16(34, 8, true); // 8-bit unsigned (128 = im lặng tuyệt đối)
    writeStr(36, 'data');
    view.setUint32(40, numSamples, true);
    const pcm = new Uint8Array(buf, 44);
    pcm.fill(128);
    keepAudioUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
    return keepAudioUrl;
  }

  function startBgKeepAlive(label) {
    if (!CFG.bgAudioKeep) return;
    bgAudioActive = true;
    try {
      const ctx = getAudioCtx();
      if (ctx && !keepOsc) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 180;
        g.gain.value = 0.00005; // Không nghe thấy, nhưng giữ AudioContext luôn sống khi chuyển app
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start();
        keepOsc = osc;
        keepGain = g;
      }
    } catch (e) {}

    try {
      if (!keepAudioEl && document.body) {
        keepAudioEl = el('audio', {
          loop: true, playsinline: true, 'data-sph': '1',
          style: 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;'
        });
        keepAudioEl.src = createSilentWavUrl();
        keepAudioEl.volume = 0.01;
        document.body.append(keepAudioEl);
      }
      if (keepAudioEl && keepAudioEl.paused) {
        keepAudioEl.play().catch(() => {});
      }
      if ('mediaSession' in navigator && typeof MediaMetadata === 'function') {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: label || 'Đang xử lý tác vụ Prompt Studio...',
          artist: '🧰 AI Studio Prompt Studio',
          album: 'Giữ tab chạy nền (chống dừng trên mobile)'
        });
        navigator.mediaSession.playbackState = 'playing';
      }
    } catch (e) {}
  }

  function stopBgKeepAlive() {
    bgAudioActive = false;
    try {
      if (keepOsc) { keepOsc.stop(); keepOsc.disconnect(); keepOsc = null; }
      if (keepGain) { keepGain.disconnect(); keepGain = null; }
    } catch (e) {}
    try {
      if (keepAudioEl && !keepAudioEl.paused) keepAudioEl.pause();
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'none';
    } catch (e) {}
  }

  function playTone(ctx, freq, start, dur, vol, type, harm) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.001, start);
    g.gain.linearRampToValueAtTime(vol, start + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0008, start + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(start); o.stop(start + dur);
    if (harm) {
      const o2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(freq * harm, start);
      g2.gain.setValueAtTime(vol * 0.25, start);
      g2.gain.exponentialRampToValueAtTime(0.0008, start + dur * 0.55);
      o2.connect(g2); g2.connect(ctx.destination);
      o2.start(start); o2.stop(start + dur);
    }
  }

  function playBell(kind = 'done', force = false) {
    if (!CFG.bellOn && !force) return;
    const masterVol = clamp(typeof CFG.bellVol === 'number' ? CFG.bellVol : 0.9, 0, 1);
    if (masterVol <= 0.01 && !force) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const trigger = () => {
      try {
        const now = ctx.currentTime + 0.015;
        const v = base => base * Math.max(0.15, masterVol);
        if (kind === 'err') {
          playTone(ctx, 330, now, 0.16, v(0.24), 'triangle');
          playTone(ctx, 246.94, now + 0.14, 0.28, v(0.24), 'triangle');
          return;
        }
        if (kind === 'step') {
          playTone(ctx, 783.99, now, 0.18, v(0.18), 'sine', 2.0);
          return;
        }
        if (CFG.bellType === 'pixel') {
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(ctx, f, now + i * 0.085, 0.22, v(0.22), 'square'));
        } else if (CFG.bellType === 'piano') {
          [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, i) => playTone(ctx, f, now + i * 0.095, 0.95, v(0.25), 'sine', 2.0));
        } else {
          // Chuông Chiêm Tinh (chime)
          [1046.5, 1174.66, 1318.5, 1567.98, 2093].forEach((f, i) => playTone(ctx, f, now + i * 0.11, 1.15, v(0.24), 'sine', 2.75));
        }
      } catch (e) {}
    };

    if (ctx.state === 'suspended') ctx.resume().then(trigger).catch(() => {});
    else trigger();

    if (kind === 'done') {
      try { if (navigator.vibrate) navigator.vibrate([110, 60, 160]); } catch (e) {}
    }
  }

  /* ----- TRẠNG THÁI TÁC VỤ CHẠY NỀN + CỬA SỔ MÈO PiP (GIỐNG GRIMOIRE) ----- */
  const TASK = {
    active: false,
    id: 0,
    abort: false,
    title: '',
    detail: '',
    startTs: 0,
    doneUntil: 0,
    doneMsg: '',
    errUntil: 0,
    errMsg: ''
  };

  let pipCanvas = null, pipVideo = null, pipTimer = 0, pipPrimed = false, pipFrame = 0;
  let taskBarTick = 0;

  function isPiPActive() {
    return !!(document.pictureInPictureElement || (pipVideo && pipVideo.webkitPresentationMode === 'picture-in-picture'));
  }

  function syncPipButtonsUI() {
    const on = isPiPActive();
    $$('[data-sph-pip-btn]').forEach(btn => {
      btn.classList.toggle('pip-on', on);
      const isShort = btn.getAttribute('data-sph-pip-btn') === 'short';
      btn.textContent = on ? (isShort ? '📺 PiP ON' : '📺 Tắt cửa sổ Mèo PiP') : (isShort ? '📺 PiP' : '📺 Bật Mèo PiP giữ tab');
    });
  }

  function drawStudioPixelCat(ctx, ox, oy, mode, frame) {
    const s = 3;
    const px = (x, y, w, h, col) => {
      ctx.fillStyle = col;
      ctx.fillRect(Math.round(ox + x * s), Math.round(oy + y * s), Math.round(w * s), Math.round(h * s));
    };
    const fur = '#F5EFE6';
    const shade = '#D6C7B2';
    const earIn = '#F9A8D4';
    const eye = '#1E1B2E';
    const cheek = '#FDA4AF';
    const acc = '#E2C275';

    if (mode === 'working') {
      const bob = frame % 4 < 2 ? 0 : 1;
      const pawY = frame % 2 === 0 ? 0 : -1;
      px(-3, 7 + (frame % 4 < 2 ? 0 : 1), 2, 2, shade);
      px(-2, 9, 3, 2, fur);
      px(1, 0 + bob, 2, 2, fur); px(2, 1 + bob, 1, 1, earIn);
      px(7, 0 + bob, 2, 2, fur); px(7, 1 + bob, 1, 1, earIn);
      px(1, 2 + bob, 8, 5, fur); px(0, 3 + bob, 10, 3, fur);
      if (frame % 12 === 0) { px(2, 4 + bob, 2, 1, eye); px(6, 4 + bob, 2, 1, eye); }
      else { px(2, 3 + bob, 1, 2, eye); px(7, 3 + bob, 1, 2, eye); }
      px(1, 5 + bob, 1, 1, cheek); px(8, 5 + bob, 1, 1, cheek); px(4, 5 + bob, 2, 1, earIn);
      px(1, 7, 8, 5, fur); px(2, 8, 6, 3, shade);
      px(7, 9 + pawY, 3, 2, fur);
      px(10, 6 + pawY, 1, 4, acc); px(11, 5 + pawY, 2, 2, '#A78BFA');
      px(-2, 12, 20, 2, '#8C5E3C');
      px(9, 10, 7, 2, '#FFFBEB'); px(10, 10, 5, 1, acc);
      if (frame % 3 === 0) px(13, 7, 1, 1, '#FDE047');
      if (frame % 3 === 1) px(15, 6, 1, 1, '#FFFFFF');
    } else if (mode === 'done') {
      const jump = frame % 2 === 0 ? -2 : 0;
      const bellX = frame % 2 === 0 ? 11 : 12;
      px(4, -3 + (frame % 2), 1, 1, '#4ADE80'); px(6, -3 + (frame % 2), 1, 1, '#4ADE80');
      px(4, -2 + (frame % 2), 3, 1, '#4ADE80'); px(5, -1 + (frame % 2), 1, 1, '#4ADE80');
      px(1, 0 + jump, 2, 2, fur); px(7, 0 + jump, 2, 2, fur);
      px(1, 2 + jump, 8, 5, fur); px(0, 3 + jump, 10, 3, fur);
      px(2, 4 + jump, 2, 1, eye); px(6, 4 + jump, 2, 1, eye);
      px(1, 5 + jump, 1, 1, cheek); px(8, 5 + jump, 1, 1, cheek);
      px(2, 7 + jump, 6, 5, fur);
      px(0, 6 + jump, 2, 2, fur); px(8, 6 + jump, 2, 2, fur);
      px(bellX, 3 + jump, 3, 3, '#FACC15');
      px(bellX - 1, 6 + jump, 5, 1, '#FACC15');
      px(bellX + 1, 7 + jump, 1, 1, '#FFFFFF');
      px(2, 12 + jump, 2, 2, shade); px(6, 12 + jump, 2, 2, shade);
    } else {
      const step = frame % 2;
      const bob = step ? 0 : -1;
      px(-3, 4 + bob, 2, 2, fur); px(-2, 6 + bob, 2, 2, shade);
      px(0, 6 + bob, 9, 5, fur); px(1, 7 + bob, 7, 3, shade);
      px(7, 2 + bob, 6, 5, fur);
      px(7, 0 + bob, 2, 2, fur); px(11, 0 + bob, 2, 2, fur);
      px(11, 4 + bob, 1, 1, eye); px(9, 4 + bob, 1, 1, eye);
      px(12, 5 + bob, 1, 1, cheek);
      px(1 + step, 11, 2, 2, fur); px(6 - step, 11, 2, 2, fur);
      px(3 - step, 11, 2, 2, shade); px(8 + step, 11, 2, 2, shade);
    }
  }

  function trimPipLine(s, maxCh) {
    const str = String(s || '');
    return str.length > maxCh ? str.slice(0, maxCh - 1) + '…' : str;
  }

  function drawPiPFrame() {
    if (!pipCanvas) return;
    const ctx = pipCanvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    pipFrame++;
    const now = Date.now();
    const isWorking = TASK.active || getActiveInflightSaveCount() > 0;
    const isDone = !isWorking && TASK.doneUntil > now;
    const isErr = !isWorking && !isDone && TASK.errUntil > now;

    ctx.fillStyle = '#171626';
    ctx.fillRect(0, 0, 320, 180);

    const borderCol = isDone
      ? (pipFrame % 2 === 0 ? '#4ADE80' : '#FACC15')
      : (isErr ? '#F87171' : (isWorking ? '#E2C275' : '#8B7EC8'));
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, 308, 168);

    // Sao lấp lánh
    ctx.fillStyle = '#E2C275';
    [[24, 24], [288, 28], [52, 50], [266, 52], [296, 84]].forEach(([sx, sy], idx) => {
      ctx.globalAlpha = ((pipFrame + idx) % 4 === 0) ? 0.9 : 0.25;
      ctx.fillRect(sx, sy, 3, 3);
    });
    ctx.globalAlpha = 1;

    // Header
    ctx.fillStyle = '#B4B0C8';
    ctx.font = '700 11.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`🧰 Prompt Studio v${APP_VER} · ${AUTHOR}`, 160, 24);

    // Sàn pixel
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(24, 114, 272, 3);

    if (isWorking) {
      drawStudioPixelCat(ctx, 134, 72, 'working', pipFrame);
      const sec = TASK.startTs ? Math.floor((now - TASK.startTs) / 1000) : 0;
      const dots = '.'.repeat((pipFrame % 3) + 1);
      const mainTitle = TASK.active ? `${TASK.title}${dots} (${sec}s)` : `Google đang lưu${dots}`;
      const subText = TASK.active
        ? (TASK.detail || 'Tab vẫn đang chạy nền · Xong sẽ reo chuông!')
        : 'Đang đồng bộ CountTokens / AutoSave...';
      ctx.fillStyle = '#F5E6C4';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillText(trimPipLine(mainTitle, 30), 160, 141);
      ctx.fillStyle = '#B4B0C8';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(trimPipLine(subText, 42), 160, 160);
    } else if (isDone) {
      drawStudioPixelCat(ctx, 136, 72, 'done', pipFrame);
      ctx.fillStyle = '#4ADE80';
      ctx.font = '800 16px system-ui, sans-serif';
      ctx.fillText('🔔 XONG RỒI! QUAY LẠI NGAY!', 160, 141);
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 11.5px system-ui, sans-serif';
      ctx.fillText(trimPipLine(TASK.doneMsg || 'Tác vụ đã hoàn tất ✦', 40), 160, 160);
    } else if (isErr) {
      drawStudioPixelCat(ctx, 136, 76, 'walk', pipFrame);
      ctx.fillStyle = '#FCA5A5';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillText('⚠️ Đã dừng / Cần kiểm tra', 160, 141);
      ctx.fillStyle = '#E8E4F8';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText(trimPipLine(TASK.errMsg || 'Quay lại tab để thử lại', 40), 160, 160);
    } else {
      const walkX = 48 + ((pipFrame * 6) % 190);
      drawStudioPixelCat(ctx, walkX, 76, 'walk', pipFrame);
      ctx.fillStyle = '#C4B5FD';
      ctx.font = '700 14.5px system-ui, sans-serif';
      ctx.fillText('🐾 Đang giữ tab sống · Sẵn sàng', 160, 141);
      ctx.fillStyle = '#B4B0C8';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText('Bấm tác vụ rồi sang app khác · Xong sẽ kêu chuông!', 160, 160);
    }
  }

  function primePiP() {
    if (!document.body) return;
    if (pipPrimed && pipVideo && pipVideo.isConnected) {
      try {
        drawPiPFrame();
        if (pipVideo.paused && !isPiPActive()) pipVideo.play().catch(() => {});
      } catch (e) {}
      return;
    }
    pipPrimed = true;
    try {
      pipCanvas = document.createElement('canvas');
      pipCanvas.width = 320;
      pipCanvas.height = 180;
      drawPiPFrame();
      pipVideo = el('video', {
        muted: true, playsinline: true, autoplay: true, 'data-sph': '1',
        style: 'position:fixed;right:2px;bottom:2px;width:16px;height:9px;opacity:0.01;pointer-events:none;z-index:1;'
      });
      pipVideo.muted = true;
      pipVideo.playsInline = true;
      pipVideo.disablePictureInPicture = false;
      pipVideo.setAttribute('muted', '');
      pipVideo.setAttribute('playsinline', '');
      pipVideo.setAttribute('webkit-playsinline', '');
      if (typeof pipCanvas.captureStream === 'function') {
        try { pipVideo.srcObject = pipCanvas.captureStream(6); }
        catch (err) { pipVideo.srcObject = pipCanvas.captureStream(); }
      }
      document.body.append(pipVideo);
      pipVideo.play().catch(() => {});
      setTimeout(drawPiPFrame, 90);
      setTimeout(drawPiPFrame, 240);

      const onChange = () => {
        if (!isPiPActive()) {
          clearInterval(pipTimer);
          pipTimer = 0;
        }
        syncPipButtonsUI();
      };
      pipVideo.addEventListener('enterpictureinpicture', onChange);
      pipVideo.addEventListener('leavepictureinpicture', onChange);
      pipVideo.addEventListener('webkitpresentationmodechanged', onChange);
    } catch (e) {}
  }

  function togglePiP() {
    getAudioCtx();
    primePiP();
    if (!pipVideo) { toast('Trình duyệt này không hỗ trợ cửa sổ PiP.'); return; }
    drawPiPFrame();

    const startLoop = () => {
      clearInterval(pipTimer);
      pipTimer = setInterval(drawPiPFrame, 450);
    };

    const enterStdPiP = () => {
      if (typeof pipVideo.requestPictureInPicture !== 'function') {
        toast('Chạm lại nút 📺 PiP thêm 1 lần nữa (hoặc bật Hình trong hình trong Cài đặt iPhone) nhé!');
        return;
      }
      pipVideo.requestPictureInPicture().then(() => {
        startLoop();
        syncPipButtonsUI();
        toast('📺 Đã bật Mèo PiP giữ tab sống — bạn có thể chuyển sang app khác!');
      }).catch(() => toast('Chạm lại nút 📺 PiP thêm 1 lần nữa nhé!'));
    };

    try {
      if (isPiPActive()) {
        if (document.pictureInPictureElement) document.exitPictureInPicture().finally(syncPipButtonsUI);
        else if (pipVideo.webkitSetPresentationMode) {
          pipVideo.webkitSetPresentationMode('inline');
          setTimeout(syncPipButtonsUI, 120);
        }
        toast('Đã tắt cửa sổ Mèo PiP');
        return;
      }
      const playPr = pipVideo.paused ? pipVideo.play() : null;
      if (playPr && playPr.catch) playPr.catch(() => {});

      const hasWebkitPiP = typeof pipVideo.webkitSupportsPresentationMode === 'function' &&
        pipVideo.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof pipVideo.webkitSetPresentationMode === 'function';

      if (hasWebkitPiP) {
        try {
          pipVideo.webkitSetPresentationMode('picture-in-picture');
          startLoop();
          setTimeout(() => {
            syncPipButtonsUI();
            if (isPiPActive()) {
              toast('📺 Đã bật Mèo PiP giữ tab sống — bạn có thể chuyển app khác!');
            } else if (typeof pipVideo.requestPictureInPicture === 'function') {
              enterStdPiP();
            } else {
              clearInterval(pipTimer); pipTimer = 0;
              toast('iOS đang nạp luồng video — chạm lại nút 📺 PiP thêm 1 lần nữa nhé!');
            }
          }, 280);
        } catch (err) {
          enterStdPiP();
        }
      } else if (typeof pipVideo.requestPictureInPicture === 'function') {
        if (pipVideo.readyState < 2 && playPr && playPr.then) {
          playPr.then(() => { drawPiPFrame(); enterStdPiP(); }).catch(enterStdPiP);
        } else {
          enterStdPiP();
        }
      } else {
        toast('Trình duyệt này chưa hỗ trợ PiP — hãy bật “🔇 Âm nền giữ tab” nhé!');
      }
    } catch (e) {
      toast('Chạm lại nút 📺 PiP thêm 1 lần nữa nhé!');
    }
  }

  /* ----- THANH TRẠNG THÁI NỔI KHI CHẠY TÁC VỤ LÂU (>300K TOKEN) ----- */
  function renderTaskBar() {
    if (!document.body) return;
    let bar = $('#sph-task-bar');
    if (!TASK.active) {
      if (bar) bar.remove();
      clearInterval(taskBarTick);
      taskBarTick = 0;
      repositionSphTopBars();
      return;
    }
    const sec = Math.max(0, Math.floor((Date.now() - TASK.startTs) / 1000));
    if (!bar) {
      bar = el('div', { id: 'sph-task-bar', 'data-sph': '1' });
      document.body.append(bar);
      repositionSphTopBars();
    }
    bar.replaceChildren(
      el('div', { class: 'sph-tb-txt' },
        el('b', {}, `⏳ ${TASK.title} (${sec}s)`),
        TASK.detail ? el('small', {}, TASK.detail) : null
      ),
      el('div', { style: 'display:flex;gap:4px;flex:none;' },
        el('button', {
          class: 'sph-btn xs' + (isPiPActive() ? ' pip-on' : ''), type: 'button', 'data-sph-pip-btn': 'short',
          onclick: togglePiP
        }, isPiPActive() ? '📺 PiP ON' : '📺 PiP'),
        el('button', {
          class: 'sph-btn xs del', type: 'button',
          onclick: () => {
            const curId = TASK.id;
            TASK.abort = true;
            failTask(curId, 'Đã dừng tác vụ', false);
            applyPerfAttrs();
            toast('⏹ Đã dừng tác vụ!');
          }
        }, '⏹ Dừng')
      )
    );
  }

  function beginTask(title, detail = '') {
    getAudioCtx();
    TASK.id++;
    TASK.active = true;
    TASK.abort = false;
    TASK.title = title;
    TASK.detail = detail;
    TASK.startTs = Date.now();
    TASK.doneUntil = 0;
    TASK.errUntil = 0;
    startBgKeepAlive(title);
    renderTaskBar();
    clearInterval(taskBarTick);
    taskBarTick = setInterval(() => {
      if (TASK.active) renderTaskBar();
      if (isPiPActive()) drawPiPFrame();
    }, 500);
    if (isPiPActive()) drawPiPFrame();
    return TASK.id;
  }

  function updateTask(id, detail, title) {
    if (!TASK.active || TASK.id !== id) return;
    if (title) TASK.title = title;
    if (detail != null) TASK.detail = detail;
    renderTaskBar();
    if (isPiPActive()) drawPiPFrame();
  }

  function finishTask(id, doneMsg, ringBell = true) {
    if (TASK.id !== id) return;
    TASK.active = false;
    TASK.doneMsg = doneMsg || 'Hoàn tất!';
    TASK.doneUntil = Date.now() + 16000;
    renderTaskBar();
    if (ringBell) playBell('done');
    if (isPiPActive()) drawPiPFrame();
    setTimeout(() => {
      if (!TASK.active && inflightSaveCount === 0) stopBgKeepAlive();
    }, 3500);
  }

  function failTask(id, errMsg, ringErr = true) {
    if (TASK.id !== id) return;
    TASK.active = false;
    TASK.errMsg = errMsg || 'Đã dừng';
    TASK.errUntil = Date.now() + 9000;
    renderTaskBar();
    if (ringErr) playBell('err');
    if (isPiPActive()) drawPiPFrame();
    setTimeout(() => {
      if (!TASK.active && inflightSaveCount === 0) stopBgKeepAlive();
    }, 1800);
  }

  /* ======================== 3. WORKER CHẠY NGẦM (NÉN RÁC + TÁCH LORE + PARSE MẠNG KHÔNG ĐƠ) ======================== */
  const WORKER_SRC = `
    function estTok(len) { return Math.round((len || 0) / 3.4); }
    function safeMinify(raw, stripComments, collapseLines) {
      var s = String(raw || '').replace(/\\r\\n?/g, '\\n');
      if (stripComments) s = s.replace(/<!--[\\s\\S]*?-->/g, '');
      var lines = s.split('\\n');
      var out = [];
      var blankRun = 0;
      var inFence = false;
      var fenceCh = '';
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].replace(/[ \\t]+$/g, '');
        var fm = ln.match(/^[ \\t]*(\`{3,}|~{3,})/);
        if (fm) {
          if (!inFence) { inFence = true; fenceCh = fm[1][0]; }
          else if (fm[1][0] === fenceCh) { inFence = false; fenceCh = ''; }
        }
        if (collapseLines && !inFence && /^[ \\t]*([\\-*_~•·─═✦✧★☆])\\1{7,}[ \\t]*$/.test(ln)) {
          ln = '---';
        }
        if (!ln.trim()) {
          blankRun++;
          if (blankRun <= 1) out.push('');
        } else {
          blankRun = 0;
          out.push(ln);
        }
      }
      return out.join('\\n').trim();
    }
    function parseSections(raw) {
      var text = String(raw || '').replace(/\\r\\n?/g, '\\n');
      if (!text.trim()) return [];
      var lines = text.split('\\n');
      var sections = [];
      var curTitle = '📌 Phần mở đầu (Preamble)';
      var curLines = [];
      var openXmlTag = '';
      function flush() {
        var body = curLines.join('\\n');
        if (body.trim()) {
          sections.push({ idx: sections.length, title: curTitle.slice(0, 72), text: body, len: body.length, tok: estTok(body.length) });
        }
        curLines = [];
      }
      function hasClosingTagAhead(tag, fromIdx) {
        var closeStr = '</' + tag + '>';
        var limit = Math.min(lines.length, fromIdx + 2500);
        for (var k = fromIdx + 1; k < limit; k++) {
          if (lines[k].trim() === closeStr) return true;
        }
        return false;
      }
      function isHdr(ln, lineIdx) {
        var t = ln.trim();
        if (!t || t.length > 100) return null;
        if (/^#{1,4}\\s+\\S/.test(t)) return t.replace(/^#{1,4}\\s+/, '').trim();
        var xm = t.match(/^<([a-zA-Z0-9_\\-\\u00C0-\\u1EF9]{2,42})(?:\\s+[^<>]{1,60})?>$/);
        if (xm && !/^<\\//.test(t) && !/\\/>$/.test(t)) {
          var closed = hasClosingTagAhead(xm[1], lineIdx);
          return closed ? { title: '<' + xm[1] + '>', xmlTag: xm[1] } : '<' + xm[1] + '>';
        }
        if (/^\\[[^\\]\\n]{2,76}\\]$/.test(t) || /^【[^】\\n]{2,76}】$/.test(t)) return t;
        if (/^(?:Quyển|Chương|Phần|Mục|Hồ sơ|Bối cảnh|Nhân vật|Luật|Part|Chapter|Book|Arc|Section|Rule|Lore|Module)\\s+[\\dIVXLC]+(?:[:.\\s\\-–—].*)?$/i.test(t)) return t;
        var dm = t.match(/^(?:={3,}|-{3,}|✦|❖|◈|◆)\\s*([^=\\-\\n]{2,70}?)\\s*(?:={3,}|-{3,}|✦|❖|◈|◆)?$/);
        if (dm && /[a-zA-Z\\u00C0-\\u1EF9]/.test(dm[1])) return dm[1].trim();
        return null;
      }
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i];
        if (openXmlTag) {
          curLines.push(ln);
          if (ln.trim() === '</' + openXmlTag + '>') openXmlTag = '';
          continue;
        }
        var hdr = isHdr(ln, i);
        if (hdr) {
          if (curLines.length && curLines.some(function(x){ return x.trim(); })) flush();
          if (typeof hdr === 'object') { curTitle = hdr.title; openXmlTag = hdr.xmlTag; }
          else { curTitle = hdr; }
          curLines.push(ln);
        } else {
          curLines.push(ln);
        }
      }
      flush();
      if (sections.length <= 1 && text.length > 24000) {
        var chunks = [];
        var paras = text.split(/\\n{2,}/);
        var buf = [], bufLen = 0;
        function pushBuf() {
          if (!buf.length) return;
          var body = buf.join('\\n\\n');
          var firstLine = body.trim().split('\\n')[0].slice(0, 48);
          chunks.push({ idx: chunks.length, title: 'Đoạn ' + (chunks.length + 1) + ': ' + firstLine, text: body, len: body.length, tok: estTok(body.length) });
          buf = []; bufLen = 0;
        }
        for (var j = 0; j < paras.length; j++) {
          if (bufLen + paras[j].length > 18000 && buf.length) pushBuf();
          buf.push(paras[j]); bufLen += paras[j].length;
        }
        pushBuf();
        return chunks;
      }
      return sections;
    }
    function extractSysFromObj(obj, depth) {
      if (!obj || typeof obj !== 'object' || depth > 8) return '';
      if (!Array.isArray(obj)) {
        var si = obj.systemInstruction || obj.system_instruction;
        if (si) {
          if (typeof si === 'string' && si.trim()) return si;
          if (typeof si === 'object') {
            if (typeof si.text === 'string' && si.text.trim()) return si.text;
            if (Array.isArray(si.parts)) {
              var joined = si.parts.map(function(p){ return (p && typeof p.text === 'string') ? p.text : ''; }).filter(Boolean).join('\\n');
              if (joined.trim()) return joined;
            }
          }
        }
        var keys = Object.keys(obj);
        for (var k = 0; k < keys.length; k++) {
          var v = obj[keys[k]];
          if (v && typeof v === 'object') {
            var hit = extractSysFromObj(v, depth + 1);
            if (hit) return hit;
          } else if (typeof v === 'string' && v.length > 40 && (v[0] === '{' || v[0] === '[') && (v.indexOf('systemInstruction') !== -1 || v.indexOf('system_instruction') !== -1)) {
            try { var h2 = extractSysFromObj(JSON.parse(v), depth + 1); if (h2) return h2; } catch (e) {}
          }
        }
      } else {
        for (var i = 0; i < obj.length && i < 64; i++) {
          var v2 = obj[i];
          if (v2 && typeof v2 === 'object') {
            var hit2 = extractSysFromObj(v2, depth + 1);
            if (hit2) return hit2;
          } else if (typeof v2 === 'string' && v2.length > 40 && (v2[0] === '{' || v2[0] === '[') && (v2.indexOf('systemInstruction') !== -1 || v2.indexOf('system_instruction') !== -1)) {
            try { var h3 = extractSysFromObj(JSON.parse(v2), depth + 1); if (h3) return h3; } catch (e) {}
          }
        }
      }
      return '';
    }
    function parseNetSys(rawText) {
      var cleaned = rawText;
      if (cleaned.indexOf(")]}'") === 0) {
        var nl = cleaned.indexOf('\\n');
        if (nl >= 0) cleaned = cleaned.slice(nl + 1);
      }
      // Chỉ trích xuất từ trường systemInstruction / system_instruction rõ ràng (tránh bắt nhầm lượt truyện!)
      if (cleaned.indexOf('systemInstruction') === -1 && cleaned.indexOf('system_instruction') === -1) return '';
      var parsed = JSON.parse(cleaned);
      return extractSysFromObj(parsed, 0) || '';
    }
    self.onmessage = function(ev) {
      var d = ev.data || {};
      try {
        if (d.cmd === 'minify') {
          self.postMessage({ id: d.id, ok: true, result: safeMinify(d.text, d.stripComments, d.collapseLines) });
        } else if (d.cmd === 'sections') {
          self.postMessage({ id: d.id, ok: true, result: parseSections(d.text) });
        } else if (d.cmd === 'netparse') {
          self.postMessage({ id: d.id, ok: true, result: parseNetSys(d.text) });
        }
      } catch (err) {
        self.postMessage({ id: d.id, ok: false, error: String(err && err.message || err) });
      }
    };
  `;

  let sphWorker = null, sphWorkerFailed = false, workerSeq = 0;
  const workerPending = new Map();

  function getBgWorker() {
    if (sphWorkerFailed) return null;
    if (sphWorker) return sphWorker;
    try {
      const blob = new Blob([WORKER_SRC], { type: 'application/javascript' });
      const url = URL.createObjectURL(blob);
      sphWorker = new Worker(url);
      URL.revokeObjectURL(url);
      sphWorker.onmessage = ev => {
        const d = ev.data || {};
        const p = workerPending.get(d.id);
        if (!p) return;
        workerPending.delete(d.id);
        if (d.ok) p.resolve(d.result);
        else p.reject(new Error(d.error || 'Worker error'));
      };
      sphWorker.onerror = () => {
        sphWorkerFailed = true;
        sphWorker = null;
        workerPending.forEach(p => p.reject(new Error('CSP_BLOCKED')));
        workerPending.clear();
      };
      return sphWorker;
    } catch (e) {
      sphWorkerFailed = true;
      return null;
    }
  }

  async function safeMinifyChunked(raw, stripComments, collapseLines) {
    let s = normEol(raw);
    if (stripComments) s = s.replace(/<!--[\s\S]*?-->/g, '');
    const lines = s.split('\n');
    const out = [];
    let blankRun = 0;
    let inFence = false, fenceCh = '';
    const STEP = 1800;
    for (let i = 0; i < lines.length; i++) {
      let ln = lines[i].replace(/[ \t]+$/g, '');
      const fm = ln.match(/^[ \t]*(`{3,}|~{3,})/);
      if (fm) {
        if (!inFence) { inFence = true; fenceCh = fm[1][0]; }
        else if (fm[1][0] === fenceCh) { inFence = false; fenceCh = ''; }
      }
      if (collapseLines && !inFence && /^[ \t]*([\-*_~•·─═✦✧★☆])\1{7,}[ \t]*$/.test(ln)) {
        ln = '---';
      }
      if (!ln.trim()) {
        blankRun++;
        if (blankRun <= 1) out.push('');
      } else {
        blankRun = 0;
        out.push(ln);
      }
      if (i > 0 && i % STEP === 0) await yieldUI();
    }
    return out.join('\n').trim();
  }

  async function parseLoreSectionsChunked(raw) {
    const text = normEol(raw);
    if (!text.trim()) return [];
    const lines = text.split('\n');
    const sections = [];
    let curTitle = '📌 Phần mở đầu (Preamble)';
    let curLines = [];
    let openXmlTag = '';

    const flush = () => {
      const body = curLines.join('\n');
      if (body.trim()) {
        sections.push({ idx: sections.length, title: curTitle.slice(0, 72), text: body, len: body.length, tok: estTokens(body.length) });
      }
      curLines = [];
    };

    const hasClosingTagAhead = (tag, fromIdx) => {
      const closeStr = `</${tag}>`;
      const limit = Math.min(lines.length, fromIdx + 2500);
      for (let k = fromIdx + 1; k < limit; k++) {
        if (lines[k].trim() === closeStr) return true;
      }
      return false;
    };

    const isHdr = (ln, lineIdx) => {
      const t = ln.trim();
      if (!t || t.length > 100) return null;
      if (/^#{1,4}\s+\S/.test(t)) return t.replace(/^#{1,4}\s+/, '').trim();
      const xm = t.match(/^<([a-zA-Z0-9_\-\u00C0-\u1EF9]{2,42})(?:\s+[^<>]{1,60})?>$/);
      if (xm && !/^<\//.test(t) && !/\/>$/.test(t)) {
        return hasClosingTagAhead(xm[1], lineIdx) ? { title: `<${xm[1]}>`, xmlTag: xm[1] } : `<${xm[1]}>`;
      }
      if (/^\[[^\]\n]{2,76}\]$/.test(t) || /^【[^】\n]{2,76}】$/.test(t)) return t;
      if (/^(?:Quyển|Chương|Phần|Mục|Hồ sơ|Bối cảnh|Nhân vật|Luật|Part|Chapter|Book|Arc|Section|Rule|Lore|Module)\s+[\dIVXLC]+(?:[:.\s\-–—].*)?$/i.test(t)) return t;
      const dm = t.match(/^(?:={3,}|-{3,}|✦|❖|◈|◆)\s*([^=\-\n]{2,70}?)\s*(?:={3,}|-{3,}|✦|❖|◈|◆)?$/);
      if (dm && /[a-zA-Z\u00C0-\u1EF9]/.test(dm[1])) return dm[1].trim();
      return null;
    };

    const STEP = 1800;
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      if (openXmlTag) {
        curLines.push(ln);
        if (ln.trim() === `</${openXmlTag}>`) openXmlTag = '';
      } else {
        const hdr = isHdr(ln, i);
        if (hdr) {
          if (curLines.length && curLines.some(l => l.trim())) flush();
          if (typeof hdr === 'object') { curTitle = hdr.title; openXmlTag = hdr.xmlTag; }
          else curTitle = hdr;
          curLines.push(ln);
        } else {
          curLines.push(ln);
        }
      }
      if (i > 0 && i % STEP === 0) await yieldUI();
    }
    flush();

    if (sections.length <= 1 && text.length > 24000) {
      const chunks = [];
      const paras = text.split(/\n{2,}/);
      let buf = [], bufLen = 0;
      const pushBuf = () => {
        if (!buf.length) return;
        const body = buf.join('\n\n');
        const firstLine = body.trim().split('\n')[0].slice(0, 48);
        chunks.push({ idx: chunks.length, title: `Đoạn ${chunks.length + 1}: ${firstLine}`, text: body, len: body.length, tok: estTokens(body.length) });
        buf = []; bufLen = 0;
      };
      for (let j = 0; j < paras.length; j++) {
        if (bufLen + paras[j].length > 18000 && buf.length) pushBuf();
        buf.push(paras[j]); bufLen += paras[j].length;
        if (j > 0 && j % 600 === 0) await yieldUI();
      }
      pushBuf();
      return chunks;
    }
    return sections;
  }

  async function runOffThread(cmd, payload) {
    const w = getBgWorker();
    if (w) {
      try {
        return await new Promise((resolve, reject) => {
          const id = ++workerSeq;
          workerPending.set(id, { resolve, reject });
          w.postMessage(Object.assign({ id, cmd }, payload));
        });
      } catch (e) {}
    }
    if (cmd === 'minify') return await safeMinifyChunked(payload.text, payload.stripComments, payload.collapseLines);
    if (cmd === 'sections') return await parseLoreSectionsChunked(payload.text);
    return '';
  }

  /* ======================== 4. BẮT MẠNG WORKER + ĐẾM REQUEST LƯU / ĐẾM TOKEN (0ms MAIN THREAD) ======================== */
  const NET_SYS_BY_CHAT = new Map();
  const KNOWN_LEN_BY_CHAT = new Map();
  const DIRTY_CHATS = new Set();
  let inflightSaveCount = 0;
  let lastSaveActivityTs = 0;

  function markChatDirty(cid = getChatId()) {
    DIRTY_CHATS.add(cid);
    NET_SYS_BY_CHAT.delete(cid);
  }

  function isSaveOrCountUrl(u) {
    return /(?:CountTokens|UpdatePrompt|SavePrompt|CreatePrompt|drive\/v\d\/files\/[^?]+\?uploadType)/i.test(String(u || ''));
  }

  function shouldSniffPromptLoadUrl(u) {
    const s = String(u || '');
    if (!s || /\.(?:js|css|png|jpg|jpeg|webp|svg|woff2?|ico|mp3|mp4)(?:\?|$)/i.test(s)) return false;
    if (/(?:GenerateContent|StreamGenerate|CountTokens|UpdatePrompt|CreatePrompt|SavePrompt|ListPrompts|log|telemetry|analytics|batchExecute|quota|models\?)/i.test(s)) {
      return false;
    }
    return /(?:ResolveDriveResource|GetPrompt|LoadPrompt|drive\/v\d\/files\/)/i.test(s);
  }

  function inspectNetworkPayloadAsync(rawText, urlStr, cidAtReq) {
    if (!rawText || rawText.length < 40 || rawText.length > 22000000) return;
    const hasSysKey = rawText.indexOf('systemInstruction') !== -1 || rawText.indexOf('system_instruction') !== -1;
    if (!hasSysKey) return;

    const w = getBgWorker();
    if (!w) return;

    runOffThread('netparse', { text: rawText }).then(sysTxt => {
      if (!sysTxt || !sysTxt.trim()) return;
      if (DIRTY_CHATS.has(cidAtReq)) return;
      NET_SYS_BY_CHAT.set(cidAtReq, {
        text: sysTxt,
        len: sysTxt.length,
        lines: countLinesFast(sysTxt),
        ts: Date.now()
      });
      KNOWN_LEN_BY_CHAT.set(cidAtReq, sysTxt.length);
      scheduleBannerSync();
    }).catch(() => {});
  }

  function getActiveInflightSaveCount() {
    if (inflightSaveCount > 0 && lastSaveActivityTs && (Date.now() - lastSaveActivityTs > 45000)) {
      inflightSaveCount = 0;
    }
    return inflightSaveCount;
  }

  function installNetworkSniffer() {
    const pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow) ? unsafeWindow : window;
    try {
      if (pageWin.fetch && !pageWin.fetch.__sphHooked25) {
        const origFetch = pageWin.fetch;
        const wrappedFetch = function (input) {
          const url = typeof input === 'string' ? input : (input && input.url) || '';
          const trackSave = isSaveOrCountUrl(url);
          if (trackSave) {
            inflightSaveCount++;
            lastSaveActivityTs = Date.now();
          }
          let pr;
          try {
            pr = origFetch.apply(this, arguments);
          } catch (syncErr) {
            if (trackSave) {
              inflightSaveCount = Math.max(0, inflightSaveCount - 1);
              lastSaveActivityTs = Date.now();
            }
            throw syncErr;
          }
          if (trackSave && pr && typeof pr.finally === 'function') {
            pr.finally(() => {
              inflightSaveCount = Math.max(0, inflightSaveCount - 1);
              lastSaveActivityTs = Date.now();
            });
          } else if (trackSave) {
            inflightSaveCount = Math.max(0, inflightSaveCount - 1);
          }
          if (shouldSniffPromptLoadUrl(url) && pr && typeof pr.then === 'function') {
            const cidAtReq = getChatId();
            pr.then(res => {
              try {
                if (!res || !res.ok) return;
                const ct = (res.headers && res.headers.get && res.headers.get('content-type')) || '';
                if (/event-stream|image|audio|video|octet-stream|font/i.test(ct)) return;
                res.clone().text().then(txt => inspectNetworkPayloadAsync(txt, url, cidAtReq)).catch(() => {});
              } catch (e) {}
            }).catch(() => {});
          }
          return pr;
        };
        wrappedFetch.__sphHooked25 = true;
        pageWin.fetch = wrappedFetch;
      }
    } catch (e) {}

    try {
      const XHR = pageWin.XMLHttpRequest;
      if (XHR && XHR.prototype && !XHR.prototype.__sphHooked25) {
        const origOpen = XHR.prototype.open;
        const origSend = XHR.prototype.send;
        XHR.prototype.open = function (method, url) {
          this.__sphUrl25 = String(url || '');
          return origOpen.apply(this, arguments);
        };
        XHR.prototype.send = function () {
          const trackSave = isSaveOrCountUrl(this.__sphUrl25);
          if (trackSave) {
            inflightSaveCount++;
            lastSaveActivityTs = Date.now();
            this.addEventListener('loadend', () => {
              inflightSaveCount = Math.max(0, inflightSaveCount - 1);
              lastSaveActivityTs = Date.now();
            }, { once: true });
          }
          if (shouldSniffPromptLoadUrl(this.__sphUrl25)) {
            const cidAtReq = getChatId();
            this.addEventListener('load', function () {
              try {
                if (this.responseType && this.responseType !== '' && this.responseType !== 'text') return;
                if (typeof this.responseText === 'string') inspectNetworkPayloadAsync(this.responseText, this.__sphUrl25, cidAtReq);
              } catch (e) {}
            }, { once: true });
          }
          try {
            return origSend.apply(this, arguments);
          } catch (syncErr) {
            if (trackSave) {
              inflightSaveCount = Math.max(0, inflightSaveCount - 1);
              lastSaveActivityTs = Date.now();
            }
            throw syncErr;
          }
        };
        XHR.prototype.__sphHooked25 = true;
      }
    } catch (e) {}
  }
  installNetworkSniffer();

  // Chờ nhẹ Google chạy xong đợt CountTokens / AutoSave sau khi ghi prompt lớn
  async function waitForGoogleSaveIdle(taskId, maxWaitMs = 24000) {
    if (!CFG.waitGoogleSave) return;
    const t0 = Date.now();
    while (Date.now() - t0 < 2200) {
      if (TASK.abort) return;
      if (getActiveInflightSaveCount() > 0) break;
      await sleep(160);
    }
    if (getActiveInflightSaveCount() === 0) return;
    updateTask(taskId, 'Đã ghi vào khung — đang chờ Google lưu & đếm token...');
    let quietSince = 0;
    while (Date.now() - t0 < maxWaitMs) {
      if (TASK.abort) return;
      if (getActiveInflightSaveCount() === 0) {
        if (!quietSince) quietSince = Date.now();
        if (Date.now() - quietSince >= 700) return;
      } else {
        quietSince = 0;
      }
      await sleep(220);
    }
  }

  /* ======================== 4B. CẬP NHẬT GITHUB · TIN TỪ TÁC GIẢ (tin.json) · VÁ NÓNG CSS (fix.css) ======================== */
  const UPD_CHECK_MS = 12 * 60 * 60 * 1000;
  const ANN_CHECK_MS = 4 * 60 * 60 * 1000;
  const FIX_CHECK_MS = 3 * 60 * 60 * 1000;

  const updState = (() => {
    const raw = Store.get('sph_ghUpd_v1', null);
    return {
      lastCheck: (raw && +raw.lastCheck) || 0,
      latest: (raw && raw.latest && typeof raw.latest === 'object') ? raw.latest : null,
      dismissedVer: (raw && raw.dismissedVer) ? String(raw.dismissedVer) : ''
    };
  })();
  const saveUpdState = () => Store.set('sph_ghUpd_v1', updState);

  const annState = (() => {
    const raw = Store.get('sph_ghAnn_v1', null);
    return {
      lastCheck: (raw && +raw.lastCheck) || 0,
      items: (raw && Array.isArray(raw.items)) ? raw.items : [],
      seen: (raw && Array.isArray(raw.seen)) ? raw.seen : []
    };
  })();
  const saveAnnState = () => Store.set('sph_ghAnn_v1', annState);

  const fixState = (() => {
    const raw = Store.get('sph_ghFix_v1', null);
    return {
      lastCheck: (raw && +raw.lastCheck) || 0,
      css: (raw && typeof raw.css === 'string') ? raw.css : ''
    };
  })();
  const saveFixState = () => Store.set('sph_ghFix_v1', fixState);

  function fetchRawGitHub(url) {
    const bust = `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url: bust, timeout: 15000, anonymous: true,
          onload: res => (res.status >= 200 && res.status < 400 && typeof res.responseText === 'string')
            ? resolve(res.responseText)
            : reject(new Error('HTTP ' + res.status)),
          onerror: () => reject(new Error('Không kết nối được GitHub')),
          ontimeout: () => reject(new Error('Hết thời gian chờ GitHub'))
        });
      } else {
        fetch(bust, { credentials: 'omit', cache: 'no-store' })
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(resolve, reject);
      }
    });
  }

  function normExternalUrl(raw) {
    const t = String(raw || '').trim();
    if (!t || /^javascript:/i.test(t)) return '';
    return /^https?:\/\//i.test(t) ? t : 'https://' + t;
  }

  function isNewerVer(remote, cur) {
    const a = String(remote || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const b = String(cur || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  function hashStr36(str) {
    let hv = 5381;
    for (let i = 0; i < str.length; i++) hv = ((hv * 33) ^ str.charCodeAt(i)) >>> 0;
    return hv.toString(36);
  }

  function annSig(item) {
    return item.id + '#' + hashStr36([item.title, item.body, item.date, item.url, item.linkLabel].join('|'));
  }

  function parseGitHubScriptMeta(rawText) {
    const head = String(rawText || '').slice(0, 3500);
    const verM = head.match(/^\/\/\s*@version\s+([^\s]+)/m);
    const descM = head.match(/^\/\/\s*@description\s+([^\r\n]+)/m);
    return {
      version: verM ? verM[1].trim().replace(/^v/i, '') : '',
      url: GH_SCRIPT_URL,
      note: descM ? descM[1].trim() : ''
    };
  }

  function parseAnnJson(rawText) {
    const data = JSON.parse(String(rawText || '{}'));
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.items) ? data.items : []);
    const now = Date.now();
    const out = [];
    const clean = (v, lim) => typeof v === 'string' ? v.trim().slice(0, lim) : '';
    for (const it of list) {
      if (!it || typeof it !== 'object') continue;
      const id = clean(String(it.id == null ? '' : it.id), 64);
      const title = clean(it.title, 140);
      const body = clean(it.body, 2000);
      if (!id || (!title && !body)) continue;
      if (it.until) {
        const exp = Date.parse(String(it.until));
        if (exp && exp < now) continue;
      }
      out.push({
        id,
        title: title || 'Thông báo mới',
        body,
        date: clean(it.date, 28),
        url: normExternalUrl(it.url),
        linkLabel: clean(it.linkLabel, 40) || 'Xem thêm ↗'
      });
    }
    return out.slice(0, 30);
  }

  function getUnreadAnns() {
    const seenSet = new Set(annState.seen || []);
    return (annState.items || []).filter(it => !seenSet.has(annSig(it)));
  }

  function syncNavUnreadBadge() {
    const cnt = getUnreadAnns().length;
    const navDot = $('#sph-nav-dot');
    if (navDot) {
      navDot.textContent = cnt > 0 ? String(cnt) : '';
      navDot.style.display = cnt > 0 ? 'inline-flex' : 'none';
    }
    const fab = $('#sph-fab');
    if (fab) fab.classList.toggle('has-news', cnt > 0);
  }

  function markAllAnnsSeen() {
    const seenSet = new Set(annState.seen || []);
    for (const it of (annState.items || [])) {
      seenSet.add(it.id);
      seenSet.add(annSig(it));
    }
    annState.seen = Array.from(seenSet).slice(-200);
    saveAnnState();
    hideAnnBar();
    syncNavUnreadBadge();
  }

  function repositionSphTopBars() {
    const tb = $('#sph-task-bar');
    const ub = $('#sph-upd-bar');
    const ab = $('#sph-ann-bar');
    let y = 10;
    if (tb) y += 54;
    if (ub) { ub.style.top = `calc(${y}px + env(safe-area-inset-top, 0px))`; y += 44; }
    if (ab) { ab.style.top = `calc(${y}px + env(safe-area-inset-top, 0px))`; }
  }

  function hideUpdateBar() { const b = $('#sph-upd-bar'); if (b) b.remove(); repositionSphTopBars(); }
  function hideAnnBar() { const b = $('#sph-ann-bar'); if (b) b.remove(); repositionSphTopBars(); }

  let sphUpdModal = null;
  function openUpdateModal(info) {
    if (sphUpdModal) sphUpdModal.remove();
    const link = (info && info.url) ? info.url : GH_SCRIPT_URL;
    sphUpdModal = el('div', {
      class: 'sph-sub-backdrop', 'data-sph': '1',
      onclick: e => { if (e.target === sphUpdModal) { sphUpdModal.remove(); sphUpdModal = null; } }
    },
      el('div', { class: 'sph-card', style: 'width:min(420px,94vw);' },
        el('div', { class: 'sph-hd' },
          el('b', {}, `✨ Prompt Studio có bản mới v${info.version}`),
          el('button', { class: 'sph-btn sm', type: 'button', onclick: () => { sphUpdModal.remove(); sphUpdModal = null; } }, '✕')
        ),
        el('div', { class: 'sph-bd' },
          el('div', { class: 'sph-sec' },
            el('div', { style: 'font-size:12.5px;font-weight:800;color:#F5E6C4;' }, `Bản mới trên GitHub: v${info.version} (Đang cài: v${APP_VER})`),
            info.note ? el('div', { class: 'sph-stat', style: 'white-space:pre-wrap;' }, info.note) : null,
            el('p', { class: 'sph-hint' }, 'Bấm nút bên dưới để Tampermonkey / Stay tự cài đè bản mới ngay (hoặc chờ tự cập nhật ngầm định kỳ).')
          ),
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn', type: 'button',
              onclick: () => { updState.dismissedVer = info.version; saveUpdState(); hideUpdateBar(); sphUpdModal.remove(); sphUpdModal = null; }
            }, 'Để sau'),
            el('a', {
              class: 'sph-btn pri', href: link, target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none;',
              onclick: () => { sphUpdModal.remove(); sphUpdModal = null; }
            }, '📥 Cập nhật ngay ↗')
          )
        )
      )
    );
    document.body.append(sphUpdModal);
  }

  function showUpdateBar(info) {
    if (!document.body) return;
    if (!info || !isNewerVer(info.version, APP_VER)) { hideUpdateBar(); return; }
    if (updState.dismissedVer === info.version) { hideUpdateBar(); return; }
    hideUpdateBar();
    const bar = el('div', { id: 'sph-upd-bar', 'data-sph': '1' },
      el('span', { class: 'sph-top-txt' }, `✨ Prompt Studio có bản mới v${info.version}`),
      el('div', { style: 'display:flex;gap:4px;flex:none;' },
        el('button', { class: 'sph-btn pri xs', type: 'button', onclick: () => openUpdateModal(info) }, 'Cập nhật'),
        el('button', {
          class: 'sph-btn xs', type: 'button', title: 'Ẩn thông báo bản này',
          onclick: () => { updState.dismissedVer = info.version; saveUpdState(); hideUpdateBar(); }
        }, '✕')
      )
    );
    document.body.append(bar);
    repositionSphTopBars();
  }

  let sphAnnModal = null;
  function openAnnModal() {
    if (sphAnnModal) sphAnnModal.remove();
    const items = annState.items || [];
    const seenSet = new Set(annState.seen || []);
    const cards = items.length
      ? items.map(it => {
          const isNew = !seenSet.has(annSig(it));
          return el('div', { class: 'sph-sec' + (isNew ? ' sph-ann-new' : '') },
            el('div', { class: 'sph-sec-t' },
              el('span', { style: 'text-transform:none;font-size:12px;' }, (isNew ? '● ' : '') + it.title),
              it.date ? el('span', { class: 'sph-pill', style: 'font-size:9.5px;padding:2px 6px;' }, it.date) : null
            ),
            it.body ? el('div', { style: 'font-size:11.5px;line-height:1.5;white-space:pre-wrap;color:#E8E4F8;' }, it.body) : null,
            it.url ? el('div', { class: 'sph-row' },
              el('a', {
                class: 'sph-btn pri sm', href: it.url, target: '_blank', rel: 'noopener noreferrer', style: 'text-decoration:none;'
              }, it.linkLabel || 'Xem thêm ↗')
            ) : null
          );
        })
      : [el('div', { class: 'sph-sec' }, el('p', { class: 'sph-hint', style: 'text-align:center;padding:10px 0;' }, `Chưa có thông báo mới từ ${AUTHOR}. Bấm “🔄 Tải lại” để kiểm tra ngay!`))];

    const closeAnn = () => { markAllAnnsSeen(); if (sphAnnModal) { sphAnnModal.remove(); sphAnnModal = null; } };
    const toggleBtn = el('button', {
      class: 'sph-btn sm' + (CFG.annOn ? ' pri' : ''), type: 'button',
      onclick: () => {
        CFG.annOn = !CFG.annOn;
        saveCfg();
        toggleBtn.classList.toggle('pri', CFG.annOn);
        toggleBtn.textContent = CFG.annOn ? '🔔 Báo tin: BẬT' : '🔕 Báo tin: TẮT';
        if (!CFG.annOn) hideAnnBar();
        toast(CFG.annOn ? '🔔 Đã bật tự động báo tin mới!' : '🔕 Đã tắt báo tin tự động');
      }
    }, CFG.annOn ? '🔔 Báo tin: BẬT' : '🔕 Báo tin: TẮT');

    sphAnnModal = el('div', {
      class: 'sph-sub-backdrop', 'data-sph': '1',
      onclick: e => { if (e.target === sphAnnModal) closeAnn(); }
    },
      el('div', { class: 'sph-card', style: 'width:min(440px,95vw);' },
        el('div', { class: 'sph-hd' },
          el('b', {}, `💌 Tin Từ Tác Giả · ${AUTHOR}`),
          el('button', { class: 'sph-btn sm', type: 'button', onclick: closeAnn }, '✕')
        ),
        el('div', { class: 'sph-bd' },
          ...cards,
          el('div', { class: 'sph-row' },
            toggleBtn,
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => { await checkAuthorAnns(false, false); openAnnModal(); }
            }, '🔄 Tải lại'),
            el('button', { class: 'sph-btn pri sm', style: 'flex:1;', type: 'button', onclick: closeAnn }, '✓ Đã đọc')
          )
        )
      )
    );
    document.body.append(sphAnnModal);
  }

  function showAnnBar() {
    syncNavUnreadBadge();
    if (!document.body || !CFG.annOn) { hideAnnBar(); return; }
    const unread = getUnreadAnns();
    if (!unread.length) { hideAnnBar(); return; }
    hideAnnBar();
    const first = unread[0];
    const extra = unread.length > 1 ? ` (+${unread.length - 1})` : '';
    const bar = el('div', { id: 'sph-ann-bar', 'data-sph': '1' },
      el('span', { class: 'sph-top-txt' }, `💌 Tin từ ${AUTHOR}: ${first.title}${extra}`),
      el('div', { style: 'display:flex;gap:4px;flex:none;' },
        el('button', { class: 'sph-btn pri xs', type: 'button', onclick: () => { hideAnnBar(); openAnnModal(); } }, 'Đọc'),
        el('button', { class: 'sph-btn xs', type: 'button', title: 'Đánh dấu đã đọc', onclick: markAllAnnsSeen }, '✕')
      )
    );
    document.body.append(bar);
    repositionSphTopBars();
  }

  function sanitizeHotfixCss(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.replace(/^\uFEFF/, '');
    if (!text.trim() || text.length > 60000) return '';
    const stripped = text.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!stripped) return '';
    if (/[\\<]|@import|@font-face|expression\s*\(|javascript:|behavior\s*:|-moz-binding|url\s*\(/i.test(stripped)) return '';
    return text;
  }

  function applyHotfixCss(cssText) {
    const safe = sanitizeHotfixCss(cssText);
    let node = $('#sph-hotfix-css');
    if (!safe) { if (node) node.remove(); return; }
    if (!node) {
      node = document.createElement('style');
      node.id = 'sph-hotfix-css';
      node.setAttribute('data-sph', '1');
      (document.head || document.documentElement).append(node);
    }
    if (node.textContent !== safe) node.textContent = safe;
  }

  async function syncHotfixCss(silent = true) {
    try {
      const txt = await fetchRawGitHub(GH_FIX_URL);
      const safe = sanitizeHotfixCss(txt);
      fixState.lastCheck = Date.now();
      fixState.css = safe;
      saveFixState();
      applyHotfixCss(safe);
    } catch (e) {
      if (!silent) toast('Chưa tải được fix.css từ GitHub.');
    }
  }

  async function checkAuthorAnns(silent = true, autoShowBar = true) {
    try {
      const txt = await fetchRawGitHub(GH_ANN_URL);
      const items = parseAnnJson(txt);
      annState.lastCheck = Date.now();
      annState.items = items;
      saveAnnState();
      syncNavUnreadBadge();
      if (autoShowBar) showAnnBar();
      if (!silent) toast(`✓ Đã tải ${items.length} tin từ ${AUTHOR}!`);
      return items;
    } catch (e) {
      if (!silent) toast('Chưa tải được tin.json từ GitHub (kiểm tra file tin.json trong repo).');
      return null;
    }
  }

  async function checkStudioUpdate(silent = false) {
    try {
      if (!silent) toast('🔄 Đang kiểm tra bản mới trên GitHub...');
      const raw = await fetchRawGitHub(GH_SCRIPT_URL);
      const info = parseGitHubScriptMeta(raw);
      updState.lastCheck = Date.now();
      if (info.version) updState.latest = info;
      saveUpdState();
      if (!silent) {
        checkAuthorAnns(true, true);
        syncHotfixCss(true);
      }
      if (info.version && isNewerVer(info.version, APP_VER)) {
        if (!silent) openUpdateModal(info);
        else showUpdateBar(info);
      } else {
        hideUpdateBar();
        if (!silent) toast(`✓ Bạn đang dùng bản mới nhất (v${APP_VER})!`);
      }
    } catch (e) {
      if (!silent) toast('Không kiểm tra được GitHub: ' + (e.message || e));
    }
  }

  function initGitHubSync() {
    if (fixState.css) applyHotfixCss(fixState.css);
    if (updState.latest && isNewerVer(updState.latest.version, APP_VER)) showUpdateBar(updState.latest);
    if (CFG.annOn) showAnnBar();
    syncNavUnreadBadge();
    const now = Date.now();
    if (now - updState.lastCheck >= UPD_CHECK_MS) checkStudioUpdate(true);
    if (CFG.annOn && now - annState.lastCheck >= ANN_CHECK_MS) checkAuthorAnns(true, true);
    if (now - fixState.lastCheck >= FIX_CHECK_MS) syncHotfixCss(true);
  }

  /* ======================== 5. FREEZE SIÊU NHANH + TURBO RENDER >300K TOKEN ======================== */
  const SKIP_PARENT = '[data-sph], [data-pico], [data-jb], #grim-modal-backdrop, .grim-submodal-backdrop, .jb-modal-bg, ms-prompt-box, ms-prompt-input, ms-prompt-input-wrapper, .prompt-input-wrapper, .prompt-box-container, ms-chat-turn';
  const FREEZE_MIN_CHARS = 12000;
  let sysTempUnlocked = false;
  let lastFreezeChatId = getChatId();

  function setAttrIfDiff(node, attr, val) {
    if (!node) return;
    if (val == null) {
      if (node.hasAttribute(attr)) node.removeAttribute(attr);
    } else {
      const s = String(val);
      if (node.getAttribute(attr) !== s) node.setAttribute(attr, s);
    }
  }

  function applyPerfAttrs() {
    const root = document.documentElement;
    if (!root) return;
    setAttrIfDiff(root, 'data-sph-active', '1');
    setAttrIfDiff(root, 'data-sph-freeze', CFG.freezeSys ? '1' : '0');
    setAttrIfDiff(root, 'data-sph-sys-unlocked', sysTempUnlocked ? '1' : '0');
    setAttrIfDiff(root, 'data-sph-turbo', CFG.turboRender ? '1' : '0');
  }
  applyPerfAttrs();

  function findSysPromptInput() {
    const direct = $(
      'ms-system-instructions textarea, .system-instructions-card textarea, textarea[aria-label*="System instruction" i], textarea[placeholder*="System instruction" i], textarea[placeholder*="tone and style" i]'
    );
    if (direct && !direct.closest(SKIP_PARENT)) return direct;
    const scopes = $$('ms-right-side-panel textarea, ms-run-settings textarea');
    for (let i = 0; i < scopes.length; i++) {
      if (!scopes[i].closest(SKIP_PARENT)) return scopes[i];
    }
    const overlayTas = $$('.cdk-overlay-container textarea');
    for (let i = 0; i < overlayTas.length; i++) {
      const t = overlayTas[i];
      if (t.closest(SKIP_PARENT)) continue;
      if (t.closest('ms-system-instructions, ms-system-instructions-panel, [class*="system-instruction" i]') ||
          /system\s*instruction|tone\s*and\s*style|hướng\s*dẫn\s*hệ\s*thống/i.test((t.getAttribute('aria-label') || '') + ' ' + (t.getAttribute('placeholder') || ''))) {
        return t;
      }
    }
    return null;
  }

  function hardenTextareaPerf(ta) {
    if (!ta || ta.__sphHardened) return;
    ta.__sphHardened = true;
    try {
      ta.spellcheck = false;
      ta.setAttribute('spellcheck', 'false');
      ta.setAttribute('autocomplete', 'off');
      ta.setAttribute('autocorrect', 'off');
      ta.setAttribute('autocapitalize', 'off');
    } catch (e) {}
  }

  function hardenChatInputIfLong() {
    const chatTa = $('ms-prompt-box textarea, ms-prompt-input textarea, .prompt-box-container textarea');
    if (chatTa && !chatTa.__sphHardened && (chatTa.value || '').length > 800) {
      hardenTextareaPerf(chatTa);
    }
  }

  let bannerSyncTm = 0;
  function scheduleBannerSync(delayMs = 80) {
    if (bannerSyncTm) return;
    bannerSyncTm = setTimeout(() => {
      bannerSyncTm = 0;
      syncFreezeBanner();
    }, delayMs);
  }

  function syncFreezeBanner() {
    const cid = getChatId();
    if (cid !== lastFreezeChatId) {
      lastFreezeChatId = cid;
      sysTempUnlocked = false;
      applyPerfAttrs();
    }
    hardenChatInputIfLong();

    const ta = findSysPromptInput();
    const sysCard = $('ms-system-instructions, .system-instructions-card');
    const host = (ta && (ta.closest('ms-system-instructions, .system-instructions-card, .mat-mdc-dialog-container') || ta.parentElement)) || sysCard;
    if (!host) return;
    setAttrIfDiff(host, 'data-sph-sys-host', '1');

    let liveLen = 0;
    if (ta) {
      hardenTextareaPerf(ta);
      liveLen = (ta.value || '').length;
      if (liveLen > 0) KNOWN_LEN_BY_CHAT.set(cid, liveLen);
    }
    const netLen = (!DIRTY_CHATS.has(cid) && (NET_SYS_BY_CHAT.get(cid) || {}).len) || 0;
    const knownLen = liveLen || KNOWN_LEN_BY_CHAT.get(cid) || netLen || 0;

    // Chỉ coi là prompt ngắn khi thực sự <12k VÀ không phải trạng thái textarea vừa mount chưa kịp nạp từ mạng
    const isShort = !!(ta && liveLen < FREEZE_MIN_CHARS && (liveLen > 0 || knownLen < FREEZE_MIN_CHARS));
    if (isShort) {
      setAttrIfDiff(host, 'data-sph-short', '1');
      if (ta) setAttrIfDiff(ta, 'data-sph-short', '1');
    } else {
      setAttrIfDiff(host, 'data-sph-short', null);
      if (ta) setAttrIfDiff(ta, 'data-sph-short', null);
    }

    let bar = host.querySelector(':scope > .sph-freeze-bar');
    if (!CFG.freezeSys || isShort) {
      if (bar) bar.remove();
      return;
    }

    const isFrozen = !sysTempUnlocked;
    const tokK = knownLen > 0 ? Math.max(1, Math.round(knownLen / 3400)) : 0;
    const sig = (isFrozen ? 'F:' : 'U:') + tokK + ':' + (knownLen > 0 ? 1 : 0);
    if (!bar) {
      bar = el('div', { class: 'sph-freeze-bar', 'data-sph': '1' });
      host.prepend(bar);
    }
    if (bar.dataset.sig === sig) return;
    bar.dataset.sig = sig;

    const labelTxt = isFrozen
      ? (knownLen > 0
          ? `🧊 Đang đóng băng SysPrompt (~${tokK.toLocaleString('vi-VN')}k tok) cho mượt`
          : '🧊 Freeze siêu nhanh đang BẬT — mở Studio để Hút/Dán')
      : `🔓 Đang mở sửa SysPrompt (~${tokK.toLocaleString('vi-VN')}k tok)`;

    bar.replaceChildren(
      el('span', {}, labelTxt),
      el('div', { style: 'display:flex;gap:4px;flex-wrap:wrap;' },
        el('button', {
          class: 'sph-btn pri sm', type: 'button',
          onclick: e => { e.stopPropagation(); openModal('io'); }
        }, '🧰 Mở Studio'),
        el('button', {
          class: 'sph-btn sm' + (isFrozen ? '' : ' pri'), type: 'button',
          onclick: e => {
            e.stopPropagation();
            if (isFrozen && knownLen > 180000 && !confirm(`System Prompt này rất lớn (${knownLen.toLocaleString('vi-VN')} ký tự · ≈${tokK}k tok). Mở gõ tay trực tiếp có thể làm máy khựng vài giây. Bạn vẫn muốn mở sửa tạm?`)) return;
            sysTempUnlocked = !sysTempUnlocked;
            applyPerfAttrs();
            syncFreezeBanner();
            toast(sysTempUnlocked ? '🔓 Đã mở sửa tạm (bấm “🧊 Đóng băng lại” khi xong!)' : '🧊 Đã đóng băng lại System Prompt cho mượt máy!');
          }
        }, isFrozen ? '🔓 Mở sửa' : '🧊 Đóng băng lại')
      )
    );
  }

  /* ======================== 6. ĐIỀU KHIỂN RUN SETTINGS · MODEL · THINKING (CHỜ LÂU CHỊU >300K TRÊN MOBILE) ======================== */
  function isVis(node) {
    if (!node || !node.isConnected) return false;
    const r = node.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = window.getComputedStyle(node);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }

  function getRunPanel() {
    return $('ms-run-settings, ms-right-side-panel, .right-side-panel');
  }

  function isRunPanelOpen() {
    const p = getRunPanel();
    if (!p || !isVis(p)) return false;
    const r = p.getBoundingClientRect();
    return r.width > 120 && !!p.querySelector('button, input, mat-select, mat-slide-toggle, mat-slider');
  }

  function findRunSettingsBtn() {
    const direct = $(
      'button[aria-label*="Run settings" i], button[mattooltip*="Run settings" i], button[aria-label*="Toggle run settings" i], button[data-test-id*="run-settings" i], button.run-settings-toggle-button'
    );
    if (direct && !direct.closest(SKIP_PARENT) && isVis(direct)) return direct;

    const topScope = $('ms-toolbar, header, .playground-header, ms-playground-header') || document.body;
    const topBtns = $$('button', topScope).filter(b => {
      if (b.closest(SKIP_PARENT) || b.closest('ms-navbar, mat-sidenav, ms-chat-turn, ms-run-settings, ms-right-side-panel')) return false;
      const r = b.getBoundingClientRect();
      return r.width >= 20 && r.height >= 20 && r.top >= -4 && r.top < 88;
    });

    const badRx = /\b(account|avatar|profile|google account|more_vert|more options|share|get code|save|menu|notifications|help|feedback)\b/i;
    const goodBtns = topBtns.filter(b => !badRx.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || '')));

    const byIcon = goodBtns.find(b =>
      /\b(tune|sliders|settings|display_settings|right_panel|dock_to_left|page_info)\b/i.test(
        (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || '')
      )
    );
    if (byIcon) return byIcon;

    const rightSide = goodBtns
      .filter(b => b.getBoundingClientRect().right >= window.innerWidth - 180)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
    return rightSide[0] || null;
  }

  function clickSysHeaderOnce() {
    const directBtn = $(
      'ms-system-instructions button, .system-instructions-card button, button[aria-label*="System instruction" i], [mattooltip*="System instruction" i], ms-system-instructions [role="button"]'
    );
    if (directBtn && !directBtn.closest(SKIP_PARENT)) { directBtn.click(); return true; }
    const panel = getRunPanel();
    const scopeBtns = panel
      ? $$('button, [role="button"]', panel)
      : $$('ms-toolbar button, header button');
    const hit = scopeBtns.find(b =>
      !b.closest(SKIP_PARENT) &&
      /system\s*instructions?|hướng\s*dẫn\s*hệ\s*thống/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || '').slice(0, 60))
    );
    if (hit) { hit.click(); return true; }
    return false;
  }

  async function ensureSysPromptInput(maxWaitMs = 30000, taskId = 0) {
    let ta = findSysPromptInput();
    if (ta) { hardenTextareaPerf(ta); return ta; }

    const t0 = Date.now();
    let clickedPanel = false;
    let clickedHeaderTs = 0;

    if (clickSysHeaderOnce()) {
      clickedHeaderTs = Date.now();
    }

    while (Date.now() - t0 < maxWaitMs) {
      if (TASK.abort) return null;
      ta = findSysPromptInput();
      if (ta) { hardenTextareaPerf(ta); return ta; }

      if (!isRunPanelOpen() && !clickedPanel && (Date.now() - t0 > 180 || !clickedHeaderTs)) {
        const runSetBtn = findRunSettingsBtn();
        if (runSetBtn) {
          clickedPanel = true;
          if (taskId) updateTask(taskId, 'Đang chờ mở thanh Run Settings (có thể sang app khác)...');
          runSetBtn.click();
        }
      }

      if (isRunPanelOpen() && (Date.now() - clickedHeaderTs > 900)) {
        if (clickSysHeaderOnce()) {
          clickedHeaderTs = Date.now();
          if (taskId) updateTask(taskId, 'Đã mở thanh bên — đang mở khung System Instructions...');
        }
      }
      await sleep(80);
    }

    ta = findSysPromptInput();
    if (ta) hardenTextareaPerf(ta);
    return ta;
  }

  async function readLiveSysForEdit(taskId = 0, expectedCid = '') {
    const startCid = expectedCid || getChatId();
    setAttrIfDiff(document.documentElement, 'data-sph-freeze', '1');
    setAttrIfDiff(document.documentElement, 'data-sph-sys-unlocked', '0');
    try {
      const ta = await ensureSysPromptInput(30000, taskId);
      if (!ta) return null;
      if (getChatId() !== startCid) {
        toast('⚠️ Đã hủy đọc vì bạn vừa chuyển sang phòng chat khác!');
        return null;
      }
      const val = typeof ta.value === 'string' ? ta.value : '';
      KNOWN_LEN_BY_CHAT.set(startCid, val.length);
      return { ta, text: val, cid: startCid };
    } finally {
      applyPerfAttrs();
      scheduleBannerSync(40);
    }
  }

  async function getCurrentSystemPromptFast(allowOpenPanel = true, taskId = 0) {
    const cid = getChatId();
    const taNow = findSysPromptInput();
    if (taNow && typeof taNow.value === 'string') {
      hardenTextareaPerf(taNow);
      const val = taNow.value;
      KNOWN_LEN_BY_CHAT.set(cid, val.length);
      return { text: val, source: 'dom', cid };
    }
    if (!DIRTY_CHATS.has(cid)) {
      const netHit = NET_SYS_BY_CHAT.get(cid);
      if (netHit && netHit.text && /\S/.test(netHit.text)) {
        return { text: netHit.text, source: 'network', cid };
      }
    }
    if (!allowOpenPanel) return null;
    const live = await readLiveSysForEdit(taskId, cid);
    return live ? { text: live.text, source: 'dom-opened', cid: live.cid } : null;
  }

  async function writeSystemPromptFast(newText, knownTa = null, taskId = 0, expectedCid = '') {
    const startCid = expectedCid || getChatId();
    setAttrIfDiff(document.documentElement, 'data-sph-freeze', '1');
    setAttrIfDiff(document.documentElement, 'data-sph-sys-unlocked', '0');
    try {
      const ta = (knownTa && knownTa.isConnected) ? knownTa : await ensureSysPromptInput(30000, taskId);
      if (!ta) return false;
      if (getChatId() !== startCid) {
        toast('🚫 Đã chặn ghi vì bạn vừa chuyển sang phòng chat khác (bảo vệ dữ liệu)!', 4200);
        return false;
      }
      hardenTextareaPerf(ta);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      if (setter) setter.call(ta, newText);
      else ta.value = newText;
      ta.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
      // Xác minh đọc lại giá trị trong textarea
      if (typeof ta.value !== 'string' || ta.value.length !== newText.length) {
        toast('⚠️ Cảnh báo: Độ dài đọc lại từ ô System không khớp với nội dung vừa ghi!', 4200);
        return false;
      }
      DIRTY_CHATS.delete(startCid);
      NET_SYS_BY_CHAT.set(startCid, {
        text: newText,
        len: newText.length,
        lines: countLinesFast(newText),
        ts: Date.now()
      });
      KNOWN_LEN_BY_CHAT.set(startCid, newText.length);
      scheduleBannerSync();
      return true;
    } finally {
      applyPerfAttrs();
      scheduleBannerSync(40);
    }
  }

  /* ----- TÌM NÚT CHỌN MODEL & LÀM SẠCH TÊN ----- */
  const ICON_WORD_RX = /\b(keyboard_arrow_\w+|expand_\w+|arrow_drop_\w+|chevron_\w+|auto_awesome|sparkles?|check|check_circle|done|radio_button_\w+|info|help|bolt|science|new_releases|verified|tune|settings|close|more_vert)\b/gi;
  const MODEL_KW_RX = /\b(gemini|gemma|imagen|veo|learnlm|hydrogen|argon|carbon|krypton|oxygen|neon|flash|pro|ultra)\b/i;

  function cleanUiText(elNode) {
    if (!elNode) return '';
    try {
      const clone = elNode.cloneNode(true);
      clone.querySelectorAll('mat-icon, .material-symbols-outlined, .material-symbols-rounded, .google-symbols, .material-icons, svg, .mat-pseudo-checkbox, [aria-hidden="true"]').forEach(n => n.remove());
      return (clone.textContent || '').replace(ICON_WORD_RX, ' ').replace(/\s+/g, ' ').trim();
    } catch (e) {
      return (elNode.textContent || '').replace(ICON_WORD_RX, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  function findModelSelectorEl() {
    const panel = getRunPanel();
    const scopes = panel ? [panel] : [];
    const top = $('ms-toolbar, header, .playground-header, ms-playground-header');
    if (top) scopes.push(top);

    const badBtnRx = /\b(compare|info|help|reset|close|copy|get code|api|delete|clear|feedback)\b/i;

    for (const sc of scopes) {
      const hosts = $$('ms-model-selector-v4, ms-model-selector-v3, ms-model-selector, [class*="model-selector" i]', sc);
      for (const host of hosts) {
        if (host.closest(SKIP_PARENT)) continue;
        const inner = $$('button, [role="button"], .model-selector-card', host).filter(b => {
          if (!isVis(b) || b.closest(SKIP_PARENT)) return false;
          const r = b.getBoundingClientRect();
          if (r.width < 56 || r.height < 22) return false;
          const meta = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '');
          return !badBtnRx.test(meta);
        });
        const bestInner = inner.find(b => MODEL_KW_RX.test(cleanUiText(b))) || inner[0];
        if (bestInner) return bestInner;
        if (isVis(host) && host.getBoundingClientRect().width >= 56 && (host.tagName === 'BUTTON' || host.getAttribute('role') === 'button')) {
          return host;
        }
      }
      const cands = $$('button, [role="button"]', sc).filter(b => {
        if (!isVis(b) || b.closest(SKIP_PARENT)) return false;
        const r = b.getBoundingClientRect();
        if (r.width < 56 || r.height < 22) return false;
        const meta = (b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '');
        if (badBtnRx.test(meta)) return false;
        const t = cleanUiText(b);
        return t.length >= 4 && t.length <= 120 && MODEL_KW_RX.test(t);
      });
      if (cands.length) return cands[0];
    }
    return null;
  }

  function isModelPickerOverlayOpen() {
    const hits = $$(
      '.cdk-overlay-container ms-model-carousel, .cdk-overlay-container [class*="model-selector" i], .cdk-overlay-container [class*="model-list" i], .cdk-overlay-container [role="dialog"], .cdk-overlay-container [role="listbox"], .cdk-overlay-container [role="menu"], ms-model-selector-v3 [class*="drawer" i], ms-model-selector-v4 [class*="drawer" i], [class*="model-selector-drawer" i], [class*="model-picker" i], ms-model-selector-modal'
    ).filter(n => !n.closest('[data-sph]') && isVis(n));
    return hits.some(n => {
      const r = n.getBoundingClientRect();
      return r.width > 120 && r.height > 100;
    });
  }

  function sanitizeModelDisplayName(raw) {
    let t = String(raw || '').replace(ICON_WORD_RX, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    // Tách nếu lỡ bị dính liền slug model-id (VD: "Gemini 4 Argongemini-4-argonA highly...")
    const slugSplit = t.match(/^(.{3,64}?)(?:gemini|gemma|imagen|veo|learnlm)-[a-z0-9.\-]+/i);
    if (slugSplit && slugSplit[1].trim().length >= 4) {
      t = slugSplit[1].trim();
    }
    return t.slice(0, 68).trim();
  }

  function readModelName(btnEl) {
    const btn = btnEl || findModelSelectorEl();
    if (!btn) return '';
    try {
      // 1. Ưu tiên đọc trực tiếp tiêu đề tên Model trong DOM thật (tránh dính mô tả bên dưới)
      const titleEl = btn.querySelector(
        '.model-name, .model-title, [class*="model-name" i], [class*="model-title" i], [class*="display-name" i], h1, h2, h3, h4, .title, .name'
      );
      if (titleEl && !titleEl.closest('mat-icon, svg')) {
        const direct = sanitizeModelDisplayName(cleanUiText(titleEl));
        if (direct && MODEL_KW_RX.test(direct)) return direct;
      }
      // 2. Dùng innerText trên phần tử ĐANG GẮN DOM (trình duyệt tự tách dòng chuẩn theo từng thẻ block)
      const liveText = (btn.innerText || '')
        .replace(ICON_WORD_RX, ' ')
        .split(/\r?\n/)
        .map(line => line.replace(/\s+/g, ' ').trim())
        .filter(line => line && line.length <= 72 && !/^(model|models|preview|new|beta|compare)$/i.test(line));
      const prettyLine = liveText.find(l => MODEL_KW_RX.test(l) && !/^[a-z0-9._-]+$/.test(l));
      if (prettyLine) return sanitizeModelDisplayName(prettyLine);
      const anyModelLine = liveText.find(l => MODEL_KW_RX.test(l));
      if (anyModelLine) return sanitizeModelDisplayName(anyModelLine);
      if (liveText[0]) return sanitizeModelDisplayName(liveText[0]);
      return sanitizeModelDisplayName(cleanUiText(btn));
    } catch (e) {
      return sanitizeModelDisplayName(cleanUiText(btn));
    }
  }

  function readSelectDisplayText(sel) {
    if (!sel) return '';
    try {
      // 1. Thẻ <select> gốc của trình duyệt: lấy đúng option đang chọn (không lấy tất cả option nối lại!)
      if (sel.tagName === 'SELECT') {
        const opt = (sel.selectedOptions && sel.selectedOptions[0]) || (sel.options && sel.options[sel.selectedIndex]);
        return opt ? (opt.textContent || '').replace(/\s+/g, ' ').trim() : String(sel.value || '').trim();
      }
      // 2. Nếu bọc thẻ <select> bên trong
      const innerNative = sel.querySelector('select');
      if (innerNative) {
        const opt = (innerNative.selectedOptions && innerNative.selectedOptions[0]) || (innerNative.options && innerNative.options[innerNative.selectedIndex]);
        if (opt && (opt.textContent || '').trim()) return opt.textContent.replace(/\s+/g, ' ').trim();
      }
      // 3. Angular Material mat-select: chỉ đọc đúng nút chứa chữ giá trị đang chọn
      const valNode = sel.querySelector(
        '.mat-mdc-select-value-text, .mat-select-value-text, .mat-mdc-select-min-line, .mdc-select__selected-text, [class*="select-value" i], [class*="selected-text" i]'
      );
      if (valNode) {
        const vt = cleanUiText(valNode);
        if (vt) return vt;
      }
      // 4. Fallback an toàn: loại bỏ mọi thẻ option/listbox ẩn trước khi đọc text
      const clone = sel.cloneNode(true);
      clone.querySelectorAll('option, select, mat-option, [role="option"], [role="listbox"], mat-icon, .material-symbols-outlined, .material-symbols-rounded, .google-symbols, .material-icons, svg, [aria-hidden="true"], [hidden], .cdk-visually-hidden').forEach(n => n.remove());
      const lines = (clone.textContent || '').replace(ICON_WORD_RX, ' ').split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const raw = lines[0] || '';
      // Nếu vẫn chứa nhiều từ ghép kiểu "HighLowMediumHigh" thì rút riêng mức đầu tiên
      const m = raw.match(/^(Extra\s*High|Very\s*High|High|Medium|Low|Minimal|Off|None)/i);
      return m ? m[1].replace(/\s+/g, ' ').trim() : raw;
    } catch (e) {
      return '';
    }
  }

  function readInlineSelectOptions(sel) {
    if (!sel) return [];
    const nativeSel = sel.tagName === 'SELECT' ? sel : sel.querySelector('select');
    if (nativeSel && nativeSel.options && nativeSel.options.length) {
      return Array.from(nativeSel.options).map(o => (o.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    }
    return [];
  }

  function getDefaultThinkingLevels(modelName) {
    if (/\b(neon|hydrogen)\b/i.test(modelName || '')) {
      return ['Low', 'Medium', 'High', 'Extra High'];
    }
    return ['Low', 'Medium', 'High'];
  }

  function findSettingsSectionByLabel(labelRx, ctrlSelector) {
    const panel = getRunPanel();
    if (!panel) return null;
    const ctrlSel = ctrlSelector || 'input, mat-select, [role="combobox"], select, mat-slide-toggle, [role="switch"], mat-button-toggle, mat-slider, [role="slider"], button[aria-haspopup]';
    const els = $$('label, h3, h4, span, div, p', panel);
    for (let i = 0; i < els.length; i++) {
      const n = els[i];
      if (n.closest(SKIP_PARENT)) continue;
      if (n.children.length > 2) continue;
      const txt = (n.textContent || '').replace(/\s+/g, ' ').trim();
      if (!txt || txt.length > 42) continue;
      if (!labelRx.test(txt)) continue;
      let box = n.parentElement;
      for (let k = 0; k < 6 && box && box !== panel; k++, box = box.parentElement) {
        const r = box.getBoundingClientRect();
        if (r.height > 260) break;
        const selects = box.querySelectorAll('mat-select, [role="combobox"], select').length;
        const toggles = box.querySelectorAll('mat-slide-toggle, [role="switch"]').length;
        if (selects > 1 || toggles > 2) break;
        if (box.querySelector(ctrlSel)) return box;
      }
    }
    return null;
  }

  function findTemperatureControls(panel) {
    const inpSel = 'input[type="range"], input[type="number"], input[type="text"], input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])';
    const boxCandidates = [];

    // 1. Các thẻ mang class / data-test-id temperature (chỉ nhận nếu chính nó hoặc cha gần có input/slider thật!)
    const tagged = $$('[data-test-id*="temperature" i], [class*="temperature" i]', panel);
    for (let i = 0; i < tagged.length; i++) {
      let cur = tagged[i];
      for (let up = 0; up < 5 && cur && cur !== panel; up++, cur = cur.parentElement) {
        if (cur.closest(SKIP_PARENT)) break;
        const r = cur.getBoundingClientRect();
        if (r.height > 260) break;
        if (cur.querySelector(inpSel)) {
          if (!boxCandidates.includes(cur)) boxCandidates.push(cur);
          break;
        }
      }
    }

    // 2. Tìm theo nhãn chữ "Temperature" trên giao diện (chính xác nhất trên GGAI mới)
    const byLbl = findSettingsSectionByLabel(/^temperature$/i, inpSel);
    if (byLbl && !boxCandidates.includes(byLbl)) boxCandidates.push(byLbl);

    // 3. Tìm trực tiếp input có aria-label Temperature
    const directInps = $$('input[aria-label*="temperature" i], mat-slider[aria-label*="temperature" i] input', panel);
    for (let i = 0; i < directInps.length; i++) {
      const host = directInps[i].closest('div, section, ms-slider') || directInps[i].parentElement;
      if (host && !boxCandidates.includes(host)) boxCandidates.push(host);
    }

    for (let i = 0; i < boxCandidates.length; i++) {
      const box = boxCandidates[i];
      if (!isVis(box)) continue;
      const sliderHost = $('mat-slider, [role="slider"]', box);
      const sliderDisabled = !!(sliderHost && (
        sliderHost.getAttribute('aria-disabled') === 'true' ||
        sliderHost.classList.contains('mat-mdc-slider-disabled') ||
        sliderHost.hasAttribute('disabled')
      ));
      const rngEl = $('input[type="range"]', box);
      const numEl = $('input[type="number"], input[type="text"], input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="hidden"])', box);
      const activeInp = (numEl && isVis(numEl)) ? numEl : ((rngEl && isVis(rngEl)) ? rngEl : (numEl || rngEl));
      if (!activeInp) continue;
      const isDisabled = sliderDisabled || activeInp.disabled || activeInp.getAttribute('aria-disabled') === 'true';
      if (isDisabled) continue;

      const rawVal = parseFloat(activeInp.value);
      const rawRngVal = rngEl ? parseFloat(rngEl.value) : NaN;
      const val = Number.isFinite(rawVal) ? rawVal : (Number.isFinite(rawRngVal) ? rawRngVal : 1.0);
      const minSrc = rngEl || numEl;
      const rawMin = parseFloat(minSrc && minSrc.min);
      const rawMax = parseFloat(minSrc && minSrc.max);
      const rawStep = parseFloat(minSrc && minSrc.step);
      return {
        supported: true,
        value: val,
        min: Number.isFinite(rawMin) ? rawMin : 0,
        max: Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 2,
        step: Number.isFinite(rawStep) && rawStep > 0 ? rawStep : 0.05,
        numEl,
        rngEl
      };
    }
    return { supported: false, value: 1.0, min: 0, max: 2, step: 0.05, numEl: null, rngEl: null };
  }

  function inspectStudioControls() {
    const panel = getRunPanel();
    const panelMounted = isRunPanelOpen();
    const modelBtn = findModelSelectorEl();
    const modelName = readModelName(modelBtn);

    let temp = { supported: false, value: 1.0, min: 0, max: 2, step: 0.05, numEl: null, rngEl: null };
    if (panelMounted && panel) {
      temp = findTemperatureControls(panel);
    }

    let thinking = {
      supported: false,
      levelSelect: null,
      levelText: '',
      inlineOpts: [],
      levelButtons: [],
      switchEl: null,
      switchOn: false,
      budgetInp: null,
      budgetVal: 0,
      budgetMax: 32768
    };
    if (panelMounted && panel) {
      const thCtrlSel = 'mat-select, [role="combobox"], select, mat-button-toggle, mat-slide-toggle, [role="switch"], input[type="range"], input[type="number"], button[aria-haspopup]';
      const findTaggedTh = sel => {
        const list = $$(sel, panel);
        for (let i = 0; i < list.length; i++) {
          let cur = list[i];
          for (let up = 0; up < 4 && cur && cur !== panel; up++, cur = cur.parentElement) {
            if (cur.getBoundingClientRect().height > 260) break;
            if (cur.querySelector(thCtrlSel)) return cur;
          }
        }
        return null;
      };
      const thLevelBox = findTaggedTh('[class*="thinking-level" i], [data-test-id*="thinking-level" i]') ||
        findSettingsSectionByLabel(/^thinking\s*level$/i, thCtrlSel);
      const thBox = thLevelBox || findTaggedTh('[class*="thinking" i], [data-test-id*="thinking" i]') ||
        findSettingsSectionByLabel(/^thinking(?:\s*mode|\s*budget)?$/i, thCtrlSel);

      if (thBox) {
        const sel = $('mat-select, [role="combobox"], select, button[aria-haspopup="listbox"], button[aria-haspopup="menu"], button[aria-haspopup="true"]', thBox);
        if (sel && isVis(sel)) {
          thinking.supported = true;
          thinking.levelSelect = sel;
          thinking.levelText = readSelectDisplayText(sel);
          thinking.inlineOpts = readInlineSelectOptions(sel);
        }
        const tBtns = $$('mat-button-toggle button, [role="radio"], .mat-button-toggle-button', thBox).filter(isVis);
        if (tBtns.length >= 2) {
          thinking.supported = true;
          thinking.levelButtons = tBtns.map(b => {
            const host = b.closest('mat-button-toggle') || b;
            const active = b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true' ||
              host.classList.contains('mat-button-toggle-checked') || host.classList.contains('active');
            return { label: cleanUiText(b), active, el: b };
          });
        }
        const sw = $('mat-slide-toggle button[role="switch"], [role="switch"], input[type="checkbox"]', thBox);
        if (sw) {
          thinking.supported = true;
          thinking.switchEl = sw;
          thinking.switchOn = sw.getAttribute('aria-checked') === 'true' || !!sw.checked;
        }
        const bBox = findTaggedTh('[class*="thinking-budget" i], [data-test-id*="thinking-budget" i]') ||
          findSettingsSectionByLabel(/^thinking\s*budget$/i, 'input[type="number"], input[type="range"]') || thBox;
        const bInp = $('input[type="number"], input[type="range"]', bBox);
        if (bInp && bInp !== temp.numEl && bInp !== temp.rngEl) {
          thinking.supported = true;
          thinking.budgetInp = bInp;
          thinking.budgetVal = parseInt(bInp.value, 10) || 0;
          thinking.budgetMax = parseInt(bInp.max, 10) || 32768;
        }
      }
    }

    return { panelMounted, modelBtn, modelName, temp, thinking };
  }

  function setNativeInputVal(inp, val) {
    if (!inp) return false;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(inp, String(val));
    else inp.value = String(val);
    inp.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  /* ----- TỰ LƯU & KHÔI PHỤC MODEL · THINKING · TEMPERATURE THEO PHÒNG CHAT ----- */
  const CTRL_CACHE = (() => {
    const raw = Store.get(LS_CTRL_CACHE, null);
    return {
      byChat: (raw && raw.byChat && typeof raw.byChat === 'object') ? raw.byChat : {},
      byModel: (raw && raw.byModel && typeof raw.byModel === 'object') ? raw.byModel : {},
      last: (raw && raw.last && typeof raw.last === 'object') ? raw.last : null
    };
  })();

  function pruneAndSaveCtrlCache() {
    const keys = Object.keys(CTRL_CACHE.byChat);
    if (keys.length > 60) {
      keys.sort((a, b) => ((CTRL_CACHE.byChat[b] && CTRL_CACHE.byChat[b].ts) || 0) - ((CTRL_CACHE.byChat[a] && CTRL_CACHE.byChat[a].ts) || 0));
      for (let i = 60; i < keys.length; i++) delete CTRL_CACHE.byChat[keys[i]];
    }
    Store.set(LS_CTRL_CACHE, CTRL_CACHE);
  }

  function modelCacheKey(name) {
    return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function getSavedCtrlSnapshot(cid = getChatId()) {
    const c = CTRL_CACHE.byChat[cid] || CTRL_CACHE.last || null;
    if (!c) return null;
    const cleanModel = sanitizeModelDisplayName(c.modelName);
    let cleanTh = String(c.thinkingLevel || '').trim();
    const mTh = cleanTh.match(/^(Extra\s*High|Very\s*High|High|Medium|Low|Minimal|Off|None)/i);
    if (mTh) cleanTh = mTh[1].replace(/\s+/g, ' ').trim();
    const mk = modelCacheKey(cleanModel);
    const mOpts = (mk && CTRL_CACHE.byModel[mk] && Array.isArray(CTRL_CACHE.byModel[mk].thinkingOpts) && CTRL_CACHE.byModel[mk].thinkingOpts.length)
      ? CTRL_CACHE.byModel[mk].thinkingOpts
      : (Array.isArray(c.thinkingOpts) ? c.thinkingOpts : []);
    return Object.assign({}, c, { modelName: cleanModel, thinkingLevel: cleanTh, thinkingOpts: mOpts });
  }

  function saveCtrlSnapshot(st, extraOpts = null) {
    if (!st) return;
    const cid = getChatId();
    const prev = CTRL_CACHE.byChat[cid] || CTRL_CACHE.last || {};
    const next = Object.assign({}, prev);
    let changed = false;

    if (st.modelName) {
      if (next.modelName !== st.modelName) changed = true;
      next.modelName = st.modelName;
    }
    const mk = modelCacheKey(next.modelName);
    const autoOpts = (Array.isArray(extraOpts) && extraOpts.length)
      ? extraOpts
      : (st.panelMounted && st.thinking.inlineOpts && st.thinking.inlineOpts.length ? st.thinking.inlineOpts : null);
    if (autoOpts && autoOpts.length) {
      next.thinkingOpts = autoOpts.slice();
      if (mk) CTRL_CACHE.byModel[mk] = { thinkingOpts: autoOpts.slice(), ts: Date.now() };
      changed = true;
    } else if (st.panelMounted && st.thinking.levelButtons && st.thinking.levelButtons.length) {
      const btnLbls = st.thinking.levelButtons.map(b => b.label).filter(Boolean);
      if (btnLbls.length) {
        next.thinkingOpts = btnLbls;
        if (mk) CTRL_CACHE.byModel[mk] = { thinkingOpts: btnLbls, ts: Date.now() };
        changed = true;
      }
    }

    if (st.panelMounted) {
      const activeBtn = (st.thinking.levelButtons || []).find(b => b.active);
      const lvl = st.thinking.levelText || (activeBtn ? activeBtn.label : '');
      const hasLevelCtrl = !!(st.thinking.levelSelect || (st.thinking.levelButtons && st.thinking.levelButtons.length));
      if (next.thinkingSupported !== !!st.thinking.supported) changed = true;
      next.thinkingSupported = !!st.thinking.supported;
      if (next.thinkingHasLevel !== hasLevelCtrl) changed = true;
      next.thinkingHasLevel = hasLevelCtrl;
      if (lvl && next.thinkingLevel !== lvl) { next.thinkingLevel = lvl; changed = true; }
      if (next.thinkingSwitchSupported !== !!st.thinking.switchEl) changed = true;
      next.thinkingSwitchSupported = !!st.thinking.switchEl;
      if (st.thinking.switchEl && next.thinkingSwitchOn !== !!st.thinking.switchOn) {
        next.thinkingSwitchOn = !!st.thinking.switchOn;
        changed = true;
      }
      if (next.thinkingBudgetSupported !== !!st.thinking.budgetInp) changed = true;
      next.thinkingBudgetSupported = !!st.thinking.budgetInp;
      if (st.thinking.budgetInp) {
        if (next.thinkingBudgetVal !== st.thinking.budgetVal || next.thinkingBudgetMax !== st.thinking.budgetMax) changed = true;
        next.thinkingBudgetVal = st.thinking.budgetVal;
        next.thinkingBudgetMax = st.thinking.budgetMax;
      }
      if (next.tempSupported !== !!st.temp.supported) changed = true;
      next.tempSupported = !!st.temp.supported;
      if (st.temp.supported) {
        if (next.tempVal !== st.temp.value) changed = true;
        next.tempVal = st.temp.value;
        next.tempMin = st.temp.min;
        next.tempMax = st.temp.max;
        next.tempStep = st.temp.step;
      }
    }

    if (!next.modelName && !st.panelMounted) return;
    if (!changed && CTRL_CACHE.byChat[cid]) return;
    next.ts = Date.now();
    CTRL_CACHE.byChat[cid] = next;
    CTRL_CACHE.last = next;
    pruneAndSaveCtrlCache();
  }

  let ctrlCaptureTm = 0;
  function captureCtrlIfVisible() {
    if (ctrlCaptureTm) return;
    ctrlCaptureTm = setTimeout(() => {
      ctrlCaptureTm = 0;
      try {
        const st = inspectStudioControls();
        if (st.panelMounted || st.modelName) saveCtrlSnapshot(st);
      } catch (e) {}
    }, 180);
  }

  let modelWatchTimer = 0;
  function watchModelChangeAfterPicker(prevModel) {
    clearInterval(modelWatchTimer);
    const t0 = Date.now();
    modelWatchTimer = setInterval(() => {
      if (Date.now() - t0 > 45000) { clearInterval(modelWatchTimer); modelWatchTimer = 0; return; }
      try {
        const st = inspectStudioControls();
        if (st.modelName && st.modelName !== prevModel) {
          const pickedName = st.modelName;
          clearInterval(modelWatchTimer);
          modelWatchTimer = 0;
          // Chờ Angular dựng xong thanh Temperature & Thinking cho Model mới rồi mới lưu snapshot
          const snapNow = () => {
            try {
              const sFresh = inspectStudioControls();
              saveCtrlSnapshot(sFresh);
              cachedThinkingModel = sFresh.modelName || pickedName;
              const mk = modelCacheKey(cachedThinkingModel);
              cachedThinkingOpts = (sFresh.thinking.inlineOpts && sFresh.thinking.inlineOpts.length)
                ? sFresh.thinking.inlineOpts.slice()
                : ((mk && CTRL_CACHE.byModel[mk] && CTRL_CACHE.byModel[mk].thinkingOpts) || []);
            } catch (e) {}
          };
          snapNow();
          setTimeout(snapNow, 700);
          setTimeout(snapNow, 1800);
          toast(`✓ Đã tự nhớ Model: ${pickedName}`);
        }
      } catch (e) {}
    }, 800);
  }

  async function ensureRunPanelMounted(maxWaitMs = 20000, taskId = 0) {
    let st = inspectStudioControls();
    if (st.panelMounted) {
      saveCtrlSnapshot(st);
      return st;
    }
    setAttrIfDiff(document.documentElement, 'data-sph-freeze', '1');
    setAttrIfDiff(document.documentElement, 'data-sph-sys-unlocked', '0');
    try {
      const btn = findRunSettingsBtn();
      const t0 = Date.now();
      if (btn) {
        if (taskId) updateTask(taskId, 'Đang mở bảng Run Settings (có thể sang app khác đợi chuông)...');
        fireFullClick(btn);
        while (Date.now() - t0 < maxWaitMs) {
          if (TASK.abort) break;
          await sleep(90);
          st = inspectStudioControls();
          if (st.panelMounted) break;
        }
      }
      st = inspectStudioControls();
      if (st.panelMounted) saveCtrlSnapshot(st);
      return st;
    } finally {
      applyPerfAttrs();
      scheduleBannerSync(40);
    }
  }

  /* ----- CHỌN MỤC TRONG DROPDOWN (CHỜ TỚI 6 GIÂY CHỊU >300K TOKEN) ----- */
  function fireFullClick(node) {
    if (!node) return;
    try { node.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    const opts = { bubbles: true, cancelable: true, view: window };
    for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { node.dispatchEvent(new MouseEvent(ev, opts)); } catch (e) {}
    }
    try { node.click(); } catch (e) {}
  }

  function normOptionKey(s) {
    return String(s || '')
      .replace(ICON_WORD_RX, ' ')
      .replace(/[()[\]•·]/g, ' ')
      .replace(/[-_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function getCleanOptionLabel(optEl) {
    if (!optEl) return '';
    const primary = optEl.querySelector('.mdc-list-item__primary-text, .mat-mdc-menu-item-text, [class*="option-label" i], [class*="label" i]');
    const rawNode = primary || optEl;
    try {
      const clone = rawNode.cloneNode(true);
      clone.querySelectorAll('mat-icon, .material-symbols-outlined, .material-symbols-rounded, .google-symbols, .material-icons, svg, .mat-pseudo-checkbox, [aria-hidden="true"], .description, [class*="desc" i], [class*="subtitle" i]').forEach(n => n.remove());
      const lines = (clone.innerText || clone.textContent || '')
        .replace(ICON_WORD_RX, ' ')
        .split(/\r?\n/)
        .map(s => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      return lines[0] || '';
    } catch (e) {
      return cleanUiText(rawNode);
    }
  }

  function queryOpenOverlayOptions() {
    const sel = [
      '.cdk-overlay-container mat-option',
      '.cdk-overlay-container .mat-mdc-option',
      '.cdk-overlay-container [role="option"]',
      '.cdk-overlay-container [role="menuitem"]',
      '.cdk-overlay-container [role="menuitemradio"]',
      '.cdk-overlay-container .mat-mdc-menu-item',
      '.cdk-overlay-container mat-list-option',
      '[role="listbox"] [role="option"]',
      '[role="menu"] [role="menuitem"]',
      '[role="menu"] [role="menuitemradio"]'
    ].join(', ');
    const found = $$(sel).filter(o => !o.closest('[data-sph]') && isVis(o));
    return found.filter(o => !found.some(other => other !== o && other.contains(o)));
  }

  function closeOpenOverlays() {
    const bds = $$('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing, .cdk-overlay-backdrop');
    bds.forEach(b => { try { b.click(); } catch (e) {} });
    try { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); } catch (e) {}
  }

  function matchOptionByLabel(optsWithLabels, targetText) {
    const want = normOptionKey(targetText);
    const aliases = {
      'extra high': ['extra high', 'xhigh', 'very high', 'max', 'highest'],
      'high': ['high'],
      'medium': ['medium', 'med', 'moderate', 'balanced'],
      'low': ['low', 'minimal', 'min'],
      'minimal': ['minimal', 'low', 'min'],
      'off': ['off', 'none', 'disabled', '0']
    };
    const wantSet = aliases[want] || [want];

    let hit = optsWithLabels.find(x => wantSet.includes(x.key));
    if (hit) return hit;

    hit = optsWithLabels.find(x => {
      if (want === 'high' && /\b(extra|very)\b/.test(x.key)) return false;
      return wantSet.some(w => x.key === w || x.key.startsWith(w + ' '));
    });
    if (hit) return hit;

    hit = optsWithLabels.find(x => {
      if (want === 'high' && /\b(extra|very)\b/.test(x.key)) return false;
      return wantSet.some(w => new RegExp(`(?:^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|\\s)`).test(x.key));
    });
    return hit || null;
  }

  async function withModalSteppedAside(fn) {
    if (!modalEl) return await fn();
    const prevZ = modalEl.style.zIndex;
    const prevPe = modalEl.style.pointerEvents;
    const prevOp = modalEl.style.opacity;
    modalEl.style.zIndex = '900';
    modalEl.style.pointerEvents = 'none';
    modalEl.style.opacity = '0.25';
    try {
      return await fn();
    } finally {
      if (modalEl) {
        modalEl.style.zIndex = prevZ;
        modalEl.style.pointerEvents = prevPe;
        modalEl.style.opacity = prevOp;
      }
    }
  }

  async function pickDropdownOption(selectEl, targetText) {
    if (!selectEl) return { ok: false, available: [] };

    const nativeSel = selectEl.tagName === 'SELECT' ? selectEl : selectEl.querySelector('select');
    if (nativeSel && nativeSel.options && nativeSel.options.length) {
      const opts = Array.from(nativeSel.options).map(o => ({ el: o, label: o.textContent.trim(), key: normOptionKey(o.textContent) }));
      const hit = matchOptionByLabel(opts, targetText);
      if (hit) {
        nativeSel.value = hit.el.value;
        nativeSel.dispatchEvent(new Event('input', { bubbles: true }));
        nativeSel.dispatchEvent(new Event('change', { bubbles: true }));
        return { ok: true, available: opts.map(x => x.label), pickedLabel: hit.label };
      }
      return { ok: false, available: opts.map(x => x.label) };
    }

    return await withModalSteppedAside(async () => {
      closeOpenOverlays();
      await sleep(50);

      const trigger = selectEl.querySelector('.mat-mdc-select-trigger, [role="combobox"]') || selectEl;
      fireFullClick(trigger);

      let rawOpts = [];
      for (let i = 0; i < 80; i++) {
        if (TASK.abort) break;
        await sleep(75);
        rawOpts = queryOpenOverlayOptions();
        if (rawOpts.length) break;
      }
      if (!rawOpts.length) {
        closeOpenOverlays();
        return { ok: false, available: [] };
      }
      await sleep(70);
      rawOpts = queryOpenOverlayOptions();

      const optsWithLabels = rawOpts
        .map(o => {
          const label = getCleanOptionLabel(o);
          return { el: o, label, key: normOptionKey(label) };
        })
        .filter(x => x.label);

      const available = optsWithLabels.map(x => x.label);
      const hit = matchOptionByLabel(optsWithLabels, targetText);
      if (hit) {
        fireFullClick(hit.el);
        await sleep(150);
        return { ok: true, available, pickedLabel: hit.label };
      }
      closeOpenOverlays();
      await sleep(80);
      return { ok: false, available };
    });
  }

  async function readDropdownOptions(selectEl) {
    if (!selectEl) return [];
    const inline = readInlineSelectOptions(selectEl);
    if (inline.length) return inline;
    return await withModalSteppedAside(async () => {
      closeOpenOverlays();
      await sleep(50);
      const trigger = selectEl.querySelector('.mat-mdc-select-trigger, [role="combobox"]') || selectEl;
      fireFullClick(trigger);
      let rawOpts = [];
      for (let i = 0; i < 80; i++) {
        if (TASK.abort) break;
        await sleep(75);
        rawOpts = queryOpenOverlayOptions();
        if (rawOpts.length) break;
      }
      const labels = rawOpts.map(getCleanOptionLabel).filter(Boolean);
      closeOpenOverlays();
      await sleep(80);
      return labels;
    });
  }

  /* ======================== 7. GOOGLE SHEETS KHO LỆNH + DÁN/GỠ THEO THỨ TỰ ======================== */
  function normalizeSheetUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (m && !/\/pub\b/.test(s) && !/format=csv|output=csv/.test(s)) {
      const gid = (s.match(/gid=(\d+)/) || [])[1];
      return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv` + (gid ? `&gid=${gid}` : '');
    }
    return s;
  }

  function parseCSV(csvText) {
    const rows = []; let row = [], cell = '', inQ = false;
    for (let i = 0; i < csvText.length; i++) {
      const ch = csvText[i];
      if (inQ) {
        if (ch === '"' && csvText[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cell += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
        else if (ch !== '\r') cell += ch;
      }
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function fetchSheetText(url) {
    const reqOne = u => new Promise((resolve, reject) => {
      const bust = `${u}${u.includes('?') ? '&' : '?'}_t=${Date.now()}`;
      if (typeof GM_xmlhttpRequest === 'function') {
        GM_xmlhttpRequest({
          method: 'GET', url: bust, timeout: 15000, anonymous: true,
          onload: res => (res.status >= 200 && res.status < 400 && res.responseText)
            ? resolve(res.responseText)
            : reject(new Error('Lỗi HTTP ' + res.status)),
          onerror: () => reject(new Error('Không kết nối được Google Sheets')),
          ontimeout: () => reject(new Error('Hết thời gian chờ'))
        });
      } else {
        fetch(bust, { credentials: 'omit' })
          .then(r => { if (!r.ok) throw new Error('Lỗi HTTP ' + r.status); return r.text(); })
          .then(resolve, reject);
      }
    });
    const m = String(url || '').match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)\/export/);
    if (!m) return reqOne(url);
    const gid = (String(url).match(/gid=(\d+)/) || [])[1];
    const gviz = `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv&headers=0` + (gid ? `&gid=${gid}` : '');
    return reqOne(gviz).then(txt => (/^\s*<!doctype html/i.test(txt) ? reqOne(url) : txt)).catch(() => reqOne(url));
  }

  function parseTwoColSheet(csv) {
    if (/^\s*<!doctype html/i.test(csv)) throw new Error('Link Google Sheets chưa mở quyền xem công khai!');
    const rows = parseCSV(csv).filter(r => r.some(c => c.trim()));
    const out = [];
    const seenNameCnt = Object.create(null);
    for (let i = 0; i < rows.length; i++) {
      const colA = (rows[i][0] || '').trim();
      const colB = (rows[i][1] || '').trim();
      if (i === 0 && /^(tên lệnh|ten lenh|name|title|lệnh|lenh)$/i.test(colA) && /^(nội dung|noi dung|content|prompt|text)$/i.test(colB)) continue;
      if (colA && colB) {
        const normNm = colA.toLowerCase().replace(/\s+/g, ' ');
        seenNameCnt[normNm] = (seenNameCnt[normNm] || 0) + 1;
        const stableId = 'sh_' + hashStr36(normNm) + (seenNameCnt[normNm] > 1 ? '_' + seenNameCnt[normNm] : '');
        out.push({ id: stableId, name: colA, text: colB });
      }
    }
    return out;
  }

  async function syncSheetCmds(silent = false) {
    const url = normalizeSheetUrl(CFG.sheetUrl);
    if (!url) { if (!silent) toast('Hãy dán link Google Sheets 2 cột (A: Tên | B: Nội dung) trước nhé!'); return false; }
    try {
      if (!silent) toast('🔄 Đang tải lệnh từ Google Sheets...');
      const parsed = parseTwoColSheet(await fetchSheetText(url));
      SHEET_CMDS = parsed;
      Store.set(LS_SHEET_CMDS, SHEET_CMDS);
      // Tự đồng bộ nội dung mới nhất vào Hàng đợi & Bộ lệnh mẫu theo tên/ID ổn định
      const byId = new Map(parsed.map(x => [x.id, x]));
      const byName = new Map(parsed.map(x => [x.name.toLowerCase().trim(), x]));
      let qChanged = false;
      CMD_QUEUE.forEach(q => {
        const hit = byId.get(q.id) || (q.id.startsWith('sh') ? byName.get((q.name || '').toLowerCase().trim()) : null);
        if (hit && (q.id !== hit.id || q.text !== hit.text || q.name !== hit.name)) {
          q.id = hit.id; q.name = hit.name; q.text = hit.text;
          qChanged = true;
        }
      });
      if (qChanged) saveQueue();
      if (!silent) toast(`✓ Đã đồng bộ ${parsed.length} lệnh từ Sheet!`);
      return true;
    } catch (e) {
      if (!silent) toast('Lỗi đồng bộ: ' + (e.message || e));
      return false;
    }
  }

  function stripSnippetFromText(fullText, snippet) {
    const clean = normEol(snippet).trim();
    if (!clean) return { text: fullText, removed: 0 };
    let cur = normEol(fullText);
    let removed = 0;
    // Với lệnh rất ngắn (<16 ký tự), ưu tiên chỉ xóa khi đứng độc lập cả dòng để tránh cắt nhầm giữa câu
    if (clean.length < 16) {
      const lines = cur.split('\n');
      const kept = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim() === clean) removed++;
        else kept.push(lines[i]);
      }
      if (removed > 0) return { text: kept.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removed };
    }
    let idx = cur.indexOf(clean);
    while (idx !== -1) {
      cur = cur.slice(0, idx) + cur.slice(idx + clean.length);
      removed++;
      idx = cur.indexOf(clean);
    }
    if (removed > 0) {
      cur = cur.replace(/\n{3,}/g, '\n\n').trim();
    }
    return { text: cur, removed };
  }

  function getKnownSysTextForCurrentChat() {
    const cid = getChatId();
    const ta = findSysPromptInput();
    if (ta && typeof ta.value === 'string' && ta.value.length > 0) return normEol(ta.value);
    if (!DIRTY_CHATS.has(cid)) {
      const net = NET_SYS_BY_CHAT.get(cid);
      if (net && net.text) return normEol(net.text);
    }
    return '';
  }

  async function applyOrderedCommands(entries) {
    if (busy) { toast('⏳ Đang có tác vụ khác chạy — đợi xong nhé!'); return false; }
    const list = (entries || [])
      .map(e => ({ name: e.name || 'Lệnh', text: normEol(e.text).trim(), pos: e.pos === 'top' ? 'top' : 'bottom' }))
      .filter(e => e.text);
    if (!list.length) { toast('Chưa có lệnh nào để dán!'); return false; }

    busy = true;
    const expectedCid = getChatId();
    const tid = beginTask(`Đang dán ${list.length} lệnh`, 'Đang mở khung System Instructions (có thể chuyển app)...');
    try {
      await yieldUI();
      const live = await readLiveSysForEdit(tid, expectedCid);
      if (!live) {
        failTask(tid, TASK.abort ? 'Đã hủy dán lệnh' : 'Không mở được ô System Instructions');
        toast(TASK.abort ? '⏹ Đã hủy dán lệnh!' : 'Không mở được ô System Instructions!');
        return false;
      }

      let cur = normEol(live.text);
      let movedCount = 0;
      const dupNames = [];

      for (const item of list) {
        if (cur.includes(item.text)) {
          if (CFG.dedupeMove) {
            const res = stripSnippetFromText(cur, item.text);
            cur = res.text;
            if (res.removed > 0) movedCount++;
          } else {
            dupNames.push(item.name);
          }
        }
      }

      if (dupNames.length > 0 && !CFG.dedupeMove) {
        const okDup = confirm(
          `Đã có sẵn ${dupNames.length} lệnh trong System Prompt (${dupNames.slice(0, 3).join(', ')}${dupNames.length > 3 ? '…' : ''}).\n\n` +
          `Bấm OK để vẫn dán thêm bản mới, hoặc Hủy rồi bật “Tự gỡ bản cũ & dời sang vị trí mới”.`
        );
        if (!okDup) { failTask(tid, 'Đã hủy do lệnh trùng', false); return false; }
      }

      // Tự chụp Snapshot dự phòng trước khi ghi
      if (live.text && live.text.length > 100) {
        await BigStore.saveOrigBackup({
          text: live.text, title: getChatTitle(), cid: expectedCid,
          len: live.text.length, lines: countLinesFast(live.text), ts: Date.now()
        }, `Trước khi dán ${list.length} lệnh`);
      }

      const topParts = list.filter(x => x.pos === 'top').map(x => x.text);
      const botParts = list.filter(x => x.pos === 'bottom').map(x => x.text);
      const core = cur.trim();

      const blocks = [];
      if (topParts.length) blocks.push(topParts.join('\n\n'));
      if (core) blocks.push(core);
      if (botParts.length) blocks.push(botParts.join('\n\n'));

      updateTask(tid, 'Đang ghi nội dung vào System Prompt...');
      const ok = await writeSystemPromptFast(blocks.join('\n\n'), live.ta, tid, expectedCid);
      if (!ok) {
        failTask(tid, 'Không ghi được vào ô System');
        return false;
      }

      await waitForGoogleSaveIdle(tid);

      const posDesc = topParts.length && botParts.length
        ? `${topParts.length} Đầu + ${botParts.length} Cuối`
        : (topParts.length ? `ĐẦU (${topParts.length})` : `CUỐI (${botParts.length})`);
      const moveNote = movedCount ? ` · tự dời ${movedCount} lệnh trùng` : '';
      const doneTxt = `Đã dán lệnh → ${posDesc}${moveNote}`;
      finishTask(tid, doneTxt, true);
      toast(`✓ ${doneTxt}!`, 3400);
      return true;
    } finally {
      busy = false;
    }
  }

  async function removeCommandsFromSys(entries) {
    if (busy) { toast('⏳ Đang có tác vụ khác chạy — đợi xong nhé!'); return false; }
    const list = (entries || []).map(e => ({ name: e.name || 'Lệnh', text: normEol(e.text).trim() })).filter(e => e.text);
    if (!list.length) return false;

    busy = true;
    const expectedCid = getChatId();
    const tid = beginTask('Đang gỡ lệnh', 'Đang mở khung System Instructions...');
    try {
      await yieldUI();
      const live = await readLiveSysForEdit(tid, expectedCid);
      if (!live) {
        failTask(tid, 'Không mở được ô System');
        toast('Không mở được ô System Instructions!');
        return false;
      }

      let cur = normEol(live.text);
      let removedCmds = 0;
      for (const item of list) {
        const res = stripSnippetFromText(cur, item.text);
        if (res.removed > 0) {
          cur = res.text;
          removedCmds++;
        }
      }
      if (!removedCmds) {
        failTask(tid, 'Không thấy lệnh này trong System', false);
        toast('Không thấy lệnh này trong System Prompt hiện tại!');
        return false;
      }
      if (live.text && live.text.length > 100) {
        await BigStore.saveOrigBackup({
          text: live.text, title: getChatTitle(), cid: expectedCid,
          len: live.text.length, lines: countLinesFast(live.text), ts: Date.now()
        }, `Trước khi gỡ ${removedCmds} lệnh`);
      }
      const ok = await writeSystemPromptFast(cur, live.ta, tid, expectedCid);
      if (ok) {
        await waitForGoogleSaveIdle(tid);
        finishTask(tid, `Đã gỡ sạch ${removedCmds} lệnh khỏi System`, true);
        toast(`🗑️ Đã gỡ sạch ${removedCmds} lệnh khỏi System Prompt!`);
      } else {
        failTask(tid, 'Lỗi khi ghi lại System');
      }
      return ok;
    } finally {
      busy = false;
    }
  }

  /* ======================== 7B. DỌN SYSTEM INSTRUCTIONS LOCALSTORAGE & BACKUP JSON STUDIO ======================== */
  function fmtBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
    if (b >= 1024) return (b / 1024).toFixed(1) + ' KB';
    return b + ' B';
  }

  function downloadJsonBlob(obj, fname) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
    const u = URL.createObjectURL(blob);
    const a = el('a', { href: u, download: fname, style: 'display:none;' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  function getAiStudioSysLsStats() {
    let raw = null;
    try { raw = localStorage.getItem(AISTUDIO_SYS_LS_KEY); } catch (e) {}
    if (raw == null) return { exists: false, bytes: 0, count: 0, untitledCount: 0, dupCount: 0, items: [], raw: '', parseErr: '' };
    const bytes = (AISTUDIO_SYS_LS_KEY.length + raw.length) * 2;
    try {
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return { exists: true, bytes, count: 0, untitledCount: 0, dupCount: 0, items: [], raw, parseErr: 'Không phải mảng JSON' };
      const seen = new Set();
      let untitledCount = 0, dupCount = 0;
      const items = arr.map((it, idx) => {
        const title = String((it && (it.title || it.name || it.displayName)) || '').trim();
        const text = String((it && (it.text || it.content || it.systemInstruction || (it.parts && it.parts[0] && it.parts[0].text))) || '').trim();
        const isUntitled = !title || /^untitled/i.test(title);
        if (isUntitled) untitledCount++;
        const key = text || ('__e_' + idx);
        const isDup = seen.has(key);
        if (isDup) dupCount++;
        else seen.add(key);
        return { idx, title, text, isUntitled, isDup, rawItem: it };
      });
      return { exists: true, bytes, count: arr.length, untitledCount, dupCount, items, raw, parseErr: '' };
    } catch (e) {
      return { exists: true, bytes, count: 0, untitledCount: 0, dupCount: 0, items: [], raw, parseErr: e && e.message || String(e) };
    }
  }

  let sphSysCleanModal = null;
  function openSysLsCleanerModal(onDone) {
    if (sphSysCleanModal) { sphSysCleanModal.remove(); sphSysCleanModal = null; }
    const bd = el('div', { class: 'sph-bd' });

    const commitArr = (nextItems, msg) => {
      const before = getAiStudioSysLsStats().bytes;
      let oldRaw = null;
      try { oldRaw = localStorage.getItem(AISTUDIO_SYS_LS_KEY); } catch (e) {}
      try {
        if (!nextItems.length) {
          localStorage.removeItem(AISTUDIO_SYS_LS_KEY);
        } else {
          const s = JSON.stringify(nextItems);
          localStorage.removeItem(AISTUDIO_SYS_LS_KEY);
          try { localStorage.setItem(AISTUDIO_SYS_LS_KEY, s); }
          catch (err) {
            if (oldRaw != null) { try { localStorage.setItem(AISTUDIO_SYS_LS_KEY, oldRaw); } catch (e2) {} }
            throw err;
          }
        }
        const freed = Math.max(0, before - getAiStudioSysLsStats().bytes);
        renderBody();
        if (typeof onDone === 'function') onDone();
        toast(`✓ ${msg} (giải phóng ${fmtBytes(freed)}). Tải lại trang để AI Studio cập nhật!`, 4200);
      } catch (e) {
        toast('⚠️ Không ghi được localStorage: ' + (e && e.message || e), 4000);
      }
    };

    const renderBody = () => {
      const st = getAiStudioSysLsStats();
      bd.replaceChildren(
        el('p', { class: 'sph-hint' }, `Chỉ dọn danh sách mẫu lưu cục bộ trên trình duyệt (${AISTUDIO_SYS_LS_KEY}) — KHÔNG làm mất System Prompt đã lưu trong các phiên chat trên Google Drive.`)
      );
      if (!st.exists || (!st.count && !st.parseErr)) {
        bd.append(el('div', { class: 'sph-stat', style: 'text-align:center;' }, '✅ Kho mẫu System Instructions cục bộ đang trống (0 KB)!'));
        return;
      }
      bd.append(
        el('div', { class: 'sph-stat' },
          el('b', {}, `Dung lượng hiện tại: ${fmtBytes(st.bytes)}`),
          el('br', {}),
          st.parseErr ? `⚠️ Dữ liệu JSON lỗi: ${st.parseErr}` : `${st.count} mẫu · ${st.untitledCount} Untitled · ${st.dupCount} bản trùng`
        ),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn pri sm', style: 'flex:1;', type: 'button',
            onclick: () => {
              const u = URL.createObjectURL(new Blob([st.raw], { type: 'application/json;charset=utf-8' }));
              const a = el('a', { href: u, download: `aistudio-sysinstr-${new Date().toISOString().slice(0, 10)}.json`, style: 'display:none;' });
              document.body.append(a); a.click(); a.remove();
              setTimeout(() => URL.revokeObjectURL(u), 4000);
              toast(`✓ Đã tải dự phòng (${fmtBytes(st.bytes)})!`);
            }
          }, '💾 Tải dự phòng .JSON'),
          !st.parseErr ? el('button', {
            class: 'sph-btn sm', style: 'flex:1;', type: 'button', disabled: st.dupCount === 0,
            onclick: () => {
              if (!confirm(`Lọc bỏ ${st.dupCount} mẫu nội dung trùng lặp (ưu tiên giữ bản có đặt tên)?`)) return;
              const byTxt = new Map();
              st.items.forEach(it => {
                const k = it.text || ('__e_' + it.idx);
                const prev = byTxt.get(k);
                if (!prev || (prev.isUntitled && !it.isUntitled)) byTxt.set(k, it);
              });
              const kept = Array.from(byTxt.values()).sort((a, b) => a.idx - b.idx).map(x => x.rawItem);
              commitArr(kept, `Đã lọc trùng còn ${kept.length}/${st.count} mẫu`);
            }
          }, `✨ Lọc trùng (${st.dupCount})`) : null
        ),
        el('div', { class: 'sph-row' },
          !st.parseErr ? el('button', {
            class: 'sph-btn del sm', style: 'flex:1;', type: 'button', disabled: st.untitledCount === 0,
            onclick: () => {
              if (!confirm(`Xóa toàn bộ ${st.untitledCount} mẫu Untitled (giữ lại ${st.count - st.untitledCount} mẫu đã đặt tên)?`)) return;
              const kept = st.items.filter(it => !it.isUntitled).map(x => x.rawItem);
              commitArr(kept, `Đã xóa ${st.untitledCount} mẫu Untitled`);
            }
          }, `🧹 Xóa hết Untitled (${st.untitledCount})`) : null,
          el('button', {
            class: 'sph-btn del sm', style: 'flex:1;', type: 'button',
            onclick: () => {
              if (!confirm(`Xóa sạch khóa ${AISTUDIO_SYS_LS_KEY} (${fmtBytes(st.bytes)}) để giải phóng localStorage?`)) return;
              commitArr([], 'Đã dọn sạch mẫu cục bộ');
            }
          }, '🗑️ Dọn sạch toàn bộ')
        )
      );
    };

    renderBody();
    sphSysCleanModal = el('div', {
      class: 'sph-sub-backdrop', 'data-sph': '1',
      onclick: e => { if (e.target === sphSysCleanModal) { sphSysCleanModal.remove(); sphSysCleanModal = null; } }
    },
      el('div', { class: 'sph-card', style: 'width:min(430px,95vw);' },
        el('div', { class: 'sph-hd' },
          el('b', {}, '🧹 Dọn mẫu System Instructions (localStorage)'),
          el('button', { class: 'sph-btn sm', type: 'button', onclick: () => { sphSysCleanModal.remove(); sphSysCleanModal = null; } }, '✕')
        ),
        bd
      )
    );
    document.body.append(sphSysCleanModal);
  }

  function exportStudioBackupJson() {
    const obj = {
      schema: 'sph_studio_backup_v1',
      version: APP_VER,
      exportedAt: new Date().toISOString(),
      cfg: Object.assign({}, CFG),
      localCmds: LOCAL_CMDS.slice(0, 300),
      cmdQueue: CMD_QUEUE.slice(0, 100),
      cmdPresets: CMD_PRESETS.slice(0, 24)
    };
    downloadJsonBlob(obj, `prompt-studio-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast(`💾 Đã xuất sao lưu (${LOCAL_CMDS.length} lệnh máy · ${CMD_PRESETS.length} bộ lệnh)!`);
  }

  async function importStudioBackupJson(file, mode = 'merge') {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast('⚠️ File backup vượt quá 5 MB!'); return; }
    try {
      const parsed = JSON.parse(await readFileAsText(file));
      if (!parsed || parsed.schema !== 'sph_studio_backup_v1') {
        toast('⚠️ Không đúng định dạng file sao lưu Prompt Studio!');
        return;
      }
      const impLocal = Array.isArray(parsed.localCmds)
        ? parsed.localCmds.filter(x => x && typeof x.name === 'string' && typeof x.text === 'string' && x.name.trim() && x.text.trim())
            .map(x => ({ id: String(x.id || uid()), name: x.name.trim().slice(0, 120), text: x.text })).slice(0, 300)
        : [];
      const impQueue = Array.isArray(parsed.cmdQueue)
        ? parsed.cmdQueue.filter(x => x && typeof x.text === 'string' && x.text.trim())
            .map(x => ({ id: String(x.id || uid()), name: String(x.name || 'Lệnh').slice(0, 120), text: x.text, pos: x.pos === 'top' ? 'top' : 'bottom' })).slice(0, 100)
        : [];
      const impPresets = Array.isArray(parsed.cmdPresets)
        ? parsed.cmdPresets.filter(p => p && typeof p.name === 'string' && Array.isArray(p.items))
            .map(p => ({
              id: String(p.id || uid()),
              name: p.name.trim().slice(0, 60),
              ts: Number(p.ts) || Date.now(),
              items: p.items.filter(x => x && typeof x.text === 'string' && x.text.trim())
                .map(x => ({ id: String(x.id || uid()), name: String(x.name || 'Lệnh').slice(0, 120), text: x.text, pos: x.pos === 'top' ? 'top' : 'bottom' }))
            })).filter(p => p.name && p.items.length).slice(0, 24)
        : [];

      const isReplace = mode === 'replace';
      if (!confirm(
        `📥 Nhập sao lưu Prompt Studio (${isReplace ? 'THAY THẾ' : 'GỘP'}):
` +
        `• Lệnh lưu trên máy: ${impLocal.length}
` +
        `• Bộ lệnh mẫu (Presets): ${impPresets.length}
` +
        `• Hàng đợi lệnh: ${impQueue.length}

Tiếp tục?`
      )) return;

      if (parsed.cfg && typeof parsed.cfg === 'object') {
        const allowKeys = ['sheetUrl', 'insertPos', 'freezeSys', 'turboRender', 'dedupeMove', 'stripComments', 'collapseLines', 'bellOn', 'bellType', 'bellVol', 'bgAudioKeep', 'waitGoogleSave', 'launchMode', 'annOn'];
        allowKeys.forEach(k => { if (k in parsed.cfg) CFG[k] = parsed.cfg[k]; });
        saveCfg();
        applyPerfAttrs();
      }
      if (isReplace) {
        LOCAL_CMDS = impLocal;
        CMD_PRESETS = impPresets;
        CMD_QUEUE = impQueue;
      } else {
        const seenTxt = new Set(LOCAL_CMDS.map(x => normEol(x.text).trim()));
        impLocal.forEach(x => { const k = normEol(x.text).trim(); if (!seenTxt.has(k)) { LOCAL_CMDS.push(x); seenTxt.add(k); } });
        const seenP = new Set(CMD_PRESETS.map(p => p.name.toLowerCase()));
        impPresets.forEach(p => { if (!seenP.has(p.name.toLowerCase())) { CMD_PRESETS.push(p); seenP.add(p.name.toLowerCase()); } });
        if (!CMD_QUEUE.length && impQueue.length) CMD_QUEUE = impQueue;
      }
      Store.set(LS_LOCAL_CMDS, LOCAL_CMDS);
      savePresets();
      saveQueue();
      syncLaunchButtons();
      toast(`✓ Đã ${isReplace ? 'khôi phục' : 'gộp'} sao lưu Prompt Studio thành công!`);
      if (modalEl) openModal();
    } catch (e) {
      toast('⚠️ File JSON lỗi: ' + (e && e.message || e), 4000);
    }
  }

  /* ======================== 8. CSS FREEZE CỨNG + TURBO RENDER + THANH TRẠNG THÁI + GIAO DIỆN ======================== */
  const CSS = `
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) ms-system-instructions:not([data-sph-short="1"]) textarea,
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) .system-instructions-card:not([data-sph-short="1"]) textarea,
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) [data-sph-sys-host="1"]:not([data-sph-short="1"]) textarea,
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) textarea[aria-label="System instructions"]:not([data-sph-short="1"]),
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) ms-system-instructions:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer,
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) .system-instructions-card:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer,
    html[data-sph-freeze="1"]:not([data-sph-sys-unlocked="1"]) [data-sph-sys-host="1"]:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer {
      display: none !important;
      height: 0 !important;
      contain: strict !important;
      content-visibility: hidden !important;
    }

    /* Khi người dùng bấm Mở sửa tạm: gỡ contain, tắt thẻ đo autosize & khóa chiều cao khung textarea chống giật nhảy */
    html[data-sph-sys-unlocked="1"] ms-system-instructions,
    html[data-sph-sys-unlocked="1"] .system-instructions-card,
    html[data-sph-sys-unlocked="1"] [data-sph-sys-host="1"],
    html[data-sph-sys-unlocked="1"] ms-right-side-panel,
    html[data-sph-sys-unlocked="1"] ms-run-settings {
      contain: none !important;
    }
    html[data-sph-sys-unlocked="1"] ms-system-instructions:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer,
    html[data-sph-sys-unlocked="1"] .system-instructions-card:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer,
    html[data-sph-sys-unlocked="1"] [data-sph-sys-host="1"]:not([data-sph-short="1"]) textarea.cdk-textarea-autosize-measurer {
      display: none !important;
      height: 0 !important;
    }
    html[data-sph-sys-unlocked="1"] ms-system-instructions:not([data-sph-short="1"]) textarea:not(.cdk-textarea-autosize-measurer),
    html[data-sph-sys-unlocked="1"] .system-instructions-card:not([data-sph-short="1"]) textarea:not(.cdk-textarea-autosize-measurer),
    html[data-sph-sys-unlocked="1"] [data-sph-sys-host="1"]:not([data-sph-short="1"]) textarea:not(.cdk-textarea-autosize-measurer) {
      height: clamp(180px, calc(100dvh - 280px), 680px) !important;
      max-height: calc(100dvh - 210px) !important;
      min-height: 180px !important;
      overflow-y: auto !important;
      overflow-anchor: none !important;
      resize: vertical !important;
      flex: 0 0 auto !important;
    }

    html[data-sph-turbo="1"] ms-chat-turn {
      content-visibility: auto !important;
      contain: layout style !important;
      contain-intrinsic-size: auto 220px !important;
    }
    html[data-sph-turbo="1"]:not([data-sph-sys-unlocked="1"]) ms-right-side-panel,
    html[data-sph-turbo="1"]:not([data-sph-sys-unlocked="1"]) ms-run-settings {
      contain: style !important;
      transition: none !important;
      animation: none !important;
    }

    .sph-freeze-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;
      flex: 0 0 auto !important; flex-shrink: 0 !important;
      padding: 8px 10px; margin: 4px 0 6px; border-radius: 10px;
      background: #1B192E; border: 1.3px dashed #E2C275; color: #F5E6C4;
      font: 700 11.5px/1.35 system-ui, -apple-system, sans-serif;
    }
    .sph-in-sys {
      display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 999px;
      background: rgba(74, 222, 128, 0.16); border: 1px solid rgba(74, 222, 128, 0.55);
      color: #86EFAC; font-size: 9.5px; font-weight: 800; margin-left: 5px; vertical-align: middle;
    }

    #sph-task-bar, #sph-dl-bar {
      position: fixed; left: 50%; top: calc(10px + env(safe-area-inset-top, 0px)); transform: translateX(-50%);
      z-index: 2147483644; width: min(440px, calc(100vw - 20px));
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 11px; border-radius: 12px;
      background: rgba(23, 22, 38, 0.96); color: #F5E6C4;
      border: 1.5px solid #E2C275; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      font-family: system-ui, -apple-system, sans-serif; box-sizing: border-box;
    }
    #sph-dl-bar { top: calc(64px + env(safe-area-inset-top, 0px)); border-color: #4ADE80; }
    .sph-tb-txt { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
    .sph-tb-txt b { font-size: 12px; color: #F5E6C4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sph-tb-txt small { font-size: 10.5px; color: #B4B0C8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    #sph-fab {
      position: fixed; z-index: 2147483630;
      width: 40px; height: 40px; border-radius: 12px;
      border: 1.6px solid rgba(226, 194, 117, 0.85);
      background: rgba(20, 19, 34, 0.9); color: #F5E6C4;
      box-shadow: 0 5px 16px rgba(0, 0, 0, 0.42);
      display: flex; align-items: center; justify-content: center;
      font-size: 17px; line-height: 1; padding: 0;
      cursor: grab; touch-action: none; user-select: none;
    }
    #sph-fab:active { transform: scale(0.94); }
    #sph-backdrop, #sph-backdrop * { box-sizing: border-box; }
    #sph-backdrop {
      position: fixed; inset: 0; z-index: 2147483635;
      background: rgba(8, 9, 18, 0.68);
      display: flex; align-items: center; justify-content: center; padding: 10px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .sph-card {
      width: min(492px, 96vw); max-height: 91dvh;
      display: flex; flex-direction: column; overflow: hidden;
      border-radius: 16px; border: 1.5px solid rgba(226, 194, 117, 0.65);
      background: #171626; color: #F2EFFA;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.68);
    }
    .sph-hd {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      padding: 10px 12px; border-bottom: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(139, 126, 200, 0.14); flex: none;
    }
    .sph-hd b { font-size: 13px; color: #F5E6C4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sph-tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; padding: 9px 12px 0; flex: none; }
    .sph-tab {
      padding: 7px 4px; border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.15);
      background: rgba(255, 255, 255, 0.05); color: #B4B0C8;
      font-size: 11px; font-weight: 700; cursor: pointer; text-align: center;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .sph-tab.on { background: rgba(139, 126, 200, 0.36); border-color: #E2C275; color: #FFFFFF; }
    .sph-bd {
      padding: 10px 12px 14px; overflow-y: auto; display: flex; flex-direction: column; gap: 9px; flex: 1; min-height: 0;
    }
    .sph-sec {
      padding: 10px 11px; border-radius: 12px;
      background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.1);
      display: flex; flex-direction: column; gap: 7px;
    }
    .sph-sec-t {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      font-size: 11px; font-weight: 800; color: #E2C275; text-transform: uppercase; letter-spacing: 0.3px;
    }
    .sph-hint { font-size: 11.5px; color: #B4B0C8; line-height: 1.45; margin: 0; }
    .sph-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .sph-inp {
      flex: 1 1 auto; min-width: 0; width: 100%;
      padding: 7px 10px; border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: #0E0E18; color: #F2EFFA; font-size: 12px; outline: none;
    }
    .sph-inp:focus { border-color: #E2C275; }
    .sph-btn {
      flex: 1 1 auto; min-width: 72px;
      display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      padding: 7px 10px; border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: rgba(255, 255, 255, 0.07); color: #F2EFFA;
      font-size: 12px; font-weight: 700; cursor: pointer; touch-action: manipulation;
    }
    .sph-btn:hover { border-color: #E2C275; background: rgba(226, 194, 117, 0.16); }
    .sph-btn.pri { background: #8B7EC8; border-color: #E2C275; color: #FFFFFF; }
    .sph-btn.pri:hover { background: #9B8ED8; }
    .sph-btn.pip-on { background: #16A34A !important; border-color: #86EFAC !important; color: #FFFFFF !important; }
    .sph-btn.del { background: rgba(239, 68, 68, 0.16); border-color: rgba(239, 68, 68, 0.5); color: #FCA5A5; }
    .sph-btn.sm { flex: 0 0 auto; min-width: 0; padding: 5px 8px; font-size: 11px; border-radius: 7px; }
    .sph-btn.xs { flex: 0 0 auto; min-width: 24px; padding: 3px 6px; font-size: 10.5px; border-radius: 6px; }
    .sph-btn:disabled { opacity: 0.42; cursor: not-allowed; }
    .sph-stat {
      padding: 7px 10px; border-radius: 8px;
      background: rgba(0, 0, 0, 0.28); border: 1px dashed rgba(226, 194, 117, 0.42);
      font-size: 11.5px; color: #E8E4F8; line-height: 1.42;
    }
    .sph-pill {
      display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px;
      background: rgba(139, 126, 200, 0.24); border: 1px solid rgba(226, 194, 117, 0.45);
      font-size: 11px; font-weight: 700; color: #F5E6C4;
    }
    .sph-ord {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 22px; height: 20px; padding: 0 5px; border-radius: 6px;
      background: #E2C275; color: #161426; font-size: 10.5px; font-weight: 900; flex: none;
    }
    .sph-qbox {
      display: flex; flex-direction: column; gap: 5px; max-height: 165px; overflow-y: auto;
      padding: 6px; border-radius: 9px; background: rgba(139, 126, 200, 0.1);
      border: 1px dashed rgba(226, 194, 117, 0.55);
    }
    .sph-qrow {
      display: flex; align-items: center; gap: 5px; padding: 4px 6px; border-radius: 7px;
      background: rgba(14, 14, 24, 0.72); border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .sph-qname { flex: 1; min-width: 0; font-size: 11.5px; font-weight: 700; color: #F5E6C4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sph-ta {
      width: 100%; min-height: 135px; padding: 8px 10px; border-radius: 9px;
      border: 1px solid rgba(255, 255, 255, 0.18); background: #0E0E18; color: #F2EFFA;
      font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; resize: vertical;
    }
    .sph-list {
      display: flex; flex-direction: column; gap: 5px; max-height: 30dvh; overflow-y: auto; padding-right: 2px;
    }
    .sph-item {
      display: flex; align-items: center; gap: 7px; padding: 7px 9px; border-radius: 9px;
      background: rgba(0, 0, 0, 0.24); border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .sph-item.is-chk { border-color: #E2C275; background: rgba(139, 126, 200, 0.18); }
    .sph-item-info { flex: 1; min-width: 0; cursor: pointer; }
    .sph-item-nm { font-size: 12px; font-weight: 700; color: #F5E6C4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sph-item-pr { font-size: 10.5px; color: #A6A2BC; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
    .sph-item-acts { display: flex; gap: 4px; flex: none; }
    .sph-rng { width: 100%; accent-color: #E2C275; cursor: pointer; }
    #sph-toast {
      position: fixed; left: 50%; bottom: 84px; transform: translate(-50%, 10px);
      z-index: 2147483647; padding: 8px 14px; border-radius: 999px;
      background: #171626; color: #F5E6C4; border: 1.4px solid #E2C275;
      font: 700 12px/1.3 system-ui, sans-serif; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
      opacity: 0; pointer-events: none; transition: opacity .18s ease, transform .18s ease;
      max-width: 90vw; text-align: center;
    }
    #sph-toast.is-show { opacity: 1; transform: translate(-50%, 0); }

    /* Nút mở Prompt Studio nằm gọn trong thanh menu trái của Google AI Studio */
    #sph-nav-item {
      display: flex !important; align-items: center !important; gap: 11px !important;
      width: calc(100% - 16px) !important; margin: 4px 8px !important; padding: 8px 12px !important;
      border-radius: 999px !important; border: 1px solid rgba(226, 194, 117, 0.34) !important;
      background: rgba(139, 126, 200, 0.14) !important; color: inherit !important;
      font: 600 13.5px/1.25 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif !important;
      cursor: pointer !important; text-align: left !important; box-sizing: border-box !important;
      transition: background .15s ease, border-color .15s ease !important;
      position: relative !important; overflow: hidden !important; flex: none !important;
    }
    #sph-nav-item:hover {
      background: rgba(139, 126, 200, 0.28) !important;
      border-color: rgba(226, 194, 117, 0.78) !important;
    }
    #sph-nav-item .sph-nav-ic {
      font-size: 16px !important; line-height: 1 !important; flex: none !important;
      width: 20px !important; text-align: center !important;
    }
    #sph-nav-item .sph-nav-lbl {
      flex: 1 1 auto !important; min-width: 0 !important;
      white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important;
    }
    #sph-nav-item #sph-nav-dot {
      display: none; align-items: center !important; justify-content: center !important;
      min-width: 18px !important; height: 18px !important; padding: 0 5px !important;
      border-radius: 999px !important; background: #E2C275 !important; color: #171626 !important;
      font-size: 10px !important; font-weight: 900 !important; flex: none !important;
    }
    #sph-nav-item.is-compact {
      width: 40px !important; height: 40px !important; margin: 4px auto !important; padding: 0 !important;
      justify-content: center !important; gap: 0 !important;
    }
    #sph-nav-item.is-compact .sph-nav-lbl { display: none !important; }
    #sph-nav-item.is-compact #sph-nav-dot {
      position: absolute !important; top: 2px !important; right: 2px !important;
      min-width: 14px !important; height: 14px !important; padding: 0 3px !important; font-size: 9px !important;
    }
    #sph-fab.has-news::after {
      content: ""; position: absolute; top: -3px; right: -3px;
      width: 10px; height: 10px; border-radius: 50%;
      background: #E2C275; border: 2px solid #171626;
    }

    #sph-upd-bar, #sph-ann-bar {
      position: fixed; left: 50%; top: calc(10px + env(safe-area-inset-top, 0px)); transform: translateX(-50%);
      z-index: 2147483643; width: min(440px, calc(100vw - 20px));
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 6px 10px 6px 12px; border-radius: 999px;
      background: rgba(23, 22, 38, 0.96); color: #F5E6C4;
      border: 1.4px solid #E2C275; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
      font: 700 11.5px/1.3 system-ui, -apple-system, sans-serif; box-sizing: border-box;
    }
    #sph-ann-bar { border-color: #8B7EC8; }
    .sph-top-txt { min-width: 0; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sph-sub-backdrop {
      position: fixed; inset: 0; z-index: 2147483645;
      background: rgba(8, 9, 18, 0.72);
      display: flex; align-items: center; justify-content: center; padding: 10px;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
    }
    .sph-ann-new { border-left: 3.5px solid #E2C275 !important; }

  `;

  function injectCSS() {
    if ($('#sph-css')) return;
    const s = document.createElement('style');
    s.id = 'sph-css';
    s.textContent = CSS;
    (document.head || document.documentElement).append(s);
  }
  injectCSS();

  /* ======================== 9. GIAO DIỆN 4 TAB CHÍNH ======================== */
  let modalEl = null;
  let cmdSearch = '';
  let secSearch = '';
  let busy = false;
  let cachedSections = [];
  let cachedSecSourceTitle = '';
  let cachedSecFullText = '';
  let cachedSecChatId = '';
  let cachedSecFromFile = false;
  let cachedThinkingOpts = [];
  let cachedThinkingModel = '';
  const checkedSecIdx = new Set();

  function closeModal() {
    if (modalEl) { modalEl.remove(); modalEl = null; }
  }

  function openModal(forceTab) {
    if (forceTab) { CFG.activeTab = forceTab; saveCfg(); }
    closeModal();
    getAudioCtx();

    const tabsBar = el('div', { class: 'sph-tabs' });
    const body = el('div', { class: 'sph-bd' });

    const renderTabs = () => {
      const qBadge = CMD_QUEUE.length ? `·${CMD_QUEUE.length}` : '';
      const items = [
        ['ctrl', '🎛️ Điều khiển'],
        ['io', '📤 Hút / .TXT'],
        ['opt', '✂️ Giảm Tok'],
        ['cmds', `⚡ Lệnh (${SHEET_CMDS.length + LOCAL_CMDS.length}${qBadge})`]
      ];
      tabsBar.replaceChildren(...items.map(([id, lbl]) => el('button', {
        class: 'sph-tab' + (CFG.activeTab === id ? ' on' : ''), type: 'button',
        onclick: () => { CFG.activeTab = id; saveCfg(); renderAll(); }
      }, lbl)));
    };

    /* ----- TAB 1: 🎛️ ĐIỀU KHIỂN NHANH + CHUÔNG BÁO + PiP GIỮ TAB ----- */
    const renderCtrlTab = () => {
      const st = inspectStudioControls();
      if (st.modelName && st.modelName !== cachedThinkingModel) {
        cachedThinkingOpts = [];
        cachedThinkingModel = st.modelName;
      }

      // 1. Giữ tab sống (Mèo PiP + Âm nền) & Chuông báo xong
      const volLbl = el('span', { class: 'sph-pill' }, `${Math.round((CFG.bellVol ?? 0.9) * 100)}%`);
      const volRng = el('input', {
        class: 'sph-rng', type: 'range', min: 10, max: 100, step: 5, value: Math.round((CFG.bellVol ?? 0.9) * 100),
        oninput: () => {
          CFG.bellVol = clamp((parseInt(volRng.value, 10) || 90) / 100, 0.1, 1);
          volLbl.textContent = `${Math.round(CFG.bellVol * 100)}%`;
          saveCfg();
        }
      });

      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' },
          el('span', {}, '🔔 Chuông báo & Giữ tab chạy nền (Mobile)'),
          el('button', {
            class: 'sph-btn xs', type: 'button',
            onclick: () => { playBell('done', true); toast('🔔 Đã phát thử chuông báo!'); }
          }, '▶ Thử chuông')
        ),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn sm' + (isPiPActive() ? ' pip-on' : ' pri'), style: 'flex:1;', type: 'button',
            'data-sph-pip-btn': 'full',
            onclick: togglePiP
          }, isPiPActive() ? '📺 Tắt cửa sổ Mèo PiP' : '📺 Bật Mèo PiP giữ tab'),
          el('button', {
            class: 'sph-btn sm' + (CFG.bgAudioKeep ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => {
              CFG.bgAudioKeep = !CFG.bgAudioKeep;
              saveCfg();
              if (!CFG.bgAudioKeep) stopBgKeepAlive();
              renderAll();
              toast(CFG.bgAudioKeep ? '🔇 Đã bật âm nền giữ tab khi chạy tác vụ!' : 'Đã tắt âm nền giữ tab');
            }
          }, CFG.bgAudioKeep ? '🔇 Âm nền giữ tab: BẬT' : '🔇 Âm nền giữ tab: TẮT')
        ),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn sm' + (CFG.bellOn ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => {
              CFG.bellOn = !CFG.bellOn;
              saveCfg();
              if (CFG.bellOn) playBell('step', true);
              renderAll();
            }
          }, CFG.bellOn ? '🔔 Chuông báo xong: BẬT' : '🔕 Chuông báo xong: TẮT'),
          el('button', {
            class: 'sph-btn sm' + (CFG.waitGoogleSave ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => { CFG.waitGoogleSave = !CFG.waitGoogleSave; saveCfg(); renderAll(); }
          }, CFG.waitGoogleSave ? '☁️ Đợi Google lưu xong' : '☁️ Báo ngay khi ghi')
        ),
        el('div', { class: 'sph-row' },
          ...Object.entries(BELL_STYLES).map(([k, lbl]) => el('button', {
            class: 'sph-btn xs' + (CFG.bellType === k ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => { CFG.bellType = k; CFG.bellOn = true; saveCfg(); playBell('done', true); renderAll(); }
          }, lbl))
        ),
        el('div', { class: 'sph-row', style: 'justify-content:space-between;' },
          el('span', { class: 'sph-hint' }, '🔊 Âm lượng chuông:'),
          volLbl
        ),
        volRng,
        el('p', { class: 'sph-hint' }, 'Mẹo trên điện thoại: Bấm “📺 Bật Mèo PiP giữ tab” trước, sau đó bấm Chọn Model / Hút .TXT / Nhập .TXT / Dán lệnh rồi thoát ra làm việc khác — xong sẽ reo chuông & chớp xanh trên màn hình Mèo!')
      ));

      // 2. Freeze cứng + Turbo Render >300k token
      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' }, '🚀 Chống đơ & Tăng tốc (>300k token)'),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn sm' + (CFG.freezeSys ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => {
              CFG.freezeSys = !CFG.freezeSys;
              sysTempUnlocked = false;
              saveCfg();
              applyPerfAttrs();
              scheduleBannerSync(20);
              renderAll();
              toast(CFG.freezeSys ? '🧊 Đã bật Freeze System siêu nhanh (>12k chữ)!' : '🔓 Đã tắt Freeze System');
            }
          }, CFG.freezeSys ? '🧊 Freeze System: BẬT' : '🔓 Freeze System: TẮT'),
          el('button', {
            class: 'sph-btn sm' + (CFG.turboRender ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => {
              CFG.turboRender = !CFG.turboRender;
              saveCfg();
              applyPerfAttrs();
              renderAll();
              toast(CFG.turboRender ? '⚡ Đã bật Turbo Render (>300k tok)!' : 'Đã tắt Turbo Render');
            }
          }, CFG.turboRender ? '⚡ Turbo >300k: BẬT' : '⚡ Turbo >300k: TẮT')
        )
      ));

      if (st.panelMounted || st.modelName) saveCtrlSnapshot(st);
      const savedSnap = getSavedCtrlSnapshot();
      const effModelName = st.modelName || (savedSnap && savedSnap.modelName) || '';
      const effMk = modelCacheKey(effModelName);
      if (effModelName && effModelName !== cachedThinkingModel) {
        cachedThinkingModel = effModelName;
        cachedThinkingOpts = (effMk && CTRL_CACHE.byModel[effMk] && CTRL_CACHE.byModel[effMk].thinkingOpts)
          || (savedSnap && savedSnap.thinkingOpts)
          || [];
      } else if (!cachedThinkingOpts.length && savedSnap && savedSnap.thinkingOpts && savedSnap.thinkingOpts.length) {
        cachedThinkingOpts = savedSnap.thinkingOpts.slice();
      }

      // 3. Model hiện tại + Đổi nhanh (tự lưu & tự mở có chống treo)
      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' },
          el('span', {}, '🤖 Model đang dùng'),
          el('div', { style: 'display:flex;gap:5px;align-items:center;' },
            effModelName ? el('span', { class: 'sph-pill', style: 'font-size:9.5px;padding:2px 6px;' }, st.panelMounted ? '● Trực tiếp' : '💾 Đã nhớ') : null,
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => {
                const tid = beginTask('Đang đồng bộ Run Settings', 'Chờ mở thanh bên & đọc Thinking...');
                try {
                  await ensureRunPanelMounted(20000, tid);
                  if (TASK.abort) return;
                  const st2 = inspectStudioControls();
                  cachedThinkingModel = st2.modelName;
                  let opts = [];
                  if (st2.thinking.levelSelect) {
                    updateTask(tid, 'Đang đọc danh sách mức Thinking...');
                    opts = await readDropdownOptions(st2.thinking.levelSelect);
                    if (opts.length) cachedThinkingOpts = opts;
                  }
                  saveCtrlSnapshot(st2, opts.length ? opts : null);
                  finishTask(tid, `Đã đồng bộ: ${st2.modelName || 'Run Settings'}`, true);
                  if (modalEl) renderAll();
                  toast('✓ Đã đồng bộ & lưu Model + Thinking!');
                } catch (err) {
                  failTask(tid, 'Lỗi khi đồng bộ');
                  toast('⚠️ Lỗi đồng bộ: ' + (err && err.message || err));
                }
              }
            }, '🔄 Đồng bộ')
          )
        ),
        el('div', { class: 'sph-stat' },
          el('b', {}, effModelName || (st.panelMounted ? 'Chưa nhận diện tên Model' : 'Chưa có dữ liệu lưu — bấm “🔄 Đồng bộ” 1 lần để tự nhớ cho phòng chat này'))
        ),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn pri', type: 'button',
            onclick: async () => {
              const prevModel = effModelName;
              closeModal();
              const tid = beginTask('Đang mở bảng Chọn Model', 'Đang mở thanh Run Settings...');
              try {
                await yieldUI();
                const s2 = await ensureRunPanelMounted(20000, tid);
                if (TASK.abort) return;
                if (!s2.modelBtn) {
                  failTask(tid, 'Không tìm thấy nút Model');
                  toast('Không thấy nút chọn Model — thử bấm “⚙️ Mở/Đóng thanh bên”!');
                  return;
                }
                updateTask(tid, 'Đã mở thanh bên — đang bung danh sách Model...');
                fireFullClick(s2.modelBtn);
                // Đợi danh sách Model bung lên (tối đa 5 giây để không bao giờ bị treo nếu GGAI đổi class)
                const tStart = Date.now();
                while (Date.now() - tStart < 5000) {
                  if (TASK.abort) return;
                  if (isModelPickerOverlayOpen()) break;
                  await sleep(140);
                }
                watchModelChangeAfterPicker(prevModel);
                finishTask(tid, 'Đã mở sẵn bảng Chọn Model!', true);
                toast('🔔 Đã mở bảng Chọn Model!');
              } catch (err) {
                failTask(tid, 'Lỗi khi mở bảng Model');
                toast('⚠️ Lỗi mở bảng Model: ' + (err && err.message || err));
              }
            }
          }, '🔀 Chọn / Đổi Model'),
          el('button', {
            class: 'sph-btn', type: 'button',
            onclick: async () => {
              const wasOpen = isRunPanelOpen();
              const btn = findRunSettingsBtn();
              if (!btn) { toast('Không tìm thấy nút thanh bên Run Settings!'); return; }
              closeModal();
              if (wasOpen) {
                await yieldUI();
                fireFullClick(btn);
                toast('Đã đóng thanh Run Settings');
                return;
              }
              const tid = beginTask('Đang mở thanh Run Settings', 'Có thể chuyển app — mở xong sẽ báo chuông!');
              try {
                await yieldUI();
                const s2 = await ensureRunPanelMounted(20000, tid);
                if (TASK.abort) return;
                syncFreezeBanner();
                if (s2 && s2.panelMounted) {
                  saveCtrlSnapshot(s2);
                  finishTask(tid, 'Đã mở thanh Run Settings!', true);
                  toast('🔔 Đã mở thanh Run Settings!');
                } else {
                  failTask(tid, 'Thanh bên chưa phản hồi');
                  toast('⚠️ Thanh Run Settings chưa mở kịp — thử bấm lại nhé!');
                }
              } catch (err) {
                failTask(tid, 'Lỗi khi mở thanh bên');
                toast('⚠️ Lỗi mở thanh bên: ' + (err && err.message || err));
              }
            }
          }, '⚙️ Mở/Đóng thanh bên')
        )
      ));

      // 4. Thinking (hiện sẵn nút từ bản đã nhớ ngay cả khi thanh Run Settings đang đóng!)
      const activeLiveBtn = (st.thinking.levelButtons || []).find(b => b.active);
      const effThLevel = (st.panelMounted ? (st.thinking.levelText || (activeLiveBtn && activeLiveBtn.label)) : '')
        || (savedSnap && savedSnap.thinkingLevel)
        || '';
      const effThSupported = st.panelMounted
        ? st.thinking.supported
        : !!(savedSnap ? (savedSnap.thinkingSupported !== false) : true);

      const thSec = el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' },
          el('span', {}, '🧠 Chỉnh Thinking nhanh'),
          effThLevel ? el('span', { class: 'sph-pill' }, effThLevel) : null
        )
      );

      const applyThinkingLevelSmart = async lbl => {
        const tid = beginTask(`Đổi Thinking → ${lbl}`, 'Đang mở Run Settings & đổi Thinking...');
        try {
          const liveSt = await ensureRunPanelMounted(20000, tid);
          if (TASK.abort) return;
          if (liveSt.thinking.levelButtons && liveSt.thinking.levelButtons.length) {
            const hitBtn = liveSt.thinking.levelButtons.find(b => normOptionKey(b.label) === normOptionKey(lbl));
            if (hitBtn) {
              fireFullClick(hitBtn.el);
              await sleep(160);
              const afterSt = inspectStudioControls();
              saveCtrlSnapshot(afterSt);
              finishTask(tid, `Thinking → ${hitBtn.label}`, true);
              toast(`🧠 Đã đổi Thinking → ${hitBtn.label}`);
              if (modalEl) renderAll();
              return;
            }
          }
          const sel = liveSt.thinking.levelSelect;
          if (!sel) {
            failTask(tid, 'Không thấy menu Thinking');
            toast('Model hiện tại không có menu chọn mức Thinking!');
            return;
          }
          const res = await pickDropdownOption(sel, lbl);
          if (TASK.abort) return;
          if (res.available && res.available.length) {
            cachedThinkingOpts = res.available;
            cachedThinkingModel = liveSt.modelName;
          }
          const afterSt = inspectStudioControls();
          saveCtrlSnapshot(afterSt, (res.available && res.available.length) ? res.available : null);
          if (res.ok) {
            if (!afterSt.thinking.levelText && (res.pickedLabel || lbl)) {
              const cidNow = getChatId();
              if (CTRL_CACHE.byChat[cidNow]) {
                CTRL_CACHE.byChat[cidNow].thinkingLevel = res.pickedLabel || lbl;
                CTRL_CACHE.last = CTRL_CACHE.byChat[cidNow];
                pruneAndSaveCtrlCache();
              }
            }
            finishTask(tid, `Thinking → ${res.pickedLabel || lbl}`, true);
            toast(`🧠 Đã đổi Thinking → ${res.pickedLabel || lbl}`);
            if (modalEl) renderAll();
          } else if (res.available && res.available.length) {
            failTask(tid, `Model có: ${res.available.join(', ')}`, false);
            if (modalEl) renderAll();
            toast(`Model này chỉ có: ${res.available.join(' · ')} (đã cập nhật nút!)`, 3600);
          } else {
            failTask(tid, 'Menu Thinking mở quá chậm');
            toast('Menu Thinking mở quá chậm — bấm thử lại 1 lần nữa nhé!');
          }
        } catch (err) {
          failTask(tid, 'Lỗi đổi Thinking');
          toast('⚠️ Lỗi đổi Thinking: ' + (err && err.message || err));
        }
      };

      if (!effThSupported) {
        thSec.append(el('p', { class: 'sph-hint' }, 'Model hiện tại không hiển thị mục chỉnh Thinking.'));
      } else {
        if (st.panelMounted && st.thinking.levelButtons.length) {
          thSec.append(el('div', { class: 'sph-row' },
            ...st.thinking.levelButtons.map(b => el('button', {
              class: 'sph-btn sm' + (b.active ? ' pri' : ''), style: 'flex:1;', type: 'button',
              onclick: async () => {
                fireFullClick(b.el);
                await sleep(150);
                saveCtrlSnapshot(inspectStudioControls());
                playBell('step');
                renderAll();
                toast(`🧠 Đã chuyển Thinking → ${b.label}`);
              }
            }, b.label))
          ));
        } else if ((st.panelMounted && st.thinking.levelSelect) || (!st.panelMounted && (!savedSnap || savedSnap.thinkingHasLevel !== false))) {
          const opts = cachedThinkingOpts.length ? cachedThinkingOpts : getDefaultThinkingLevels(effModelName);
          const curKey = normOptionKey(effThLevel);
          thSec.append(el('div', { class: 'sph-row' },
            ...opts.map(lbl => {
              const isAct = curKey && (curKey === normOptionKey(lbl) || curKey.startsWith(normOptionKey(lbl) + ' '));
              return el('button', {
                class: 'sph-btn sm' + (isAct ? ' pri' : ''), style: 'flex:1;', type: 'button',
                onclick: () => applyThinkingLevelSmart(lbl)
              }, lbl);
            })
          ));
          if (!st.panelMounted) {
            thSec.append(el('p', { class: 'sph-hint' }, 'Bấm thẳng mức muốn dùng — Studio sẽ tự mở thanh bên (đã đóng băng chống đơ) và đổi giúp bạn!'));
          }
        }
        if (st.panelMounted && st.thinking.switchEl) {
          thSec.append(el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn' + (st.thinking.switchOn ? ' pri' : ''), type: 'button',
              onclick: async () => {
                fireFullClick(st.thinking.switchEl);
                await sleep(160);
                saveCtrlSnapshot(inspectStudioControls());
                playBell('step');
                renderAll();
              }
            }, st.thinking.switchOn ? '🧠 Thinking: Đang BẬT (bấm để tắt)' : '🧠 Thinking: Đang TẮT (bấm để bật)')
          ));
        } else if (!st.panelMounted && savedSnap && savedSnap.thinkingSwitchSupported) {
          thSec.append(el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn' + (savedSnap.thinkingSwitchOn ? ' pri' : ''), type: 'button',
              onclick: async () => {
                const tid = beginTask('Đang bật/tắt Thinking', 'Mở thanh bên & gạt công tắc Thinking...');
                try {
                  const s2 = await ensureRunPanelMounted(20000, tid);
                  if (TASK.abort) return;
                  if (!s2.thinking.switchEl) { failTask(tid, 'Không thấy công tắc Thinking'); return; }
                  fireFullClick(s2.thinking.switchEl);
                  await sleep(160);
                  saveCtrlSnapshot(inspectStudioControls());
                  finishTask(tid, 'Đã đổi trạng thái Thinking!', true);
                  if (modalEl) renderAll();
                } catch (err) {
                  failTask(tid, 'Lỗi đổi Thinking');
                }
              }
            }, savedSnap.thinkingSwitchOn ? '🧠 Thinking (đã nhớ): Đang BẬT' : '🧠 Thinking (đã nhớ): Đang TẮT')
          ));
        }
        if (st.panelMounted && st.thinking.budgetInp) {
          const bLbl = el('span', { class: 'sph-pill' }, `${st.thinking.budgetVal.toLocaleString('vi-VN')} tok`);
          const bRng = el('input', {
            class: 'sph-rng', type: 'range', min: 0, max: st.thinking.budgetMax, step: 512, value: st.thinking.budgetVal,
            oninput: () => {
              const v = parseInt(bRng.value, 10) || 0;
              bLbl.textContent = `${v.toLocaleString('vi-VN')} tok`;
              setNativeInputVal(st.thinking.budgetInp, v);
              captureCtrlIfVisible();
            }
          });
          thSec.append(
            el('div', { class: 'sph-row', style: 'justify-content:space-between;' }, el('span', { class: 'sph-hint' }, 'Thinking Budget:'), bLbl),
            bRng,
            el('div', { class: 'sph-row' },
              ...[0, 2048, 8192, 16384].filter(x => x <= st.thinking.budgetMax).map(v => el('button', {
                class: 'sph-btn sm', style: 'flex:1;', type: 'button',
                onclick: () => { bRng.value = v; bLbl.textContent = `${v.toLocaleString('vi-VN')} tok`; setNativeInputVal(st.thinking.budgetInp, v); captureCtrlIfVisible(); }
              }, v === 0 ? '0' : `${v / 1024}k`))
            )
          );
        }
      }
      body.append(thSec);

      // 5. Temperature (hiện lại giá trị đã nhớ kể cả khi đóng thanh bên)
      const effTempSupported = st.panelMounted ? st.temp.supported : !!(savedSnap && savedSnap.tempSupported);
      const effTempVal = st.panelMounted ? st.temp.value : ((savedSnap && typeof savedSnap.tempVal === 'number') ? savedSnap.tempVal : 1.0);
      const effTempMin = st.panelMounted ? st.temp.min : ((savedSnap && typeof savedSnap.tempMin === 'number') ? savedSnap.tempMin : 0);
      const effTempMax = st.panelMounted ? st.temp.max : ((savedSnap && typeof savedSnap.tempMax === 'number') ? savedSnap.tempMax : 2);
      const effTempStep = st.panelMounted ? st.temp.step : ((savedSnap && typeof savedSnap.tempStep === 'number') ? savedSnap.tempStep : 0.05);

      const tempSec = el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' },
          el('span', {}, '🌡️ Temperature'),
          effTempSupported ? el('span', { class: 'sph-pill' }, effTempVal.toFixed(2)) : null
        )
      );
      if (!st.panelMounted && !effTempSupported) {
        tempSec.append(el('p', { class: 'sph-hint' }, savedSnap ? 'Model đã lưu không có mục Temperature — tự ẩn.' : 'Tự hiện thanh chỉnh Temperature nếu Model có hỗ trợ (VD: Gemini 3.1 Pro).'));
      } else if (st.panelMounted && !st.temp.supported) {
        tempSec.append(el('p', { class: 'sph-hint' }, 'Model hiện tại (VD: dòng 4 trở lên) không có mục Temperature — đã tự ẩn.'));
      } else if (st.panelMounted) {
        const valPill = tempSec.querySelector('.sph-pill');
        const applyTemp = v => {
          const cl = clamp(Math.round(v * 100) / 100, effTempMin, effTempMax);
          if (valPill) valPill.textContent = cl.toFixed(2);
          tRng.value = cl;
          if (st.temp.rngEl) setNativeInputVal(st.temp.rngEl, cl);
          if (st.temp.numEl) setNativeInputVal(st.temp.numEl, cl);
          captureCtrlIfVisible();
        };
        const tRng = el('input', {
          class: 'sph-rng', type: 'range', min: effTempMin, max: effTempMax, step: effTempStep, value: effTempVal,
          oninput: () => applyTemp(parseFloat(tRng.value) || 0)
        });
        tempSec.append(
          tRng,
          el('div', { class: 'sph-row' },
            ...[0.3, 0.7, 1.0, 1.2, 1.5].filter(v => v >= effTempMin && v <= effTempMax).map(v => el('button', {
              class: 'sph-btn sm' + (Math.abs(effTempVal - v) < 0.03 ? ' pri' : ''), style: 'flex:1;', type: 'button',
              onclick: () => { applyTemp(v); toast(`🌡️ Temperature → ${v.toFixed(1)}`); }
            }, v.toFixed(1)))
          )
        );
      } else {
        tempSec.append(
          el('div', { class: 'sph-row' },
            ...[0.3, 0.7, 1.0, 1.2, 1.5].filter(v => v >= effTempMin && v <= effTempMax).map(v => el('button', {
              class: 'sph-btn sm' + (Math.abs(effTempVal - v) < 0.03 ? ' pri' : ''), style: 'flex:1;', type: 'button',
              onclick: async () => {
                const tid = beginTask(`Đổi Temperature → ${v.toFixed(1)}`, 'Đang mở Run Settings...');
                try {
                  const s2 = await ensureRunPanelMounted(20000, tid);
                  if (TASK.abort) return;
                  if (!s2.temp.supported) { failTask(tid, 'Model không hỗ trợ Temperature'); return; }
                  if (s2.temp.rngEl) setNativeInputVal(s2.temp.rngEl, v);
                  if (s2.temp.numEl) setNativeInputVal(s2.temp.numEl, v);
                  saveCtrlSnapshot(inspectStudioControls());
                  finishTask(tid, `Temperature → ${v.toFixed(1)}`, true);
                  toast(`🌡️ Temperature → ${v.toFixed(1)}`);
                  if (modalEl) renderAll();
                } catch (err) {
                  failTask(tid, 'Lỗi đổi Temperature');
                }
              }
            }, v.toFixed(1)))
          )
        );
      }
      body.append(tempSec);

      // 6. Vị trí nút mở + Tin từ tác giả & Cập nhật GitHub
      const unreadN = getUnreadAnns().length;
      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' },
          el('span', {}, '📍 Vị trí nút mở & Cập nhật GitHub'),
          el('span', { class: 'sph-pill' }, `v${APP_VER}`)
        ),
        el('div', { class: 'sph-row' },
          ...[
            ['sidebar', '📌 Menu trái GGAI'],
            ['fab', '🔘 Nút nổi'],
            ['both', '📌+🔘 Cả hai']
          ].map(([mId, mLbl]) => el('button', {
            class: 'sph-btn xs' + ((CFG.launchMode || 'sidebar') === mId ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => {
              CFG.launchMode = mId;
              saveCfg();
              syncLaunchButtons();
              renderAll();
              toast(mId === 'sidebar' ? '📌 Đã chuyển nút mở vào thanh menu trái GGAI!' : (mId === 'fab' ? '🔘 Đã bật nút nổi ngoài màn hình!' : 'Đã hiện cả hai vị trí!'));
            }
          }, mLbl))
        ),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn sm' + (unreadN ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => { closeModal(); openAnnModal(); }
          }, unreadN ? `💌 Tin tác giả (${unreadN})` : '💌 Tin tác giả'),
          el('button', {
            class: 'sph-btn sm' + (CFG.annOn ? ' pri' : ''), type: 'button',
            onclick: () => { CFG.annOn = !CFG.annOn; saveCfg(); if (!CFG.annOn) hideAnnBar(); else showAnnBar(); renderAll(); }
          }, CFG.annOn ? '🔔 Báo tin: BẬT' : '🔕 Báo tin: TẮT'),
          el('button', {
            class: 'sph-btn sm pri', type: 'button',
            onclick: () => { closeModal(); checkStudioUpdate(false); }
          }, '🔄 Bản mới')
        ),
        el('p', { class: 'sph-hint' }, `Tự động cập nhật & nhận bản vá CSS từ kho GitHub CielHaka/promt_studio (${AUTHOR}).`)
      ));

      const bkMergeInp = el('input', {
        type: 'file', accept: 'application/json,.json', style: 'display:none;',
        onchange: () => { if (bkMergeInp.files && bkMergeInp.files[0]) importStudioBackupJson(bkMergeInp.files[0], 'merge'); bkMergeInp.value = ''; }
      });
      const bkRepInp = el('input', {
        type: 'file', accept: 'application/json,.json', style: 'display:none;',
        onchange: () => { if (bkRepInp.files && bkRepInp.files[0]) importStudioBackupJson(bkRepInp.files[0], 'replace'); bkRepInp.value = ''; }
      });
      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' }, '💾 Sao lưu & Khôi phục cấu hình Prompt Studio (JSON)'),
        el('p', { class: 'sph-hint' }, `Lưu/chuyển toàn bộ ${LOCAL_CMDS.length} lệnh tự lưu, ${CMD_PRESETS.length} bộ lệnh mẫu, hàng đợi và cài đặt sang máy khác.`),
        bkMergeInp, bkRepInp,
        el('div', { class: 'sph-row' },
          el('button', { class: 'sph-btn pri sm', style: 'flex:1;', type: 'button', onclick: exportStudioBackupJson }, '⬇️ Xuất JSON'),
          el('button', { class: 'sph-btn sm', style: 'flex:1;', type: 'button', onclick: () => bkMergeInp.click() }, '📥 Nhập & Gộp'),
          el('button', { class: 'sph-btn sm', style: 'flex:1;', type: 'button', onclick: () => bkRepInp.click() }, '🔄 Thay thế')
        )
      ));
    };

    /* ----- TAB 2: 📤 HÚT · XUẤT / NHẬP .TXT ----- */
    const renderIoTab = () => {
      const meta = MEM_PKG || PKG_META;
      const hasSaved = !!(meta && meta.len > 0);
      const cid = getChatId();
      const netHit = !DIRTY_CHATS.has(cid) ? NET_SYS_BY_CHAT.get(cid) : null;

      const suckCurrent = async (andExportTxt, btnEl) => {
        if (busy) return;
        busy = true;
        const oldLbl = btnEl ? btnEl.textContent : '';
        if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳ Đang hút...'; }
        const tid = beginTask(andExportTxt ? 'Đang hút & xuất .TXT' : 'Đang hút & copy', 'Có thể sang app khác — hút xong sẽ kêu chuông!');
        await yieldUI();
        try {
          const got = await getCurrentSystemPromptFast(true, tid);
          if (!got || !got.text || !/\S/.test(got.text)) {
            failTask(tid, TASK.abort ? 'Đã hủy' : 'Không thấy nội dung System');
            toast(TASK.abort ? '⏹ Đã hủy hút prompt!' : 'Không tìm thấy nội dung trong System Instructions!');
            return;
          }
          const val = got.text;
          const title = getChatTitle();
          const len = val.length;
          const lines = countLinesFast(val);

          updateTask(tid, 'Đang lưu bộ nhớ & tạo file...');
          await BigStore.savePkg({ text: val, title, len, lines, ts: Date.now() });

          if (andExportTxt) {
            downloadTxtFile(val, title);
            finishTask(tid, document.hidden ? 'Hút xong! Quay lại bấm Tải .TXT' : `Đã xuất .TXT (${estTokens(len).toLocaleString('vi-VN')} tok)`, true);
          } else {
            await copyText(val, `✓ Đã hút & copy (${len.toLocaleString('vi-VN')} ký tự)!`);
            finishTask(tid, `Đã hút & copy (${estTokens(len).toLocaleString('vi-VN')} tok)`, true);
          }
          if (modalEl) renderAll();
        } catch (e) {
          failTask(tid, 'Lỗi khi hút prompt');
          toast('Lỗi khi hút: ' + (e.message || e));
        } finally {
          busy = false;
          if (btnEl && btnEl.isConnected) { btnEl.disabled = false; btnEl.textContent = oldLbl; }
        }
      };

      const fileInp = el('input', {
        type: 'file', accept: '.txt,.md,text/plain,text/markdown', style: 'display:none;',
        onchange: async () => {
          const f = fileInp.files && fileInp.files[0];
          fileInp.value = '';
          if (!f) return;
          if (busy) { toast('⏳ Đang có tác vụ khác chạy — đợi xong nhé!'); return; }
          toast('⏳ Đang đọc file .TXT...', 4000);
          await yieldUI();
          busy = true;
          const expectedCid = getChatId();
          try {
            const raw = await readFileAsText(f);
            const clean = raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw;
            if (!clean || !/\S/.test(clean)) { toast('File .txt đang trống!'); return; }
            const len = clean.length;
            const lines = countLinesFast(clean);
            if (!confirm(`Nhập file “${f.name}” (${formatMetaStats(len, lines)}) và THAY TOÀN BỘ System Prompt của phòng chat này?\n(Bản hiện tại sẽ tự sao lưu thành Snapshot để khôi phục 1 chạm.)`)) return;

            const tid = beginTask(`Đang nhập ${f.name}`, 'Tự sao lưu bản cũ & mở khung System...');
            await yieldUI();
            const live = await readLiveSysForEdit(tid, expectedCid);
            if (!live) {
              failTask(tid, 'Không mở được ô System');
              toast('Không mở được ô System Instructions!');
              return;
            }
            if (live.text && live.text.length > 100) {
              await BigStore.saveOrigBackup({
                text: live.text, title: getChatTitle(), cid: expectedCid,
                len: live.text.length, lines: countLinesFast(live.text), ts: Date.now()
              }, `Trước khi nhập ${f.name}`);
            }
            const ok = await writeSystemPromptFast(clean, live.ta, tid, expectedCid);
            if (!ok) {
              failTask(tid, 'Ghi vào ô System thất bại');
              return;
            }
            await BigStore.savePkg({ text: clean, title: f.name.replace(/\.(txt|md)$/i, ''), len, lines, ts: Date.now() });
            await waitForGoogleSaveIdle(tid);
            finishTask(tid, `Đã nhập xong ${f.name}!`, true);
            toast(`🔔 Đã nhập xong “${f.name}” vào System Prompt!`);
            if (modalEl) renderAll();
          } catch (e) {
            toast('Lỗi đọc file: ' + (e.message || e));
          } finally {
            busy = false;
          }
        }
      });

      const btnExport = el('button', { class: 'sph-btn pri', type: 'button', onclick: () => suckCurrent(true, btnExport) }, '📥 Hút & Xuất .TXT');
      const btnCopy = el('button', { class: 'sph-btn', type: 'button', onclick: () => suckCurrent(false, btnCopy) }, '📤 Hút & Copy');

      body.append(
        el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' },
            el('span', {}, '1. ⚡ Hút & Xuất System Prompt siêu nhanh'),
            netHit ? el('span', { class: 'sph-pill' }, `⚡ Đã bắt sẵn ≈${estTokens(netHit.len).toLocaleString('vi-VN')} tok`) : null
          ),
          el('p', { class: 'sph-hint' }, netHit
            ? 'Đã bắt sẵn bản System Prompt trên luồng Worker — bấm xuất là tải file .txt ngay lập tức!'
            : 'Tự giữ tab chạy nền & kêu chuông khi hút xong (kể cả khi bạn chuyển sang app khác trên điện thoại).'),
          el('div', { class: 'sph-row' }, btnExport, btnCopy)
        ),
        el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, '2. 📥 Nhập lại & Thay System Prompt'),
          fileInp,
          el('div', { class: 'sph-row' },
            el('button', { class: 'sph-btn pri', type: 'button', onclick: () => fileInp.click() }, '📂 Chọn file .TXT nhập vào'),
            el('button', {
              class: 'sph-btn', type: 'button', disabled: !hasSaved,
              onclick: async () => {
                if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                const pkg = await BigStore.loadPkg();
                if (!pkg || !pkg.text) { toast('Chưa có bản hút trong bộ nhớ!'); return; }
                if (!confirm(`Thay toàn bộ System Prompt bằng bản đã hút “${pkg.title || 'System Prompt'}” (${formatMetaStats(pkg.len, pkg.lines)})?\n(Bản hiện tại sẽ tự sao lưu thành Snapshot.)`)) return;
                busy = true;
                const expectedCid = getChatId();
                const tid = beginTask('Đang nạp từ bản hút', 'Tự sao lưu bản cũ & mở khung System...');
                try {
                  await yieldUI();
                  const live = await readLiveSysForEdit(tid, expectedCid);
                  if (!live) { failTask(tid, 'Không mở được ô System'); toast('Không mở được ô System Instructions!'); return; }
                  if (live.text && live.text.length > 100) {
                    await BigStore.saveOrigBackup({
                      text: live.text, title: getChatTitle(), cid: expectedCid,
                      len: live.text.length, lines: countLinesFast(live.text), ts: Date.now()
                    }, 'Trước khi thay từ bản hút');
                  }
                  const ok = await writeSystemPromptFast(pkg.text, live.ta, tid, expectedCid);
                  if (ok) {
                    await waitForGoogleSaveIdle(tid);
                    finishTask(tid, 'Đã thay System Prompt xong!', true);
                    toast('🔔 Đã thay System Prompt thành công!');
                    if (modalEl) renderAll();
                  } else {
                    failTask(tid, 'Không ghi được vào ô System');
                  }
                } finally { busy = false; }
              }
            }, hasSaved ? '⚡ Thay từ bản hút' : '⚡ Chưa có bản hút')
          ),
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn del', type: 'button',
              onclick: async () => {
                if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                if (!confirm('Xoá trắng toàn bộ nội dung trong ô System Instructions?\n(Bản hiện tại sẽ tự sao lưu thành Snapshot ở Tab ✂️ Giảm Tok để khôi phục 1 chạm.)')) return;
                busy = true;
                const expectedCid = getChatId();
                const tid = beginTask('Đang xoá trắng System', 'Tự sao lưu trước khi xoá...');
                try {
                  const live = await readLiveSysForEdit(tid, expectedCid);
                  if (!live) { failTask(tid, 'Không mở được ô System'); toast('Không tìm thấy ô System Instructions!'); return; }
                  if (live.text && live.text.length > 100) {
                    await BigStore.saveOrigBackup({
                      text: live.text, title: getChatTitle(), cid: expectedCid,
                      len: live.text.length, lines: countLinesFast(live.text), ts: Date.now()
                    }, 'Trước khi xoá trắng');
                  }
                  const ok = await writeSystemPromptFast('', live.ta, tid, expectedCid);
                  if (ok) {
                    await waitForGoogleSaveIdle(tid);
                    finishTask(tid, 'Đã xoá trắng (có Snapshot dự phòng)', true);
                    toast('🧹 Đã xoá trắng System Prompt (đã tự sao lưu Snapshot)!');
                    if (modalEl) renderAll();
                  } else {
                    failTask(tid, 'Không ghi được vào ô System');
                  }
                } finally { busy = false; }
              }
            }, '🧹 Xoá trắng System (tự sao lưu trước)')
          )
        ),
        (() => {
          const lsSt = getAiStudioSysLsStats();
          return el('div', { class: 'sph-sec' },
            el('div', { class: 'sph-sec-t' },
              el('span', {}, '3. 🧹 Dọn mẫu Untitled trên localStorage'),
              el('span', { class: 'sph-pill' }, fmtBytes(lsSt.bytes))
            ),
            el('p', { class: 'sph-hint' }, lsSt.exists
              ? `AI Studio đang lưu cục bộ ${lsSt.count} mẫu (${lsSt.untitledCount} Untitled · ${lsSt.dupCount} trùng). Xóa bớt để tránh đầy trần bộ nhớ trình duyệt.`
              : 'Kho mẫu cục bộ của AI Studio đang sạch (0 KB).'),
            el('div', { class: 'sph-row' },
              el('button', {
                class: 'sph-btn sm' + (lsSt.bytes > 500 * 1024 ? ' pri' : ''), style: 'flex:1;', type: 'button',
                onclick: () => openSysLsCleanerModal(() => { if (modalEl) renderAll(); })
              }, lsSt.exists ? `🧹 Mở trình dọn (${lsSt.count} mẫu · ${fmtBytes(lsSt.bytes)})` : '🧹 Kiểm tra mẫu cục bộ')
            )
          );
        })()
      );

      if (hasSaved) {
        const previewHost = el('div', {});
        body.append(el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, '💾 Bản đang giữ trong bộ nhớ (IndexedDB)'),
          el('div', { class: 'sph-stat' }, el('b', {}, meta.title || 'System Prompt'), el('br', {}), formatMetaStats(meta.len, meta.lines)),
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => {
                const pkg = await BigStore.loadPkg();
                if (pkg && pkg.text) downloadTxtFile(pkg.text, pkg.title, '_SysPrompt', true);
              }
            }, '📥 Tải .TXT'),
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => {
                const pkg = await BigStore.loadPkg();
                if (pkg && pkg.text) copyText(pkg.text, '✓ Đã copy bản đã lưu!');
              }
            }, '📋 Copy'),
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => {
                if (previewHost.childElementCount) { previewHost.replaceChildren(); return; }
                const pkg = await BigStore.loadPkg();
                if (!pkg || !pkg.text) return;
                if (pkg.len > 60000) {
                  const prevTa = el('textarea', { class: 'sph-ta', 'data-sph': '1', readonly: true });
                  prevTa.value = `${pkg.text.slice(0, 1500)}\n\n... [ĐÃ ẨN ${(pkg.len - 3000).toLocaleString('vi-VN')} KÝ TỰ Ở GIỮA ĐỂ CHỐNG ĐƠ — BẤM "📥 TẢI .TXT" ĐỂ SỬA] ...\n\n${pkg.text.slice(-1500)}`;
                  previewHost.append(prevTa);
                } else {
                  const ta = el('textarea', { class: 'sph-ta', 'data-sph': '1' });
                  ta.value = pkg.text;
                  previewHost.append(
                    ta,
                    el('div', { class: 'sph-row', style: 'margin-top:6px;' },
                      el('button', {
                        class: 'sph-btn pri sm', type: 'button',
                        onclick: async () => {
                          const v = ta.value;
                          await BigStore.savePkg({ text: v, title: pkg.title, len: v.length, lines: countLinesFast(v), ts: Date.now() });
                          toast('✓ Đã lưu thay đổi!');
                          renderAll();
                        }
                      }, '💾 Lưu lại'),
                      el('button', { class: 'sph-btn sm', type: 'button', onclick: () => downloadTxtFile(ta.value, pkg.title, '_SysPrompt', true) }, '📥 Xuất .TXT mới')
                    )
                  );
                }
              }
            }, meta.len > 60000 ? '👁️ Trích đoạn' : '👁️ Xem/Sửa'),
            el('button', {
              class: 'sph-btn sm del', type: 'button',
              onclick: async () => { await BigStore.savePkg(null); renderAll(); toast('Đã xoá bộ nhớ tạm'); }
            }, '✕')
          ),
          previewHost
        ));
      }
    };

    /* ----- TAB 3: ✂️ GIẢM TOKEN (CHẠY NGẦM KHÔNG ĐƠ) ----- */
    const renderOptTab = () => {
      const origMeta = MEM_ORIG || ORIG_META;

      const loadSourceForOpt = async (fromFile, tid = 0) => {
        if (fromFile) {
          const raw = await readFileAsText(fromFile);
          const clean = raw.charCodeAt(0) === 0xFEFF ? raw.slice(1) : raw;
          if (!clean.trim()) { toast('File trống!'); return null; }
          return { text: clean, title: fromFile.name.replace(/\.(txt|md)$/i, '') };
        }
        const live = await readLiveSysForEdit(tid);
        if (live && live.text && /\S/.test(live.text)) return { text: live.text, title: getChatTitle() };
        const pkg = await BigStore.loadPkg();
        if (pkg && pkg.text) return { text: pkg.text, title: pkg.title || getChatTitle() };
        toast('Chưa có System Prompt nào để xử lý!');
        return null;
      };

      const curCidOpt = getChatId();
      if (!cachedSecFromFile && cachedSecChatId && cachedSecChatId !== curCidOpt) {
        cachedSections = [];
        cachedSecFullText = '';
        cachedSecSourceTitle = '';
        checkedSecIdx.clear();
      }

      const stripCb = el('input', {
        type: 'checkbox', checked: !!CFG.stripComments,
        onchange: () => { CFG.stripComments = stripCb.checked; saveCfg(); }
      });
      const lineCb = el('input', {
        type: 'checkbox', checked: !!CFG.collapseLines,
        onchange: () => { CFG.collapseLines = lineCb.checked; saveCfg(); }
      });
      const minStatBox = el('div', { class: 'sph-stat', style: 'display:none;' });
      const minActRow = el('div', { class: 'sph-row', style: 'display:none;' });
      const btnMin = el('button', {
        class: 'sph-btn pri', type: 'button',
        onclick: async () => {
          if (busy) return;
          busy = true;
          const expectedCid = getChatId();
          btnMin.disabled = true; btnMin.textContent = '⏳ Đang nén ngầm...';
          const tid = beginTask('Đang nén rác Prompt', 'Chạy trên Worker luồng ngầm...');
          await yieldUI();
          try {
            const src = await loadSourceForOpt(null, tid);
            if (!src) { failTask(tid, 'Chưa có Prompt', false); return; }
            const minified = await runOffThread('minify', { text: src.text, stripComments: CFG.stripComments, collapseLines: CFG.collapseLines });
            const savedChars = src.text.length - minified.length;
            const savedTok = estTokens(savedChars);
            const pct = src.text.length ? ((savedChars / src.text.length) * 100).toFixed(1) : '0.0';
            minStatBox.style.display = 'block';
            minStatBox.textContent = `Gốc: ≈${estTokens(src.text).toLocaleString('vi-VN')} tok → Sau nén: ≈${estTokens(minified.length).toLocaleString('vi-VN')} tok (Giảm ${savedChars.toLocaleString('vi-VN')} ký tự · ≈${savedTok.toLocaleString('vi-VN')} tok / -${pct}%)`;
            minActRow.style.display = 'flex';
            minActRow.replaceChildren(
              el('button', {
                class: 'sph-btn pri sm', style: 'flex:1;', type: 'button',
                onclick: async () => {
                  if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                  if (!confirm(`Áp bản đã nén (giảm ≈${savedTok.toLocaleString('vi-VN')} token) vào System Prompt?\n(Bản gốc sẽ tự lưu thành Snapshot để khôi phục bất cứ lúc nào.)`)) return;
                  busy = true;
                  const t2 = beginTask('Đang nạp bản đã nén', 'Lưu Snapshot & ghi vào System...');
                  try {
                    await BigStore.saveOrigBackup({ text: src.text, title: src.title, cid: expectedCid, len: src.text.length, lines: countLinesFast(src.text), ts: Date.now() }, 'Trước khi nén rác');
                    const ok = await writeSystemPromptFast(minified, null, t2, expectedCid);
                    if (ok) {
                      await waitForGoogleSaveIdle(t2);
                      finishTask(t2, 'Đã nạp bản nén xong!', true);
                      toast('🔔 Đã nạp bản nén vào System Prompt!');
                      if (modalEl) renderAll();
                    } else {
                      failTask(t2, 'Lỗi nạp bản nén');
                    }
                  } finally { busy = false; }
                }
              }, '⚡ Nạp vào System Prompt'),
              el('button', {
                class: 'sph-btn sm', style: 'flex:1;', type: 'button',
                onclick: () => downloadTxtFile(minified, src.title, '_Minified', true)
              }, '📥 Xuất .TXT đã nén')
            );
            finishTask(tid, `Nén xong (giảm ≈${savedTok.toLocaleString('vi-VN')} tok)`, true);
            toast('✓ Đã nén xong!');
          } catch (e) {
            failTask(tid, 'Lỗi khi nén');
            toast('Lỗi khi nén: ' + (e.message || e));
          } finally {
            busy = false;
            if (btnMin.isConnected) { btnMin.disabled = false; btnMin.textContent = '🗜️ Quét & Nén System Prompt hiện tại'; }
          }
        }
      }, '🗜️ Quét & Nén System Prompt hiện tại');

      body.append(el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' }, '1. 🗜️ Nén rác định dạng (Chạy luồng ngầm)'),
        el('p', { class: 'sph-hint' }, 'Gom dòng trống thừa, xoá khoảng trắng cuối dòng (bảo toàn khung code ~~~ / ``` và tiêu đề Markdown).'),
        el('label', { style: 'display:flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;' },
          lineCb, el('span', {}, 'Rút gọn đường kẻ trang trí dài (════, ────, •••• ngoài khối code)')
        ),
        el('label', { style: 'display:flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;' },
          stripCb, el('span', {}, 'Xoá luôn ghi chú ẩn dạng <!-- ... -->')
        ),
        el('div', { class: 'sph-row' }, btnMin),
        minStatBox,
        minActRow
      ));

      const loreFileInp = el('input', {
        type: 'file', accept: '.txt,.md,text/plain,text/markdown', style: 'display:none;',
        onchange: async () => {
          const f = loreFileInp.files && loreFileInp.files[0];
          loreFileInp.value = '';
          if (!f) return;
          if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
          busy = true;
          const tid = beginTask('Đang tách Lorebook từ file', f.name);
          try {
            const src = await loadSourceForOpt(f, tid);
            if (src) await buildSectionList(src, tid, true);
            else failTask(tid, 'File trống', false);
          } finally { busy = false; }
        }
      });

      const secHost = el('div', { style: 'display:flex;flex-direction:column;gap:7px;' });

      const buildSectionList = async (src, tid = 0, fromFile = false) => {
        if (tid) updateTask(tid, 'Đang phân tích mục lục Lorebook...');
        await yieldUI();
        cachedSecFullText = src.text;
        cachedSecSourceTitle = src.title;
        cachedSecChatId = getChatId();
        cachedSecFromFile = !!fromFile;
        cachedSections = await runOffThread('sections', { text: src.text });
        checkedSecIdx.clear();
        cachedSections.forEach(s => checkedSecIdx.add(s.idx));
        renderSectionsUI();
        if (tid) finishTask(tid, `Đã tách xong ${cachedSections.length} mục!`, true);
        toast(`✓ Đã tách được ${cachedSections.length} mục!`);
      };

      const renderSectionsUI = () => {
        secHost.replaceChildren();
        if (!cachedSections.length) return;
        const totalTok = cachedSections.reduce((a, s) => a + s.tok, 0);
        const calcPicked = () => cachedSections.filter(s => checkedSecIdx.has(s.idx));

        const statLine = el('div', { class: 'sph-stat' });
        const updateStat = () => {
          const p = calcPicked();
          const pTok = p.reduce((a, s) => a + s.tok, 0);
          const cutTok = Math.max(0, totalTok - pTok);
          statLine.textContent = `Đang bật: ${p.length}/${cachedSections.length} mục · ≈${pTok.toLocaleString('vi-VN')} token (Cắt giảm: ≈${cutTok.toLocaleString('vi-VN')} tok)`;
        };

        const listBox = el('div', { class: 'sph-list' });
        const fillSecs = () => {
          listBox.replaceChildren();
          const q = secSearch.trim().toLowerCase();
          const vis = cachedSections.filter(s => !q || s.title.toLowerCase().includes(q));
          for (const s of vis) {
            const on = checkedSecIdx.has(s.idx);
            const cb = el('input', {
              type: 'checkbox', checked: on, style: 'cursor:pointer;flex:none;',
              onchange: () => {
                if (cb.checked) checkedSecIdx.add(s.idx);
                else checkedSecIdx.delete(s.idx);
                row.classList.toggle('is-chk', cb.checked);
                updateStat();
              }
            });
            const row = el('div', { class: 'sph-item' + (on ? ' is-chk' : '') },
              cb,
              el('div', {
                class: 'sph-item-info',
                onclick: () => { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); }
              },
                el('div', { class: 'sph-item-nm' }, s.title),
                el('div', { class: 'sph-item-pr' }, `${s.len.toLocaleString('vi-VN')} ký tự · ≈ ${s.tok.toLocaleString('vi-VN')} token`)
              )
            );
            listBox.append(row);
          }
          updateStat();
        };

        const searchI = el('input', {
          class: 'sph-inp', type: 'search', placeholder: '🔍 Lọc tên mục/chương Lorebook...', value: secSearch,
          oninput: e => { secSearch = e.target.value; fillSecs(); }
        });

        secHost.append(
          statLine,
          el('div', { class: 'sph-row' },
            el('button', { class: 'sph-btn sm', type: 'button', onclick: () => { cachedSections.forEach(s => checkedSecIdx.add(s.idx)); fillSecs(); } }, '☑ Chọn hết'),
            el('button', { class: 'sph-btn sm', type: 'button', onclick: () => { checkedSecIdx.clear(); fillSecs(); } }, '☐ Bỏ hết'),
            el('button', { class: 'sph-btn sm', type: 'button', onclick: () => { cachedSections.forEach(s => checkedSecIdx.has(s.idx) ? checkedSecIdx.delete(s.idx) : checkedSecIdx.add(s.idx)); fillSecs(); } }, '🔁 Đảo chọn')
          ),
          searchI,
          listBox,
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn pri', type: 'button',
              onclick: async () => {
                if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                const picked = calcPicked();
                if (!picked.length) { toast('Hãy tick ít nhất 1 mục!'); return; }
                const merged = picked.map(s => s.text).join('\n\n');
                const expectedCid = getChatId();
                if (!confirm(`Nạp ${picked.length}/${cachedSections.length} mục đã chọn (≈${estTokens(merged.length).toLocaleString('vi-VN')} token) vào System Prompt?\n(Bản gốc đầy đủ sẽ tự lưu thành Snapshot để khôi phục 1 chạm.)`)) return;
                busy = true;
                const tid = beginTask(`Đang nạp ${picked.length} mục gọn`, 'Lưu Snapshot & ghi vào System...');
                try {
                  await BigStore.saveOrigBackup({
                    text: cachedSecFullText, title: cachedSecSourceTitle, cid: expectedCid,
                    len: cachedSecFullText.length, lines: countLinesFast(cachedSecFullText), ts: Date.now()
                  }, `Trước khi cắt còn ${picked.length}/${cachedSections.length} mục`);
                  const ok = await writeSystemPromptFast(merged, null, tid, expectedCid);
                  if (ok) {
                    await waitForGoogleSaveIdle(tid);
                    finishTask(tid, `Đã nạp bản gọn (${picked.length} mục)!`, true);
                    toast(`🔔 Đã nạp bản rút gọn (${picked.length} mục) vào System Prompt!`);
                    if (modalEl) renderAll();
                  } else {
                    failTask(tid, 'Không ghi được vào ô System');
                  }
                } finally { busy = false; }
              }
            }, '⚡ Nạp mục đã chọn'),
            el('button', {
              class: 'sph-btn', type: 'button',
              onclick: () => {
                const picked = calcPicked();
                if (!picked.length) { toast('Hãy tick ít nhất 1 mục!'); return; }
                downloadTxtFile(picked.map(s => s.text).join('\n\n'), cachedSecSourceTitle, '_Compact', true);
              }
            }, '📥 Xuất .TXT gọn')
          )
        );
        fillSecs();
      };

      const btnSplitCur = el('button', {
        class: 'sph-btn pri sm', style: 'flex:1;', type: 'button',
        onclick: async () => {
          if (busy) return;
          busy = true;
          btnSplitCur.disabled = true; btnSplitCur.textContent = '⏳ Đang tách...';
          const tid = beginTask('Đang tách Lorebook', 'Đang đọc System & tách mục lục ngầm...');
          try {
            const src = await loadSourceForOpt(null, tid);
            if (src) await buildSectionList(src, tid);
            else failTask(tid, 'Chưa có Prompt', false);
          } finally {
            busy = false;
            if (btnSplitCur.isConnected) { btnSplitCur.disabled = false; btnSplitCur.textContent = '🔍 Tách từ System hiện tại'; }
          }
        }
      }, '🔍 Tách từ System hiện tại');

      const loreSec = el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' }, '2. 📚 Tách mục Lorebook (Chạy luồng ngầm)'),
        el('p', { class: 'sph-hint' }, 'Tự tách prompt dài thành từng chương mục để tạm tắt phần chưa dùng tới và cắt hàng trăm nghìn token mà không treo màn hình.'),
        loreFileInp,
        el('div', { class: 'sph-row' },
          btnSplitCur,
          el('button', { class: 'sph-btn sm', style: 'flex:1;', type: 'button', onclick: () => loreFileInp.click() }, '📂 Tách từ file .TXT')
        ),
        secHost
      );
      if (cachedSections.length) renderSectionsUI();
      body.append(loreSec);

      if (SNAP_META.length > 0) {
        const snapList = el('div', { class: 'sph-list' });
        SNAP_META.forEach((sn, idx) => {
          const hm = new Date(sn.ts || 0).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
          snapList.append(el('div', { class: 'sph-item' },
            el('div', { class: 'sph-item-info' },
              el('div', { class: 'sph-item-nm' }, `#${idx + 1} · ${sn.title || 'System Prompt'}`),
              el('div', { class: 'sph-item-pr' }, `${sn.reason || 'Snapshot'} · ${hm} · ≈${estTokens(sn.len).toLocaleString('vi-VN')} tok`)
            ),
            el('div', { class: 'sph-item-acts' },
              el('button', {
                class: 'sph-btn pri xs', type: 'button', title: 'Khôi phục bản Snapshot này vào chat',
                onclick: async () => {
                  if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                  const full = await BigStore.loadSnapshot(sn.id);
                  if (!full || !full.text) { toast('Không tìm thấy dữ liệu Snapshot trong IndexedDB!'); return; }
                  if (!confirm(`Khôi phục Snapshot “${sn.title}” (${formatMetaStats(full.len, full.lines)}) vào System Prompt?`)) return;
                  busy = true;
                  const expectedCid = getChatId();
                  const tid = beginTask('Đang khôi phục Snapshot', 'Có thể sang app khác — xong sẽ kêu chuông!');
                  try {
                    const ok = await writeSystemPromptFast(full.text, null, tid, expectedCid);
                    if (ok) {
                      await waitForGoogleSaveIdle(tid);
                      finishTask(tid, 'Đã khôi phục Snapshot!', true);
                      toast('🔔 Đã khôi phục Snapshot thành công!');
                    } else {
                      failTask(tid, 'Không ghi được vào ô System');
                    }
                  } finally { busy = false; }
                }
              }, '♻️ Khôi phục'),
              el('button', {
                class: 'sph-btn xs', type: 'button', title: 'Tải .TXT',
                onclick: async () => {
                  const full = await BigStore.loadSnapshot(sn.id);
                  if (full && full.text) downloadTxtFile(full.text, full.title, `_Snap${idx + 1}`, true);
                }
              }, '📥'),
              el('button', {
                class: 'sph-btn xs del', type: 'button', title: 'Xóa Snapshot này',
                onclick: async () => {
                  await BigStore.deleteSnapshot(sn.id);
                  renderAll();
                }
              }, '✕')
            )
          ));
        });
        body.append(el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, `♻️ Lịch sử Snapshot tự lưu (${SNAP_META.length}/${SNAP_MAX_HISTORY})`),
          el('p', { class: 'sph-hint' }, 'Tự động lưu vòng 5 bản gần nhất trước mọi thao tác nhập, dán/gỡ lệnh, nén rác hoặc xóa trắng.'),
          snapList
        ));
      } else if (origMeta && origMeta.len > 0) {
        body.append(el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, '♻️ Bản sao lưu gốc gần nhất'),
          el('div', { class: 'sph-stat' }, el('b', {}, origMeta.title || 'Bản gốc'), el('br', {}), formatMetaStats(origMeta.len, origMeta.lines)),
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn pri sm', style: 'flex:1;', type: 'button',
              onclick: async () => {
                if (busy) { toast('⏳ Đang có tác vụ khác chạy!'); return; }
                const orig = await BigStore.loadOrigBackup();
                if (!orig || !orig.text) return;
                if (!confirm(`Khôi phục toàn bộ bản gốc (${formatMetaStats(orig.len, orig.lines)}) vào System Prompt?`)) return;
                busy = true;
                const expectedCid = getChatId();
                const tid = beginTask('Đang khôi phục bản gốc', 'Có thể sang app khác — xong sẽ kêu chuông!');
                try {
                  const ok = await writeSystemPromptFast(orig.text, null, tid, expectedCid);
                  if (ok) {
                    await waitForGoogleSaveIdle(tid);
                    finishTask(tid, 'Đã khôi phục bản gốc đầy đủ!', true);
                    toast('🔔 Đã khôi phục bản gốc đầy đủ!');
                  } else {
                    failTask(tid, 'Không ghi được vào ô System');
                  }
                } finally { busy = false; }
              }
            }, '♻️ Khôi phục vào chat'),
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: async () => {
                const orig = await BigStore.loadOrigBackup();
                if (orig && orig.text) downloadTxtFile(orig.text, orig.title, '_Original', true);
              }
            }, '📥 Tải bản gốc')
          )
        ));
      }
    };

    /* ----- TAB 4: ⚡ KHO LỆNH + HÀNG ĐỢI THỨ TỰ DÁN ĐẦU/CUỐI ----- */
    const openLocalCmdEditor = (editItem = null) => {
      const nmInp = el('input', { class: 'sph-inp', placeholder: 'Tên lệnh (VD: Luật chống OOC, Tả chậm...)', value: editItem ? editItem.name : '' });
      const txInp = el('textarea', { class: 'sph-ta', placeholder: 'Nội dung lệnh muốn thêm vào System Prompt...' });
      txInp.value = editItem ? editItem.text : '';
      body.replaceChildren(
        el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, editItem ? '✏️ Sửa lệnh tự lưu' : '+ Thêm lệnh tự lưu trên máy'),
          nmInp,
          txInp,
          el('div', { class: 'sph-row' },
            el('button', { class: 'sph-btn', type: 'button', onclick: renderAll }, '← Quay lại'),
            el('button', {
              class: 'sph-btn pri', type: 'button',
              onclick: () => {
                const name = nmInp.value.trim();
                const text = txInp.value.trim();
                if (!name || !text) { toast('Hãy nhập đủ Tên lệnh và Nội dung!'); return; }
                if (editItem) {
                  editItem.name = name;
                  editItem.text = text;
                  const qItem = CMD_QUEUE.find(q => q.id === editItem.id);
                  if (qItem) { qItem.name = name; qItem.text = text; saveQueue(); }
                } else {
                  LOCAL_CMDS.unshift({ id: uid(), name, text });
                }
                Store.set(LS_LOCAL_CMDS, LOCAL_CMDS);
                CFG.cmdSource = 'local'; saveCfg();
                toast(editItem ? '✓ Đã cập nhật lệnh!' : '✓ Đã lưu lệnh mới!');
                renderAll();
              }
            }, '💾 Lưu lệnh')
          )
        )
      );
    };

    const renderCmdsTab = () => {
      const src = CFG.cmdSource === 'local' ? 'local' : 'sheet';
      const curList = () => (src === 'sheet' ? SHEET_CMDS : LOCAL_CMDS);

      const dedupeCb = el('input', {
        type: 'checkbox', checked: !!CFG.dedupeMove, style: 'cursor:pointer;',
        onchange: () => { CFG.dedupeMove = dedupeCb.checked; saveCfg(); }
      });

      const posSec = el('div', { class: 'sph-sec' },
        el('div', { class: 'sph-sec-t' }, '📍 Vị trí dán mặc định'),
        el('div', { class: 'sph-row' },
          el('button', {
            class: 'sph-btn sm' + (CFG.insertPos === 'top' ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => { CFG.insertPos = 'top'; saveCfg(); renderAll(); }
          }, '⬆️ Lên ĐẦU System'),
          el('button', {
            class: 'sph-btn sm' + (CFG.insertPos === 'bottom' ? ' pri' : ''), style: 'flex:1;', type: 'button',
            onclick: () => { CFG.insertPos = 'bottom'; saveCfg(); renderAll(); }
          }, '⬇️ Xuống CUỐI System')
        ),
        el('label', { style: 'display:flex;align-items:center;gap:6px;font-size:11.5px;color:#D8D4EB;cursor:pointer;' },
          dedupeCb,
          el('span', {}, 'Tự gỡ bản cũ & dời sang vị trí mới nếu lệnh đã có trong System')
        )
      );

      const queueHost = el('div', {});
      const renderQueueBox = () => {
        renderTabs();
        queueHost.replaceChildren();
        if (!CMD_QUEUE.length) return;

        const qList = el('div', { class: 'sph-qbox' });
        CMD_QUEUE.forEach((q, idx) => {
          qList.append(el('div', { class: 'sph-qrow' },
            el('span', { class: 'sph-ord' }, `#${idx + 1}`),
            el('span', { class: 'sph-qname', title: q.name }, q.name),
            el('button', {
              class: 'sph-btn xs' + (q.pos === 'top' ? ' pri' : ''), type: 'button',
              title: 'Đổi vị trí dán riêng cho lệnh này (Đầu / Cuối)',
              onclick: () => { q.pos = q.pos === 'top' ? 'bottom' : 'top'; saveQueue(); renderQueueBox(); }
            }, q.pos === 'top' ? '⬆️ Đầu' : '⬇️ Cuối'),
            el('button', {
              class: 'sph-btn xs', type: 'button', disabled: idx === 0, title: 'Đưa lên trên',
              onclick: () => {
                if (idx <= 0) return;
                [CMD_QUEUE[idx - 1], CMD_QUEUE[idx]] = [CMD_QUEUE[idx], CMD_QUEUE[idx - 1]];
                saveQueue(); renderQueueBox(); fillList();
              }
            }, '▲'),
            el('button', {
              class: 'sph-btn xs', type: 'button', disabled: idx === CMD_QUEUE.length - 1, title: 'Đưa xuống dưới',
              onclick: () => {
                if (idx >= CMD_QUEUE.length - 1) return;
                [CMD_QUEUE[idx + 1], CMD_QUEUE[idx]] = [CMD_QUEUE[idx], CMD_QUEUE[idx + 1]];
                saveQueue(); renderQueueBox(); fillList();
              }
            }, '▼'),
            el('button', {
              class: 'sph-btn xs del', type: 'button', title: 'Bỏ khỏi hàng đợi',
              onclick: () => {
                CMD_QUEUE.splice(idx, 1);
                saveQueue(); renderQueueBox(); fillList();
              }
            }, '✕')
          ));
        });

        queueHost.append(el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' },
            el('span', {}, `📋 Thứ tự dán vào System (${CMD_QUEUE.length} lệnh)`),
            el('div', { style: 'display:flex;gap:4px;' },
              el('button', {
                class: 'sph-btn xs', type: 'button',
                onclick: () => { CMD_QUEUE.forEach(x => { x.pos = 'top'; }); saveQueue(); renderQueueBox(); }
              }, 'Tất cả ⬆️'),
              el('button', {
                class: 'sph-btn xs', type: 'button',
                onclick: () => { CMD_QUEUE.forEach(x => { x.pos = 'bottom'; }); saveQueue(); renderQueueBox(); }
              }, 'Tất cả ⬇️')
            )
          ),
          qList,
          el('div', { class: 'sph-row' },
            el('button', {
              class: 'sph-btn pri sm', style: 'flex:1;', type: 'button',
              onclick: async () => { if (await applyOrderedCommands(CMD_QUEUE) && modalEl) renderAll(); }
            }, `⚡ Dán ${CMD_QUEUE.length} lệnh theo thứ tự`),
            el('button', {
              class: 'sph-btn sm', type: 'button', title: 'Lưu hàng đợi hiện tại thành Bộ lệnh mẫu để dùng lại 1 chạm',
              onclick: () => {
                const nm = prompt('Đặt tên Bộ lệnh mẫu (VD: Combo Hiện Đại, Combo Võng Du):');
                if (!nm || !nm.trim()) return;
                const cleanNm = nm.trim().slice(0, 60);
                const idxOld = CMD_PRESETS.findIndex(p => p.name.toLowerCase() === cleanNm.toLowerCase());
                const entry = { id: idxOld >= 0 ? CMD_PRESETS[idxOld].id : uid(), name: cleanNm, ts: Date.now(), items: JSON.parse(JSON.stringify(CMD_QUEUE)) };
                if (idxOld >= 0) CMD_PRESETS[idxOld] = entry;
                else CMD_PRESETS.unshift(entry);
                if (CMD_PRESETS.length > 24) CMD_PRESETS.length = 24;
                savePresets();
                renderPresetBox();
                toast(`💾 Đã lưu bộ lệnh “${cleanNm}” (${CMD_QUEUE.length} lệnh)!`);
              }
            }, '💾 Lưu Bộ'),
            el('button', {
              class: 'sph-btn del sm', type: 'button', title: 'Gỡ toàn bộ các lệnh trong hàng đợi khỏi System Prompt',
              onclick: async () => {
                if (!confirm(`Gỡ ${CMD_QUEUE.length} lệnh trong hàng đợi khỏi System Prompt?`)) return;
                if (await removeCommandsFromSys(CMD_QUEUE) && modalEl) renderAll();
              }
            }, '🗑️ Gỡ'),
            el('button', {
              class: 'sph-btn sm', type: 'button',
              onclick: () => { CMD_QUEUE = []; saveQueue(); renderQueueBox(); fillList(); }
            }, 'Bỏ chọn')
          )
        ));
      };

      const srcRow = el('div', { class: 'sph-row' },
        el('button', {
          class: 'sph-btn sm' + (src === 'sheet' ? ' pri' : ''), style: 'flex:1;', type: 'button',
          onclick: () => { CFG.cmdSource = 'sheet'; saveCfg(); renderAll(); }
        }, `☁️ Google Sheet (${SHEET_CMDS.length})`),
        el('button', {
          class: 'sph-btn sm' + (src === 'local' ? ' pri' : ''), style: 'flex:1;', type: 'button',
          onclick: () => { CFG.cmdSource = 'local'; saveCfg(); renderAll(); }
        }, `📁 Lưu trên máy (${LOCAL_CMDS.length})`),
        src === 'local' ? el('button', { class: 'sph-btn sm pri', type: 'button', onclick: () => openLocalCmdEditor(null) }, '+ Thêm') : null
      );

      const sheetBar = src === 'sheet' ? (() => {
        const uInp = el('input', {
          class: 'sph-inp', placeholder: 'Dán link Google Sheets 2 cột (A: Tên | B: Nội dung)...', value: CFG.sheetUrl || '',
          onchange: () => { CFG.sheetUrl = uInp.value.trim(); saveCfg(); }
        });
        return el('div', { class: 'sph-row' },
          uInp,
          el('button', {
            class: 'sph-btn sm pri', type: 'button',
            onclick: async () => {
              CFG.sheetUrl = uInp.value.trim(); saveCfg();
              if (await syncSheetCmds(false)) renderAll();
            }
          }, '🔄 Cập nhật')
        );
      })() : null;

      const listWrap = el('div', { class: 'sph-list' });

      const fillList = () => {
        listWrap.replaceChildren();
        const q = cmdSearch.trim().toLowerCase();
        const items = curList().filter(c => !q || c.name.toLowerCase().includes(q) || c.text.toLowerCase().includes(q));
        if (!items.length) {
          listWrap.append(el('p', { class: 'sph-hint', style: 'text-align:center;padding:14px 4px;' },
            src === 'sheet'
              ? 'Chưa có lệnh nào — dán link Google Sheets 2 cột (mở công khai) rồi bấm “🔄 Cập nhật”!'
              : 'Chưa có lệnh tự lưu — bấm “+ Thêm” để lưu nhanh!'));
          return;
        }
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const qIdx = CMD_QUEUE.findIndex(x => x.id === item.id);
          const isChk = qIdx !== -1;

          const cb = el('input', {
            type: 'checkbox', checked: isChk, style: 'cursor:pointer;flex:none;',
            onchange: () => {
              const curIdx = CMD_QUEUE.findIndex(x => x.id === item.id);
              if (cb.checked) {
                if (curIdx === -1) CMD_QUEUE.push({ id: item.id, name: item.name, text: item.text, pos: CFG.insertPos });
              } else if (curIdx !== -1) {
                CMD_QUEUE.splice(curIdx, 1);
              }
              saveQueue();
              renderQueueBox();
              fillList();
            }
          });

          const rowEl = el('div', { class: 'sph-item' + (isChk ? ' is-chk' : '') },
            cb,
            isChk ? el('span', { class: 'sph-ord' }, `#${qIdx + 1}`) : null,
            el('div', {
              class: 'sph-item-info',
              onclick: () => toast(`${item.name}: ${item.text.slice(0, 120)}${item.text.length > 120 ? '…' : ''}`, 3600)
            },
              el('div', { class: 'sph-item-nm' },
                item.name,
                (knownSysNorm && item.text && knownSysNorm.includes(normEol(item.text).trim()))
                  ? el('span', { class: 'sph-in-sys' }, '● Đã có')
                  : null
              ),
              el('div', { class: 'sph-item-pr' }, item.text.replace(/\s+/g, ' '))
            ),
            el('div', { class: 'sph-item-acts' },
              el('button', {
                class: 'sph-btn pri sm', type: 'button',
                onclick: async () => { if (await applyOrderedCommands([{ name: item.name, text: item.text, pos: CFG.insertPos }]) && modalEl) renderAll(); }
              }, CFG.insertPos === 'top' ? '⬆️ Đầu' : '⬇️ Cuối'),
              el('button', {
                class: 'sph-btn sm del', type: 'button', title: 'Gỡ lệnh này khỏi System Prompt (không cần tắt Freeze)',
                onclick: async () => { if (await removeCommandsFromSys([item]) && modalEl) renderAll(); }
              }, '🗑️'),
              src === 'local' ? el('button', { class: 'sph-btn sm', type: 'button', title: 'Sửa', onclick: () => openLocalCmdEditor(item) }, '✎') : null,
              src === 'local' ? el('button', {
                class: 'sph-btn del sm', type: 'button', title: 'Xoá khỏi máy',
                onclick: () => {
                  if (!confirm(`Xoá lệnh “${item.name}” khỏi danh sách trên máy?`)) return;
                  LOCAL_CMDS = LOCAL_CMDS.filter(x => x.id !== item.id);
                  CMD_QUEUE = CMD_QUEUE.filter(x => x.id !== item.id);
                  Store.set(LS_LOCAL_CMDS, LOCAL_CMDS);
                  saveQueue();
                  renderAll();
                }
              }, '✕') : null
            )
          );
          listWrap.append(rowEl);
        }
      };

      const knownSysNorm = getKnownSysTextForCurrentChat();
      const presetHost = el('div', {});
      const renderPresetBox = () => {
        presetHost.replaceChildren();
        if (!CMD_PRESETS.length) return;
        const pList = el('div', { class: 'sph-qbox' });
        CMD_PRESETS.forEach((p, idx) => {
          pList.append(el('div', { class: 'sph-qrow' },
            el('span', { class: 'sph-qname', title: p.items.map(x => x.name).join(' · ') }, `📦 ${p.name} (${p.items.length})`),
            el('button', {
              class: 'sph-btn xs', type: 'button', title: 'Nạp bộ này vào Hàng đợi để chỉnh thêm',
              onclick: () => {
                CMD_QUEUE = JSON.parse(JSON.stringify(p.items));
                saveQueue(); renderQueueBox(); fillList();
                toast(`📋 Đã nạp bộ “${p.name}” vào hàng đợi!`);
              }
            }, '📋 Nạp'),
            el('button', {
              class: 'sph-btn xs pri', type: 'button', title: 'Dán ngay toàn bộ lệnh trong bộ này',
              onclick: async () => { if (await applyOrderedCommands(p.items) && modalEl) renderAll(); }
            }, '⚡ Dán'),
            el('button', {
              class: 'sph-btn xs del', type: 'button', title: 'Xóa bộ lệnh mẫu này',
              onclick: () => {
                if (!confirm(`Xóa bộ lệnh mẫu “${p.name}”?`)) return;
                CMD_PRESETS.splice(idx, 1);
                savePresets(); renderPresetBox();
              }
            }, '✕')
          ));
        });
        presetHost.append(el('div', { class: 'sph-sec' },
          el('div', { class: 'sph-sec-t' }, `📦 Bộ lệnh mẫu đã lưu (${CMD_PRESETS.length})`),
          pList
        ));
      };

      const searchInp = el('input', {
        class: 'sph-inp', type: 'search', placeholder: '🔍 Tìm tên lệnh hoặc nội dung... (Tick để xếp thứ tự #1, #2, #3)', value: cmdSearch,
        oninput: e => { cmdSearch = e.target.value; fillList(); }
      });

      const activeInSysCnt = knownSysNorm
        ? curList().filter(c => c.text && knownSysNorm.includes(normEol(c.text).trim())).length
        : 0;
      const sysScanHint = knownSysNorm
        ? el('div', { class: 'sph-hint', style: 'font-size:10.5px;' }, `🔎 Đang nhận diện ${activeInSysCnt}/${curList().length} lệnh đã có sẵn trong System Prompt của phòng này.`)
        : null;

      body.append(posSec, presetHost, queueHost, el('div', { class: 'sph-sec' }, srcRow, sheetBar, searchInp, sysScanHint, listWrap));
      renderPresetBox();
      renderQueueBox();
      fillList();
    };

    const renderAll = () => {
      renderTabs();
      body.replaceChildren();
      if (CFG.activeTab === 'ctrl') renderCtrlTab();
      else if (CFG.activeTab === 'io') renderIoTab();
      else if (CFG.activeTab === 'opt') renderOptTab();
      else renderCmdsTab();
    };

    renderAll();
    modalEl = el('div', {
      id: 'sph-backdrop', 'data-sph': '1',
      onclick: e => { if (e.target === modalEl) closeModal(); }
    },
      el('div', { class: 'sph-card', role: 'dialog' },
        el('div', { class: 'sph-hd' },
          el('b', {}, `🧰 Prompt Studio v${APP_VER}`),
          el('div', { style: 'display:flex;gap:5px;flex:none;' },
            el('button', {
              class: 'sph-btn sm' + (isPiPActive() ? ' pip-on' : ''), type: 'button',
              'data-sph-pip-btn': 'short', title: 'Bật/tắt cửa sổ Mèo PiP giữ tab chạy nền trên điện thoại',
              onclick: togglePiP
            }, isPiPActive() ? '📺 PiP ON' : '📺 PiP'),
            el('button', {
              class: 'sph-btn sm' + (getUnreadAnns().length ? ' pri' : ''), type: 'button', title: 'Tin từ tác giả',
              onclick: () => { closeModal(); openAnnModal(); }
            }, getUnreadAnns().length ? `💌${getUnreadAnns().length}` : '💌'),
            el('button', {
              class: 'sph-btn sm' + (CFG.bellOn ? ' pri' : ''), type: 'button', title: 'Bật/tắt chuông báo xong',
              onclick: () => {
                CFG.bellOn = !CFG.bellOn;
                saveCfg();
                if (CFG.bellOn) playBell('step', true);
                openModal();
              }
            }, CFG.bellOn ? '🔔' : '🔕'),
            el('button', { class: 'sph-btn sm', type: 'button', onclick: closeModal }, '✕')
          )
        ),
        tabsBar,
        body
      )
    );
    document.body.append(modalEl);
  }

  /* ======================== 10. NÚT MỞ THANH MENU TRÁI GGAI · NÚT NỔI DỰ PHÒNG & KHỞI ĐỘNG NHẸ ======================== */
  function closeLeftDrawerOnMobile() {
    if (window.innerWidth > 900) return;
    const bd = $('.mat-drawer-backdrop.mat-drawer-shown, .cdk-overlay-backdrop.cdk-overlay-backdrop-showing');
    if (bd) { try { bd.click(); } catch (e) {} return; }
    const nav = findLeftNavRoot();
    if (!nav) return;
    const closeBtn = $$('button', nav).find(b =>
      !b.closest('[data-sph]') &&
      /close|collapse|menu|menu_open|dock_to_right|chevron_left|arrow_back/i.test((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('mattooltip') || '') + ' ' + (b.textContent || ''))
    );
    if (closeBtn) { try { closeBtn.click(); } catch (e) {} }
  }

  function findLeftNavRoot() {
    const cands = $$('ms-navbar, ms-nav-bar, ms-nav-sidebar, ms-side-nav, mat-sidenav, nav');
    for (let i = 0; i < cands.length; i++) {
      const n = cands[i];
      if (!n.isConnected || n.closest('[data-sph], [data-pico], ms-chat-turn, ms-right-side-panel, ms-run-settings')) continue;
      if (n.querySelector('a[href*="/prompts"], a[href*="/library"], ms-nav-items-v2, [class*="nav-item" i]')) {
        return n;
      }
    }
    return null;
  }

  function mountSidebarButton() {
    const mode = CFG.launchMode || 'sidebar';
    const wantSidebar = mode === 'sidebar' || mode === 'both';
    const existing = $('#sph-nav-item');

    if (!wantSidebar) {
      if (existing) existing.remove();
      return false;
    }

    const nav = findLeftNavRoot();
    if (!nav) return false;

    const navRect = nav.getBoundingClientRect();
    const isCompact = navRect.width > 10 && navRect.width < 115;

    if (existing && nav.contains(existing)) {
      existing.classList.toggle('is-compact', isCompact);
      syncNavUnreadBadge();
      return true;
    }
    if (existing) existing.remove();

    const btn = el('button', {
      id: 'sph-nav-item', type: 'button', 'data-sph': '1',
      class: isCompact ? 'is-compact' : '',
      title: `Mở AI Studio Prompt Studio v${APP_VER}`,
      onclick: e => {
        e.preventDefault();
        e.stopPropagation();
        getAudioCtx();
        closeLeftDrawerOnMobile();
        setTimeout(() => openModal(), window.innerWidth <= 900 ? 60 : 0);
      }
    },
      el('span', { class: 'sph-nav-ic', 'aria-hidden': 'true' }, '🧰'),
      el('span', { class: 'sph-nav-lbl' }, 'Prompt Studio'),
      el('span', { id: 'sph-nav-dot' })
    );

    // Ưu tiên đặt ngay dưới mục Documentation / Dashboard (khối MANAGE) như trong thanh menu GGAI
    const navLinks = $$('a, button', nav).filter(x => !x.closest('[data-sph]'));
    const docAnchor = navLinks.find(x => /^(Documentation|Dashboard)$/i.test((x.textContent || '').replace(ICON_WORD_RX, ' ').trim()))
      || navLinks.find(x => /^(History|Playground|Gallery|My apps)$/i.test((x.textContent || '').replace(ICON_WORD_RX, ' ').trim()));

    let inserted = false;
    if (docAnchor) {
      const rowHost = docAnchor.closest('li, ms-nav-item, .nav-item, .nav-item-wrapper') || docAnchor;
      const listParent = rowHost.parentElement;
      if (listParent && nav.contains(listParent)) {
        listParent.insertBefore(btn, rowHost.nextSibling);
        inserted = true;
      }
    }
    if (!inserted) {
      const itemsBox = $('ms-nav-items-v2, mat-nav-list, ul', nav) || nav;
      itemsBox.append(btn);
    }

    syncNavUnreadBadge();
    return true;
  }

  function mountFab() {
    if (!document.body || $('#sph-fab')) return;
    const savedPos = Store.get(LS_POS, null);
    let posX = savedPos && typeof savedPos.x === 'number' ? savedPos.x : Math.max(10, window.innerWidth - 54);
    let posY = savedPos && typeof savedPos.y === 'number' ? savedPos.y : 140;

    const fab = el('button', {
      id: 'sph-fab', type: 'button', 'data-sph': '1',
      title: `AI Studio Prompt Studio v${APP_VER} · Kéo để di chuyển`
    }, '🧰');

    const applyPos = () => {
      posX = clamp(posX, 6, Math.max(6, window.innerWidth - 46));
      posY = clamp(posY, 44, Math.max(44, window.innerHeight - 54));
      fab.style.left = posX + 'px';
      fab.style.top = posY + 'px';
    };
    applyPos();

    let drag = null;
    fab.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      getAudioCtx();
      const r = fab.getBoundingClientRect();
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: r.left, y0: r.top, moved: false };
      try { fab.setPointerCapture(e.pointerId); } catch (err) {}
    });
    fab.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      posX = clamp(drag.x0 + dx, 6, Math.max(6, window.innerWidth - 46));
      posY = clamp(drag.y0 + dy, 44, Math.max(44, window.innerHeight - 54));
      fab.style.left = posX + 'px';
      fab.style.top = posY + 'px';
    });
    const endDrag = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      try { fab.releasePointerCapture(e.pointerId); } catch (err) {}
      if (moved) Store.set(LS_POS, { x: Math.round(posX), y: Math.round(posY) });
      else openModal();
    };
    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);
    window.addEventListener('resize', () => { applyPos(); syncLaunchButtons(); }, { passive: true });

    document.body.append(fab);
  }

  function syncLaunchButtons() {
    mountFab();
    const sidebarMounted = mountSidebarButton();
    const fab = $('#sph-fab');
    if (!fab) return;
    const mode = CFG.launchMode || 'sidebar';
    // Nếu đang chọn chế độ thanh menu trái mà đã gắn thành công -> ẩn nút nổi cho thoáng màn hình điện thoại;
    // nếu thanh trái chưa xuất hiện (hoặc chế độ 'fab'/'both') -> giữ nút nổi để luôn bấm được.
    const showFab = (mode === 'fab' || mode === 'both') || !sidebarMounted;
    fab.style.display = showFab ? 'flex' : 'none';
    syncNavUnreadBadge();
  }

  function installManualEditWatcher() {
    const onManualEdit = e => {
      if (!e.isTrusted) return;
      const t = e.target;
      if (!t || t.tagName !== 'TEXTAREA') return;
      if (t.closest(SKIP_PARENT)) return;
      if (t.closest('ms-system-instructions, .system-instructions-card, ms-right-side-panel, ms-run-settings') ||
          /system instruction/i.test((t.getAttribute('aria-label') || '') + ' ' + (t.getAttribute('placeholder') || ''))) {
        markChatDirty(getChatId());
      }
    };
    document.addEventListener('input', onManualEdit, true);
    document.addEventListener('change', onManualEdit, true);
    document.addEventListener('paste', onManualEdit, true);
    document.addEventListener('cut', onManualEdit, true);
  }

  function installLightBannerObserver() {
    let obsTm = 0;
    try {
      const mo = new MutationObserver(recs => {
        if (document.hidden || obsTm) return;
        let relevant = false;
        for (let i = 0; i < recs.length; i++) {
          const t = recs[i].target;
          const node = t && (t.nodeType === 1 ? t : t.parentElement);
          if (!node || !node.closest) continue;
          // Bỏ qua mọi thay đổi do chính Prompt Studio, Grimoire Theme hoặc tin nhắn AI đang stream
          if (node.closest('[data-sph], [data-pico], [data-pico-pc], [data-grim-sys-panel], #grim-modal-backdrop, .grim-submodal-backdrop, ms-chat-turn')) continue;
          relevant = true;
          break;
        }
        if (!relevant) return;
        obsTm = setTimeout(() => {
          obsTm = 0;
          syncFreezeBanner();
          syncLaunchButtons();
          if (!sysTempUnlocked && isRunPanelOpen()) captureCtrlIfVisible();
        }, 220);
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }

  function installVisibilityHandler() {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && pendingBgExport) {
        showPendingExportBar(pendingBgExport);
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (sphSysCleanModal) { e.preventDefault(); sphSysCleanModal.remove(); sphSysCleanModal = null; return; }
      if (sphAnnModal) { e.preventDefault(); markAllAnnsSeen(); sphAnnModal.remove(); sphAnnModal = null; return; }
      if (sphUpdModal) { e.preventDefault(); sphUpdModal.remove(); sphUpdModal = null; return; }
      if (modalEl) { e.preventDefault(); closeModal(); }
    }, true);
    ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, getAudioCtx, { passive: true, once: true }));
  }

  function boot() {
    injectCSS();
    applyPerfAttrs();
    syncLaunchButtons();
    installManualEditWatcher();
    installLightBannerObserver();
    installVisibilityHandler();
    syncFreezeBanner();
    setTimeout(() => {
      syncLaunchButtons();
      syncFreezeBanner();
      initGitHubSync();
      if (CFG.sheetUrl && !SHEET_CMDS.length) syncSheetCmds(true);
    }, 1200);
    setTimeout(() => { syncLaunchButtons(); captureCtrlIfVisible(); }, 3200);
  }

  if (document.body) boot();
  else window.addEventListener('DOMContentLoaded', boot, { once: true });
})();
