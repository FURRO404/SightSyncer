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
export function drawSight(canvas, sight, { mode = 'day', color = [0, 0, 0, 255], hud = null } = {}) {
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
  const TEXT = { day: 'textColor', light: 'lightTextColor', nv: 'nightVisionTextColor', thermal: 'thermalTextColor' };
  const BACK = { day: 'bgColor', light: 'lightBgColor', nv: 'nightVisionBgColor', thermal: 'thermalBgColor' };
  const PLAIN = { day: 'color', light: 'lightColor', nv: 'nvColor', thermal: 'thermalColor' };
  for (const [block, text, keys, back] of [['rangefinder', '1234', TEXT, BACK], ['gunReady', 'Ready', PLAIN], ['bulletType', 'APFSDS', TEXT, BACK]]) {
    const get = (k) => hud.get(`${block}/${k}`);
    if (get('visible:b') !== 'yes' || !get('position:p2')) continue;
    const [x, y] = nums(get('position:p2')), px = (+get('textSize:i') || 30) * h / 1080;
    ctx.font = `${px}px ui-monospace,monospace`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    const X = cx + (x - 960) * h / 1080, Y = y * h / 1080;
    if (back && get(back[mode] + ':c')) { ctx.fillStyle = css(nums(get(back[mode] + ':c'))); ctx.fillRect(X - 3, Y - 2, ctx.measureText(text).width + 6, px + 4); }
    ctx.fillStyle = css(nums(get(keys[mode] + ':c') || '0,0,0,255'));
    ctx.fillText(text, X, Y);
  }
}
