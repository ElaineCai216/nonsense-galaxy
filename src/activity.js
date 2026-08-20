// 宇宙活跃度：0（安静）~ 100（热闹），默认 50。
// 存 localStorage，驱动背景动态：星尘漂移、星云流动、流星频率、镜头呼吸。
// 纯函数（钳制/映射）独立导出，便于单测；createActivity 支持注入 storage。

export const ACTIVITY_KEY = 'nonsense-galaxy:activity';
export const DEFAULT_ACTIVITY = 50;

export function clampActivity(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return DEFAULT_ACTIVITY;
  return Math.min(100, Math.max(0, Math.round(n)));
}

// 0..1 的运动强度缩放
export function motionScale(activity) {
  return clampActivity(activity) / 100;
}

// 流星间隔（秒）：100→8s，50→约 23s，10→约 48s；0 为不出现
export function meteorIntervalSec(activity) {
  const a = clampActivity(activity);
  if (a <= 0) return Infinity;
  const t = 1 - a / 100;
  return 8 + Math.pow(t, 1.6) * 44;
}

// 镜头呼吸幅度（屏幕像素）：0 无呼吸，100 时约 6px
export function breathAmpPx(activity) {
  return motionScale(activity) * 6;
}

export function createActivity(storage) {
  const mem = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  let value = null;

  function get() {
    if (value != null) return value;
    try {
      const raw = mem ? mem.getItem(ACTIVITY_KEY) : null;
      value = clampActivity(raw == null ? DEFAULT_ACTIVITY : Number(raw));
    } catch {
      value = DEFAULT_ACTIVITY;
    }
    return value;
  }

  function set(v) {
    value = clampActivity(v);
    try {
      if (mem) mem.setItem(ACTIVITY_KEY, String(value));
    } catch {
      /* 静默失败 */
    }
    return value;
  }

  return { get, set, factor: () => motionScale(get()) };
}
