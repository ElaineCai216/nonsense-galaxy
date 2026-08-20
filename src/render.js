// 星系渲染：Canvas 2D 加色混合（additive glow）+ 多层视差 + LOD。
// v2 动态背景：星尘漂移、极光光斑流动、流星划过、星团光晕呼吸缓旋、镜头呼吸。
// 全部动态强度由「宇宙活跃度」驱动（activity.js）。

import { WORLD_W, WORLD_H, clusterCenter, hashSeed, mulberry32, clamp } from './layout.js';
import { EMOTIONS } from './emotion.js';
import { createActivity, motionScale, meteorIntervalSec, breathAmpPx } from './activity.js';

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

function wrap(v, n) {
  return ((v % n) + n) % n;
}

export function createRenderer(canvas, opts = {}) {
  const mainCtx = canvas.getContext('2d', { alpha: false });
  const activity = createActivity();
  const view = { W: 0, H: 0, dpr: 1 };
  const cam = { x: WORLD_W / 2, y: WORLD_H / 2, scale: 1 };
  let fitScale = 1;
  let entries = [];
  let running = true;
  let currentTime = 0;
  let lastTime = 0;
  let interacting = false;
  let interactUntil = 0;

  // 静态星尘（确定性生成，多层视差 + 缓慢漂移）
  const dustLayers = [];
  for (let layer = 0; layer < 3; layer++) {
    const rand = mulberry32(hashSeed('dust' + layer));
    const n = 260;
    const pts = [];
    for (let i = 0; i < n; i++) {
      pts.push({
        x: rand() * WORLD_W,
        y: rand() * WORLD_H,
        dx: (rand() - 0.5) * 10,   // 漂移速度（世界单位/秒）
        dy: (rand() - 0.5) * 7,
        r: 0.6 + rand() * 1.4,
        a: 0.12 + rand() * (0.28 - layer * 0.06),
        p: rand() * Math.PI * 2,
        s: 0.4 + rand() * 1.4,
      });
    }
    dustLayers.push({ parallax: 0.12 + layer * 0.16, pts });
  }

  // 大尺度极光光斑（背景缓慢漂移）
  const auroras = [];
  {
    const rand = mulberry32(hashSeed('aurora'));
    for (let i = 0; i < 2; i++) {
      auroras.push({
        cx: WORLD_W * (0.22 + rand() * 0.56),
        cy: WORLD_H * (0.24 + rand() * 0.52),
        r: 420 + rand() * 420,
        color: i === 0 ? 'rgba(120,104,224,0.10)' : 'rgba(64,180,190,0.08)',
        speed: 0.05 + rand() * 0.05,
        phase: rand() * Math.PI * 2,
        orbit: 90 + rand() * 160,
      });
    }
  }

  // 流星（屏幕空间）
  const meteors = [];
  let nextMeteorAt = 0;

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

  function markInteracting() {
    interacting = true;
    interactUntil = performance.now() + 600;
  }

  function breath() {
    const amp = (interacting ? 0 : breathAmpPx(activity.get()));
    if (amp <= 0) return { x: 0, y: 0 };
    return {
      x: Math.sin(currentTime * 0.22) * amp,
      y: Math.cos(currentTime * 0.27) * amp * 0.7,
    };
  }

  function worldToScreen(x, y) {
    const b = breath();
    return {
      x: (x - cam.x) * cam.scale + view.W / 2 + b.x,
      y: (y - cam.y) * cam.scale + view.H / 2 + b.y,
    };
  }

  function screenToWorld(sx, sy) {
    const b = breath();
    return {
      x: (sx - view.W / 2 - b.x) / cam.scale + cam.x,
      y: (sy - view.H / 2 - b.y) / cam.scale + cam.y,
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
    const flow = motionScale(activity.get());
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, BG_TOP);
    g.addColorStop(1, BG_BOTTOM);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 微弱银河雾
    const fog = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.7);
    fog.addColorStop(0, 'rgba(88,70,140,0.10)');
    fog.addColorStop(0.55, 'rgba(40,50,90,0.05)');
    fog.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, W, H);

    // 极光光斑：大尺度缓慢漂移 + 呼吸
    for (let i = 0; i < auroras.length; i++) {
      const au = auroras[i];
      const t = time * au.speed * (0.6 + flow) + au.phase;
      const wx = wrap(au.cx + Math.cos(t) * au.orbit, WORLD_W);
      const wy = wrap(au.cy + Math.sin(t * 0.8) * au.orbit * 0.6, WORLD_H);
      const parallax = 0.05 + i * 0.05;
      const sx = (wx - (cam.x - WORLD_W / 2) * parallax - cam.x) * cam.scale + W / 2;
      const sy = (wy - (cam.y - WORLD_H / 2) * parallax - cam.y) * cam.scale + H / 2;
      const r = au.r * cam.scale * (1 + 0.08 * Math.sin(t * 1.4));
      if (sx + r < -60 || sx - r > W + 60 || sy + r < -60 || sy - r > H + 60) continue;
      const base = parseRgba(au.color);
      const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      grad.addColorStop(0, mixWithAlpha(base, 1));
      grad.addColorStop(0.7, mixWithAlpha(base, 0.4));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }

    // 静态星尘（多层视差 + 漂移）
    for (const layer of dustLayers) {
      const offsetX = (cam.x - WORLD_W / 2) * layer.parallax;
      const offsetY = (cam.y - WORLD_H / 2) * layer.parallax;
      const drift = flow * 0.55;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const p of layer.pts) {
        const px = wrap(p.x + p.dx * time * drift, WORLD_W);
        const py = wrap(p.y + p.dy * time * drift, WORLD_H);
        const sx = (px - offsetX - cam.x) * cam.scale + W / 2;
        const sy = (py - offsetY - cam.y) * cam.scale + H / 2;
        if (sx < -8 || sx > W + 8 || sy < -8 || sy > H + 8) continue;
        const tw = 0.5 + 0.5 * Math.sin(time * p.s + p.p);
        ctx.globalAlpha = p.a * (0.6 + 0.4 * tw);
        ctx.fillStyle = '#cdd6ff';
        ctx.fillRect(sx, sy, p.r, p.r);
      }
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawClusterGlows(ctx, time, dim) {
    const { W, H } = view;
    const flow = motionScale(activity.get());
    const seen = new Set();
    for (const e of entries) {
      if (seen.has(e.emotion)) continue;
      seen.add(e.emotion);
      const meta = EMOTIONS.find((m) => m.id === e.emotion);
      if (!meta) continue;
      const c = clusterCenter(e.emotion);
      // 光晕中心绕星团中心缓旋，半径呼吸
      const orbitR = 16 + flow * 22;
      const gx = c.x + Math.cos(time * 0.18 + seen.size * 1.7) * orbitR;
      const gy = c.y + Math.sin(time * 0.15 + seen.size * 1.3) * orbitR * 0.6;
      const p = worldToScreen(gx, gy);
      const breathe = 0.9 + 0.1 * Math.sin(time * 0.4 + seen.size * 2.1);
      const r = (330 + seen.size * 18) * cam.scale * 0.9 * breathe;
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
    const vib = 0.35 + 0.25 * motionScale(activity.get());
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const e of entries) {
      const p = worldToScreen(e.x, e.y);
      if (p.x < -40 || p.x > W + 40 || p.y < -40 || p.y > H + 40) continue;
      const sprite = sprites[e.emotion] || sprites.other;
      const h1 = hashSeed(e.id);
      const h2 = hashSeed(e.id + 's');
      const tw = (1 - vib) + vib * Math.sin(time * (1.1 + (h1 % 100) / 90) + (h1 % 628) / 100);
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

  function spawnMeteor(time) {
    const { W, H } = view;
    const flow = motionScale(activity.get());
    // 从上方/侧边随机出现，斜向划过
    const fromLeft = Math.random() < 0.5;
    const x0 = fromLeft ? -20 : W + 20;
    const y0 = H * (0.08 + Math.random() * 0.45);
    const speed = (520 + Math.random() * 380) * (0.6 + flow * 0.6);
    const angle = fromLeft
      ? Math.PI * (0.18 + Math.random() * 0.16)
      : Math.PI * (0.68 + Math.random() * 0.14);
    meteors.push({
      x: x0,
      y: y0,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      speed,
      life: 1.1 + Math.random() * 0.5,
      maxLife: 1.6,
    });
  }

  function updateMeteors(dt, time) {
    const a = activity.get();
    if (a <= 0) {
      meteors.length = 0;
      nextMeteorAt = Infinity;
      return;
    }
    if (time >= nextMeteorAt && meteors.length < 4) {
      spawnMeteor(time);
      nextMeteorAt = time + meteorIntervalSec(a) * (0.6 + Math.random() * 0.8);
    }
    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.life -= dt;
      if (m.life <= 0) meteors.splice(i, 1);
    }
  }

  function drawMeteors(ctx) {
    if (!meteors.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const m of meteors) {
      const t = 1 - m.life / m.maxLife;
      const alpha = Math.sin(Math.PI * Math.min(1, t * 1.7)) * 0.9;
      const len = Math.hypot(m.vx, m.vy) || 1;
      const ux = m.vx / len;
      const uy = m.vy / len;
      const tailLen = Math.min(170, m.speed * 0.17);
      const gx = m.x - ux * tailLen;
      const gy = m.y - uy * tailLen;
      const grad = ctx.createLinearGradient(gx, gy, m.x, m.y);
      grad.addColorStop(0, 'rgba(200,220,255,0)');
      grad.addColorStop(1, `rgba(226,235,255,${alpha})`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(m.x, m.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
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
    const dt = lastTime ? Math.min(time - lastTime, 0.05) : 0.016;
    lastTime = time;
    currentTime = time;
    if (interacting && performance.now() > interactUntil) interacting = false;
    updateMeteors(dt, time);
    mainCtx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawBackground(mainCtx, time);
    drawClusterGlows(mainCtx, time, dim);
    drawStars(mainCtx, time, dim);
    drawMeteors(mainCtx);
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
    const savedTime = currentTime;
    view.W = ow;
    view.H = oh;
    currentTime = performance.now() / 1000;
    const oldCam = { ...cam };
    cam.x = WORLD_W / 2;
    cam.y = WORLD_H / 2;
    cam.scale = Math.min(ow / WORLD_W, oh / WORLD_H) * 0.96;
    const t0 = currentTime;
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
    currentTime = savedTime;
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
    markInteracting,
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
