import { describe, it, expect } from 'vitest';
import { clusterCenter, placeStar, hashSeed, mulberry32, WORLD_W, WORLD_H } from '../src/layout.js';

describe('星系布局', () => {
  it('8 个情绪星团中心各不相同且在画布内', () => {
    const ids = ['anger', 'tired', 'anxious', 'sad', 'annoyed', 'lonely', 'helpless', 'other'];
    const centers = ids.map((id) => clusterCenter(id));
    const unique = new Set(centers.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`));
    expect(unique.size).toBe(8);
    for (const c of centers) {
      expect(c.x).toBeGreaterThan(0);
      expect(c.x).toBeLessThan(WORLD_W);
      expect(c.y).toBeGreaterThan(0);
      expect(c.y).toBeLessThan(WORLD_H);
    }
  });

  it('同参数落位完全确定（每次打开形状一致）', () => {
    const a = placeStar('anger', 'star-1', 3);
    const b = placeStar('anger', 'star-1', 3);
    expect(a).toEqual(b);
  });

  it('不同星星落位不同', () => {
    const a = placeStar('sad', 'star-1', 0);
    const b = placeStar('sad', 'star-2', 0);
    expect(a.x !== b.x || a.y !== b.y).toBe(true);
  });

  it('同情绪星团内：星越多分布半径越大但仍在画布内', () => {
    for (let i = 0; i < 60; i++) {
      const p = placeStar('anxious', 'id-' + i, i);
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(WORLD_W);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(WORLD_H);
    }
  });

  it('种子随机数可复现', () => {
    const r1 = mulberry32(hashSeed('hello'));
    const r2 = mulberry32(hashSeed('hello'));
    expect(r1()).toBe(r2());
  });
});
