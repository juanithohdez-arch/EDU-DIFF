// Enrutador SPA, barra superior, menú lateral, buscador global (Ctrl+K) y estado local en localStorage.
import { richHtml, escapeHtml, normalizeText, toast } from "./math-ui.js";
import {
  renderDashboard, renderTopics, renderCourse, renderLesson,
  renderActivities, renderBiomedical, renderFormulas, renderLibrary,
  renderSequence, renderMissing,
} from "./views/course.js";
import { renderLaboratory } from "./views/lab.js";
import { renderCalculator, renderVerifier } from "./views/math.js";
import { renderPractice, renderAssessments, renderProgress, renderLocalEditor } from "./views/study.js";

const STORAGE_KEY = "edu-diff.web.v1";

const NAVIGATION = [
  ["Explorar", [
    ["/", "Inicio", "⌂"],
    ["/temas", "Temas", "▦"],
    ["/banco", "Ejercicios", "✎"],
    ["/evaluaciones", "Autoevaluaciones", "☑"],
    ["/progreso", "Mi progreso", "◔"],
  ]],
  ["Herramientas", [
    ["/calculadora", "Calculadora", "∑"],
    ["/verificador", "Verificador", "✓"],
    ["/laboratorio", "Laboratorio", "⚗"],
    ["/formulario", "Formulario", "ƒ"],
  ]],
  ["Recursos", [
    ["/actividades", "Práctica guiada", "▤"],
    ["/biomedica", "Casos biomédicos", "♥"],
    ["/biblioteca", "Referencias", "☷"],
  ]],
];

const DEFAULT_STATE = {
  theme: "light",
  history: [],
  favorites: [],
  progress: { completedLessons: [], solvedExercises: [], assessments: [] },
  admin: { lessons: {}, activities: {}, exercises: [], quizzes: [], refs: [], showSolutions: true, exam: false },
};

function loadState() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw || typeof raw !== "object") return structuredClone(DEFAULT_STATE);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...raw,
      progress: { ...structuredClone(DEFAULT_STATE.progress), ...(raw.progress || {}) },
      admin: { ...structuredClone(DEFAULT_STATE.admin), ...(raw.admin || {}) },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

const jsonCache = {};
async function loadJson(name) {
  if (jsonCache[name]) return jsonCache[name];
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`No se pudo cargar data/${name}.json`);
  jsonCache[name] = await res.json();
  return jsonCache[name];
}

const ctx = {
  data: { core: null },
  state: loadState(),
  studyAttempt: null,
  studyReview: null,
  verifyDraft: null,
  systemVerifyDraft: null,
  trail: ["/"],
  navCollapsed: false,
  mobileNavOpen: false,
  loadJson,
  saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ctx.state)); } catch { /* ignore */ }
  },
  go(route) {
    const dest = "/" + String(route || "").replace(/^#?\/?/, "");
    if (ctx.studyAttempt?.exam && !dest.startsWith("/evaluaciones")) {
      toast("Finaliza la autoevaluación para volver a la biblioteca.");
      return;
    }
    if (location.hash.slice(1) === dest) renderRoute(dest);
    else location.hash = "#" + dest;
  },
};

function applyTheme() {
  document.documentElement.setAttribute("data-theme", ctx.state.theme === "dark" ? "dark" : "light");
}

function activeNavRoute(route) {
  const sec = route.split("/").filter(Boolean)[0] || "inicio";
  if (["curso", "leccion", "temas"].includes(sec)) return "/temas";
  if (["editor", "docente"].includes(sec)) return "/editor";
  if (sec === "secuencia") return "/biblioteca";
  return sec === "inicio" ? "/" : "/" + sec;
}

function drawShell(currentRoute) {
  const active = activeNavRoute(currentRoute);
  const dark = ctx.state.theme === "dark";
  document.getElementById("topbar").innerHTML = `
    <div class="topbar-left">
      <button type="button" class="icon-btn" id="btn-menu" title="Expandir o contraer menú">☰</button>
      <button type="button" class="icon-btn" id="btn-back" title="Volver" ${ctx.trail.length < 2 ? "disabled" : ""}>←</button>
      <div class="brand" style="cursor:pointer" data-go="/">
        <span class="brand-badge">ƒ</span><span>EDU-DIFF</span>
      </div>
    </div>
    <div class="topbar-right">
      <button type="button" class="search-trigger" id="btn-search">
        <span>🔍 <span class="label">Buscar temas y herramientas</span></span>
        <span class="kbd">Ctrl K</span>
      </button>
      <button type="button" class="icon-btn" id="btn-theme" title="${dark ? "Activar tema claro" : "Activar tema oscuro"}">
        ${dark ? "☀" : "☾"}
      </button>
    </div>`;

  const sidebar = document.getElementById("sidebar");
  sidebar.className = "sidebar" + (ctx.navCollapsed ? " collapsed" : "") + (ctx.mobileNavOpen ? " mobile-open" : "");
  document.getElementById("drawer-backdrop").hidden = !ctx.mobileNavOpen;

  sidebar.innerHTML = `
    <div>
      ${NAVIGATION.map(([group, items]) => `
        <div class="nav-group-label">${escapeHtml(group)}</div>
        ${items.map(([route, name, icon]) => `
          <button type="button" class="nav-item ${active === route ? "active" : ""}" data-go="${route}" title="${escapeHtml(name)}">
            <span>${icon}</span><span class="nav-label">${escapeHtml(name)}</span>
          </button>`).join("")}
      `).join("")}
    </div>
    <div>
      <hr class="divider" />
      <button type="button" class="nav-item ${active === "/editor" ? "active" : ""}" data-go="/editor" title="Editor local">
        <span>⚙</span><span class="nav-label">Editor local</span>
      </button>
    </div>`;

  document.getElementById("btn-menu").addEventListener("click", () => {
    if (window.innerWidth <= 780) ctx.mobileNavOpen = !ctx.mobileNavOpen;
    else ctx.navCollapsed = !ctx.navCollapsed;
    drawShell(currentRoute);
  });
  document.getElementById("btn-back").addEventListener("click", () => {
    if (ctx.trail.length > 1) ctx.go(ctx.trail[ctx.trail.length - 2]);
  });
  document.getElementById("btn-search").addEventListener("click", openSearch);
  document.getElementById("btn-theme").addEventListener("click", () => {
    ctx.state.theme = ctx.state.theme === "dark" ? "light" : "dark";
    applyTheme();
    ctx.saveState();
    renderRoute(currentRoute);
  });
}

async function openSearch() {
  if (ctx.studyAttempt?.exam) return toast("El buscador está suspendido durante el examen de práctica.");
  const dialog = document.getElementById("search-dialog");
  const input = document.getElementById("search-input");
  const resultsEl = document.getElementById("search-results");

  const [lessons, activities, cases, formulas] = await Promise.all([
    loadJson("lessons"), loadJson("activities"), loadJson("cases"), loadJson("formulas"),
  ]);

  const entries = [];
  NAVIGATION.forEach(([, items]) => items.forEach(([r, n]) => entries.push([n, r, "Apartado", ""])));
  entries.push(["Programa de referencia", "/secuencia", "Bibliografía", "secuencia didáctica universidad"]);
  lessons.forEach((x) => entries.push([x.title, `/leccion/${x.id}`, "Tema", `${x.intro} ${x.summary}`]));
  ctx.data.core.phases.forEach((x) => entries.push([x.title, `/curso/${x.id}`, "Subtema", x.description]));
  activities.forEach((x) => entries.push([x.title, `/actividades/${x.id}`, "Práctica guiada", x.objective]));
  cases.forEach((x) => entries.push([x.title, `/biomedica/${x.id}`, "Aplicación", x.phenomenon]));
  formulas.forEach((x) => entries.push([x.title, `/formulario/${x.id}`, "Fórmula", `${x.category} ${x.conditions}`]));
  ctx.data.core.glossary.forEach((g) => entries.push([g.term, `/leccion/${g.lesson}`, "Glosario", g.text]));

  function draw() {
    const words = normalizeText(input.value).split(/\s+/).filter(Boolean);
    const matches = entries
      .filter(([title, , label, desc]) => words.every((w) => normalizeText(`${title} ${label} ${desc}`).includes(w)))
      .sort((a, b) => Number(!words.every((w) => normalizeText(a[0]).includes(w))) - Number(!words.every((w) => normalizeText(b[0]).includes(w))))
      .slice(0, 18);
    resultsEl.innerHTML = matches.length
      ? matches.map(([t, r, lbl]) => `
          <button type="button" class="search-item" data-sr="${escapeHtml(r)}">
            <span>${richHtml(t)}</span><span class="muted small">${escapeHtml(lbl)}</span>
          </button>`).join("")
      : `<div class="muted small" style="padding:8px">Sin coincidencias.</div>`;
    resultsEl.querySelectorAll("[data-sr]").forEach((btn) => {
      btn.addEventListener("click", () => { dialog.close(); ctx.go(btn.dataset.sr); });
    });
  }

  input.value = "";
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      const first = resultsEl.querySelector("[data-sr]");
      if (first) { dialog.close(); ctx.go(first.dataset.sr); }
    }
  };
  draw();
  dialog.showModal();
  input.focus();
}

async function renderRoute(rawRoute) {
  const clean = "/" + String(rawRoute || "").replace(/^#?\/?/, "");
  const parts = clean.split("/").filter(Boolean).map(decodeURIComponent);
  const section = parts[0] || "inicio";
  const key = parts[1] || "";
  const tail = parts[2] || "";

  if (ctx.trail[ctx.trail.length - 1] !== clean) {
    if (ctx.trail.length > 1 && ctx.trail[ctx.trail.length - 2] === clean) ctx.trail.pop();
    else ctx.trail = [...ctx.trail.slice(-40), clean];
  }
  ctx.mobileNavOpen = false;
  drawShell(clean);

  const root = document.getElementById("view-root");
  try {
    if (section === "inicio") await renderDashboard(ctx, root);
    else if (section === "temas") await renderTopics(ctx, root);
    else if (section === "progreso") await renderProgress(ctx, root);
    else if (section === "secuencia") renderSequence(ctx, root);
    else if (section === "curso") await renderCourse(ctx, root, key);
    else if (section === "leccion") await renderLesson(ctx, root, key);
    else if (section === "actividades") await renderActivities(ctx, root, key);
    else if (section === "biomedica") await renderBiomedical(ctx, root, key);
    else if (section === "formulario") await renderFormulas(ctx, root, key);
    else if (section === "biblioteca") await renderLibrary(ctx, root);
    else if (section === "calculadora") renderCalculator(ctx, root, key);
    else if (section === "verificador") renderVerifier(ctx, root, key);
    else if (section === "laboratorio") renderLaboratory(ctx, root, key);
    else if (section === "banco") await renderPractice(ctx, root, key, tail);
    else if (section === "evaluaciones") await renderAssessments(ctx, root, key);
    else if (section === "editor" || section === "docente") await renderLocalEditor(ctx, root);
    else renderMissing(root);
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="card"><h3>No se pudo abrir el apartado</h3><p class="muted">${escapeHtml(err.message)}</p><button class="btn" data-go="/">Volver al inicio</button></div>`;
  }
  document.getElementById("workspace").scrollTop = 0;
}

async function boot() {
  applyTheme();
  ctx.data.core = await loadJson("core");

  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-go]");
    if (target) ctx.go(target.dataset.go);
  });
  document.getElementById("drawer-backdrop").addEventListener("click", () => {
    ctx.mobileNavOpen = false;
    drawShell(location.hash.slice(1) || "/");
  });
  document.getElementById("search-close").addEventListener("click", () => document.getElementById("search-dialog").close());
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSearch();
    }
  });
  window.addEventListener("hashchange", () => renderRoute(location.hash.slice(1) || "/"));
  renderRoute(location.hash.slice(1) || "/");
}

boot();
