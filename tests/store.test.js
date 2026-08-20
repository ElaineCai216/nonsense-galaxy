import { describe, it, expect, beforeEach } from 'vitest';
import { createStore, STORAGE_KEY, MAX_TEXT } from '../src/store.js';

function makeStorage() {
  const map = {};
  return {
    map,
    getItem(k) { return k in map ? map[k] : null; },
    setItem(k, v) { map[k] = String(v); },
    removeItem(k) { delete map[k]; },
  };
}

describe('数据存储', () => {
  let storage;
  let store;

  beforeEach(() => {
    storage = makeStorage();
    store = createStore(storage);
  });

  it('规划与落库位置一致', () => {
    const plan = store.planEntry('测试一句废话');
    expect(plan).not.toBeNull();
    const entry = store.addEntry(plan);
    expect(entry.id).toBe(plan.id);
    expect(entry.x).toBe(plan.x);
    expect(entry.y).toBe(plan.y);
    expect(entry.text).toBe('测试一句废话');
    expect(entry.emotion).toBe('other');
    expect(entry.createdAt).toBeGreaterThan(0);
  });

  it('持久化回读：刷新后数据不变', () => {
    const plan = store.planEntry('气死我了');
    store.addEntry(plan);
    const again = createStore(storage);
    const loaded = again.load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(plan.id);
    expect(loaded[0].text).toBe('气死我了');
    expect(loaded[0].emotion).toBe('anger');
    expect(loaded[0].x).toBe(plan.x);
    expect(loaded[0].y).toBe(plan.y);
  });

  it('删除单颗星', () => {
    const a = store.addEntry(store.planEntry('第一句'));
    const b = store.addEntry(store.planEntry('第二句'));
    store.removeEntry(a.id);
    const loaded = store.load();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(b.id);
  });

  it('清空星系', () => {
    store.addEntry(store.planEntry('一句'));
    store.clearAll();
    expect(store.load()).toHaveLength(0);
  });

  it('导出为合法 JSON', () => {
    store.addEntry(store.planEntry('气死了'));
    const json = store.exportJSON();
    expect(() => JSON.parse(json)).not.toThrow();
    expect(JSON.parse(json)).toHaveLength(1);
  });

  it('导入合并去重，不覆盖已有数据', () => {
    const a = store.addEntry(store.planEntry('已有的一句'));
    const b = { id: 'import-1', text: '导入的一句', emotion: 'sad', createdAt: 123456789, x: 100, y: 200 };
    const added = store.importJSON(JSON.stringify([a, b, { bad: true }]));
    expect(added).toBe(1);
    const loaded = store.load();
    expect(loaded).toHaveLength(2);
    expect(loaded.some((e) => e.id === 'import-1' && e.text === '导入的一句')).toBe(true);
  });

  it('非法 JSON 导入返回 0', () => {
    expect(store.importJSON('not-json')).toBe(0);
    expect(store.importJSON('{"a":1}')).toBe(0);
  });

  it('超长文本截断到 200 字', () => {
    const long = '啊'.repeat(500);
    const plan = store.planEntry(long);
    expect(plan.text.length).toBe(MAX_TEXT);
  });

  it('空文本不落库', () => {
    expect(store.planEntry('   ')).toBeNull();
    expect(store.addEntry(null)).toBeNull();
    expect(store.load()).toHaveLength(0);
  });

  it('统计：总数、字数与情绪分布', () => {
    store.addEntry(store.planEntry('气死了'));
    store.addEntry(store.planEntry('好累啊'));
    store.addEntry(store.planEntry('好累啊'));
    const s = store.stats();
    expect(s.total).toBe(3);
    expect(s.chars).toBe(3 + 3 + 3);
    expect(s.counts.anger).toBe(1);
    expect(s.counts.tired).toBe(2);
  });

  it('损坏的数据可安全恢复为空', () => {
    storage.setItem(STORAGE_KEY, '{{{');
    expect(store.load()).toEqual([]);
    storage.setItem(STORAGE_KEY, JSON.stringify([null, { text: '只有文字' }]));
    expect(store.load()).toEqual([]);
  });
});
