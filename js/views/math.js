// Calculadora y Verificador de EDO, Laplace, Wronskiano, Raíces y Sistemas (respaldados por Pyodide + engine.py).
import { engineClient } from "../engine-client.js";
import { richHtml, formulaHtml, previewLatex, escapeHtml, copyText, downloadFile, toast } from "../math-ui.js";
import { drawPlotCanvas } from "../plot-canvas.js";

const METHODS = {
  auto: "Detección automática",
  separable: "Variables separables",
  linear: "Lineal con factor integrante",
  homogeneous_first: "Sustitución homogénea",
  exact: "Ecuación exacta",
  integrating_factor: "Factor integrante para forma diferencial",
  bernoulli: "Bernoulli",
  constant: "Ecuación característica",
  undetermined: "Coeficientes indeterminados",
  annihilator: "Método del anulador",
  variation: "Variación de parámetros",
  euler_cauchy: "Cauchy–Euler",
  reduction: "Reducción de orden",
  laplace: "Laplace para PVI en cero",
  euler: "Euler explícito",
  rk4: "Runge–Kutta de orden 4",
};

const STATUS_LABELS = {
  correct: ["Correcto", "status-success"],
  particular: ["Solución particular válida", "status-success"],
  incorrect: ["Incorrecto", "status-danger"],
  invalid: ["Expresión inválida", "status-danger"],
  partial: ["Parcialmente correcto", "status-review"],
  compatible: ["Verificación numérica compatible", "status-review"],
  indeterminate: ["Resultado indeterminado", "status-review"],
};

const KINDS = {
  family: "Familia de soluciones",
  equilibrium: "Solución de equilibrio",
  particular: "Solución particular",
  candidate: "Candidato",
};

const EXAMPLES = [
  ["Separables", "y' = 2xy", "auto"],
  ["Equilibrios", "y' = y(1-y)", "auto"],
  ["Lineal", "y' + 2y = e^x", "auto"],
  ["Exacta", "(2xy+1) dx + x² dy = 0", "auto"],
  ["Raíces distintas", "y'' - 3y' + 2y = 0", "auto"],
  ["Raíz repetida", "y'' - 4y' + 4y = 0", "auto"],
  ["Raíces complejas", "y'' + 4y = 0", "auto"],
  ["Resonancia", "y'' + y = cos(x)", "auto"],
  ["Cauchy–Euler", "x²y'' - 3xy' + 4y = 0", "auto"],
  ["PVI por Laplace", "y'' + y = 0", "laplace"],
  ["Orden tres", "y''' + y' = x", "auto"],
  ["EDP del calor", "u_t = 2u_xx", "auto"],
];

const CALC_TABS = [
  ["", "Resolver EDO"], ["clasificar", "Clasificar"], ["laplace", "Laplace"],
  ["wronskiano", "Wronskiano"], ["raices", "Raíces"],
  ["sistemas", "Sistemas"], ["metodo", "Métodos"],
];

const VERIFY_TABS = [
  ["", "Solución de una EDO"], ["sistemas", "Sistema de EDO"], ["pasos", "Procedimiento"],
];

function pyodideBannerHtml() {
  if (engineClient.ready) return "";
  return `
    <div class="pyodide-banner" id="pyodide-banner">
      <div class="spinner" id="py-spin" style="display:none"></div>
      <span id="py-msg">El motor simbólico SymPy se ejecuta directo en tu navegador (se descargará automáticamente al calcular por primera vez).</span>
    </div>`;
}

function attachPyodideBanner(root) {
  const banner = root.querySelector("#pyodide-banner");
  if (!banner) return () => {};
  const spin = root.querySelector("#py-spin");
  const msg = root.querySelector("#py-msg");
  return engineClient.onStatus(({ status, message }) => {
    if (!document.body.contains(banner)) return;
    if (status === "ready") {
      banner.remove();
      return;
    }
    if (spin) spin.style.display = status === "loading" ? "block" : "none";
    if (msg && message) msg.textContent = message;
  });
}

function tabsHtml(base, options, activeKey) {
  return `<div class="tabs">${options.map(([child, label]) => {
    const route = base + (child ? `/${child}` : "");
    return `<button class="tab ${activeKey === child ? "active" : ""}" data-go="${escapeHtml(route)}">${escapeHtml(label)}</button>`;
  }).join("")}</div>`;
}

function packHtml(val) {
  if (val && typeof val === "object") {
    if (val.latex) return formulaHtml(val.latex);
    return `<div>${richHtml(val.text || "")}</div>`;
  }
  return `<div>${richHtml(String(val ?? ""))}</div>`;
}

function stepsHtml(steps, expanded = false) {
  if (!steps?.length) return "";
  return steps.map((s, i) => `
    <details class="tile" ${expanded ? "open" : ""}>
      <summary>${i + 1}. ${richHtml(s.title || "")}</summary>
      <div class="tile-body">
        ${s.before ? formulaHtml(s.before) : ""}
        <div>${richHtml(s.operation || "")}</div>
        ${s.reason ? `<div class="muted small">${richHtml(s.reason)}</div>` : ""}
        ${s.after ? formulaHtml(s.after) : ""}
        ${s.restriction ? `<div class="muted small">${richHtml(s.restriction)}</div>` : ""}
        ${s.verified === true ? `<div class="status-success small">Paso comprobado</div>` : ""}
      </div>
    </details>`).join("");
}

function classificationHtml(c) {
  if (!c) return "";
  const chips = [
    ["Tipo", c.type], ["Orden", c.order],
    ["Grado", c.degree ?? "Sin definir"],
    ["Lineal", c.linear === true ? "Sí" : c.linear === false ? "No" : null],
    ["Homogeneidad", c.homogeneous === true ? "Homogénea" : c.homogeneous === false ? "No homogénea" : null],
    ["Coeficientes", c.coefficients],
    ["Tipo de EDP", c.pde_type],
  ].filter(([, v]) => v !== null && v !== undefined);
  return `
    <h3 class="card-title">Clasificación</h3>
    <div class="badge-row">
      ${chips.map(([k, v]) => `<div class="stat-chip"><span class="label">${escapeHtml(k)}</span><span class="val">${escapeHtml(String(v))}</span></div>`).join("")}
    </div>
    ${c.discriminant ? `<div class="muted small">${richHtml("Discriminante $B^2-AC$")}</div>${packHtml(c.discriminant)}` : ""}
    <div>${richHtml(c.explanation || "")}</div>
    ${c.methods?.length ? `<div class="muted small">Métodos detectados · ${c.methods.map((m) => escapeHtml(m.label)).join(" · ")}</div>` : ""}
    ${(c.restrictions || []).map((r) => formulaHtml(r, false)).join("")}
  `;
}

function createConditionsManager(container, dependentInput) {
  let entries = [];
  const orderNames = ["Valor", "Primera derivada", "Segunda derivada", "Tercera derivada", "Cuarta derivada"];

  function render() {
    container.innerHTML = "";
    entries.forEach((item, idx) => {
      const row = document.createElement("div");
      row.className = "card card-compact";
      row.innerHTML = `
        <div class="actions">
          <div class="field"><label>Orden</label>
            <select data-c-order>${orderNames.map((n, i) => `<option value="${i}" ${Number(item.order) === i ? "selected" : ""}>${n}</option>`).join("")}</select>
          </div>
          <div class="field" style="max-width:110px"><label>Punto</label><input class="input" data-c-x value="${escapeHtml(item.x)}" placeholder="0" maxlength="36" /></div>
          <div class="field" style="max-width:110px"><label>Valor</label><input class="input" data-c-val value="${escapeHtml(item.value)}" placeholder="1" maxlength="36" /></div>
          <button type="button" class="icon-btn" data-c-del title="Quitar condición">✕</button>
        </div>
        <div class="preview-box small" data-c-prev hidden></div>`;
      const ord = row.querySelector("[data-c-order]");
      const px = row.querySelector("[data-c-x]");
      const pv = row.querySelector("[data-c-val]");
      const prev = row.querySelector("[data-c-prev]");
      const updatePrev = () => {
        item.order = Number(ord.value);
        item.x = px.value;
        item.value = pv.value;
        const xStr = px.value.trim(), vStr = pv.value.trim();
        if (xStr && vStr) {
          const fn = (dependentInput?.value.trim() || "y") + "'".repeat(item.order);
          prev.hidden = false;
          prev.innerHTML = richHtml(`$${previewLatex(`${fn}(${xStr}) = ${vStr}`)}$`);
        } else {
          prev.hidden = true;
        }
      };
      ord.addEventListener("change", updatePrev);
      px.addEventListener("input", updatePrev);
      pv.addEventListener("input", updatePrev);
      row.querySelector("[data-c-del]").addEventListener("click", () => {
        entries.splice(idx, 1);
        render();
      });
      updatePrev();
      container.appendChild(row);
    });
  }

  return {
    replace(list = []) {
      entries = (list || []).map((c) => ({ order: c.order ?? 0, x: String(c.x ?? ""), value: String(c.value ?? "") }));
      render();
    },
    add(data = {}) {
      if (entries.length >= 8) return toast("Puedes introducir hasta ocho condiciones.");
      entries.push({ order: data.order ?? 0, x: String(data.x ?? ""), value: String(data.value ?? "") });
      render();
    },
    read() {
      const out = [];
      for (const item of entries) {
        const x = item.x.trim(), val = item.value.trim();
        if (x || val) {
          if (!x || !val) throw new Error("Completa el punto y el valor de cada condición.");
          out.push({ x, order: Number(item.order), value: val });
        }
      }
      return out;
    },
    refresh() { render(); },
  };
}

function bindPreview(inputEl, previewBox, multiline = false) {
  let timer = null;
  const update = () => {
    const raw = inputEl.value.trim();
    if (!raw) { previewBox.hidden = true; previewBox.innerHTML = ""; return; }
    const parts = multiline ? raw.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8) : [raw];
    previewBox.hidden = false;
    previewBox.innerHTML = parts.map((p) => `<div>${richHtml(`$${previewLatex(p)}$`)}</div>`).join("");
  };
  inputEl.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(update, 180);
  });
  update();
  return update;
}

function renderStatus(data) {
  const [label, cls] = STATUS_LABELS[data.status] || ["Resultado", "status-review"];
  return `<div class="${cls}" style="font-size:18px">${escapeHtml(label)}</div>`;
}

function procedureMarkdown(equation, data) {
  const box = (v) => (v ? `$$\n${v}\n$$` : "");
  const parts = ["# EDU-DIFF | Procedimiento", data.steps?.[0]?.after ? box(data.steps[0].after) : equation];
  for (const s of data.solutions || []) parts.push(box(s.latex));
  for (const st of data.steps || []) {
    parts.push(`## ${st.title || ""}`, box(st.before), st.operation, st.reason, box(st.after), st.restriction);
  }
  return parts.filter(Boolean).join("\n\n");
}

function mountBranchPlot(container, params, solutions) {
  const branches = (solutions || []).filter((s) => s.expression !== null && s.expression !== undefined);
  if (!branches.length) {
    container.innerHTML = `<p class="muted small">La gráfica requiere una rama explícita que admita el analizador.</p>`;
    return;
  }
  container.innerHTML = `
    <div class="card card-compact">
      <h4 style="margin:0">Gráfica de una rama</h4>
      <div class="actions">
        <div class="field"><label>Rama</label>
          <select id="bp-branch">${branches.map((b, i) => `<option value="${i}">${i + 1} · ${escapeHtml(KINDS[b.kind] || "Solución")}</option>`).join("")}</select>
        </div>
        <div class="field" style="max-width:100px"><label>Mínimo</label><input class="input" id="bp-min" value="-3" /></div>
        <div class="field" style="max-width:100px"><label>Máximo</label><input class="input" id="bp-max" value="3" /></div>
      </div>
      <div class="field"><label>Constantes arbitrarias</label><input class="input" id="bp-consts" value="C1=1, C2=1" /></div>
      <div class="actions"><button class="btn" id="bp-go">Actualizar gráfica</button></div>
      <div id="bp-out"></div>
    </div>`;

  container.querySelector("#bp-go").addEventListener("click", async () => {
    const out = container.querySelector("#bp-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Graficando…</span></div>`;
    try {
      const constants = {};
      for (const item of container.querySelector("#bp-consts").value.split(/[,;]/)) {
        if (!item.trim()) continue;
        const m = item.match(/^\s*(C[1-6]?)\s*=\s*(.+)\s*$/);
        if (!m) throw new Error("Usa C=1 o C1=1, C2=2 para las constantes.");
        const n = Number(m[2].replace(/−/g, "-"));
        if (!Number.isFinite(n)) throw new Error(`Valor inválido para ${m[1]}.`);
        constants[m[1]] = n;
      }
      const idx = Number(container.querySelector("#bp-branch").value);
      const data = await engineClient.compute("sample", {
        expression: branches[idx].expression,
        variable: params.independent,
        min: Number(container.querySelector("#bp-min").value),
        max: Number(container.querySelector("#bp-max").value),
        constants,
      });
      out.innerHTML = `<div class="canvas-wrap"><canvas id="bp-canvas"></canvas></div>`;
      drawPlotCanvas(out.querySelector("#bp-canvas"), {
        series: [["Solución", data.points]],
        xLabel: params.independent,
        yLabel: params.dependent,
      }, { height: 240 });
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

function renderSolver(ctx, root, key) {
  const classifyOnly = key === "clasificar" || key === "metodo";
  const resultBox = document.getElementById("calc-result-body");

  document.getElementById("calc-work").innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">Entrada</h3>
        <div class="field">
          <label for="sol-eq">Ecuación diferencial</label>
          <textarea id="sol-eq" rows="2" maxlength="360">y' = 2xy</textarea>
        </div>
        <div class="muted small">${richHtml("Usa primas, notación de Leibniz o LaTeX. Para clasificar EDP, introduce una derivada como $u_{xx}$, $u_{xt}$ o $u_{tt}$.")}</div>
        <details class="tile">
          <summary>Teclado matemático</summary>
          <div class="tile-body">
            <div class="keypad" id="sol-keypad"></div>
          </div>
        </details>
        <div class="preview-box" id="sol-prev"></div>
        <div class="actions">
          <div class="field"><label for="sol-ind">Variable independiente</label><input id="sol-ind" class="input" value="x" maxlength="1" /></div>
          <div class="field"><label for="sol-dep">Función dependiente</label><input id="sol-dep" class="input" value="y" maxlength="1" /></div>
        </div>
        ${classifyOnly ? "" : `
          <div class="field"><label for="sol-method">Método</label>
            <select id="sol-method">${Object.entries(METHODS).map(([k, v]) => `<option value="${k}">${escapeHtml(v)}</option>`).join("")}</select>
          </div>
          <div class="field"><label for="sol-mode">Modo de trabajo</label>
            <select id="sol-mode">
              <option value="direct">Directo</option>
              <option value="tutor">Tutor (paso a paso)</option>
              <option value="practice">Práctica (ocultar solución)</option>
            </select>
          </div>
          <div id="sol-extra"></div>`}
        <div>
          <div style="font-size:13px;font-weight:600;margin-bottom:6px">Condiciones iniciales o de frontera</div>
          <div id="sol-conds" style="display:flex;flex-direction:column;gap:8px"></div>
          <div class="actions" style="margin-top:8px"><button class="btn" id="sol-add-cond">+ Agregar condición</button></div>
        </div>
        <div class="actions">
          <button class="btn btn-primary" id="sol-run">${classifyOnly ? "Clasificar ecuación" : "Resolver"}</button>
          ${classifyOnly ? "" : `<button class="btn" id="sol-classify">Detectar métodos</button>`}
          <button class="btn" id="sol-clear">Limpiar</button>
        </div>
        <details class="tile">
          <summary>Ejemplos de entrada</summary>
          <div class="tile-body"><div class="actions" id="sol-examples"></div></div>
        </details>
        <details class="tile">
          <summary>Historial de cálculo</summary>
          <div class="tile-body" id="sol-history"></div>
        </details>
      </div>
      <div class="card">
        <h3 class="card-title">Resultado</h3>
        <hr class="divider" />
        <div id="calc-result-body"><p class="muted small">Introduce una ecuación o selecciona un ejemplo para comenzar.</p></div>
      </div>
    </div>`;

  const eqEl = document.getElementById("sol-eq");
  const indEl = document.getElementById("sol-ind");
  const depEl = document.getElementById("sol-dep");
  const methodEl = document.getElementById("sol-method");
  const modeEl = document.getElementById("sol-mode");
  const extraEl = document.getElementById("sol-extra");
  const outEl = document.getElementById("calc-result-body");
  const updatePreview = bindPreview(eqEl, document.getElementById("sol-prev"));
  const conds = createConditionsManager(document.getElementById("sol-conds"), depEl);

  let extraVals = { known: "", max: "3", steps: "100" };
  function renderExtra() {
    if (!extraEl || !methodEl) return;
    if (methodEl.value === "reduction") {
      extraEl.innerHTML = `<div class="field"><label>Solución conocida</label><input class="input" id="sol-known" value="${escapeHtml(extraVals.known)}" placeholder="exp(x)" /></div>`;
      extraEl.querySelector("#sol-known").addEventListener("input", (e) => { extraVals.known = e.target.value; });
    } else if (methodEl.value === "euler" || methodEl.value === "rk4") {
      extraEl.innerHTML = `<div class="actions">
        <div class="field"><label>Extremo de integración</label><input class="input" id="sol-max" value="${escapeHtml(extraVals.max)}" /></div>
        <div class="field"><label>Número de pasos</label><input class="input" id="sol-steps" value="${escapeHtml(extraVals.steps)}" /></div>
      </div>`;
      extraEl.querySelector("#sol-max").addEventListener("input", (e) => { extraVals.max = e.target.value; });
      extraEl.querySelector("#sol-steps").addEventListener("input", (e) => { extraVals.steps = e.target.value; });
    } else {
      extraEl.innerHTML = "";
    }
  }

  methodEl?.addEventListener("change", renderExtra);
  depEl.addEventListener("input", () => conds.refresh());
  document.getElementById("sol-add-cond").addEventListener("click", () => conds.add());

  const keypadItems = [
    ["y'", () => (depEl.value || "y") + "'"],
    ["y''", () => (depEl.value || "y") + "''"],
    ["dy/dx", () => `d${depEl.value || "y"}/d${indEl.value || "x"}`],
    ["xⁿ", () => "^()"], ["a/b", () => "()/()"], ["√x", () => "sqrt()"],
    ["sin", () => "sin()"], ["cos", () => "cos()"], ["tan", () => "tan()"],
    ["ln", () => "ln()"], ["eˣ", () => "exp()"], ["π", () => "pi"],
    ["C₁", () => "C1"], ["C₂", () => "C2"], ["\\frac{}{}", () => "\\frac{}{}"],
  ];
  const kp = document.getElementById("sol-keypad");
  keypadItems.forEach(([lbl, gen]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "key-btn";
    b.textContent = lbl;
    b.addEventListener("click", () => {
      const start = eqEl.selectionStart ?? eqEl.value.length;
      const end = eqEl.selectionEnd ?? eqEl.value.length;
      const tok = gen();
      eqEl.value = (eqEl.value.slice(0, start) + tok + eqEl.value.slice(end)).slice(0, 360);
      eqEl.focus();
      updatePreview();
    });
    kp.appendChild(b);
  });

  function fillRecord(rec) {
    eqEl.value = rec.equation || "";
    indEl.value = rec.independent || "x";
    depEl.value = rec.dependent || "y";
    if (methodEl) methodEl.value = rec.method || "auto";
    extraVals.known = rec.known_solution || "";
    extraVals.max = String(rec.max ?? 3);
    extraVals.steps = String(rec.steps ?? 100);
    conds.replace(rec.conditions || []);
    renderExtra();
    updatePreview();
  }

  function renderHistory() {
    const box = document.getElementById("sol-history");
    const list = ctx.state.history || [];
    if (!list.length) { box.innerHTML = `<span class="muted small">Todavía no hay cálculos guardados.</span>`; return; }
    box.innerHTML = list.slice(0, 15).map((r, i) => `
      <div class="actions" style="justify-content:space-between;border:1px solid var(--line);padding:6px 8px;border-radius:6px">
        <div class="small">${richHtml(`$${previewLatex(r.equation)}$`)}</div>
        <button class="btn" data-hist="${i}">Cargar</button>
      </div>`).join("");
    box.querySelectorAll("[data-hist]").forEach((b) => {
      b.addEventListener("click", () => fillRecord(list[Number(b.dataset.hist)]));
    });
  }

  const exBox = document.getElementById("sol-examples");
  EXAMPLES.forEach(([lbl, src, meth]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn";
    b.textContent = lbl;
    b.addEventListener("click", () => {
      const rec = { equation: src, method: meth };
      if (meth === "laplace") rec.conditions = [{ x: 0, order: 0, value: 1 }, { x: 0, order: 1, value: 0 }];
      fillRecord(rec);
    });
    exBox.appendChild(b);
  });

  function renderSolutionsBlock(values, data) {
    let html = "";
    for (const s of data.solutions || []) {
      const kind = KINDS[s.kind] || "Solución";
      html += `<div class="muted small">${escapeHtml(kind)}${s.verified ? " · Comprobada simbólicamente" : ""}</div>`;
      html += packHtml(s);
      html += (s.restrictions || []).map((r) => formulaHtml(r, false)).join("");
    }
    if (data.points) {
      html += `<div class="muted small">Aproximación numérica</div><div class="canvas-wrap"><canvas id="num-ode-canvas"></canvas></div>`;
    }
    for (const w of data.warnings || []) html += `<div class="muted small">${richHtml(w)}</div>`;
    for (const r of data.restrictions || []) html += formulaHtml(r, false);
    html += `
      <div class="actions" style="margin-top:8px">
        ${data.steps?.length ? `<button class="btn" id="res-toggle-steps">Mostrar pasos</button>` : ""}
        ${data.solutions?.length ? `<button class="btn" id="res-to-verify">Verificar solución</button>` : ""}
        ${data.solutions?.length ? `<button class="btn" id="res-plot">Graficar</button>` : ""}
        ${data.solutions?.length ? `<button class="btn" id="res-copy-tex">Copiar LaTeX</button>` : ""}
        <button class="btn" id="res-export-md">Exportar procedimiento (.md)</button>
      </div>
      <div id="res-steps" hidden style="display:flex;flex-direction:column;gap:8px;margin-top:8px">${stepsHtml(data.steps)}</div>
      <div id="res-plot-box" style="margin-top:8px"></div>`;
    return html;
  }

  function wireResultActions(container, values, data) {
    if (data.points) {
      drawPlotCanvas(container.querySelector("#num-ode-canvas"), {
        series: [["Aproximación", data.points]],
        xLabel: values.independent,
        yLabel: values.dependent,
      }, { height: 240 });
    }
    const stepsDiv = container.querySelector("#res-steps");
    const stepsBtn = container.querySelector("#res-toggle-steps");
    stepsBtn?.addEventListener("click", () => {
      stepsDiv.hidden = !stepsDiv.hidden;
      stepsBtn.textContent = stepsDiv.hidden ? "Mostrar pasos" : "Ocultar pasos";
    });
    container.querySelector("#res-to-verify")?.addEventListener("click", () => {
      const s0 = data.solutions[0];
      ctx.verifyDraft = {
        equation: values.equation,
        independent: values.independent,
        dependent: values.dependent,
        conditions: values.conditions,
        solution: s0.expression ?? s0.text ?? "",
      };
      ctx.go("/verificador");
    });
    container.querySelector("#res-plot")?.addEventListener("click", () => {
      mountBranchPlot(container.querySelector("#res-plot-box"), values, data.solutions);
    });
    container.querySelector("#res-copy-tex")?.addEventListener("click", () => {
      copyText((data.solutions || []).map((s) => s.latex).join("\n"), "LaTeX copiado.");
    });
    container.querySelector("#res-export-md")?.addEventListener("click", () => {
      downloadFile("procedimiento-edudiff.md", procedureMarkdown(values.equation, data), "text/markdown;charset=utf-8");
    });
  }

  async function execute(action) {
    outEl.innerHTML = `<div class="actions"><div class="spinner"></div><span>Calculando…</span></div>`;
    try {
      const values = {
        equation: eqEl.value.trim(),
        independent: indEl.value.trim(),
        dependent: depEl.value.trim(),
        method: methodEl ? methodEl.value : "auto",
        conditions: conds.read(),
      };
      if (values.method === "reduction") values.known_solution = extraVals.known.trim();
      if (values.method === "euler" || values.method === "rk4") {
        values.max = Number(extraVals.max);
        values.steps = extraVals.steps;
      }

      const mode = modeEl ? modeEl.value : "direct";
      if (action === "classify" || mode === "practice") {
        const cls = await engineClient.compute("classify", values);
        if (action === "classify") {
          outEl.innerHTML = classificationHtml(cls);
          return;
        }
        outEl.innerHTML = `
          <h3 class="card-title">Modo práctica</h3>
          <p class="muted small">Elige un método de la clasificación, escribe tu solución y compruébala sin ver la respuesta.</p>
          <div class="field"><label>Tu propuesta</label><textarea id="prac-ans" rows="2" placeholder="Expresión, igualdad o relación implícita"></textarea></div>
          <div class="actions">
            <button class="btn btn-primary" id="prac-check">Comprobar mi solución</button>
            <button class="btn" data-go="/verificador/pasos">Revisar mis pasos</button>
          </div>
          <div id="prac-out"></div>
          <hr class="divider" />
          ${classificationHtml(cls)}`;
        outEl.querySelector("#prac-check").addEventListener("click", async () => {
          const pOut = outEl.querySelector("#prac-out");
          pOut.innerHTML = `<div class="actions"><div class="spinner"></div><span>Verificando…</span></div>`;
          try {
            const v = await engineClient.compute("verify", { ...values, solution: outEl.querySelector("#prac-ans").value.trim() });
            pOut.innerHTML = `${renderStatus(v)}<div>${richHtml(v.message)}</div>`;
          } catch (e) {
            pOut.innerHTML = `<div class="status-danger">${escapeHtml(e.message)}</div>`;
          }
        });
        return;
      }

      const data = await engineClient.compute("solve", values);
      ctx.state.history = [values, ...(ctx.state.history || []).filter((h) => h.equation !== values.equation)].slice(0, 20);
      ctx.saveState();
      renderHistory();

      if (mode === "tutor") {
        const steps = data.steps || [];
        let idx = 0;
        outEl.innerHTML = `
          <h3 class="card-title">Modo tutor</h3>
          <div id="tutor-steps" style="display:flex;flex-direction:column;gap:10px"><p class="muted small">Avanza para ver el primer paso.</p></div>
          <div class="actions"><button class="btn btn-primary" id="tutor-next">▶ Mostrar paso siguiente</button></div>
          <div id="tutor-sol"></div>
          <hr class="divider" />
          ${classificationHtml(data.classification)}`;
        const tBox = outEl.querySelector("#tutor-steps");
        const nextBtn = outEl.querySelector("#tutor-next");
        const solDiv = outEl.querySelector("#tutor-sol");
        nextBtn.addEventListener("click", () => {
          if (idx === 0) tBox.innerHTML = "";
          if (idx < steps.length) {
            const st = steps[idx];
            const el = document.createElement("div");
            el.className = "card card-compact";
            el.innerHTML = `<strong>${idx + 1}. ${richHtml(st.title || "")}</strong>
              ${st.before ? formulaHtml(st.before) : ""}
              <div>${richHtml(st.operation || "")}</div>
              ${st.reason ? `<div class="muted small">${richHtml(st.reason)}</div>` : ""}
              ${st.after ? formulaHtml(st.after) : ""}`;
            tBox.appendChild(el);
            idx++;
          }
          if (idx >= steps.length) {
            nextBtn.hidden = true;
            solDiv.innerHTML = renderSolutionsBlock(values, data);
            wireResultActions(solDiv, values, data);
          }
        });
        return;
      }

      outEl.innerHTML = `${renderSolutionsBlock(values, data)}<hr class="divider" />${classificationHtml(data.classification)}`;
      wireResultActions(outEl, values, data);
    } catch (err) {
      outEl.innerHTML = `<div class="status-danger">La operación no se completó</div><div>${richHtml(err.message || String(err))}</div>`;
    }
  }

  document.getElementById("sol-run").addEventListener("click", () => execute(classifyOnly ? "classify" : "solve"));
  document.getElementById("sol-classify")?.addEventListener("click", () => execute("classify"));
  document.getElementById("sol-clear").addEventListener("click", () => {
    fillRecord({});
    outEl.innerHTML = `<p class="muted small">Introduce una ecuación o selecciona un ejemplo para comenzar.</p>`;
  });
  renderExtra();
  renderHistory();
}

function renderSpecial(key) {
  const isLaplace = key === "laplace";
  document.getElementById("calc-work").innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">${isLaplace ? "Transformadas de Laplace" : "Wronskiano"}</h3>
        ${isLaplace ? `
          <div class="field"><label>Operación</label>
            <select id="sp-op">
              <option value="laplace">Transformada directa</option>
              <option value="inverse_laplace">Transformada inversa</option>
            </select>
          </div>
          <div class="field"><label>Expresión</label><input class="input" id="sp-expr" value="t^2" /></div>
          <div class="preview-box" id="sp-prev"></div>
          <div class="muted small">${richHtml("Usa $t$ para la transformada directa o $s$ para la inversa.")}</div>
          <div class="actions"><button class="btn" data-go="/formulario/lap-pot">Tabla de transformadas</button></div>
        ` : `
          <div class="field"><label>Funciones, una por línea</label><textarea id="sp-expr" rows="4">1\nx\nx^2</textarea></div>
          <div class="preview-box" id="sp-prev"></div>
          <div class="field"><label>Variable independiente</label><input class="input" id="sp-var" value="x" maxlength="1" style="max-width:120px" /></div>
        `}
        <div class="actions"><button class="btn btn-primary" id="sp-run">Calcular</button></div>
      </div>
      <div class="card">
        <h3 class="card-title">Resultado</h3><hr class="divider" />
        <div id="sp-out"><p class="muted small">El resultado aparecerá después de calcular.</p></div>
      </div>
    </div>`;

  const exprEl = document.getElementById("sp-expr");
  const updatePrev = bindPreview(exprEl, document.getElementById("sp-prev"), !isLaplace);
  const opEl = document.getElementById("sp-op");
  opEl?.addEventListener("change", () => {
    exprEl.value = opEl.value === "laplace" ? "t^2" : "1/(s^2+4)";
    updatePrev();
  });

  document.getElementById("sp-run").addEventListener("click", async () => {
    const out = document.getElementById("sp-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Calculando…</span></div>`;
    try {
      const data = isLaplace
        ? await engineClient.compute(opEl.value, { expression: exprEl.value.trim() })
        : await engineClient.compute("wronskian", {
            functions: exprEl.value.split("\n").map((s) => s.trim()).filter(Boolean),
            variable: document.getElementById("sp-var").value.trim(),
          });
      let html = packHtml(data.result);
      if (data.convergence) html += `<div class="muted small">Condición y convención de convergencia</div>${packHtml(data.convergence)}`;
      if (data.matrix) html += `<h4 style="margin:6px 0">Matriz de derivadas</h4>${packHtml(data.matrix)}`;
      if (data.message) html += `<div>${richHtml(data.message)}</div>`;
      html += (data.restrictions || []).map((r) => formulaHtml(r, false)).join("");
      html += stepsHtml(data.steps);
      if (data.result?.latex) html += `<div class="actions"><button class="btn" id="sp-copy">Copiar LaTeX</button></div>`;
      out.innerHTML = html;
      out.querySelector("#sp-copy")?.addEventListener("click", () => copyText(data.result.latex, "LaTeX copiado."));
    } catch (err) {
      out.innerHTML = `<div class="status-danger">La operación no se completó</div><div>${richHtml(err.message)}</div>`;
    }
  });
}

function renderRoots() {
  document.getElementById("calc-work").innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">Coeficientes y condiciones</h3>
        ${formulaHtml("a y'' + b y' + c y = 0")}
        <div class="actions">
          <div class="field"><label>a</label><input class="input" id="rt-a" value="1" /></div>
          <div class="field"><label>b</label><input class="input" id="rt-b" value="-3" /></div>
          <div class="field"><label>c</label><input class="input" id="rt-c" value="2" /></div>
        </div>
        <div class="muted small">${richHtml("Condiciones en $t=0$")}</div>
        <div class="actions">
          <div class="field"><label>Posición inicial</label><input class="input" id="rt-y" value="1" /></div>
          <div class="field"><label>Pendiente inicial</label><input class="input" id="rt-v" value="0" /></div>
        </div>
        <div class="slider-row">
          <div class="slider-head"><span>Horizonte temporal</span><span id="rt-end-lbl">4 s</span></div>
          <input type="range" id="rt-end" min="1" max="12" step="0.1" value="4" />
        </div>
      </div>
      <div class="card">
        <h3 class="card-title">Raíces y respuesta</h3><hr class="divider" />
        <div id="rt-out"></div>
      </div>
    </div>`;

  const ids = ["rt-a", "rt-b", "rt-c", "rt-y", "rt-v", "rt-end"];
  const els = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
  const out = document.getElementById("rt-out");

  function draw() {
    document.getElementById("rt-end-lbl").textContent = `${els["rt-end"].value} s`;
    try {
      const parseNum = (id, lbl) => {
        const n = Number(els[id].value.trim().replace(/−/g, "-"));
        if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw new Error(`${lbl} debe ser un número finito.`);
        return n;
      };
      const aa = parseNum("rt-a", "a"), bb = parseNum("rt-b", "b"), cc = parseNum("rt-c", "c");
      const yy = parseNum("rt-y", "y(0)"), vv = parseNum("rt-v", "y′(0)");
      const horizon = Number(els["rt-end"].value);
      if (aa === 0) throw new Error("El coeficiente a debe ser distinto de cero.");
      const delta = bb * bb - 4 * aa * cc;
      const real = -bb / (2 * aa);
      const gap = Math.sqrt(Math.abs(delta)) / (2 * Math.abs(aa));
      if (Math.abs(real) > 50 || gap > 50) throw new Error("Ajusta los coeficientes para obtener raíces dentro de ±50.");

      let points, general, text, response;
      if (delta > 0) {
        const r1 = real + gap, r2 = real - gap;
        points = [[r1, 0], [r2, 0]];
        general = `C_1 e^{(${r1.toPrecision(5)})t} + C_2 e^{(${r2.toPrecision(5)})t}`;
        text = "Dos raíces reales distintas";
        const amp = (vv - r2 * yy) / (r1 - r2);
        response = (t) => amp * Math.exp(r1 * t) + (yy - amp) * Math.exp(r2 * t);
      } else if (delta < 0) {
        points = [[real, gap], [real, -gap]];
        general = `e^{(${real.toPrecision(5)})t}\\left[C_1\\cos((${gap.toPrecision(5)})t)+C_2\\sin((${gap.toPrecision(5)})t)\\right]`;
        text = "Raíces complejas conjugadas";
        response = (t) => Math.exp(real * t) * (yy * Math.cos(gap * t) + ((vv - real * yy) * Math.sin(gap * t)) / gap);
      } else {
        points = [[real, 0]];
        general = `(C_1 + C_2 t)e^{(${real.toPrecision(5)})t}`;
        text = "Raíz real repetida";
        response = (t) => Math.exp(real * t) * (yy + (vv - real * yy) * t);
      }
      const stability = points.some((p) => p[0] > 0) || (delta === 0 && real === 0)
        ? "Inestable" : points.every((p) => p[0] < 0) ? "Asintóticamente estable" : "Estable en sentido lineal";

      const poles = points.map(([re, im], i) => {
        const imStr = im ? `${im > 0 ? "+" : "-"}${Math.abs(im).toPrecision(5)}\\,i` : "";
        const name = points.length === 1 ? "r_1=r_2" : `r_${i + 1}`;
        return `${name}=${re.toPrecision(5)}${imStr}`;
      });
      const times = Array.from({ length: 160 }, (_, i) => (i * horizon) / 159);
      const curvePts = times.map((t) => {
        const yv = response(t);
        return [t, Number.isFinite(yv) && Math.abs(yv) < 1e12 ? yv : null];
      });

      out.innerHTML = `
        ${formulaHtml(`${aa}r^2 + (${bb})r + (${cc}) = 0`)}
        <div><strong>${escapeHtml(text)}</strong> · ${escapeHtml(stability)}</div>
        ${formulaHtml(poles.join(",\\qquad "))}
        ${formulaHtml("y(t)=" + general)}
        <h4 style="margin:6px 0">Plano complejo</h4>
        <div class="canvas-wrap"><canvas id="rt-plane"></canvas></div>
        <h4 style="margin:6px 0">Respuesta temporal</h4>
        <div class="canvas-wrap"><canvas id="rt-resp"></canvas></div>`;
      drawPlotCanvas(out.querySelector("#rt-plane"), { series: [["Raíces", points]], xLabel: "Re(r)", yLabel: "Im(r)" }, { height: 220, scatter: true });
      drawPlotCanvas(out.querySelector("#rt-resp"), { series: [["y(t)", curvePts]], xLabel: "t", yLabel: "y(t)" }, { height: 220 });
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  }

  ids.forEach((id) => els[id].addEventListener("input", draw));
  draw();
}

function renderSystem(ctx, targetId, verify) {
  const seed = verify ? ctx.systemVerifyDraft || {} : {};
  if (verify) ctx.systemVerifyDraft = null;
  document.getElementById(targetId).innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">Sistema de ecuaciones</h3>
        <div class="field"><label>Ecuaciones, una por línea</label><textarea id="sys-eq" rows="3">${escapeHtml(seed.equations || "x'=x+y\ny'=x-y")}</textarea></div>
        <div class="preview-box" id="sys-eq-prev"></div>
        <div class="field"><label>Funciones en el orden de las ecuaciones</label><input class="input" id="sys-vars" value="${escapeHtml(seed.variables || "x,y")}" /></div>
        <div class="actions">
          <div class="field"><label>Variable independiente</label><input class="input" id="sys-ind" value="${escapeHtml(seed.independent || "t")}" maxlength="1" /></div>
          <div class="field"><label>Valores iniciales en cero (opcional)</label><input class="input" id="sys-init" value="${escapeHtml(seed.initial || "")}" placeholder="1, 0" /></div>
        </div>
        ${verify ? `
          <div class="field"><label>Soluciones, una por línea</label><textarea id="sys-sols" rows="3">${escapeHtml(seed.solutions || "")}</textarea></div>
          <div class="preview-box" id="sys-sols-prev"></div>` : ""}
        <div class="muted small">Introduce de dos a cuatro ecuaciones lineales de primer orden con matriz de coeficientes constante.</div>
        <div class="actions"><button class="btn btn-primary" id="sys-run">${verify ? "Verificar sistema" : "Resolver sistema"}</button></div>
      </div>
      <div class="card">
        <h3 class="card-title">Resultado</h3><hr class="divider" />
        <div id="sys-out"><p class="muted small">Se mostrarán la matriz, las soluciones y sus residuos.</p></div>
      </div>
    </div>`;

  const eqEl = document.getElementById("sys-eq");
  bindPreview(eqEl, document.getElementById("sys-eq-prev"), true);
  const solsEl = document.getElementById("sys-sols");
  if (solsEl) bindPreview(solsEl, document.getElementById("sys-sols-prev"), true);

  document.getElementById("sys-run").addEventListener("click", async () => {
    const out = document.getElementById("sys-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Calculando…</span></div>`;
    try {
      const split = (s, sep) => s.split(sep).map((x) => x.trim()).filter(Boolean);
      const params = {
        equations: split(eqEl.value, "\n"),
        variables: split(document.getElementById("sys-vars").value, ","),
        independent: document.getElementById("sys-ind").value.trim(),
        initial: split(document.getElementById("sys-init").value, ","),
      };
      if (verify) params.solutions = split(solsEl.value, "\n");
      const data = await engineClient.compute(verify ? "verify_system" : "system", params);
      let html = `${renderStatus(data)}<div>${richHtml(data.message)}</div>`;
      if (data.matrix) html += `<h4 style="margin:6px 0">Matriz de coeficientes</h4>${packHtml(data.matrix)}`;
      if (data.forcing) html += `<div class="muted small">Forzamiento</div>${packHtml(data.forcing)}`;
      for (const [title, k] of [["Valores propios", "values"], ["Soluciones", "solutions"], ["Residuos por ecuación", "residuals"]]) {
        if (data[k]?.length) html += `<h4 style="margin:6px 0">${title}</h4>${data[k].map(packHtml).join("")}`;
      }
      if (data.vectors?.length) {
        html += `<h4 style="margin:6px 0">Vectores propios</h4>`;
        for (const rec of data.vectors) {
          html += `<div class="muted small">${richHtml("Para $\\lambda=" + rec.latex + "$")}</div>` + (rec.basis || []).map(packHtml).join("");
        }
      }
      html += stepsHtml(data.steps);
      if (!verify && data.solutions?.length) {
        html += `<div class="actions"><button class="btn" id="sys-to-verify">Verificar sistema</button><button class="btn" data-go="/laboratorio/sistemas">Simular en laboratorio</button></div>`;
      }
      out.innerHTML = html;
      out.querySelector("#sys-to-verify")?.addEventListener("click", () => {
        ctx.systemVerifyDraft = {
          equations: eqEl.value,
          variables: document.getElementById("sys-vars").value,
          independent: document.getElementById("sys-ind").value,
          initial: document.getElementById("sys-init").value,
          solutions: data.solutions.map((s) => s.expression).join("\n"),
        };
        ctx.go("/verificador/sistemas");
      });
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

function renderVerifyOde(ctx, targetId) {
  const seed = ctx.verifyDraft || {};
  ctx.verifyDraft = null;
  document.getElementById(targetId).innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">Datos para la verificación</h3>
        <div class="field"><label>Ecuación diferencial</label><textarea id="vo-eq" rows="2">${escapeHtml(seed.equation || "y'' - 3y' + 2y = 0")}</textarea></div>
        <div class="preview-box" id="vo-eq-prev"></div>
        <div class="field"><label>Solución propuesta</label><textarea id="vo-sol" rows="2">${escapeHtml(seed.solution || "exp(2*x)")}</textarea></div>
        <div class="preview-box" id="vo-sol-prev"></div>
        <div class="actions">
          <div class="field"><label>Variable independiente</label><input class="input" id="vo-ind" value="${escapeHtml(seed.independent || "x")}" maxlength="1" /></div>
          <div class="field"><label>Función dependiente</label><input class="input" id="vo-dep" value="${escapeHtml(seed.dependent || "y")}" maxlength="1" /></div>
        </div>
        <div class="actions">
          <div class="field"><label>Intervalo real abierto (opcional)</label><input class="input" id="vo-dom" placeholder="-3, 3" /></div>
          <div class="field"><label>Tolerancia numérica (opcional)</label><input class="input" id="vo-tol" placeholder="0.001" /></div>
        </div>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:14px;cursor:pointer">
          <input type="checkbox" id="vo-gen" /> Comprobar que la solución sea general
        </label>
        <div>
          <div style="font-size:13px;font-weight:600;margin-bottom:6px">Condiciones iniciales o de frontera</div>
          <div id="vo-conds" style="display:flex;flex-direction:column;gap:8px"></div>
          <div class="actions" style="margin-top:8px"><button class="btn" id="vo-add-cond">+ Agregar condición</button></div>
        </div>
        <div class="actions">
          <button class="btn btn-primary" id="vo-verify">Verificar</button>
          <button class="btn" id="vo-solve">Consultar familia general</button>
        </div>
      </div>
      <div class="card">
        <h3 class="card-title">Resultado</h3><hr class="divider" />
        <div id="vo-out"><p class="muted small">Aquí aparecerán las derivadas, sustituciones, el residuo y las condiciones.</p></div>
      </div>
    </div>`;

  const eqEl = document.getElementById("vo-eq");
  const solEl = document.getElementById("vo-sol");
  const depEl = document.getElementById("vo-dep");
  bindPreview(eqEl, document.getElementById("vo-eq-prev"));
  bindPreview(solEl, document.getElementById("vo-sol-prev"));
  const conds = createConditionsManager(document.getElementById("vo-conds"), depEl);
  if (seed.conditions) conds.replace(seed.conditions);
  document.getElementById("vo-add-cond").addEventListener("click", () => conds.add());

  document.getElementById("vo-verify").addEventListener("click", async () => {
    const out = document.getElementById("vo-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Verificando…</span></div>`;
    try {
      const params = {
        equation: eqEl.value.trim(),
        independent: document.getElementById("vo-ind").value.trim(),
        dependent: depEl.value.trim(),
        solution: solEl.value.trim(),
        general: document.getElementById("vo-gen").checked,
        conditions: conds.read(),
        domain: document.getElementById("vo-dom").value.replace(/−/g, "-").trim(),
      };
      const tolRaw = document.getElementById("vo-tol").value.trim();
      if (tolRaw) {
        const tol = Number(tolRaw);
        if (!Number.isFinite(tol) || tol <= 0 || tol > 0.1) throw new Error("Usa una tolerancia mayor que 0 y de hasta 0.1.");
        params.tolerance = tol;
      }
      const v = await engineClient.compute("verify", params);
      let html = `${renderStatus(v)}<div>${richHtml(v.message)}</div>`;
      if (v.derivatives?.length) {
        html += `<h4 style="margin:6px 0">Derivadas</h4>` + v.derivatives.map((d) => `<div class="muted small">Orden ${d.order}</div>${packHtml(d)}`).join("");
      }
      if (v.substitution) html += `<h4 style="margin:6px 0">Sustitución original</h4>${packHtml(v.substitution)}`;
      if (v.residual) html += `<h4 style="margin:6px 0">Residuo simplificado</h4>${packHtml(v.residual)}`;
      if (v.counterexample && v.status === "incorrect") {
        html += `<div class="muted small">${richHtml(`En $${v.counterexample.point.latex}$, el residuo es $${v.counterexample.residual.latex}$.`)}</div>`;
      }
      html += (v.restrictions || []).map((r) => formulaHtml(r, false)).join("");
      out.innerHTML = html;
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  });

  document.getElementById("vo-solve").addEventListener("click", async () => {
    const out = document.getElementById("vo-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Calculando…</span></div>`;
    try {
      const v = await engineClient.compute("solve", {
        equation: eqEl.value.trim(),
        independent: document.getElementById("vo-ind").value.trim(),
        dependent: depEl.value.trim(),
        conditions: [],
        method: "auto",
      });
      out.innerHTML = `<h4 style="margin:0">Familia general calculada</h4>` + (v.solutions || []).map(packHtml).join("");
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  });
}

function renderStepsVerifier(targetId) {
  let steps = [{ op: "derivative", after: "2x" }];
  document.getElementById(targetId).innerHTML = `
    <div class="panel-split">
      <div class="card">
        <h3 class="card-title">Pasos del estudiante</h3>
        <div class="field"><label>Expresión inicial</label><input class="input" id="sv-start" value="x^2" /></div>
        <div class="preview-box" id="sv-start-prev"></div>
        <div class="actions">
          <div class="field"><label>Variable independiente</label><input class="input" id="sv-var" value="x" maxlength="1" /></div>
          <div class="field"><label>Parámetros adicionales (opcional)</label><input class="input" id="sv-params" placeholder="y, a" /></div>
        </div>
        <div id="sv-rows" style="display:flex;flex-direction:column;gap:8px"></div>
        <div class="actions">
          <button class="btn" id="sv-add">+ Agregar paso</button>
          <button class="btn btn-primary" id="sv-check">Revisar pasos</button>
        </div>
      </div>
      <div class="card">
        <h3 class="card-title">Resultado</h3><hr class="divider" />
        <div id="sv-out"><p class="muted small">La comprobación se detiene en el primer paso que necesita revisión.</p></div>
      </div>
    </div>`;

  const startEl = document.getElementById("sv-start");
  bindPreview(startEl, document.getElementById("sv-start-prev"));
  const rowsEl = document.getElementById("sv-rows");

  function drawRows() {
    rowsEl.innerHTML = "";
    steps.forEach((st, idx) => {
      const box = document.createElement("div");
      box.className = "card card-compact";
      box.innerHTML = `
        <div class="actions">
          <div class="field"><label>Operación ${idx + 1}</label>
            <select data-op>
              <option value="equivalence" ${st.op === "equivalence" ? "selected" : ""}>Equivalencia algebraica</option>
              <option value="derivative" ${st.op === "derivative" ? "selected" : ""}>Derivar</option>
              <option value="integral" ${st.op === "integral" ? "selected" : ""}>Integrar</option>
            </select>
          </div>
          <button type="button" class="icon-btn" data-del title="Quitar paso">✕</button>
        </div>
        <div class="field"><label>Resultado del paso</label><input class="input" data-val value="${escapeHtml(st.after)}" /></div>`;
      box.querySelector("[data-op]").addEventListener("change", (e) => { st.op = e.target.value; });
      box.querySelector("[data-val]").addEventListener("input", (e) => { st.after = e.target.value; });
      box.querySelector("[data-del]").addEventListener("click", () => {
        if (steps.length === 1) return toast("Conserva al menos un paso.");
        steps.splice(idx, 1);
        drawRows();
      });
      rowsEl.appendChild(box);
    });
  }

  document.getElementById("sv-add").addEventListener("click", () => {
    if (steps.length >= 10) return toast("Puedes revisar hasta diez transformaciones a la vez.");
    steps.push({ op: "equivalence", after: "" });
    drawRows();
  });

  document.getElementById("sv-check").addEventListener("click", async () => {
    const out = document.getElementById("sv-out");
    out.innerHTML = `<div class="actions"><div class="spinner"></div><span>Revisando procedimiento…</span></div>`;
    const ops = { equivalence: "Equivalencia algebraica", derivative: "Derivar", integral: "Integrar" };
    try {
      let current = startEl.value.trim();
      const params = document.getElementById("sv-params").value.split(",").map((s) => s.trim()).filter(Boolean);
      const variable = document.getElementById("sv-var").value.trim();
      let html = `<h4 style="margin:0">Revisión del procedimiento</h4>`;
      for (let i = 0; i < steps.length; i++) {
        const after = steps[i].after.trim();
        if (!current || !after) throw new Error(`Completa la expresión inicial y el resultado del paso ${i + 1}.`);
        const res = await engineClient.compute("equivalent", { before: current, after, variable, parameters: params, operation: steps[i].op });
        const ok = res.equivalent === true;
        html += `<div class="${ok ? "status-success" : "status-danger"}">Paso ${i + 1} · ${ops[steps[i].op]}</div><div>${richHtml(res.message || "")}</div>`;
        if (!ok) {
          html += `<div class="muted small">Corrige este paso e intenta de nuevo.</div>`;
          break;
        }
        current = after;
      }
      out.innerHTML = html;
    } catch (err) {
      out.innerHTML = `<div class="status-danger">${escapeHtml(err.message)}</div>`;
    }
  });
  drawRows();
}

export function renderCalculator(ctx, root, key = "") {
  const cleanKey = key.split("/")[0];
  root.innerHTML = `
    <div>
      <h1 class="page-title">Calculadora de ecuaciones diferenciales</h1>
      <p class="muted">Clasifica, resuelve y visualiza ecuaciones diferenciales directo en el navegador.</p>
    </div>
    ${tabsHtml("/calculadora", CALC_TABS, cleanKey)}
    ${cleanKey === "raices" ? "" : pyodideBannerHtml()}
    ${cleanKey === "metodo" ? `
      <div class="grid-3">
        <div class="card"><h3 class="card-title">Primer orden</h3><p class="small">${richHtml("Aísla $y'$. Busca un producto $X(x)Y(y)$, la forma $y'+p(x)y=q(x)$ o un diferencial exacto.")}</p></div>
        <div class="card"><h3 class="card-title">Orden superior</h3><p class="small">Con coeficientes constantes, construye el polinomio característico. En Cauchy–Euler, comprueba la potencia de $x$ en cada derivada.</p></div>
        <div class="card"><h3 class="card-title">Problema inicial</h3><p class="small">Con coeficientes constantes y condiciones en cero, considera Laplace. Si solo se despeja la pendiente, prueba Euler o RK4.</p></div>
      </div>` : ""}
    <div id="calc-work"></div>`;

  attachPyodideBanner(root);
  if (cleanKey === "laplace" || cleanKey === "wronskiano") renderSpecial(cleanKey);
  else if (cleanKey === "sistemas") renderSystem(ctx, "calc-work", false);
  else if (cleanKey === "raices") renderRoots();
  else renderSolver(ctx, root, cleanKey);
}

export function renderVerifier(ctx, root, key = "") {
  const cleanKey = key.split("/")[0];
  root.innerHTML = `
    <div>
      <h1 class="page-title">Verificador de resultados</h1>
      <p class="muted">Comprueba una solución por sustitución o revisa un procedimiento.</p>
    </div>
    ${tabsHtml("/verificador", VERIFY_TABS, cleanKey)}
    ${pyodideBannerHtml()}
    <div id="ver-work"></div>`;

  attachPyodideBanner(root);
  if (cleanKey === "sistemas") renderSystem(ctx, "ver-work", true);
  else if (cleanKey === "pasos") renderStepsVerifier("ver-work");
  else renderVerifyOde(ctx, "ver-work");
}
