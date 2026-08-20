// 发射仪式：文字 → 粒子聚形 → 爆炸飞散 → 飞向目标星位 → 凝聚闪光成星。
// 粒子上屏坐标绘制（lighter 加色），目标由调用方把世界坐标转成屏幕坐标传入。

const FONT_STACK = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';

function sampleTextParticles(text, width, height, color, whiteRatio) {
  const off = document.createElement('canvas');
  off.width = Math.max(4, Math.round(width));
  off.height = Math.max(4, Math.round(height));
  const g = off.getContext('2d');
  g.clearRect(0, 0, off.width, off.height);
  g.font = `600 ${Math.floor(off.height * 0.62)}px ${FONT_STACK}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(text, off.width / 2, off.height / 2);

  const data = g.getImageData(0, 0, off.width, off.height).data;
  const step = 2;
  const pts = [];
  for (let y = 0; y < off.height; y += step) {
    for (let x = 0; x < off.width; x += step) {
      const a = data[(y * off.width + x) * 4 + 3];
      if (a > 110) {
        const spark = Math.random() < whiteRatio;
        pts.push({
          x: x + (Math.random() - 0.5) * step,
          y: y + (Math.random() - 0.5) * step,
          color: spark ? '#ffffff' : color,
        });
      }
    }
  }
  return pts;
}

const PHASE = { SHIMMER: 0.55, EXPLODE: 0.9, HOME: 1.6, FLASH: 0.55 };

export function runLaunchCeremony(ctx, opts) {
  const { text, color, targetX, targetY, w, h, renderFrame } = opts;

  const maxTextW = Math.min(w * 0.74, 760);
  const fontSize = Math.max(52, Math.min(150, (maxTextW / Math.max(text.length, 1)) * 1.9));
  const tw = Math.min(maxTextW, fontSize * text.length * 0.98);
  const th = fontSize * 1.6;
  const centerX = w / 2;
  const centerY = h * 0.4;

  const particles = sampleTextParticles(text, tw, th, color, 0.16).map((p) => ({
    x: p.x - tw / 2 + centerX,
    y: p.y - th / 2 + centerY,
    sx: p.x - tw / 2 + centerX,
    sy: p.y - th / 2 + centerY,
    vx: 0,
    vy: 0,
    color: p.color,
    size: 0.8 + Math.random() * 1.6,
  }));

  if (particles.length < 160) {
    const need = 160 - particles.length;
    for (let i = 0; i < need; i++) {
      particles.push({
        x: centerX + (Math.random() - 0.5) * tw * 1.3,
        y: centerY + (Math.random() - 0.5) * th * 1.3,
        sx: centerX + (Math.random() - 0.5) * tw * 1.3,
        sy: centerY + (Math.random() - 0.5) * th * 1.3,
        vx: 0,
        vy: 0,
        color: Math.random() < 0.3 ? '#ffffff' : color,
        size: 0.7 + Math.random() * 1.3,
      });
    }
  }

  const total = PHASE.SHIMMER + PHASE.EXPLODE + PHASE.HOME + PHASE.FLASH;
  let elapsed = 0;
  let last = performance.now();
  let resolved = false;
  let flashK = 0;

  return new Promise((resolve) => {
    function step(now) {
      if (renderFrame) renderFrame(now / 1000);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      elapsed += dt;

      const shimmerEnd = PHASE.SHIMMER;
      const explodeEnd = shimmerEnd + PHASE.EXPLODE;
      const homeEnd = explodeEnd + PHASE.HOME;

      if (elapsed < shimmerEnd) {
        const k = elapsed / PHASE.SHIMMER;
        for (const p of particles) {
          p.x = p.sx + Math.sin(now * 0.006 + p.size * 13) * 1.6 * k;
          p.y = p.sy + Math.cos(now * 0.005 + p.size * 7) * 1.6 * k;
        }
      } else if (elapsed < explodeEnd) {
        for (const p of particles) {
          if (p.vx === 0 && p.vy === 0) {
            const a = Math.random() * Math.PI * 2;
            const sp = 90 + Math.random() * 380;
            p.vx = Math.cos(a) * sp;
            p.vy = Math.sin(a) * sp - 70;
          }
          p.vx *= 0.93;
          p.vy = p.vy * 0.93 + 70 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
        }
      } else if (elapsed < homeEnd) {
        const k = (elapsed - explodeEnd) / PHASE.HOME;
        for (const p of particles) {
          p.x += (targetX - p.x) * 0.085 + (Math.random() - 0.5) * 2.6;
          p.y += (targetY - p.y) * 0.085 + (Math.random() - 0.5) * 2.6;
          p.size = Math.max(0.12, p.size * 0.975);
        }
        // 到后期粒子渐隐，让「凝聚」感更强
      } else {
        flashK = Math.min(1, (elapsed - homeEnd) / PHASE.FLASH);
        for (const p of particles) {
          p.size = Math.max(0, p.size * 0.9);
        }
      }

      draw(ctx, particles, {
        targetX, targetY,
        phase: elapsed < homeEnd ? 'fly' : 'flash',
        flashK,
      }, w, h);

      if (elapsed >= total && !resolved) {
        resolved = true;
        resolve();
        return;
      }
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
}

function draw(ctx, particles, state, w, h) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // home 后段粒子渐隐
  for (const p of particles) {
    const fade = state.phase === 'fly' ? 1 : Math.max(0, 1 - state.flashK * 1.4);
    if (fade <= 0) continue;
    ctx.globalAlpha = fade * 0.9;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.1, p.size), 0, Math.PI * 2);
    ctx.fill();
  }
  // 凝聚闪光：一圈扩散的星芒
  if (state.phase === 'flash') {
    const r = 12 + state.flashK * 90;
    const alpha = 0.9 * (1 - state.flashK);
    const grad = ctx.createRadialGradient(state.targetX, state.targetY, 0, state.targetX, state.targetY, Math.max(r, 1));
    grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
    grad.addColorStop(0.4, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(state.targetX, state.targetY, Math.max(r, 1), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
