// Draws a sight file on a canvas. Coordinates in a sight file are fractions of the
// screen height from the center, or mils when "thousandth" is on.
import { parseBlk } from './core.js';

const MIL = 0.00467;   // one mil as a fraction of the screen height, measured in the sight menu
const RANGE = 0.0001;  // drop per meter in the sight menu; the real drop depends on the shell

const nums = (v) => String(v).split(',').map(Number);
const yes = (v) => /^(yes|true|on|1)$/i.test(v || '');
const css = ([r, g, b, a = 255]) => `rgba(${r},${g},${b},${a / 255})`;

export function buildSight(text) {
  const root = parseBlk(text), top = {}, shapes = [], hor = [], dist = [];
  const props = (node) => {
    const o = { bare: [] };
    for (const i of node.items) if (i.type) { o[i.name] = i.value; o.bare.push(i); }
    return o;
  };
  for (const item of root.items) {
    if (item.type) { top[item.name] = item.value; continue; }
    if (item.name === 'crosshair_hor_ranges') for (const i of item.items) i.type && hor.push(nums(i.value));
    if (item.name === 'crosshair_distances') for (const i of item.items) i.type && dist.push(nums(i.value));
    const kind = { drawLines: 'line', drawQuads: 'quad', drawTexts: 'text', drawCircles: 'circle' }[item.name];
    if (!kind) continue;
    for (const node of item.items) {
      if (node.type) continue;
      const p = props(node), color = p.color ? nums(p.color) : null;
      const s = { kind, unit: yes(p.thousandth) ? MIL : 1, color: color && color[3] !== 0 ? color : null };
      if (kind === 'line') s.p = nums(p.line);
      else if (kind === 'quad') s.p = [p.tl, p.tr, p.br, p.bl].map((v) => nums(v || '0,0'));
      else if (kind === 'text') { s.p = nums(p.pos || '0,0'); s.text = p.text || ''; s.size = +p.size || 1; s.align = +p.align || 0; }
      else { s.p = nums(p.pos || '0,0'); s.d = +p.diameter || 0; s.seg = nums(p.segment || '0,360'); s.size = +p.size || 1; }
      shapes.push(s);
    }
  }
  return { top, shapes, hor, dist };
}

const SKY = {
  day: ['#4e7fae', '#a9c4d8', '#6d6a55', '#4c4a3b'], light: ['#131a26', '#2a3443', '#171a18', '#0e100f'],
  nv: ['#0d2a12', '#1d5a26', '#12361a', '#0a1f0e'], thermal: ['#1b1b1b', '#4a4a4a', '#6b6b6b', '#3a3a3a'],
};

function scene(ctx, w, h, mode) {
  const [a, b, c, d] = SKY[mode];
  let g = ctx.createLinearGradient(0, 0, 0, h * 0.56);
  g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  g = ctx.createLinearGradient(0, h * 0.5, 0, h);
  g.addColorStop(0, c); g.addColorStop(1, d);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, h);
  for (let i = 0; i <= 40; i++) ctx.lineTo(w * i / 40, h * (0.545 + 0.018 * Math.sin(i * 0.55) + 0.01 * Math.sin(i * 1.7)));
  ctx.lineTo(w, h); ctx.fill();
}

/** hud: Map of setup keys, used for the texts the game draws next to the reticle. */
export function drawSight(canvas, sight, { mode = 'day', color = [0, 0, 0, 255], hud = null, reload = false } = {}) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  scene(ctx, w, h, mode);
  const cx = w / 2, cy = h / 2, main = css(color);
  if (sight) {
    const { top, shapes, hor, dist } = sight;
    const fontMul = +top.fontSizeMult || 1, lw = Math.max(0.6, h / 1100 * (+top.lineSizeMult || 1));
    const font = (size) => `${Math.max(1, size * 0.0145 * h)}px "Segoe UI",Roboto,"Noto Sans",Arial,sans-serif`;
    const line = (x1, y1, x2, y2) => { ctx.moveTo(cx + x1 * h, cy + y1 * h); ctx.lineTo(cx + x2 * h, cy + y2 * h); };
    ctx.lineWidth = lw; ctx.strokeStyle = ctx.fillStyle = main;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.beginPath();
    const wide = w / h / 2;
    if (top.drawCentralLineVert === undefined || yes(top.drawCentralLineVert)) line(0, -0.5, 0, 0.5);
    if (top.drawCentralLineHorz === undefined || yes(top.drawCentralLineHorz)) line(-wide, 0, wide, 0);
    const [big, small] = nums(top.crosshairHorVertSize || '3, 2');
    ctx.font = font(fontMul);
    for (const [mil, label] of hor) {
      const s = (label ? big : small) * MIL;
      line(mil * MIL, -s, mil * MIL, s);
      if (label) ctx.fillText(Math.abs(label), cx + mil * MIL * h, cy - (s + 0.012) * h);
    }
    const tick = Math.max(...nums(top.crosshairDistHorSizeAdditional || '0.005, 0.003')) * 0.7;
    for (const [m] of dist) line(-tick, m * RANGE, tick, m * RANGE);
    ctx.stroke();
    let last = null;
    const use = (c) => { const k = c ? css(c) : main; if (k !== last) { ctx.strokeStyle = ctx.fillStyle = k; last = k; } };
    for (const s of shapes) {
      use(s.color);
      const u = s.unit;
      if (s.kind === 'line') { ctx.beginPath(); line(s.p[0] * u, s.p[1] * u, s.p[2] * u, s.p[3] * u); ctx.stroke(); }
      else if (s.kind === 'quad') {
        ctx.beginPath();
        s.p.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](cx + x * u * h, cy + y * u * h));
        ctx.closePath(); ctx.fill();
      } else if (s.kind === 'text') {
        ctx.font = font(fontMul * s.size);
        ctx.textAlign = ['center', 'left', 'right'][s.align] || 'center';
        ctx.fillText(s.text, cx + s.p[0] * u * h, cy + s.p[1] * u * h);
      } else {
        ctx.lineWidth = lw * s.size;
        ctx.beginPath();
        ctx.arc(cx + s.p[0] * u * h, cy + s.p[1] * u * h, Math.max(0, s.d / 2 * u * h), (s.seg[0] - 90) * Math.PI / 180, (s.seg[1] - 90) * Math.PI / 180);
        ctx.stroke();
        ctx.lineWidth = lw;
      }
    }
  }
  if (!hud) return;

  // The indicators, drawn like the game does it. Positions are on a 1920x1080 screen.
  const k = h / 1080, at = (block) => { const [x, y] = nums(hud.get(`${block}/position:p2`)); return [cx + (x - 960) * k, y * k]; };
  const shown = (block) => hud.get(`${block}/visible:b`) === 'yes';
  const paint = (key) => { ctx.fillStyle = ctx.strokeStyle = css(nums(hud.get(key + ':c'))); };
  reload &&= shown('gunReady') && hud.get('gunReady/gunReadyReloadCountdownVisible:b') === 'yes';
  const TEXT = { day: 'textColor', light: 'lightTextColor', nv: 'nightVisionTextColor', thermal: 'thermalTextColor' }[mode];
  const BACK = { day: 'bgColor', light: 'lightBgColor', nv: 'nightVisionBgColor', thermal: 'thermalBgColor' }[mode];
  const PLAIN = { day: 'color', light: 'lightColor', nv: 'nvColor', thermal: 'thermalColor' }[mode];
  ctx.textBaseline = 'top';
  ctx.lineWidth = 2 * k;
  // [block, sample, width, height]. The background of the range follows the text, the other one fills the box.
  for (const [block, text, bw, bh] of [['rangefinder', '1234', 90, 0], ['bulletType', 'APFSDS', 120, 40]]) {
    if (!shown(block) || (reload && block === 'rangefinder')) continue;
    const [x, y] = at(block), px = hud.get(`${block}/textSize:i`) * k;
    ctx.font = `${px}px "Segoe UI",Roboto,"Noto Sans",Arial,sans-serif`;
    const width = ctx.measureText(text).width, left = x + (bw * k - width) / 2, top = bh ? y + (bh * k - px) / 2 : y;
    ctx.textAlign = 'left';
    paint(`${block}/${BACK}`);
    if (bh) ctx.fillRect(x, y, bw * k, bh * k); else ctx.fillRect(left - 10 * k, y - 5 * k, width + 20 * k, px + 10 * k);
    paint(`${block}/${TEXT}`);
    ctx.fillText(text, left, top);
  }
  // The game shows the mark for a loaded gun and the countdown for a reload, never both. The range
  // is hidden with the countdown, because their boxes are often next to each other.
  if (shown('gunReady')) {
    const [x, y] = at('gunReady');
    if (reload) {
      ctx.font = `${hud.get('gunReady/textSize:i') * k}px "Segoe UI",Roboto,"Noto Sans",Arial,sans-serif`;
      ctx.textAlign = 'left';
      paint(`gunReady/${PLAIN}`);
      ctx.fillText('1.2', x + 10 * k, y);
    } else if (hud.get('gunReady/gunReadyMarkVisible:b') === 'yes') {
      ctx.fillStyle = '#0f0'; ctx.strokeStyle = '#000';
      ctx.beginPath(); ctx.arc(x + 24 * k, y + 15 * k, 10 * k, 0, 7); ctx.fill(); ctx.stroke();
    }
  }
  const path = (...p) => { ctx.beginPath(); p.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](x, y)); };
  if (shown('turret')) {
    const [x0, y] = at('turret'), x = x0 + 20 * k;
    paint(`turret/${PLAIN}`);
    path([x, y], [x + 20 * k, y + 10 * k], [x + 20 * k, y + 70 * k], [x - 20 * k, y + 70 * k], [x - 20 * k, y + 10 * k]); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y + 35 * k, 19 * k, 0, 7); ctx.stroke();
    path([x, y + 16 * k], [x, y - 24 * k]); ctx.stroke();
  }
  if (shown('fov')) {
    paint(`fov/${PLAIN}`);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = cx + sx * 480 * k, y = cy + sy * 270 * k;
      path([x - sx * 40 * k, y], [x, y], [x, y - sy * 40 * k]); ctx.stroke();
    }
  }
}
