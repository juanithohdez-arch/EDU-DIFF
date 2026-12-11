// Banco de ejercicios (1,200 reactivos), Autoevaluaciones, Progreso del estudiante y Editor local.
import { engineClient } from "../engine-client.js";
import { richHtml, previewLatex, escapeHtml, externalUrlOk, toast } from "../math-ui.js";
import { drawPlotCanvas } from "../plot-canvas.js";

const LEVELS = ["Básico", "Intermedio", "Avanzado"];
const NUMERIC_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

const ASSESSMENT_ITEMS = [
  {
    id: "diag-orden", phase: "1-1", topic: "Clasificación", difficulty: "Básico",
    type: "Clasificación", check: "choice", prompt: "¿Cuál es el orden de $y'''+xy'=4$?",
    options: ["1", "2", "3"].map((v) => ({ label: v, value: v })), answer: "3",
    hints: ["Identifica la derivada de mayor orden."],
    solution: ["La ecuación incluye $y'''$, que es la tercera derivada."],
  },
  {
    id: "diag-equilibrio", phase: "1-2", topic: "Equilibrios", difficulty: "Básico",
    type: "Verdadero o falso", check: "choice",
    prompt: "$y=0$ es una solución de equilibrio de $y'=y(2-y)$.",
    options: [{ label: "Verdadero", value: "V" }, { label: "Falso", value: "F" }], answer: "V",
    hints: ["Evalúa $y(2-y)$ en $y=0$."],
    solution: ["Al sustituir $y=0$, el lado derecho y la derivada son cero."],
  },
  {
    id: "diag-grafica", phase: "1-4", topic: "Interpretación de gráficas", difficulty: "Intermedio",
    type: "Interpretación gráfica", check: "choice",
    prompt: "La temperatura se acerca a uno de los valores indicados. ¿Cuál es la temperatura ambiente?",
    chart: [[0, 80], [2, 43.3], [4, 29.85], [6, 24.89], [8, 23.06], [10, 22.39]],
    options: [22, 45, 80].map((v) => ({ label: `$${v}\\,{}^\\circ\\mathrm{C}$`, value: String(v) })), answer: "22",
    hints: ["Compara la cola de la curva con la escala vertical."],
    solution: ["La temperatura disminuye hacia $22\\,{}^\\circ\\mathrm{C}$, el equilibrio del modelo."],
  },
  {
    id: "diag-procedimiento", phase: "2-2", topic: "Ecuación característica",
    difficulty: "Intermedio", type: "Procedimiento", check: "expression", variable: "r",
    prompt: "Halla el polinomio característico de $y''-4y'+4y=0$. Escribe el polinomio en $r$ y justifica cómo se obtiene.",
    answer: "r^2-4*r+4", hints: ["Sustituye $y=e^{rx}$ en la ecuación."],
    solution: ["Se obtiene $y'=r e^{rx}$ y $y''=r^2e^{rx}$. Factorizar $e^{rx}$ deja $r^2-4r+4$."],
  },
];

function parseNumeric(raw) {
  const parts = String(raw ?? "").trim().replace(/−/g, "-").replace(/,/g, ".").split("/");
  if (parts.length !== 1 && parts.length !== 2) return null;
  if (!parts.every((p) => NUMERIC_RE.test(p.trim()))) return null;
  const nums = parts.map((p) => Number(p.trim()));
  if (nums.length === 2 && nums[1] === 0) return null;
  const res = nums.length === 1 ? nums[0] : nums[0] / nums[1];
  return Number.isFinite(res) ? res : null;
}

async function gradeExercise(exercise, rawAnswer) {
  const answer = String(rawAnswer ?? "").trim();
  if (!answer) return { valid: false, correct: false, message: "Escribe o selecciona una respuesta." };
  const check = exercise.check || "numeric";
  const expected = String(exercise.answer ?? "").trim();
  if (check === "choice") {
    const correct = answer === expected;
    return { valid: true, correct, message: correct ? "Respuesta correcta." : "Revisa el criterio para distinguir las opciones." };
  }
  if (check === "numeric") {
    const val = parseNumeric(answer), target = parseNumeric(expected);
    if (val === null || target === null) {
      return { valid: false, correct: false, message: "Introduce un número finito. Puedes usar una fracción como 1/3." };
    }
    const tol = 1e-6 * Math.max(1, Math.abs(target));
    const correct = Math.abs(val - target) <= tol;
    return { valid: true, correct, message: correct ? "El resultado numérico coincide." : "Revisa la sustitución y las operaciones." };
  }
  const expression = answer.replace(/^\s*[a-z][a-z_]{0,4}(?:\s*\([xyt,s\s]+\))?\s*=\s*/i, "");
  try {
    const result = await engineClient.compute("equivalent", {
      before: expression,
      after: expected,
      variable: exercise.variable || "x",
      parameters: exercise.parameters || [],
      operation: "equivalence",
    });
    if (result.equivalent === true) {
      const expRules = new Set(result.expectedRestrictions || []);
      if (!(result.inputRestrictions || []).every((r) => expRules.has(r))) {
        return { valid: false, correct: false, message: "Las expresiones coinciden en el dominio común. Tu respuesta agrega restricciones." };
      }
      return { valid: true, correct: true, message: "El motor simbólico comprobó la equivalencia." };
    }
    const valid = !["indeterminate", "invalid", "error"].includes(result.status);
    return { valid, correct: false, message: result.message || "Revisa la equivalencia de las expresiones." };
  } catch (err) {
    return { valid: false, correct: false, message: err.message || "No fue posible comprobar la expresión." };
  }
}

function renderAnswerWidget(exercise, containerId) {
  const el = document.getElementById(containerId);
  if (!el) return () => "";
  if (exercise.options?.length) {
    el.innerHTML = `
      <div class="field"><label>Selecciona tu respuesta</label>
        <div style="display:flex;flex-direction:column;gap:6px" id="${containerId}-opts">
          ${exercise.options.map((opt, idx) => `
            <label style="display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;cursor:pointer;background:var(--canvas)">
              <input type="radio" name="${containerId}-radio" value="${escapeHtml(opt.value)}" ${idx === 0 ? "" : ""} />
              <span>${richHtml(opt.label)}</span>
            </label>`).join("")}
        </div>
      </div>`;
    return () => el.querySelector(`input[name="${containerId}-radio"]:checked`)?.value || "";
  }
  el.innerHTML = `
    <div class="field">
      <label for="${containerId}-inp">Respuesta matemática</label>
      <input class="input" id="${containerId}-inp" maxlength="320" placeholder="${exercise.check === "expression" ? "Ej. C*exp(x^2)" : "Ej. 2 o 1/3"}" />
    </div>
    ${exercise.check === "expression" ? `<div class="preview-box" id="${containerId}-prev" hidden></div>` : ""}`;
  const inp = document.getElementById(`${containerId}-inp`);
  const prev = document.getElementById(`${containerId}-prev`);
  if (prev) {
    inp.addEventListener("input", () => {
      const v = inp.value.trim();
      prev.hidden = !v;
      if (v) prev.innerHTML = richHtml(`$${previewLatex(v)}$`);
    });
  }
  return () => inp.value;
}

function drawExerciseChart(canvas, exercise) {
  if (!canvas || !Array.isArray(exercise.chart) || exercise.chart.length < 2) return;
  const isTemp = exercise.id === "diag-grafica";
  drawPlotCanvas(canvas, {
    series: [["Curva", exercise.chart]],
    xLabel: isTemp ? "t (min)" : "x",
    yLabel: isTemp ? "T (°C)" : "y",
  }, { height: 210 });
}

function markSolved(ctx, exerciseId) {
  const solved = ctx.state.progress.solvedExercises || [];
  if (!solved.includes(exerciseId)) {
    solved.push(exerciseId);
    ctx.state.progress.solvedExercises = solved;
    ctx.saveState();
  }
}

export async function renderPractice(ctx, root, phase = "", exerciseId = "") {
  const baseExercises = await ctx.loadJson("exercises");
  const bank = [...baseExercises, ...(ctx.state.admin.exercises || [])];
  let generated = ctx.data.generated || null;
  let initial = bank.find((q) => q.id === exerciseId) || null;
  if (!initial && exerciseId) {
    generated = await ctx.loadJson("generated");
    initial = generated.find((q) => q.id === exerciseId) || null;
  }

  const phases = ctx.data.core.phases;
  const uniqueSorted = (field) => [...new Set(bank.map((q) => q[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));

  root.innerHTML = `
    <div>
      <h1 class="page-title">Banco de ejercicios</h1>
      <p class="muted">Filtra por fase y método, comprueba tus respuestas y consulta pistas.</p>
    </div>
    <div class="card">
      <div class="grid-3">
        <div class="field"><label>Fase</label>
          <select id="b-phase"><option value="">Todas las fases</option>
            ${phases.map((p) => `<option value="${p.id}" ${(phase || initial?.phase) === p.id ? "selected" : ""}>${p.id} · ${escapeHtml(p.title)}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>Elemento</label>
          <select id="b-element"><option value="">Todos</option><option value="1">Elemento 1</option><option value="2">Elemento 2</option><option value="3">Elemento 3</option></select>
        </div>
        <div class="field"><label>Dificultad</label>
          <select id="b-diff"><option value="">Todas</option>${LEVELS.map((l) => `<option value="${l}">${l}</option>`).join("")}</select>
        </div>
        <div class="field"><label>Tema</label>
          <select id="b-topic"><option value="">Todos</option>${uniqueSorted("topic").map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v.replace(/\$/g, ""))}</option>`).join("")}</select>
        </div>
        <div class="field"><label>Método</label>
          <select id="b-method"><option value="">Todos</option>${uniqueSorted("method").map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}</select>
        </div>
        <div class="field"><label>Tipo</label>
          <select id="b-type"><option value="">Todos</option>${uniqueSorted("type").map((v) => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join("")}</select>
        </div>
      </div>
      <div class="muted small" id="b-count"></div>
      <div class="field"><label>Elegir ejercicio</label><select id="b-select"></select></div>
      <div class="actions"><button class="btn" id="b-random">Elegir variante al azar (1,200 disponibles)</button></div>
    </div>
    <div id="b-question"></div>
  `;

  const filterEls = {
    phase: document.getElementById("b-phase"),
    element: document.getElementById("b-element"),
    difficulty: document.getElementById("b-diff"),
    topic: document.getElementById("b-topic"),
    method: document.getElementById("b-method"),
    type: document.getElementById("b-type"),
  };
  const selectEl = document.getElementById("b-select");
  const countEl = document.getElementById("b-count");
  const qBox = document.getElementById("b-question");
  let currentTarget = null;

  function eligible(items) {
    return items.filter((q) => Object.entries(filterEls).every(([k, el]) => {
      if (!el.value) return true;
      const val = k === "element" ? String(q.element ?? String(q.phase || "").slice(0, 1)) : String(q[k] ?? "");
      return val === el.value;
    }));
  }

  function showQuestion(ex) {
    currentTarget = ex;
    if (!ex) {
      qBox.innerHTML = `<div class="card"><p class="muted">Ajusta los filtros para ver los ejercicios disponibles.</p></div>`;
      return;
    }
    const solved = new Set(ctx.state.progress.solvedExercises || []);
    const showSol = ctx.state.admin?.showSolutions !== false;
    const hints = ex.hints || [];
    let hintCount = 0;

    qBox.innerHTML = `
      <div class="card">
        <div class="actions" style="justify-content:space-between">
          <h3 class="card-title">${richHtml(ex.topic || "Ejercicio")}</h3>
          ${solved.has(ex.id) ? `<span class="status-success small">✓ Resuelto</span>` : ""}
        </div>
        <div class="muted small">${escapeHtml(ex.phase || "")} · ${escapeHtml(ex.difficulty || "")} · ${escapeHtml(ex.method || "")}</div>
        <div style="font-size:16px">${richHtml(ex.prompt)}</div>
        ${ex.chart?.length >= 2 ? `<div class="canvas-wrap"><canvas id="b-chart"></canvas></div>` : ""}
        <div id="b-ans-wrap"></div>
        <div class="actions">
          <button class="btn btn-primary" id="b-check">Comprobar respuesta</button>
          ${hints.length ? `<button class="btn" id="b-hint">Pedir pista</button>` : ""}
          ${showSol && ex.solution?.length ? `<button class="btn" id="b-sol">Ver solución</button>` : ""}
        </div>
        <div id="b-feedback"></div>
        <div id="b-hints" style="display:flex;flex-direction:column;gap:4px"></div>
        <div id="b-solution" style="display:flex;flex-direction:column;gap:4px"></div>
        ${ex.reference ? `<div class="muted small">Referencia académica · ${escapeHtml(ex.reference)}</div>` : ""}
      </div>`;

    if (ex.chart?.length >= 2) drawExerciseChart(document.getElementById("b-chart"), ex);
    const getAnswer = renderAnswerWidget(ex, "b-ans-wrap");
    const checkBtn = document.getElementById("b-check");
    const fbEl = document.getElementById("b-feedback");

    checkBtn.addEventListener("click", async () => {
      checkBtn.disabled = true;
      fbEl.innerHTML = ex.check === "expression"
        ? `<div class="actions"><div class="spinner"></div><span>Verificando con SymPy…</span></div>`
        : "";
      try {
        const res = await gradeExercise(ex, getAnswer());
        fbEl.innerHTML = `<div class="${res.correct ? "status-success" : res.valid ? "status-review" : "status-danger"}">${richHtml(res.message)}</div>`;
        if (res.correct) markSolved(ctx, ex.id);
      } finally {
        checkBtn.disabled = false;
      }
    });

    document.getElementById("b-hint")?.addEventListener("click", (e) => {
      hintCount = Math.min(hintCount + 1, hints.length);
      document.getElementById("b-hints").innerHTML = hints.slice(0, hintCount).map((h, i) => `<div class="small"><strong>Pista ${i + 1}.</strong> ${richHtml(h)}</div>`).join("");
      if (hintCount >= hints.length) e.currentTarget.disabled = true;
    });

    document.getElementById("b-sol")?.addEventListener("click", (e) => {
      document.getElementById("b-solution").innerHTML = `<h4 style="margin:6px 0">Solución razonada</h4>` + ex.solution.map((l) => `<div>${richHtml(l)}</div>`).join("");
      e.currentTarget.disabled = true;
    });
  }

  function refresh(preferred = null) {
    const matches = eligible(bank);
    selectEl.innerHTML = matches.map((q) => `<option value="${escapeHtml(q.id)}">${escapeHtml(q.id)} · ${escapeHtml(q.topic || "Ejercicio")}</option>`).join("");
    if (preferred && !matches.some((m) => m.id === preferred.id)) {
      const opt = document.createElement("option");
      opt.value = preferred.id;
      opt.textContent = `${preferred.id} (variante) · ${preferred.topic || "Ejercicio"}`;
      selectEl.prepend(opt);
    }
    const chosen = preferred || matches[0] || null;
    if (chosen) selectEl.value = chosen.id;
    countEl.textContent = `${matches.length} de ${bank.length} ejercicios base`;
    showQuestion(chosen);
  }

  Object.values(filterEls).forEach((el) => el.addEventListener("change", () => refresh()));
  selectEl.addEventListener("change", () => {
    const found = [...bank, ...(generated || [])].find((q) => q.id === selectEl.value);
    showQuestion(found || null);
  });

  document.getElementById("b-random").addEventListener("click", async () => {
    if (!generated) generated = await ctx.loadJson("generated");
    const matches = eligible(generated);
    const pool = matches.length ? matches : eligible(bank);
    if (!pool.length) return toast("No hay variantes con los filtros actuales.");
    const distinct = pool.filter((q) => q !== currentTarget);
    const pick = (distinct.length ? distinct : pool)[Math.floor(Math.random() * (distinct.length || pool.length))];
    refresh(pick);
  });

  refresh(initial);
}

export async function renderAssessments(ctx, root, key = "") {
  const baseExercises = await ctx.loadJson("exercises");
  const poolAll = [...ASSESSMENT_ITEMS, ...baseExercises, ...(ctx.state.admin.exercises || [])];
  const custom = ctx.state.admin.quizzes || [];
  const options = [
    ["diagnostico", "Diagnóstico de práctica"],
    ["curso", "Práctica general"],
    ...ctx.data.core.units.map((u) => [`ec-${u.id}`, `Práctica del elemento ${u.id}`]),
    ...ctx.data.core.phases.map((p) => [p.id, `${p.id} · ${p.title}`]),
    ...custom.map((c) => [c.id, c.title]),
  ];

  let timerHandle = null;
  const clearTimer = () => { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } };

  function showReview(review) {
    clearTimer();
    const correct = review.responses.filter((r) => r.correct).length;
    const total = review.questions.length;
    const byId = Object.fromEntries(review.responses.map((r) => [r.id, r]));
    const showSol = ctx.state.admin?.showSolutions !== false;

    root.innerHTML = `
      <div>
        <h1 class="page-title">Revisión de la autoevaluación</h1>
        <p class="muted">${escapeHtml(review.title)}</p>
      </div>
      <div class="card">
        <h3 class="card-title">${correct} de ${total} respuestas correctas</h3>
        <div class="actions"><button class="btn btn-primary" id="rev-back">Volver a autoevaluaciones</button></div>
        ${review.questions.map((item) => {
          const resp = byId[item.id];
          const note = !resp ? "Sin respuesta" : resp.correct ? "Correcta" : "Por revisar";
          return `
            <details class="tile">
              <summary>${richHtml(item.topic)} · ${note}</summary>
              <div class="tile-body">
                <div>${richHtml(item.prompt)}</div>
                ${resp ? `<div><strong>Tu respuesta:</strong> ${richHtml(resp.answer)}</div><div>${richHtml(resp.feedback)}</div>` : ""}
                ${resp?.procedure ? `<div class="muted small">Tu desarrollo: ${escapeHtml(resp.procedure)}</div>` : ""}
                ${showSol ? (item.solution || []).map((s) => `<div>${richHtml(s)}</div>`).join("") : ""}
              </div>
            </details>`;
        }).join("")}
      </div>`;
    document.getElementById("rev-back").addEventListener("click", () => {
      ctx.studyReview = null;
      renderConfig(review.id);
    });
  }

  function finishSession() {
    const s = ctx.studyAttempt;
    if (!s) return;
    clearTimer();
    ctx.studyAttempt = null;
    const correct = s.responses.filter((r) => r.correct).length;
    const history = ctx.state.progress.assessments || [];
    history.unshift({ id: s.id, title: s.title, correct, total: s.questions.length, date: new Date().toISOString() });
    ctx.state.progress.assessments = history.slice(0, 30);
    ctx.saveState();
    ctx.studyReview = { id: s.id, title: s.title, questions: s.questions, responses: s.responses };
    showReview(ctx.studyReview);
  }

  function showQuestion() {
    const s = ctx.studyAttempt;
    if (!s) return;
    if (s.index >= s.questions.length || (s.due && Date.now() >= s.due)) return finishSession();
    const item = s.questions[s.index];
    let hintUsed = 0;

    root.innerHTML = `
      <div>
        <span class="eyebrow">Pregunta ${s.index + 1} de ${s.questions.length}</span>
        <h1 class="page-title">${escapeHtml(s.title)}</h1>
        <p class="muted">${s.exam ? "Práctica sin ayudas. Podrás revisar tus respuestas al terminar." : "Práctica guiada con retroalimentación."}</p>
      </div>
      <div class="card">
        <div id="quiz-timer" class="muted small" style="font-weight:600"></div>
        <div class="muted small">${escapeHtml(item.difficulty)} · ${escapeHtml(item.type)}</div>
        <div style="font-size:16px">${richHtml(item.prompt)}</div>
        ${item.chart?.length >= 2 ? `<div class="canvas-wrap"><canvas id="q-chart"></canvas></div>` : ""}
        <div id="q-ans"></div>
        ${item.type === "Procedimiento" ? `<div class="field"><label>Tu desarrollo</label><textarea id="q-proc" rows="3" maxlength="2400"></textarea></div>` : ""}
        <div class="actions">
          <button class="btn btn-primary" id="q-submit">${s.exam ? "Guardar y seguir" : "Comprobar respuesta"}</button>
          ${!s.exam && s.hints && item.hints?.length ? `<button class="btn" id="q-hint">Pedir pista</button>` : ""}
          <button class="btn" id="q-end">Finalizar intento</button>
        </div>
        <div id="q-fb"></div>
      </div>`;

    if (item.chart?.length >= 2) drawExerciseChart(document.getElementById("q-chart"), item);
    const getAnswer = renderAnswerWidget(item, "q-ans");
    const timerEl = document.getElementById("quiz-timer");
    const updateTimer = () => {
      if (!s.due) return;
      const rem = Math.max(0, Math.ceil((s.due - Date.now()) / 1000));
      const m = Math.floor(rem / 60), sec = rem % 60;
      timerEl.textContent = `${m}:${String(sec).padStart(2, "0")} restantes`;
      if (rem <= 0) finishSession();
    };
    clearTimer();
    if (s.due) { updateTimer(); timerHandle = setInterval(updateTimer, 1000); }

    document.getElementById("q-end").addEventListener("click", finishSession);
    document.getElementById("q-hint")?.addEventListener("click", (e) => {
      hintUsed++;
      document.getElementById("q-fb").innerHTML = item.hints.slice(0, hintUsed).map((h) => `<div>${richHtml(h)}</div>`).join("");
      if (hintUsed >= item.hints.length) e.currentTarget.disabled = true;
    });

    const submitBtn = document.getElementById("q-submit");
    submitBtn.addEventListener("click", async () => {
      if (s.due && Date.now() >= s.due) return finishSession();
      submitBtn.disabled = true;
      const fb = document.getElementById("q-fb");
      const res = await gradeExercise(item, getAnswer());
      if (!res.valid) {
        fb.innerHTML = `<div class="status-danger">${richHtml(res.message)}</div>`;
        submitBtn.disabled = false;
        return;
      }
      s.responses.push({
        id: item.id,
        answer: getAnswer(),
        procedure: document.getElementById("q-proc")?.value || "",
        correct: res.correct,
        feedback: res.message,
      });
      if (res.correct) markSolved(ctx, item.id);
      if (s.exam) {
        s.index++;
        showQuestion();
        return;
      }
      fb.innerHTML = `<div class="${res.correct ? "status-success" : "status-review"}">${richHtml(res.message)}</div>
        <div class="actions" style="margin-top:8px"><button class="btn btn-primary" id="q-next">Siguiente</button></div>`;
      document.getElementById("q-next").addEventListener("click", () => { s.index++; showQuestion(); });
    });
  }

  function renderConfig(selectedKey = key) {
    clearTimer();
    const initialKey = options.some(([k]) => k === selectedKey) ? selectedKey : "diagnostico";
    root.innerHTML = `
      <div>
        <h1 class="page-title">Autoevaluaciones</h1>
        <p class="muted">Elige qué repasar y revisa tus respuestas al terminar.</p>
      </div>
      <div class="card">
        <div class="grid-2">
          <div class="field"><label>Autoevaluación</label>
            <select id="ev-cat">${options.map(([k, v]) => `<option value="${escapeHtml(k)}" ${k === initialKey ? "selected" : ""}>${escapeHtml(v)}</option>`).join("")}</select>
          </div>
          <div class="field"><label>Dificultad</label>
            <select id="ev-diff"><option value="">Todas</option>${LEVELS.map((l) => `<option value="${l}">${l}</option>`).join("")}</select>
          </div>
          <div class="field"><label>Número de preguntas (2 a 20)</label><input class="input" id="ev-count" type="number" min="2" max="20" value="6" /></div>
          <div class="field"><label>Tiempo en minutos (0 = sin límite)</label><input class="input" id="ev-min" type="number" min="0" max="180" value="0" /></div>
        </div>
        <div class="actions">
          <label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="ev-shuf" checked /> Selección aleatoria</label>
          <label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="ev-hints" checked /> Permitir pistas</label>
          <label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="ev-exam" ${ctx.state.admin?.exam ? "checked" : ""} /> Modo sin ayudas</label>
        </div>
        <div class="actions"><button class="btn btn-primary" id="ev-start">Iniciar autoevaluación</button></div>
        <div id="ev-status" class="status-danger"></div>
      </div>`;

    document.getElementById("ev-start").addEventListener("click", () => {
      const amount = Number(document.getElementById("ev-count").value);
      const mins = Number(document.getElementById("ev-min").value);
      const st = document.getElementById("ev-status");
      if (!Number.isInteger(amount) || amount < 2 || amount > 20 || !Number.isFinite(mins) || mins < 0 || mins > 180) {
        st.textContent = "Revisa los límites indicados en cada campo.";
        return;
      }
      const id = document.getElementById("ev-cat").value;
      const diff = document.getElementById("ev-diff").value;
      let pool = [...poolAll];
      if (diff) pool = pool.filter((q) => q.difficulty === diff);
      if (id.startsWith("ec-")) pool = pool.filter((q) => q.phase.startsWith(id.slice(3) + "-"));
      else if (ctx.data.core.phases.some((p) => p.id === id)) pool = pool.filter((q) => q.phase === id);
      else if (id !== "curso" && id !== "diagnostico") {
        const chosen = custom.find((c) => c.id === id);
        const byId = Object.fromEntries(pool.map((q) => [q.id, q]));
        pool = (chosen?.ids || []).map((k) => byId[k]).filter(Boolean);
      }
      if (document.getElementById("ev-shuf").checked) pool.sort(() => Math.random() - 0.5);
      if (id === "diagnostico") pool.sort((a, b) => (a.id.startsWith("diag-") ? -1 : 1) - (b.id.startsWith("diag-") ? -1 : 1));
      if (!pool.length) { st.textContent = "No hay preguntas para esta combinación."; return; }

      ctx.studyReview = null;
      ctx.studyAttempt = {
        id,
        title: Object.fromEntries(options)[id] || id,
        questions: pool.slice(0, amount),
        responses: [],
        index: 0,
        exam: document.getElementById("ev-exam").checked,
        hints: document.getElementById("ev-hints").checked,
        due: mins > 0 ? Date.now() + mins * 60000 : 0,
      };
      showQuestion();
    });
  }

  if (ctx.studyAttempt) showQuestion();
  else if (ctx.studyReview) showReview(ctx.studyReview);
  else renderConfig();
}

export async function renderProgress(ctx, root) {
  const lessons = await ctx.loadJson("lessons");
  const exercises = await ctx.loadJson("exercises");
  const completed = new Set(ctx.state.progress?.completedLessons || []);
  const solved = new Set(ctx.state.progress?.solvedExercises || []);
  const assessments = ctx.state.progress?.assessments || [];

  const lessonPct = lessons.length ? Math.round((completed.size / lessons.length) * 100) : 0;
  const exPct = exercises.length ? Math.min(100, Math.round((solved.size / exercises.length) * 100)) : 0;

  root.innerHTML = `
    <div>
      <h1 class="page-title">Mi progreso</h1>
      <p class="muted">Avance guardado localmente en este navegador.</p>
    </div>
    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Lecciones completadas</h3>
        <div style="font-size:24px;font-weight:700">${completed.size} de ${lessons.length} (${lessonPct}%)</div>
        <div class="progress-track"><div class="progress-fill" style="width:${lessonPct}%"></div></div>
        <div class="actions"><button class="btn" data-go="/temas">Explorar temas</button></div>
      </div>
      <div class="card">
        <h3 class="card-title">Ejercicios resueltos</h3>
        <div style="font-size:24px;font-weight:700">${solved.size} reactivos</div>
        <div class="progress-track"><div class="progress-fill" style="width:${exPct}%"></div></div>
        <div class="actions"><button class="btn" data-go="/banco">Ir al banco</button></div>
      </div>
    </div>
    <div class="card">
      <h3 class="card-title">Historial de autoevaluaciones</h3>
      ${assessments.length ? assessments.map((a) => `
        <div class="actions" style="justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0">
          <div><strong>${escapeHtml(a.title)}</strong><div class="muted small">${new Date(a.date).toLocaleString()}</div></div>
          <div class="stat-chip"><span class="val">${a.correct} / ${a.total}</span></div>
        </div>`).join("") : `<p class="muted small">Aún no has completado autoevaluaciones.</p>`}
    </div>
    <div class="actions"><button class="btn" id="prog-reset">Reiniciar progreso local</button></div>
  `;

  document.getElementById("prog-reset").addEventListener("click", () => {
    ctx.state.progress = { completedLessons: [], solvedExercises: [], assessments: [] };
    ctx.saveState();
    toast("Progreso reiniciado.");
    renderProgress(ctx, root);
  });
}

export async function renderLocalEditor(ctx, root) {
  const lessons = await ctx.loadJson("lessons");
  const activities = await ctx.loadJson("activities");
  const exercises = await ctx.loadJson("exercises");
  const admin = ctx.state.admin;
  const phases = ctx.data.core.phases;

  root.innerHTML = `
    <div>
      <h1 class="page-title">Editor local</h1>
      <p class="muted">Adapta lecciones y crea ejercicios, cuestionarios y referencias guardadas en tu navegador.</p>
    </div>
    <div class="card">
      <h3 class="card-title">Opciones de práctica</h3>
      <div class="actions">
        <label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="ed-sol" ${admin.showSolutions !== false ? "checked" : ""} /> Permitir consultar soluciones</label>
        <label style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="ed-exam" ${admin.exam ? "checked" : ""} /> Iniciar autoevaluaciones sin ayudas</label>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Editar lección</h3>
        <div class="field"><label>Lección</label>
          <select id="ed-les-sel">${lessons.map((l) => `<option value="${l.id}">${escapeHtml(l.title)}</option>`).join("")}</select>
        </div>
        <div class="field"><label>Título</label><input class="input" id="ed-les-title" /></div>
        <div class="field"><label>Introducción</label><textarea id="ed-les-intro" rows="2"></textarea></div>
        <div class="field"><label>Fundamento teórico</label><textarea id="ed-les-theory" rows="4"></textarea></div>
        <div class="field"><label>Resumen</label><textarea id="ed-les-sum" rows="2"></textarea></div>
        <div class="actions">
          <button class="btn btn-primary" id="ed-les-save">Guardar cambios</button>
          <button class="btn" id="ed-les-rest">Restaurar original</button>
        </div>
      </div>

      <div class="card">
        <h3 class="card-title">Agregar ejercicio al banco</h3>
        <div class="actions">
          <div class="field"><label>Fase</label><select id="ex-phase">${phases.map((p) => `<option value="${p.id}">${p.id}</option>`).join("")}</select></div>
          <div class="field"><label>Dificultad</label><select id="ex-diff">${LEVELS.map((l) => `<option value="${l}">${l}</option>`).join("")}</select></div>
          <div class="field"><label>Tipo de validación</label>
            <select id="ex-check"><option value="numeric">Numérico</option><option value="expression">Simbólico (SymPy)</option></select>
          </div>
        </div>
        <div class="actions">
          <div class="field"><label>Tema</label><input class="input" id="ex-topic" /></div>
          <div class="field"><label>Método</label><input class="input" id="ex-method" /></div>
        </div>
        <div class="field"><label>Enunciado (usa $...$ para LaTeX)</label><textarea id="ex-prompt" rows="2"></textarea></div>
        <div class="field"><label>Respuesta esperada</label><input class="input" id="ex-answer" /></div>
        <div class="field"><label>Solución razonada</label><textarea id="ex-solution" rows="2"></textarea></div>
        <div class="actions"><button class="btn btn-primary" id="ex-add">Agregar al banco</button></div>
        <div id="ex-list" class="small"></div>
      </div>
    </div>

    <div class="card">
      <h3 class="card-title">Agregar recurso bibliográfico</h3>
      <div class="field"><label>Referencia APA</label><textarea id="ref-apa" rows="2"></textarea></div>
      <div class="field"><label>Enlace web opcional</label><input class="input" id="ref-url" placeholder="https://..." /></div>
      <div class="actions"><button class="btn btn-primary" id="ref-add">Agregar a biblioteca</button></div>
      <div id="ref-list" class="small"></div>
    </div>
  `;

  document.getElementById("ed-sol").addEventListener("change", (e) => { admin.showSolutions = e.target.checked; ctx.saveState(); });
  document.getElementById("ed-exam").addEventListener("change", (e) => { admin.exam = e.target.checked; ctx.saveState(); });

  const lesSel = document.getElementById("ed-les-sel");
  const loadLesson = () => {
    const orig = lessons.find((l) => l.id === lesSel.value);
    const cur = { ...orig, ...(admin.lessons[lesSel.value] || {}) };
    document.getElementById("ed-les-title").value = cur.title || "";
    document.getElementById("ed-les-intro").value = cur.intro || "";
    document.getElementById("ed-les-theory").value = cur.theory || "";
    document.getElementById("ed-les-sum").value = cur.summary || "";
  };
  lesSel.addEventListener("change", loadLesson);
  loadLesson();

  document.getElementById("ed-les-save").addEventListener("click", () => {
    const title = document.getElementById("ed-les-title").value.trim();
    if (!title) return toast("Escribe un título para la lección.");
    admin.lessons[lesSel.value] = {
      title,
      intro: document.getElementById("ed-les-intro").value.trim(),
      theory: document.getElementById("ed-les-theory").value.trim(),
      summary: document.getElementById("ed-les-sum").value.trim(),
    };
    ctx.saveState();
    toast("Cambios locales guardados.");
  });
  document.getElementById("ed-les-rest").addEventListener("click", () => {
    delete admin.lessons[lesSel.value];
    ctx.saveState();
    loadLesson();
    toast("Se restauró el contenido original.");
  });

  function renderSavedLists() {
    document.getElementById("ex-list").innerHTML = (admin.exercises || []).map((e, i) => `
      <div class="actions" style="justify-content:space-between;padding:4px 0">
        <span>${richHtml(e.prompt)}</span>
        <button class="btn" data-del-ex="${i}">Quitar</button>
      </div>`).join("") || `<span class="muted">Sin ejercicios locales todavía.</span>`;
    document.querySelectorAll("[data-del-ex]").forEach((b) => {
      b.addEventListener("click", () => { admin.exercises.splice(Number(b.dataset.delEx), 1); ctx.saveState(); renderSavedLists(); });
    });

    document.getElementById("ref-list").innerHTML = (admin.refs || []).map((r, i) => `
      <div class="actions" style="justify-content:space-between;padding:4px 0">
        <span>${escapeHtml(r.citation)}</span>
        <button class="btn" data-del-ref="${i}">Quitar</button>
      </div>`).join("") || `<span class="muted">Sin referencias locales todavía.</span>`;
    document.querySelectorAll("[data-del-ref]").forEach((b) => {
      b.addEventListener("click", () => { admin.refs.splice(Number(b.dataset.delRef), 1); ctx.saveState(); renderSavedLists(); });
    });
  }

  document.getElementById("ex-add").addEventListener("click", () => {
    const check = document.getElementById("ex-check").value;
    const topic = document.getElementById("ex-topic").value.trim();
    const method = document.getElementById("ex-method").value.trim();
    const prompt = document.getElementById("ex-prompt").value.trim();
    const answer = document.getElementById("ex-answer").value.trim();
    const solution = document.getElementById("ex-solution").value.trim();
    if (!topic || !method || !prompt || !answer || !solution) return toast("Completa todos los campos del ejercicio.");
    if (check === "numeric" && parseNumeric(answer) === null) return toast("Introduce una respuesta numérica válida.");
    const phase = document.getElementById("ex-phase").value;
    admin.exercises.push({
      id: "local-" + Math.random().toString(36).slice(2, 10),
      phase, element: phase[0], topic, method,
      difficulty: document.getElementById("ex-diff").value,
      type: check === "numeric" ? "Cálculo numérico" : "Respuesta algebraica",
      check, prompt, answer, hints: [], solution: [solution], reference: "Ejercicio local",
    });
    ctx.saveState();
    ["ex-topic", "ex-method", "ex-prompt", "ex-answer", "ex-solution"].forEach((id) => { document.getElementById(id).value = ""; });
    renderSavedLists();
    toast("Ejercicio agregado al banco.");
  });

  document.getElementById("ref-add").addEventListener("click", () => {
    const citation = document.getElementById("ref-apa").value.trim();
    const url = document.getElementById("ref-url").value.trim();
    if (!citation) return toast("Escribe la referencia en formato APA.");
    if (url && !externalUrlOk(url)) return toast("Usa una dirección web http o https válida.");
    admin.refs.push({ id: "ref-" + Math.random().toString(36).slice(2, 10), citation, url, type: "Recurso local" });
    ctx.saveState();
    document.getElementById("ref-apa").value = "";
    document.getElementById("ref-url").value = "";
    renderSavedLists();
    toast("Recurso guardado en la biblioteca.");
  });

  renderSavedLists();
  void activities;
  void exercises;
}
