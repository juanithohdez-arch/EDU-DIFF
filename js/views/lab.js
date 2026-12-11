// Vista del Laboratorio Matemático con los 12 simuladores interactivos y animación en tiempo real.
import { LAB_MODELS, LAB_MODEL_BY_KEY, shown } from "../lab-models.js";
import { drawPlotCanvas, drawApparatus } from "../plot-canvas.js";
import { richHtml, formulaHtml, escapeHtml, downloadFile, toast } from "../math-ui.js";

export function renderLaboratory(ctx, root, key) {
  const model = LAB_MODEL_BY_KEY[key] || LAB_MODELS[0];
  let values = Object.fromEntries(model.parameters.map((p) => [p.key, p.default]));
  let fields = Object.fromEntries(model.fields.map((f) => [f.key, f.default]));
  let selection = [];
  let output = null;
  let clock = 0;
  let playing = false;
  let rafId = null;

  root.innerHTML = `
    <div>
      <span class="eyebrow">Herramientas</span>
      <h1 class="page-title">Laboratorio matemático</h1>
      <p class="muted">Modifica los parámetros, interpreta las curvas y exporta los datos de cada experimento.</p>
    </div>
    <div class="card card-compact">
      <div class="field">
        <label for="lab-selector">Simulador</label>
        <select id="lab-selector">
          ${LAB_MODELS.map((m) => `<option value="${escapeHtml(m.key)}" ${m.key === model.key ? "selected" : ""}>${escapeHtml(m.title)}</option>`).join("")}
        </select>
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">${escapeHtml(model.title)}</h3>
      <p class="muted" style="margin:0">${richHtml(model.description)}</p>
      ${model.equations.map((eq) => formulaHtml(eq)).join("")}
      <div id="lab-actual-eq"></div>
      <div class="actions">
        <button class="btn" id="lab-reset">Restablecer parámetros</button>
        <button class="btn" id="lab-export">Exportar CSV</button>
      </div>
    </div>
    <div class="lab-split">
      <div class="card" id="lab-controls-card">
        <h3 class="card-title">Parámetros del modelo</h3>
        <div id="lab-fields" style="display:flex;flex-direction:column;gap:10px"></div>
        <div id="lab-sliders" style="display:flex;flex-direction:column;gap:10px"></div>
        ${model.key === "campo" ? `
          <div class="actions">
            <button class="btn" id="lab-add-pt">Agregar dato inicial</button>
            <button class="btn" id="lab-clear-pt">Quitar datos agregados</button>
          </div>` : ""}
      </div>
      <div class="card">
        <div id="lab-error" class="status-danger" hidden></div>
        <div class="muted small" id="lab-y-title"></div>
        <div class="canvas-wrap"><canvas id="lab-main-canvas"></canvas></div>
        <div class="muted small" style="text-align:center" id="lab-x-title"></div>
        <div class="legend-row" id="lab-legend"></div>

        <div id="lab-phase-box" hidden style="display:flex;flex-direction:column;gap:8px">
          <h3 class="card-title">Retrato de fase</h3>
          <div class="canvas-wrap"><canvas id="lab-phase-canvas"></canvas></div>
          <div class="legend-row" id="lab-phase-legend"></div>
        </div>

        ${model.apparatus ? `
          <div class="canvas-wrap"><canvas id="lab-apparatus-canvas"></canvas></div>
          <div class="actions">
            <button class="btn btn-primary" id="lab-play">▶ Reproducir</button>
            <input type="range" id="lab-timeline" min="0" max="1" step="0.005" value="0" style="flex:1" />
            <span class="muted small" id="lab-time-label"></span>
          </div>` : ""}

        <h3 class="card-title">Interpretación</h3>
        <div id="lab-notes" style="display:flex;flex-direction:column;gap:6px"></div>
        <h3 class="card-title">Preguntas de análisis</h3>
        ${model.questions.map((q, i) => `<div class="muted small">${i + 1}. ${richHtml(q)}</div>`).join("")}
      </div>
    </div>
  `;

  const selector = document.getElementById("lab-selector");
  const fieldsBox = document.getElementById("lab-fields");
  const slidersBox = document.getElementById("lab-sliders");
  const errorBox = document.getElementById("lab-error");
  const mainCanvas = document.getElementById("lab-main-canvas");
  const phaseCanvas = document.getElementById("lab-phase-canvas");
  const phaseBox = document.getElementById("lab-phase-box");
  const apparatusCanvas = document.getElementById("lab-apparatus-canvas");
  const legendEl = document.getElementById("lab-legend");
  const phaseLegendEl = document.getElementById("lab-phase-legend");
  const notesEl = document.getElementById("lab-notes");
  const yTitleEl = document.getElementById("lab-y-title");
  const xTitleEl = document.getElementById("lab-x-title");
  const exportBtn = document.getElementById("lab-export");
  const playBtn = document.getElementById("lab-play");
  const timeline = document.getElementById("lab-timeline");
  const timeLabel = document.getElementById("lab-time-label");

  selector.addEventListener("change", () => ctx.go(`/laboratorio/${selector.value}`));

  function stopAnim() {
    playing = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (playBtn) playBtn.textContent = "▶ Reproducir";
  }

  function renderFields() {
    fieldsBox.innerHTML = "";
    for (const f of model.fields) {
      const wrap = document.createElement("div");
      wrap.className = "field";
      const lbl = document.createElement("label");
      lbl.textContent = f.label;
      wrap.appendChild(lbl);
      if (f.options) {
        const sel = document.createElement("select");
        f.options.forEach(([k, text]) => {
          const opt = document.createElement("option");
          opt.value = k;
          opt.textContent = text;
          if (fields[f.key] === k) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.addEventListener("change", () => { fields[f.key] = sel.value; refresh(); });
        wrap.appendChild(sel);
      } else {
        const inp = document.createElement("input");
        inp.className = "input";
        inp.value = fields[f.key];
        inp.maxLength = 250;
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { fields[f.key] = inp.value; refresh(); } });
        inp.addEventListener("input", () => { fields[f.key] = inp.value; });
        wrap.appendChild(inp);
      }
      fieldsBox.appendChild(wrap);
    }
    if (model.fields.some((f) => !f.options)) {
      const btn = document.createElement("button");
      btn.className = "btn btn-primary";
      btn.textContent = "Actualizar gráfica";
      btn.addEventListener("click", refresh);
      fieldsBox.appendChild(btn);
    }
  }

  const sliderRefs = {};
  function renderSliders() {
    slidersBox.innerHTML = "";
    for (const p of model.parameters) {
      const row = document.createElement("div");
      row.className = "slider-row";
      const head = document.createElement("div");
      head.className = "slider-head";
      const titleSpan = document.createElement("span");
      titleSpan.textContent = p.label;
      const valSpan = document.createElement("span");
      valSpan.textContent = `${shown(values[p.key])} ${p.unit}`.trim();
      head.append(titleSpan, valSpan);

      const input = document.createElement("input");
      input.type = "range";
      input.min = p.minimum;
      input.max = p.maximum;
      input.step = p.step ?? "any";
      input.value = values[p.key];
      input.addEventListener("input", () => {
        values[p.key] = parseFloat(input.value);
        valSpan.textContent = `${shown(values[p.key])} ${p.unit}`.trim();
        if ("half" in values && (p.key === "half" || p.key === "rate")) {
          const sibKey = p.key === "half" ? "rate" : "half";
          const sib = sliderRefs[sibKey];
          values[sibKey] = Math.min(sib.param.maximum, Math.max(sib.param.minimum, Math.log(2) / values[p.key]));
          sib.input.value = values[sibKey];
          sib.valSpan.textContent = `${shown(values[sibKey])} ${sib.param.unit}`.trim();
        }
        if (p.key === "x0" || p.key === "y0") selection = [];
        refresh();
      });
      sliderRefs[p.key] = { input, valSpan, param: p };
      row.append(head, input);
      slidersBox.appendChild(row);
    }
  }

  function renderLegend(el, plot) {
    if (!plot) { el.innerHTML = ""; return; }
    const pal = ["#006D72", "#345F98", "#925605", "#6D5094", "#3A7449"];
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    const cols = dark ? ["#78D8D7", "#8BBDF2", "#F6BC77", "#C6AAF6", "#94D4A0"] : pal;
    el.innerHTML = plot.series.map(([lbl], i) =>
      `<span class="legend-item"><span class="legend-swatch" style="background:${cols[i % cols.length]}"></span>${escapeHtml(lbl)}</span>`
    ).join("");
  }

  function paintApparatus() {
    if (!model.apparatus || !apparatusCanvas) return;
    if (output?.plot?.series?.length) {
      const idx = model.key === "rlc" ? 1 : 0;
      const [title, pts] = output.plot.series[idx];
      const pt = pts[Math.min(pts.length - 1, Math.round(clock * (pts.length - 1)))];
      timeLabel.textContent = `t = ${shown(pt[0])} s · ${title}: ${shown(pt[1])}`;
      if (model.apparatus === "spring") {
        drawApparatus(apparatusCanvas, "spring", pt[1], "", clock);
      } else {
        const circuit = model.key === "rlc" ? "rlc" : fields.circuit;
        const curr = circuit === "rl" || circuit === "rlc" ? pt[1] : (values.voltage - pt[1]) / values.resistance;
        drawApparatus(apparatusCanvas, "circuit", curr, circuit, clock);
      }
    }
    if (timeline) timeline.value = clock;
  }

  function refresh() {
    try {
      output = model.predict(values, fields, selection);
      errorBox.hidden = true;
    } catch (err) {
      output = null;
      stopAnim();
      errorBox.textContent = err.message || String(err);
      errorBox.hidden = false;
    }
    const primary = output?.plot || null;
    const secondary = output?.phase || null;
    exportBtn.disabled = !primary;
    yTitleEl.textContent = primary ? primary.yLabel : "";
    xTitleEl.textContent = primary ? primary.xLabel : "";
    const onPt = model.key === "campo" ? (pt) => {
      const base = selection.length ? selection : [[values.x0, values.y0]];
      selection = [...base, pt].slice(-5);
      refresh();
    } : null;
    drawPlotCanvas(mainCanvas, primary, { onPoint: onPt });
    renderLegend(legendEl, primary);

    phaseBox.hidden = !secondary;
    if (secondary) {
      drawPlotCanvas(phaseCanvas, secondary);
      renderLegend(phaseLegendEl, secondary);
    }
    notesEl.innerHTML = output ? output.notes.map((n) => `<div class="muted small">${richHtml(n)}</div>`).join("") : "";
    paintApparatus();
  }

  if (model.key === "campo") {
    document.getElementById("lab-add-pt")?.addEventListener("click", () => {
      const base = selection.length ? selection : [[values.x0, values.y0]];
      selection = [...base, [values.x0, values.y0]].slice(-5);
      refresh();
    });
    document.getElementById("lab-clear-pt")?.addEventListener("click", () => { selection = []; refresh(); });
  }

  document.getElementById("lab-reset").addEventListener("click", () => {
    stopAnim();
    clock = 0;
    selection = [];
    values = Object.fromEntries(model.parameters.map((p) => [p.key, p.default]));
    fields = Object.fromEntries(model.fields.map((f) => [f.key, f.default]));
    renderFields();
    renderSliders();
    refresh();
  });

  exportBtn.addEventListener("click", () => {
    if (!output) return toast("No hay datos para exportar.");
    const rows = [["Vista", "Serie", "Eje horizontal", "Eje vertical", "x", "y"]];
    for (const [name, plot] of [["Gráfica principal", output.plot], ["Retrato de fase", output.phase]]) {
      if (!plot) continue;
      for (const [label, pts] of plot.series) {
        for (const [x, y] of pts) {
          if (Number.isFinite(x) && Number.isFinite(y)) rows.push([name, label, plot.xLabel, plot.yLabel, x, y]);
        }
      }
    }
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    downloadFile(`edu-diff-${model.key}.csv`, "\ufeff" + csv, "text/csv;charset=utf-8");
  });

  if (playBtn && timeline) {
    timeline.addEventListener("input", () => {
      stopAnim();
      clock = parseFloat(timeline.value);
      paintApparatus();
    });
    playBtn.addEventListener("click", () => {
      if (!output) return;
      if (playing) { stopAnim(); return; }
      if (clock >= 1) clock = 0;
      playing = true;
      playBtn.textContent = "❚❚ Pausar";
      const start = performance.now();
      const origin = clock;
      const step = (now) => {
        if (!playing || !document.body.contains(apparatusCanvas)) { stopAnim(); return; }
        clock = Math.min(1, origin + (now - start) / 7000);
        paintApparatus();
        if (clock >= 1) { stopAnim(); return; }
        rafId = requestAnimationFrame(step);
      };
      rafId = requestAnimationFrame(step);
    });
  }

  renderFields();
  renderSliders();
  refresh();

  const onResize = () => {
    if (!document.body.contains(mainCanvas)) {
      window.removeEventListener("resize", onResize);
      return;
    }
    refresh();
  };
  window.addEventListener("resize", onResize);
}
