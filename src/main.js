import './style.css';
import { createStore, MAX_TEXT, STORAGE_KEY } from './store.js';
import { createActivity } from './activity.js';
import { createRenderer } from './render.js';
import { createAudioEngine } from './audio.js';
import { runLaunchCeremony } from './ceremony.js';
import { EMOTIONS, detectEmotion } from './emotion.js';
import { placeStar, clusterCenter } from './layout.js';

const $ = (id) => document.getElementById(id);

const store = createStore();
const activity = createActivity();
const audio = createAudioEngine();
const canvas = $('space');
const renderer = createRenderer(canvas, { onSelect: null });

let mode = 'launch'; // 'launch' | 'galaxy'
let busy = false;
let selectedId = null;
let drag = null;
let pinchDist = 0;

// ---------- 工具函数 ----------
function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  el.classList.remove('show');
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.classList.add('hidden'), 400);
  }, ms);
}

function updateStats() {
  const s = store.stats();
  $('stat-total').textContent = s.total;
  $('stat-chars').textContent = s.chars;
  document.body.dataset.stars = String(s.total);
  document.body.dataset.emotions = Object.entries(s.counts).map(([k, v]) => k + ':' + v).join(',');
  const box = $('stat-emotions');
  box.innerHTML = '';
  for (const e of EMOTIONS) {
    const row = document.createElement('div');
    row.className = 'stat-emotion';
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = e.color;
    dot.style.boxShadow = `0 0 8px ${e.color}`;
    const label = document.createElement('span');
    label.textContent = e.label;
    const num = document.createElement('b');
    num.textContent = s.counts[e.id] || 0;
    row.append(dot, label, num);
    box.appendChild(row);
  }
}

function setMode(next) {
  mode = next;
  document.body.dataset.mode = mode;
  const galaxyBtn = $('btn-galaxy');
  if (mode === 'galaxy') {
    galaxyBtn.textContent = '发射台';
    $('galaxy-ui').classList.remove('hidden');
    $('launch-ui').classList.add('hidden');
    renderer.overview();
    const entries = store.load();
    $('empty-state').classList.toggle('hidden', entries.length > 0);
  } else {
    galaxyBtn.textContent = '我的星系';
    $('galaxy-ui').classList.add('hidden');
    $('launch-ui').classList.remove('hidden');
    closeCard();
    renderer.overview();
  }
  updateStats();
}

function updateLaunchBtn() {
  const text = $('nonsense').value;
  $('btn-launch').disabled = busy || !text.trim();
  $('btn-launch').classList.toggle('busy', busy);
  $('launch-label').textContent = busy ? '发射中' : '发射';
}

function closeCard() {
  selectedId = null;
  $('star-card').classList.add('hidden');
}

function showCard(entry) {
  selectedId = entry.id;
  $('card-dot').style.background = entry.color;
  $('card-dot').style.boxShadow = `0 0 10px ${entry.color}`;
  const meta = EMOTIONS.find((e) => e.id === entry.emotion);
  $('card-emotion').textContent = meta ? meta.label : '其他';
  const d = new Date(entry.createdAt);
  const pad = (n) => String(n).padStart(2, '0');
  $('card-date').textContent = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  $('card-text').textContent = entry.text;
  $('star-card').classList.remove('hidden');
}

// ---------- 发射仪式 ----------
async function launch() {
  if (busy) return;
  const text = $('nonsense').value.trim();
  if (!text) return;
  const plan = store.planEntry(text);
  if (!plan) return;
  busy = true;
  updateLaunchBtn();
  audio.unlock();
  audio.launch();
  setTimeout(() => audio.shimmer(), 350);

  const { W, H } = renderer.size;
  const target = renderer.worldToScreen(plan.x, plan.y);
  const color = EMOTIONS.find((e) => e.id === plan.emotion).color;

  await runLaunchCeremony(canvas.getContext('2d'), {
    text: plan.text, color, targetX: target.x, targetY: target.y, w: W, h: H,
    renderFrame: (t) => renderer.render(t, { dim: true }),
  });

  const entry = store.addEntry(plan);
  busy = false;
  $('nonsense').value = '';
  $('char-count').textContent = '0';
  updateLaunchBtn();
  updateStats();
  audio.form();
  toast('已化作一颗星 ✦ 星云更亮了');
}

// ---------- 星系交互 ----------
function onPointerDown(e) {
  if (mode !== 'galaxy') return;
  renderer.markInteracting();
  if (e.target !== canvas) return;
  drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
  pinchDist = 0;
  if (e.pointerType === 'touch' && e.touches && e.touches.length === 2) {
    pinchDist = dist(e.touches[0], e.touches[1]);
  }
}

function onPointerMove(e) {
  if (mode !== 'galaxy') return;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    renderer.panBy(dx, dy);
    if (pinchDist > 0 && e.touches && e.touches.length === 2) {
      const d = dist(e.touches[0], e.touches[1]);
      renderer.zoomAt(e.clientX, e.clientY, d / pinchDist);
      pinchDist = d;
    }
  } else if (!drag) {
    const hit = renderer.hitTest(e.clientX, e.clientY);
    canvas.style.cursor = hit ? 'pointer' : 'grab';
  }
}

function onPointerUp(e) {
  if (mode !== 'galaxy') return;
  if (drag && drag.id === e.pointerId) {
    const wasClick = !drag.moved;
    drag = null;
    if (wasClick) {
      const hit = renderer.hitTest(e.clientX, e.clientY);
      if (hit) {
        audio.select();
        showCard(hit);
      } else {
        closeCard();
      }
    }
  }
}

function dist(a, b) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function onWheel(e) {
  if (mode !== 'galaxy') return;
  renderer.markInteracting();
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  renderer.zoomAt(e.clientX, e.clientY, factor);
}

// ---------- 数据工具 ----------
function download(name, dataUrl) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function exportData() {
  const json = store.exportJSON();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  download(`nonsense-galaxy-${new Date().toISOString().slice(0, 10)}.json`, url);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast('已导出备份 ✦');
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const added = store.importJSON(String(reader.result || ''));
    updateStats();
    toast(added > 0 ? `已合并 ${added} 颗星 ✦` : '没有发现新星星');
  };
  reader.readAsText(file);
}

function exportWallpaper() {
  try {
    const url = renderer.exportWallpaper(2);
    download(`nonsense-galaxy-壁纸-${new Date().toISOString().slice(0, 10)}.png`, url);
    toast('壁纸已生成 ✦');
  } catch {
    toast('壁纸生成失败');
  }
}

function confirmClear() {
  $('confirm-text').textContent = '确定要清空整个星系吗？所有星星都会消失，此操作不可撤销。';
  $('confirm-overlay').classList.remove('hidden');
  $('confirm-ok').onclick = () => {
    store.clearAll();
    $('confirm-overlay').classList.add('hidden');
    updateStats();
    setMode('launch');
    toast('宇宙已归零');
    audio.clear();
  };
  $('confirm-cancel').onclick = () => $('confirm-overlay').classList.add('hidden');
}

// ---------- 宇宙活跃度 ----------
function setupActivityUI() {
  const ranges = Array.from(document.querySelectorAll('.activity-range'));
  const vals = Array.from(document.querySelectorAll('.activity-val'));
  const sync = () => {
    const v = activity.get();
    for (const r of ranges) if (Number(r.value) !== v) r.value = String(v);
    for (const el of vals) el.textContent = String(v);
  };
  for (const r of ranges) {
    r.addEventListener('input', () => {
      activity.set(Number(r.value));
      sync();
    });
  }
  sync();
  $('btn-activity').addEventListener('click', (e) => {
    e.stopPropagation();
    $('activity-pop').classList.toggle('hidden');
    audio.click();
  });
}

// ---------- 声音开关 ----------
function syncSoundUI() {
  $('btn-sound').textContent = audio.soundOn ? '🔊' : '🔇';
  $('btn-music').textContent = audio.musicOn ? '♪' : '∅';
  $('btn-music').classList.toggle('off', !audio.musicOn);
}

// ---------- 自检 ----------
async function runSelfTest() {
  const results = [];
  const check = (name, ok) => results.push({ name, ok });

  check('情绪识别: 愤怒', detectEmotion('气死我了，太离谱了') === 'anger');
  check('情绪识别: 疲惫', detectEmotion('今天加班到凌晨，好累') === 'tired');
  check('情绪识别: 焦虑', detectEmotion('明天要面试，压力好大') === 'anxious');
  check('情绪识别: 委屈', detectEmotion('被误解了，好委屈想哭') === 'sad');
  check('情绪识别: 烦躁', detectEmotion('烦死了，一直有人吵') === 'annoyed');
  check('情绪识别: 孤独', detectEmotion('一个人吃饭，好孤单') === 'lonely');
  check('情绪识别: 无奈', detectEmotion('算了，没办法，认命吧') === 'helpless');
  check('情绪识别: 其他', detectEmotion('今天天气不错') === 'other');

  const mem = { map: {}, getItem(k) { return this.map[k] || null; }, setItem(k, v) { this.map[k] = String(v); }, removeItem(k) { delete this.map[k]; } };
  const s = createStore(mem);
  const p = s.planEntry('测试一句废话');
  const e = s.addEntry(p);
  check('存储: 落库', e && e.id === p.id && e.x === p.x && e.y === p.y);
  const loaded = s.load();
  check('存储: 回读', loaded.length === 1 && loaded[0].text === '测试一句废话');
  s.removeEntry(e.id);
  check('存储: 删除', s.load().length === 0);
  s.addEntry(p);
  const added = s.importJSON(JSON.stringify([p]));
  check('导入: 去重', added === 0 && s.load().length === 1);
  s.clearAll();
  check('存储: 清空', s.load().length === 0);

  const { createActivity, clampActivity, meteorIntervalSec } = await import('./activity.js');
  const am = { map: {}, getItem(k) { return this.map[k] || null; }, setItem(k, v) { this.map[k] = String(v); }, removeItem(k) { delete this.map[k]; } };
  const act = createActivity(am);
  act.set(90);
  check('活跃度: 持久化', createActivity(am).get() === 90);
  check('活跃度: 钳制', clampActivity(150) === 100 && clampActivity(-1) === 0);
  check('活跃度: 流星频率', meteorIntervalSec(100) < meteorIntervalSec(50));
  // 页面滑块联动：把发射台滑杆设为 100，弹层滑杆应同步
  const launchRange = document.getElementById('launch-activity-slider');
  const popRange = document.getElementById('pop-activity-slider');
  launchRange.value = '100';
  launchRange.dispatchEvent(new Event('input', { bubbles: true }));
  check('滑杆: 双入口联动', popRange.value === '100' && activity.get() === 100);
  check('滑杆: 数值显示', document.getElementById('launch-activity-val').textContent === '100'
    && document.getElementById('pop-activity-val').textContent === '100');

  const c1 = clusterCenter('anger');
  const c2 = clusterCenter('tired');
  check('布局: 星团不同', c1.x !== c2.x || c1.y !== c2.y);
  const a = placeStar('anger', 'id-1', 0);
  const b = placeStar('anger', 'id-1', 0);
  check('布局: 确定性', a.x === b.x && a.y === b.y);

  const ok = results.filter((r) => r.ok).length;
  const el = $('selftest');
  el.innerHTML = `<b>自检 ${ok}/${results.length} 通过</b><br>` + results.map((r) => `${r.ok ? '✓' : '✗'} ${r.name}`).join('<br>')
    + '<br><span style="opacity:.7">宇宙活跃度已调至 100 用于演示动态背景，可随时滑回。</span>';
  el.classList.remove('hidden');
}

// ---------- 事件绑定 ----------
function bindEvents() {
  $('nonsense').addEventListener('input', () => {
    const v = $('nonsense').value;
    $('char-count').textContent = v.length;
    updateLaunchBtn();
  });
  $('nonsense').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      launch();
    }
  });
  $('btn-launch').addEventListener('click', () => { audio.click(); launch(); });
  $('btn-galaxy').addEventListener('click', () => { audio.click(); setMode(mode === 'galaxy' ? 'launch' : 'galaxy'); });
  $('btn-back-empty').addEventListener('click', () => setMode('launch'));

  $('btn-stats').addEventListener('click', () => {
    $('stats-panel').classList.toggle('hidden');
    audio.click();
  });
  $('btn-tools').addEventListener('click', () => {
    $('tools').classList.toggle('hidden');
    audio.click();
  });
  $('btn-sound').addEventListener('click', () => {
    audio.unlock();
    audio.setSound(!audio.soundOn);
    syncSoundUI();
    audio.click();
  });
  $('btn-music').addEventListener('click', () => {
    audio.unlock();
    audio.setMusic(!audio.musicOn);
    syncSoundUI();
  });

  $('card-close').addEventListener('click', closeCard);
  $('card-delete').addEventListener('click', () => {
    if (!selectedId) return;
    store.removeEntry(selectedId);
    closeCard();
    updateStats();
    audio.remove();
    toast('一颗星已熄灭');
  });

  $('tool-export').addEventListener('click', () => { exportData(); $('tools').classList.add('hidden'); });
  $('tool-import').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) importData(f);
    e.target.value = '';
    $('tools').classList.add('hidden');
  });
  $('tool-wallpaper').addEventListener('click', () => { exportWallpaper(); $('tools').classList.add('hidden'); });
  $('tool-clear').addEventListener('click', () => { confirmClear(); $('tools').classList.add('hidden'); });

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!$('star-card').classList.contains('hidden')) closeCard();
      else if (mode === 'galaxy') setMode('launch');
    }
  });
  // 触摸双指缩放
  canvas.addEventListener('touchmove', (e) => {
    if (mode !== 'galaxy' || !drag || e.touches.length < 2) return;
    const d = dist(e.touches[0], e.touches[1]);
    if (pinchDist > 0) {
      renderer.zoomAt(e.clientX, e.clientY, d / pinchDist);
    }
    pinchDist = d;
  }, { passive: true });

  // 首次点击解锁音频
  window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

  // 统计面板外点击关闭
  document.addEventListener('click', (e) => {
    if (!$('stats-panel').classList.contains('hidden') && !$('stats-panel').contains(e.target) && e.target.id !== 'btn-stats') {
      $('stats-panel').classList.add('hidden');
    }
    if (!$('tools').classList.contains('hidden') && !$('tools').contains(e.target) && e.target.id !== 'btn-tools') {
      $('tools').classList.add('hidden');
    }
    if (!$('activity-pop').classList.contains('hidden') && !$('activity-pop').contains(e.target) && e.target.id !== 'btn-activity') {
      $('activity-pop').classList.add('hidden');
    }
  });
}

// ---------- 启动 ----------
function init() {
  bindEvents();
  setupActivityUI();
  updateStats();
  syncSoundUI();
  updateLaunchBtn();
  setMode('launch');
  renderer.startLoop(() => store.load(), () => mode);
  if (new URLSearchParams(location.search).has('selftest')) {
    runSelfTest();
  }
}

init();

// QA/调试钩子：暴露内部状态便于自检与排查
window.__ngDebug = { store, renderer, getMode: () => mode };
