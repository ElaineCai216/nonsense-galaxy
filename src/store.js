// 数据层：localStorage 持久化 + 增删改查 + 导出/导入（合并去重）。
// 键：nonsense-galaxy:v1，值为条目数组 [{ id, text, emotion, color, createdAt, x, y }]

import { detectEmotion, EMOTION_BY_ID, DEFAULT_EMOTION } from './emotion.js';
import { placeStar, countEmotion, WORLD_W, WORLD_H } from './layout.js';

export const STORAGE_KEY = 'nonsense-galaxy:v1';
export const MAX_TEXT = 200;

function makeId() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 's-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function normalizeEntry(e) {
  if (!e || typeof e !== 'object') return null;
  const emotion = EMOTION_BY_ID[e.emotion] ? e.emotion : DEFAULT_EMOTION;
  const text = String(e.text == null ? '' : e.text).slice(0, MAX_TEXT).trim();
  if (!text) return null;
  const createdAt = Number(e.createdAt);
  const x = Number(e.x);
  const y = Number(e.y);
  const inBounds = Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x <= WORLD_W && y <= WORLD_H;
  if (!inBounds) return null;
  return {
    id: String(e.id || makeId()),
    text,
    emotion,
    color: EMOTION_BY_ID[emotion].color,
    createdAt: Number.isFinite(createdAt) && createdAt > 0 ? createdAt : Date.now(),
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
  };
}

export function createStore(storage) {
  const mem = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  // 内存缓存：渲染循环每帧读取，避免反复 JSON.parse
  let cache = null;

  function load() {
    if (cache) return cache;
    if (!mem) return [];
    try {
      const raw = mem.getItem(STORAGE_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      cache = arr.map(normalizeEntry).filter(Boolean);
      return cache;
    } catch {
      return [];
    }
  }

  function save(entries) {
    cache = entries;
    if (!mem) return;
    try {
      mem.setItem(STORAGE_KEY, JSON.stringify(entries));
    } catch {
      /* 存储满/不可用时静默失败，不打断体验 */
    }
  }

  // 只规划（计算情绪与落位），不写入；供发射动画先飞向目标再落库。
  function planEntry(text) {
    const t = String(text || '').slice(0, MAX_TEXT).trim();
    if (!t) return null;
    const emotion = detectEmotion(t);
    const entries = load();
    const index = countEmotion(entries, emotion);
    const id = makeId();
    const pos = placeStar(emotion, id, index);
    return { id, text: t, emotion, x: pos.x, y: pos.y, index };
  }

  // 正式写入（发射动画结束后调用）；可传入 planEntry 的结果以保证位置一致。
  function addEntry(plan) {
    const p = plan || planEntry('');
    if (!p || !p.text) return null;
    const emotion = EMOTION_BY_ID[p.emotion] ? p.emotion : DEFAULT_EMOTION;
    const entry = {
      id: p.id,
      text: p.text,
      emotion,
      color: EMOTION_BY_ID[emotion].color,
      createdAt: Date.now(),
      x: p.x,
      y: p.y,
    };
    const entries = load();
    entries.push(entry);
    save(entries);
    return entry;
  }

  function removeEntry(id) {
    save(load().filter((e) => e.id !== id));
  }

  function clearAll() {
    save([]);
  }

  function exportJSON() {
    return JSON.stringify(load(), null, 2);
  }

  // 合并去重：以现有数据为主，导入缺失的条目；返回新增数量。
  function importJSON(json) {
    let incoming;
    try {
      incoming = JSON.parse(json);
    } catch {
      return 0;
    }
    if (!Array.isArray(incoming)) return 0;
    const current = load();
    const seen = new Set(current.map((e) => e.id));
    let added = 0;
    for (const raw of incoming) {
      const e = normalizeEntry(raw);
      if (!e) continue;
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      current.push(e);
      added += 1;
    }
    if (added > 0) save(current);
    return added;
  }

  function stats() {
    const entries = load();
    const counts = {};
    for (const id of Object.keys(EMOTION_BY_ID)) counts[id] = 0;
    let chars = 0;
    for (const e of entries) {
      counts[e.emotion] = (counts[e.emotion] || 0) + 1;
      chars += e.text.length;
    }
    return { total: entries.length, chars, counts };
  }

  return { load, save, planEntry, addEntry, removeEntry, clearAll, exportJSON, importJSON, stats };
}
