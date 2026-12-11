// Graficador nativo HTML5 Canvas para laboratorio, calculadora y ejercicios.
import { shown } from "./lab-models.js";

const LIGHT_SERIES = ["#006D72", "#345F98", "#925605", "#6D5094", "#3A7449"];
const DARK_SERIES = ["#78D8D7", "#8BBDF2", "#F6BC77", "#C6AAF6", "#94D4A0"];

export function themePalette() {
  const dark = document.documentElement.getAttribute("data-theme") === "dark";
  const style = getComputedStyle(document.documentElement);
  return {
    dark,
    series: dark ? DARK_SERIES : LIGHT_SERIES,
    line: style.getPropertyValue("--line").trim() || "#D8E1E6",
    muted: style.getPropertyValue("--muted").trim() || "#526370",
    accent: style.getPropertyValue("--accent").trim() || "#006D72",
    bg: style.getPropertyValue("--bg").trim() || "#EEF3F6",
  };
}

function axisRange(plot, axisIndex) {
  const fixed = axisIndex === 0 ? plot.xLimits : plot.yLimits;
  if (fixed) return fixed;
  const vals = [];
  for (const [, pts] of plot.series) {
    for (const p of pts) {
      if (p[axisIndex] !== null && p[axisIndex] !== undefined && Number.isFinite(p[axisIndex])) {
        vals.push(p[axisIndex]);
      }
    }
  }
  if (!vals.length) return [-1, 1];
  const low = Math.min(...vals);
  const high = Math.max(...vals);
  const pad = high === low ? 1 : axisIndex === 1 ? 0.07 * (high - low) : 0;
  return [low - pad, high + pad];
}

function clipSegment(xa, ya, xb, yb, left, top, right, bottom) {
  const dx = xb - xa, dy = yb - ya;
  let lo = 0, hi = 1;
  for (const [p, q] of [[-dx, xa - left], [dx, right - xa], [-dy, ya - top], [dy, bottom - ya]]) {
    if (p === 0) {
      if (q < 0) return null;
    } else if (p < 0) {
      lo = Math.max(lo, q / p);
    } else {
      hi = Math.min(hi, q / p);
    }
  }
  if (lo > hi) return null;
  return [xa + lo * dx, ya + lo * dy, xa + hi * dx, ya + hi * dy];
}

export function drawPlotCanvas(canvas, plot, { height = 310, scatter = false, onPoint = null } = {}) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(260, canvas.parentElement?.clientWidth || 560);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  if (!plot) return;

  const pal = themePalette();
  const left = 54, top = 16, right = Math.max(120, width - 20), bottom = Math.max(115, height - 30);
  const chartW = right - left, chartH = bottom - top;
  let [xlo, xhi] = axisRange(plot, 0);
  let [ylo, yhi] = axisRange(plot, 1);
  if (scatter) {
    xlo = Math.min(0, xlo); xhi = Math.max(0, xhi);
    ylo = Math.min(0, ylo); yhi = Math.max(0, yhi);
    if (xlo === xhi) { xlo -= 1; xhi += 1; }
    if (ylo === yhi) { ylo -= 1; yhi += 1; }
  }

  const px = (x) => left + ((x - xlo) / (xhi - xlo)) * chartW;
  const py = (y) => bottom - ((y - ylo) / (yhi - ylo)) * chartH;

  // Cuadrícula y ejes
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(left, top, chartW, chartH);

  ctx.font = "11px system-ui, sans-serif";
  ctx.fillStyle = pal.muted;
  const ticks = width < 430 ? 4 : 6;
  for (let i = 0; i < ticks; i++) {
    const t = i / (ticks - 1);
    const xv = xlo + t * (xhi - xlo);
    const yv = ylo + t * (yhi - ylo);
    const xp = px(xv), yp = py(yv);

    ctx.beginPath();
    ctx.strokeStyle = pal.line;
    ctx.moveTo(xp, top); ctx.lineTo(xp, bottom);
    ctx.moveTo(left, yp); ctx.lineTo(right, yp);
    ctx.stroke();

    const xt = shown(xv), yt = shown(yv);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(xt, xp, bottom + 6);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(yt, left - 6, yp);
  }

  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 1.2;
  if (xlo < 0 && 0 < xhi) {
    ctx.beginPath(); ctx.moveTo(px(0), top); ctx.lineTo(px(0), bottom); ctx.stroke();
  }
  if (ylo < 0 && 0 < yhi) {
    ctx.beginPath(); ctx.moveTo(left, py(0)); ctx.lineTo(right, py(0)); ctx.stroke();
  }

  // Campo vectorial
  if (plot.vectors?.length) {
    ctx.strokeStyle = pal.muted;
    ctx.lineWidth = 1.1;
    for (const [x, y, dx, dy] of plot.vectors) {
      const sx = px(x - dx), sy = py(y - dy), ex = px(x + dx), ey = py(y + dy);
      const cut = clipSegment(sx, sy, ex, ey, left, top, right, bottom);
      if (!cut) continue;
      ctx.beginPath();
      ctx.moveTo(cut[0], cut[1]);
      ctx.lineTo(cut[2], cut[3]);
      ctx.stroke();
      if (plot.arrows && Math.hypot(cut[2] - ex, cut[3] - ey) < 0.5) {
        const ang = Math.atan2(ey - sy, ex - sx);
        for (const dir of [ang + 0.48, ang - 0.48]) {
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - 3.8 * Math.cos(dir), ey - 3.8 * Math.sin(dir));
          ctx.stroke();
        }
      }
    }
  }

  // Series
  plot.series.forEach(([, points], idx) => {
    const color = pal.series[idx % pal.series.length];
    if (scatter) {
      ctx.fillStyle = color;
      for (const [x, y] of points) {
        if (Number.isFinite(x) && Number.isFinite(y)) {
          ctx.beginPath();
          ctx.arc(px(x), py(y), 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let penDown = false;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      if (!a || !b || a[0] == null || a[1] == null || b[0] == null || b[1] == null ||
          !Number.isFinite(a[0]) || !Number.isFinite(a[1]) || !Number.isFinite(b[0]) || !Number.isFinite(b[1])) {
        penDown = false;
        continue;
      }
      const cut = clipSegment(px(a[0]), py(a[1]), px(b[0]), py(b[1]), left, top, right, bottom);
      if (cut) {
        if (!penDown) ctx.moveTo(cut[0], cut[1]);
        else ctx.lineTo(cut[0], cut[1]);
        ctx.lineTo(cut[2], cut[3]);
        penDown = true;
      } else {
        penDown = false;
      }
    }
    ctx.stroke();
  });

  // Marcadores
  if (plot.markers?.length) {
    plot.markers.forEach(([x, y], i) => {
      if (x >= xlo && x <= xhi && y >= ylo && y <= yhi) {
        ctx.fillStyle = pal.series[i % pal.series.length];
        ctx.beginPath();
        ctx.arc(px(x), py(y), 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  // Puntos singulares
  if (plot.singular?.length) {
    ctx.strokeStyle = "#D36A37";
    ctx.lineWidth = 2;
    for (const [x, y] of plot.singular) {
      const cx = px(x), cy = py(y);
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy - 3); ctx.lineTo(cx + 3, cy + 3);
      ctx.moveTo(cx - 3, cy + 3); ctx.lineTo(cx + 3, cy - 3);
      ctx.stroke();
    }
  }

  if (onPoint) {
    canvas.style.cursor = "crosshair";
    canvas.onclick = (event) => {
      const rect = canvas.getBoundingClientRect();
      const xPix = event.clientX - rect.left;
      const yPix = event.clientY - rect.top;
      if (xPix >= left && xPix <= right && yPix >= top && yPix <= bottom) {
        const xv = xlo + ((xPix - left) / chartW) * (xhi - xlo);
        const yv = ylo + ((bottom - yPix) / chartH) * (yhi - ylo);
        onPoint([xv, yv]);
      }
    };
  } else {
    canvas.style.cursor = "default";
    canvas.onclick = null;
  }
}

export function drawHeroDirectionArt(canvas) {
  if (!canvas) return;
  const w = 340, h = 154;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const pal = themePalette();
  ctx.strokeStyle = pal.accent;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 0.7;
  for (let x = 14; x < w; x += 25) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
  }
  for (let y = 13; y < h; y += 22) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  for (let x = 14; x < w; x += 25) {
    for (let y = 13; y < h; y += 22) {
      const xm = (x - w / 2) / 57;
      const ym = (h / 2 - y) / 36;
      const rising = (0.13 * xm - 0.42 * ym) * ((4 * 36) / 57);
      ctx.beginPath(); ctx.moveTo(x - 4, y + rising); ctx.lineTo(x + 4, y - rising); ctx.stroke();
    }
  }
  for (const init of [-0.52, 0.05, 0.62, 1.2]) {
    ctx.globalAlpha = init === 0.62 ? 0.85 : 0.5;
    ctx.lineWidth = init === 0.62 ? 2 : 1.2;
    ctx.beginPath();
    let started = false;
    for (let v = 0; v < w; v += 4) {
      const x = (v - w / 2) / 57;
      const y = (0.13 / 0.42) * x - 0.13 / (0.42 * 0.42) + init * Math.exp(-0.42 * x);
      const py = h / 2 - 36 * y;
      if (py > 3 && py < h - 3) {
        if (!started) { ctx.moveTo(v, py); started = true; }
        else ctx.lineTo(v, py);
      } else {
        started = false;
      }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export function drawApparatus(canvas, type, state, circuit, progress) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.max(260, canvas.parentElement?.clientWidth || 560);
  const height = 125;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const pal = themePalette();
  ctx.strokeStyle = pal.muted;
  ctx.lineWidth = 2;

  if (type === "spring") {
    const baseline = 113, end = width - 12, start = 45, ys = 65;
    const massX = Math.max(88, Math.min(end - 58, width * 0.52 + state * width * 0.105));
    ctx.beginPath();
    ctx.moveTo(22, 28); ctx.lineTo(22, baseline); ctx.lineTo(end, baseline);
    ctx.moveTo(22, ys); ctx.lineTo(start, ys);
    for (let i = 1; i < 21; i++) {
      ctx.lineTo(start + ((massX - start) * i) / 21, ys + (i % 2 ? 8 : -8));
    }
    ctx.lineTo(massX, ys);
    ctx.moveTo(22, 91); ctx.lineTo(60, 91);
    ctx.moveTo(60, 82); ctx.lineTo(60, 100);
    ctx.moveTo(60, 82); ctx.lineTo(82, 82);
    ctx.moveTo(60, 100); ctx.lineTo(82, 100);
    ctx.moveTo(70, 91); ctx.lineTo(massX, 91);
    ctx.stroke();
    ctx.fillStyle = pal.accent;
    ctx.fillRect(massX, 47, 54, 65);
    ctx.fillStyle = pal.bg;
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("m", massX + 21, 84);
    return;
  }

  const min = 26, max = width - 37, top = 35, bottom = 104, mid = (top + bottom) / 2;
  const rStart = width * 0.24, rEnd = width * 0.48;
  ctx.beginPath();
  ctx.moveTo(min, top); ctx.lineTo(rStart, top);
  for (let i = 1; i < 9; i++) ctx.lineTo(rStart + ((rEnd - rStart) * i) / 9, top + (i % 2 ? -7 : 7));
  ctx.lineTo(rEnd, top);
  if (circuit.includes("l")) {
    const s = rEnd + 6, d = Math.max(2, (max - s - 7) / 4);
    ctx.lineTo(s, top);
    for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(s + (i + 0.5) * d, top - 16, s + (i + 1) * d, top);
  }
  ctx.lineTo(max, top);
  ctx.moveTo(min, top); ctx.lineTo(min, mid - 12);
  ctx.moveTo(min, mid + 12); ctx.lineTo(min, bottom);
  ctx.lineTo(max, bottom);
  ctx.moveTo(min - 5, mid); ctx.lineTo(min + 5, mid);
  ctx.moveTo(min, mid - 5); ctx.lineTo(min, mid + 5);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(min, mid, 12, 0, Math.PI * 2); ctx.stroke();

  ctx.fillStyle = pal.muted;
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("R", rStart + 10, 18);
  if (circuit.includes("l")) ctx.fillText("L", width * 0.65, 18);
  ctx.beginPath();
  if (circuit.includes("c")) {
    ctx.moveTo(max, top); ctx.lineTo(max, mid - 5);
    ctx.moveTo(max, mid + 5); ctx.lineTo(max, bottom);
    ctx.moveTo(max - 10, mid - 5); ctx.lineTo(max + 10, mid - 5);
    ctx.moveTo(max - 10, mid + 5); ctx.lineTo(max + 10, mid + 5);
    ctx.fillText("C", max + 13, mid + 4);
  } else {
    ctx.moveTo(max, top); ctx.lineTo(max, bottom);
  }
  ctx.stroke();
  if (Math.abs(state) > 1e-8) {
    const dir = state > 0 ? progress : 1 - progress;
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(min + (max - min) * dir, bottom, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
