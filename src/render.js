// 星系渲染：Canvas 2D 加色混合（additive glow）+ 多层视差 + LOD。
// 背景深空渐变 → 静态星尘 → 情绪星团光晕 → 星星（预渲染光晕精灵）。
// 支持拖动/缩放相机、命中检测、壁纸导出。

import { WORLD_W, WORLD_H, clusterCenter, hashSeed, mulberry32, clamp } from './layout.js';
import { EMOTIONS } from './emotion.js';

const BG_TOP = '#04060b';
const BG_BOTTOM = '#070912';

function makeGlowSprite(glowColor, coreColor) {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, coreColor);
  grad.addColorStop(0.22, glowColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

function parseRgba(rgba) {
  const m = rgba.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(',').map((s) => parseFloat(s.trim()));
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] == null ? 1 : parts[3] };
}

function mixWithAlpha(rgba, alpha) {
  return `rgba(${rgba.r | 0},${rgba.g | 0},${rgba.b | 0},${rgba.a * alpha})`;
}

export function createRenderer(canvas, opts = {}) {
  const mainCtx = canvas.getContext('2d', { alpha: false });
  const view = { W: 0, H: 0, dpr: 1 };
  const cam = { x: WORLD_W / 2, y: WORLD_H / 2, scale: 1 };
  let fitScale = 1;
  let entries = [];
  let running = true;

  // 静态星尘（确定性生成，多层视差）
  const dustLayers = [];
  for (let layer = 0; layer < 3; layer++) {
    const rand = mulberry32(hashSeed('dust' + layer));
    const n = 260;
    const pts = [];
    for (let i = 0; i < n; i++) {
      pts.push({
        x: rand() * WORLD_W,
        y: rand() * WORLD_H,
        r: 0.6 + rand() * 1.4,
        a: 0.12 + rand() * (0.28 - layer * 0.06),
        p: rand() * Math.PI * 2,
        s: 0.4 + rand() * 1.4,
      });
    }
    dustLayers.push({ parallax: 0.12 + layer * 0.16, pts });
  }

  // 情绪光晕精灵
  const sprites = {};
  for (const e of EMOTIONS) {
    sprites[e.id] = makeGlowSprite(e.glow, 'rgba(255,255,255,0.85)');
  }

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.W = window.innerWidth;
    view.H = window.innerHeight;
    canvas.width = Math.round(view.W * view.dpr);
    canvas.height = Math.round(view.H * view.dpr);
    canvas.style.width = view.W + 'px';
    canvas.style.height = view.H + 'px';
    fitScale = Math.min(view.W / WORLD_W, view.H / WORLD_H) * 0.94;
    if (cam.scale <= 0) cam.scale = fitScale;
  }

  function worldToScreen(x, y) {
    return {
      x: (x - cam.x) * cam.scale + view.W / 2,
      y: (y - cam.y) * cam.scale + view.H / 2,
    };
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - view.W / 2) / cam.scale + cam.x,
      y: (sy - view.H / 2) / cam.scale + cam.y,
    };
  }

  function overview() {
    cam.x = WORLD_W / 2;
    cam.y = WORLD_H / 2;
    cam.scale = fitScale;
  }

  function zoomAt(sx, sy, factor) {
    const before = screenToWorld(sx, sy);
    cam.scale = clamp(cam.scale * factor, fitScale * 0.4, fitScale * 26);
    const after = screenToWorld(sx, sy);
    cam.x += before.x - after.x;
    cam.y += before.y - after.y;
  }

  function panBy(dx, dy) {
    cam.x -= dx / cam.scale;
    cam.y -= dy / cam.scale;
  }

  function drawBackground(ctx, time) {
    const { W, H } = view;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, BG_TOP);
    g.addColorStop(1, BG_BOTTOM);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 微弱银河雾
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const fog = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.7);
    fog.addColorStop(0, 'rgba(88,70,140,0.10)');
    fog.addColorStop(0.55, 'rgba(40,50,90,0.05)');
    fog.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 静态星尘（多层视差）
    for (const layer of dustLayers) {
      const offsetX = (cam.x - WORLD_W / 2) * layer.parallax;
      const offsetY = (cam.y - WORLD_H / 2) * layer.parallax;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of layer.pts) {
        const sx = (p.x - offsetX - cam.x) * cam.scale + W / 2;
        const sy = (p.y - offsetY - cam.y) * cam.scale + H / 2;
        if (sx < -8 || sx > W + 8 || sy < -8 || sy > H + 8) continue;
        const tw = 0.5 + 0.5 * Math.sin(time * p.s + p.p);
        ctx.globalAlpha = p.a * (0.6 + 0.4 * tw);
        ctx.fillStyle = '#cdd6ff';
        ctx.fillRect(sx, sy, p.r, p.r);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawClusterGlows(ctx, time, dim) {
    const { W, H } = view;
    const seen = new Set();
    for (const e of entries) {
      if (seen.has(e.emotion)) continue;
      seen.add(e.emotion);
      const meta = EMOTIONS.find((m) => m.id === e.emotion);
      if (!meta) continue;
      const c = clusterCenter(e.emotion);
      const p = worldToScreen(c.x, c.y);
      const r = (330 + seen.size * 18) * cam.scale * 0.9;
      if (p.x + r < -40 || p.x - r > W + 40 || p.y + r < -40 || p.y - r > H + 40) continue;
      const pulse = 0.85 + 0.15 * Math.sin(time * 0.25 + seen.size);
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      const a = (dim ? 0.09 : 0.15) * pulse;
      const base = parseRgba(meta.glow);
      grad.addColorStop(0, mixWithAlpha(base, a));
      grad.addColorStop(0.6, mixWithAlpha(base, a * 0.45));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      ctx.restore();
    }
  }

  function drawStars(ctx, time, dim) {
    const { W, H } = view;
    const n = entries.length;
    const zoomFactor = cam.scale / fitScale;
    const lodDots = n > 1600 && zoomFactor < 0.9;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of entries) {
      const p = worldToScreen(e.x, e.y);
      if (p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) continue;
      const sprite = sprites[e.emotion] || sprites.other;
      const h1 = hashSeed(e.id);
      const h2 = hashSeed(e.id + 's');
      const tw = 0.55 + 0.45 * Math.sin(time * (1.1 + (h1 % 100) / 90) + (h1 % 628) / 100);
      const size = clamp(2.6 * zoomFactor, 1.1, 16) * (0.8 + (h2 % 40) / 100);
      const alpha = (dim ? 0.4 : 0.85) * tw;
      if (lodDots) {
        ctx.globalAlpha = alpha * 0.8;
        ctx.fillStyle = e.color;
        ctx.fillRect(p.x - 0.5, p.y - 0.5, 1, 1);
      } else {
        const s = size * 4.2;
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite, p.x - s / 2, p.y - s / 2, s, s);
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, size * 0.3), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function hitTest(sx, sy) {
    const w = screenToWorld(sx, sy);
    const threshold = 26 / cam.scale;
    let best = null;
    let bestD = Infinity;
    for (const e of entries) {
      const dx = e.x - w.x;
      const dy = e.y - w.y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (best && bestD <= threshold * threshold) return best;
    return null;
  }

  function render(time, state = {}) {
    if (!running) return;
    const dim = !!state.dim;
    mainCtx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawBackground(mainCtx, time);
    drawClusterGlows(mainCtx, time, dim);
    drawStars(mainCtx, time, dim);
  }

  function startLoop(getEntries, getMode) {
    const loop = (t) => {
      if (!running) return;
      entries = getEntries();
      render(t / 1000, { dim: getMode() === 'launch' });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // 壁纸导出：2 倍分辨率静态渲染当前星系到离屏画布
  function exportWallpaper(scale = 2) {
    const out = document.createElement('canvas');
    const ow = WORLD_W * scale;
    const oh = WORLD_H * scale;
    out.width = ow;
    out.height = oh;
    const g = out.getContext('2d', { alpha: false });
    const savedView = { ...view };
    view.W = ow;
    view.H = oh;
    const oldCam = { ...cam };
    cam.x = WORLD_W / 2;
    cam.y = WORLD_H / 2;
    cam.scale = Math.min(ow / WORLD_W, oh / WORLD_H) * 0.96;
    const t0 = performance.now() / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    drawBackground(g, t0);
    drawClusterGlows(g, t0, false);
    drawStars(g, t0, false);
    // 暗角
    const vg = g.createRadialGradient(ow / 2, oh / 2, Math.min(ow, oh) * 0.35, ow / 2, oh / 2, Math.max(ow, oh) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, ow, oh);
    Object.assign(cam, oldCam);
    Object.assign(view, savedView);
    return out.toDataURL('image/png');
  }

  function destroy() {
    running = false;
  }

  resize();
  window.addEventListener('resize', resize);

  return {
    resize,
    overview,
    zoomAt,
    panBy,
    worldToScreen,
    screenToWorld,
    hitTest,
    render,
    startLoop,
    exportWallpaper,
    destroy,
    get cam() { return cam; },
    get size() { return { W: view.W, H: view.H }; },
  };
}
