// 星系布局：8 个情绪星团按黄金角螺旋排列；每颗星在所属星团内确定性落位。
// 同一条数据每次打开形状一致（位置在创建时算好并随条目持久化）。

export const WORLD_W = 2400;
export const WORLD_H = 1600;

const CLUSTER_ORDER = ['anger', 'tired', 'anxious', 'sad', 'annoyed', 'lonely', 'helpless', 'other'];
const GOLDEN_ANGLE = 2.399963229728653; // 137.5°
const BASE_RADIUS = 300;
const RADIUS_STEP = 150;

export function clusterCenter(emotion) {
  const i = CLUSTER_ORDER.indexOf(emotion);
  const idx = i === -1 ? CLUSTER_ORDER.length - 1 : i;
  const angle = idx * GOLDEN_ANGLE - Math.PI / 2;
  const radius = BASE_RADIUS + idx * RADIUS_STEP;
  return {
    x: WORLD_W / 2 + Math.cos(angle) * radius,
    y: WORLD_H / 2 + Math.sin(angle) * radius * 0.62,
  };
}

export function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function placeStar(emotion, id, indexInCluster) {
  const c = clusterCenter(emotion);
  const rand = mulberry32(hashSeed(`${emotion}:${indexInCluster}:${id}`));
  const diskRadius = 90 + Math.sqrt(indexInCluster + 1) * 26;
  const angle = rand() * Math.PI * 2;
  const r = diskRadius * Math.sqrt(rand());
  const x = clamp(c.x + Math.cos(angle) * r, 60, WORLD_W - 60);
  const y = clamp(c.y + Math.sin(angle) * r * 0.8 + (rand() - 0.5) * 26, 60, WORLD_H - 60);
  return { x, y };
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

// 计算当前星系中某个情绪已有的星数（供落位时使用）
export function countEmotion(entries, emotion) {
  return entries.filter((e) => e.emotion === emotion).length;
}
