import { describe, it, expect } from 'vitest';
import {
  clampActivity, motionScale, meteorIntervalSec, breathAmpPx,
  createActivity, ACTIVITY_KEY, DEFAULT_ACTIVITY,
} from '../src/activity.js';

function makeStorage(initial = {}) {
  const map = { ...initial };
  return {
    map,
    getItem(k) { return k in map ? map[k] : null; },
    setItem(k, v) { map[k] = String(v); },
    removeItem(k) { delete map[k]; },
  };
}

describe('宇宙活跃度', () => {
  it('钳制：越界取边界，非法取默认', () => {
    expect(clampActivity(-5)).toBe(0);
    expect(clampActivity(0)).toBe(0);
    expect(clampActivity(50)).toBe(50);
    expect(clampActivity(100)).toBe(100);
    expect(clampActivity(150)).toBe(100);
    expect(clampActivity(66.6)).toBe(67);
    expect(clampActivity(NaN)).toBe(DEFAULT_ACTIVITY);
    expect(clampActivity('abc')).toBe(DEFAULT_ACTIVITY);
  });

  it('运动强度 0..1 单调', () => {
    expect(motionScale(0)).toBe(0);
    expect(motionScale(50)).toBe(0.5);
    expect(motionScale(100)).toBe(1);
    expect(motionScale(200)).toBe(1);
  });

  it('流星间隔随活跃度下降（更热闹更频繁），0 不出现', () => {
    expect(meteorIntervalSec(0)).toBe(Infinity);
    expect(meteorIntervalSec(100)).toBeLessThan(meteorIntervalSec(50));
    expect(meteorIntervalSec(50)).toBeLessThan(meteorIntervalSec(10));
    expect(meteorIntervalSec(50)).toBeGreaterThanOrEqual(8);
  });

  it('呼吸幅度随活跃度增大', () => {
    expect(breathAmpPx(0)).toBe(0);
    expect(breathAmpPx(100)).toBe(6);
  });

  it('持久化：设置后重新创建实例仍能回读', () => {
    const storage = makeStorage();
    const a = createActivity(storage);
    expect(a.get()).toBe(DEFAULT_ACTIVITY);
    a.set(80);
    expect(storage.map[ACTIVITY_KEY]).toBe('80');
    const b = createActivity(storage);
    expect(b.get()).toBe(80);
    b.set(120);
    expect(b.get()).toBe(100);
  });

  it('无存储时也能工作，返回默认值', () => {
    const a = createActivity(null);
    expect(a.get()).toBe(DEFAULT_ACTIVITY);
    a.set(30);
    expect(a.get()).toBe(30);
  });
});
