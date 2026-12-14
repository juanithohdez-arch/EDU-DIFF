// Vistas académicas: Inicio, Temas, Lecciones, Práctica guiada, Biomédica, Formulario, Biblioteca y Secuencia.
import { richHtml, formulaHtml, escapeHtml, normalizeText, copyText, externalUrlOk } from "../math-ui.js";
import { drawHeroDirectionArt } from "../plot-canvas.js";

const TOPIC_AREAS = {
  "1": ["Primer orden", "Clasificación, curvas solución, métodos y modelos de primer orden.", "primer-orden"],
  "2": ["Orden superior", "Soluciones fundamentales, coeficientes constantes y modelos oscilatorios.", "metodos-superiores"],
  "3": ["Laplace, sistemas y EDP", "Transformadas, sistemas lineales, calor, onda y potencial.", "laplace"],
};

function referenceHtml(ctx, item) {
  const entries = [...ctx.data.core.references, ...(ctx.state.admin.refs || [])];
  const sourceId = typeof item === "object" ? item.source : item;
  const obj = entries.find((r) => String(r.id) === String(sourceId));
  if (!obj) return `<p>${escapeHtml(String(item))}</p>`;
  const loc = typeof item === "object" ? item.location || "" : "";
  const link = obj.url && externalUrlOk(obj.url)
    ? `<a href="${escapeHtml(obj.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(obj.citation)}</a>`
    : `<span>${escapeHtml(obj.citation)}</span>`;
  return `<div>${link}${loc ? `<div class="muted small">${escapeHtml(loc)}</div>` : ""}</div>`;
}

function richListHtml(items, ordered = false) {
  if (!items?.length) return "";
  const tag = ordered ? "ol" : "ul";
  return `<${tag} class="rich-list">${items.map((t) => `<li>${richHtml(t)}</li>`).join("")}</${tag}>`;
}

// Sustituye únicamente renderDashboard() en js/views/course.js.
// Conserva los imports y las demás funciones del archivo original.
export async function renderDashboard(ctx, root) {
  const { core } = ctx.data;
  const [lessons, exercises] = await Promise.all([
    ctx.loadJson("lessons"), ctx.loadJson("exercises")
  ]);
  const sample = exercises.find(e => e.phase === "1-3");

  // Iconos SVG locales: no requieren CDN ni librerías externas.
  const paths = {
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    chart: '<path d="M3 3v18h18M6 16c3-1 4-7 8-7h5m-3-3 3 3-3 3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
    wave: '<path d="M2 12h20M2 12c4-16 6 16 10 0s6 16 10 0"/>',
    calculator: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 4h1m6 0h1"/>',
    file: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7"/>',
    flask: '<path d="M9 3h6m-5 0v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 16h10"/>',
    book: '<path d="M12 6C9 3 5 3 2 5v15c4-2 7-1 10 1 3-2 6-3 10-1V5c-3-2-7-2-10 1Zm0 0v15"/>',
    heart: '<path d="M12 21 4 13C-2 7 6 0 12 7c6-7 14 0 8 6l-8 8ZM3 12h5l2-4 3 8 2-4h6"/>',
    check: '<path d="m3 12 5 5L21 4M3 4h9M3 4v16h17v-6"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    tools: '<path d="M14 6a5 5 0 0 0-6 6L2 18l4 4 6-6a5 5 0 0 0 6-6l-4 3-3-3 3-4Z"/>'
  };
  const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.book}</svg>`;
  const heading = (name, title) => `<h2 class="edu-section-title">${icon(name)}<span>${title}</span></h2>`;
  const button = (route, label, primary = false) => `<button type="button" class="edu-button${primary ? ' edu-button-primary' : ''}" data-go="${escapeHtml(route)}">${label}${icon('arrow')}</button>`;
  const card = ({ name, title, desc, route, action, tone = 'blue', extra = '' }) => `
    <article class="edu-card edu-tone-${tone}">
      <div class="edu-card-head">
        <span class="edu-card-icon">${icon(name)}</span>
        <div><h3>${escapeHtml(title)}</h3><p>${escapeHtml(desc)}</p></div>
      </div>
      ${extra}
      <div class="edu-card-action">${button(route, action)}</div>
    </article>`;

  // Campo de pendientes real para y' = 0.13x - 0.42y.
  // y(x) = 0.13x/0.42 - 0.13/0.42² + C exp(-0.42x)
  const W = 420, H = 210, sx = 55, sy = 46;
  const X = x => 210 + x * sx;
  const Y = y => 106 - y * sy;
  const fmt = n => n.toFixed(2);
  let field = '', grid = '';
  for (let x = -3.5; x <= 3.5; x += .5) {
    grid += `<line x1="${X(x)}" y1="10" x2="${X(x)}" y2="200"/>`;
    for (let y = -2; y <= 2; y += .4) {
      const slope = (.13 * x - .42 * y) * sy / sx;
      const dx = 6 / Math.sqrt(1 + slope * slope), dy = slope * dx;
      field += `<path d="M${fmt(X(x)-dx)} ${fmt(Y(y)+dy)}L${fmt(X(x)+dx)} ${fmt(Y(y)-dy)}"/>`;
    }
  }
  for (let y = -2; y <= 2; y += .5) grid += `<line x1="10" y1="${Y(y)}" x2="410" y2="${Y(y)}"/>`;
  const curves = [-.52, .05, .62, 1.2, 1.75].map((c, j) => {
    let d = '';
    for (let i = 0; i <= 140; i++) {
      const x = -3.6 + i * 7.2 / 140;
      const y = .13*x/.42 - .13/(.42*.42) + c*Math.exp(-.42*x);
      d += `${i ? 'L' : 'M'}${fmt(X(x))} ${fmt(Y(y))} `;
    }
    return `<path d="${d}" stroke="${j === 2 ? '#8cecff' : '#70bce8'}" stroke-width="${j === 2 ? 3 : 1.5}" opacity="${j === 2 ? 1 : .62}"/>`;
  }).join('');
  const art = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Campo de pendientes y curvas solución de la ecuación diferencial">
    <defs><clipPath id="edu-hero-clip"><rect x="10" y="10" width="400" height="190" rx="8"/></clipPath></defs>
    <g clip-path="url(#edu-hero-clip)" fill="none">
      <g stroke="#b9dafa" opacity=".13">${grid}</g>
      <g stroke="#79c8ec" opacity=".5" stroke-width="1.1">${field}</g>
      <g stroke="#d7eaff" opacity=".7"><path d="M10 106H410M210 10V200"/></g>
      ${curves}
    </g>
    <g fill="#d7eaff" font-size="11"><text x="400" y="101">x</text><text x="217" y="18">y</text></g>
  </svg>`;

  const topicDesign = {
    '1': { name: 'chart', tone: 'teal', title: 'Ecuaciones de primer orden' },
    '2': { name: 'gear', tone: 'blue', title: 'Ecuaciones de orden superior' },
    '3': { name: 'wave', tone: 'indigo', title: 'Laplace, sistemas y EDP' }
  };
  const topics = core.units.map(u => {
    const [label, desc, lessonId] = TOPIC_AREAS[u.id];
    const preview = lessons.find(l => l.id === lessonId);
    const design = topicDesign[u.id] || { name: 'book', tone: 'blue', title: label };
    return card({ ...design, desc, route: `/curso/${u.id}`, action: 'Consultar temas',
      extra: preview ? `<button type="button" class="edu-preview" data-go="/leccion/${escapeHtml(preview.id)}"><span>${richHtml(preview.title)}</span>${icon('arrow')}</button>` : '' });
  }).join('');

  root.innerHTML = `
    <div class="edu-home">
      <section class="edu-hero" aria-labelledby="edu-title">
        <div class="edu-hero-copy">
          <span class="edu-kicker">Biblioteca digital · Ingeniería Biomédica</span>
          <h1 id="edu-title">Ecuaciones<br class="edu-hero-break"> diferenciales</h1>
          <p class="edu-institution">Universidad Estatal de Sonora</p>
          <p class="edu-intro">Estudia la teoría, resuelve ejercicios, explora simulaciones y verifica soluciones matemáticas directamente en tu navegador.</p>
          <div class="edu-actions">${button('/temas', 'Explorar temas', true)}${button('/banco', 'Abrir ejercicios')}</div>
        </div>
        <div class="edu-hero-art">
          <span class="edu-art-label">MODELADO MATEMÁTICO</span>
          ${art}
          <div class="edu-art-equation">${richHtml("$y' = 0.13x - 0.42y$")}</div>
          <div class="edu-art-caption">Campo de pendientes · Familia de soluciones</div>
        </div>
      </section>
      <div class="edu-stats" aria-label="Contenido disponible">
        <div><span class="edu-stat-icon">${icon('book')}</span><strong>${lessons.length}</strong><span>Lecciones</span></div>
        <div><span class="edu-stat-icon">${icon('check')}</span><strong>${exercises.length.toLocaleString('es-MX')}</strong><span>Ejercicios</span></div>
        <div><span class="edu-stat-icon">${icon('layers')}</span><strong>${core.units.length}</strong><span>Áreas temáticas</span></div>
      </div>
      <section class="edu-section">
        ${heading('layers','Áreas temáticas')}
        <div class="edu-grid">${topics}</div>
      </section>
      <section class="edu-section">
        ${heading('tools','Herramientas de consulta')}
        <div class="edu-grid edu-grid-tools">
          ${card({name:'calculator',title:'Calculadora de EDO',desc:'Resuelve ecuaciones, Laplace, Wronskiano y sistemas con SymPy.',route:'/calculadora',action:'Calcular',tone:'teal'})}
          ${card({name:'file',title:'Formulario',desc:'Consulta fórmulas, guarda favoritas y exporta a PDF vectorial.',route:'/formulario',action:'Consultar fórmulas',tone:'blue'})}
          ${card({name:'flask',title:'Laboratorio',desc:'Explora modelos físicos y biomédicos con gráficas en tiempo real.',route:'/laboratorio',action:'Abrir laboratorio',tone:'indigo'})}
          ${card({name:'check',title:'Verificador',desc:'Comprueba si una expresión satisface una ecuación diferencial.',route:'/verificador',action:'Verificar solución',tone:'blue'})}
        </div>
      </section>
      <section class="edu-section">
        ${heading('book','Material de apoyo')}
        <div class="edu-grid edu-grid-two">
          ${card({name:'book',title:'Práctica guiada',desc:'Refuerza los conceptos con actividades de aplicación.',route:'/actividades',action:'Consultar prácticas',tone:'teal'})}
          ${card({name:'heart',title:'Casos biomédicos',desc:'Explora modelos matemáticos aplicados a la ingeniería biomédica.',route:'/biomedica',action:'Explorar casos',tone:'indigo'})}
          ${sample ? `<article class="edu-card edu-tone-blue"><div class="edu-card-head"><span class="edu-card-icon">${icon('chart')}</span><div><h3>Ejercicio de muestra</h3></div></div><div class="edu-sample">${richHtml(sample.prompt)}</div><div class="edu-card-action">${button(`/banco/${sample.phase}/${sample.id}`, 'Abrir ejercicio')}</div></article>` : ''}
          <article class="edu-card edu-tone-indigo"><div class="edu-card-head"><span class="edu-card-icon">${icon('book')}</span><div><h3>Glosario</h3><p>Conceptos fundamentales de consulta rápida.</p></div></div>
            <div class="edu-glossary">${core.glossary.map(g => `<details class="tile"><summary>${richHtml(g.term)}</summary><div class="tile-body">${richHtml(g.text)}<div>${button(`/leccion/${g.lesson}`,'Ir a la lección')}</div></div></details>`).join('')}</div>
          </article>
        </div>
      </section>
      <footer class="edu-footer">EDU-DIFF · Ingeniería Biomédica · Universidad Estatal de Sonora</footer>
    </div>`;
}

export async function renderTopics(ctx, root) {
  const { core } = ctx.data;
  const lessons = await ctx.loadJson("lessons");
  const edits = ctx.state.admin.lessons || {};
  const completed = new Set(ctx.state.progress?.completedLessons || []);

  root.innerHTML = `
    <div>
      <h1 class="page-title">Temas</h1>
      <p class="muted">Explora la teoría y los ejemplos por área temática.</p>
    </div>
    <div class="card card-compact">
      <div class="field">
        <label for="topics-search">Buscar en los temas</label>
        <input id="topics-search" class="input" type="search" placeholder="Por ejemplo, Wronskiano o Laplace" />
      </div>
    </div>
    <div id="topics-grid"></div>
  `;

  const input = document.getElementById("topics-search");
  const grid = document.getElementById("topics-grid");

  function draw() {
    const needles = normalizeText(input.value).split(/\s+/).filter(Boolean);
    const cards = [];
    for (const unit of core.units) {
      const [label, desc] = TOPIC_AREAS[unit.id];
      const sections = [];
      for (const phase of core.phases) {
        if (phase.unit !== unit.id) continue;
        const items = [];
        for (const orig of lessons) {
          if (orig.phase !== phase.id) continue;
          const item = { ...orig, ...(edits[orig.id] || {}) };
          const corpus = normalizeText(`${label} ${phase.title} ${phase.description} ${item.title} ${item.theory} ${item.summary}`);
          if (needles.every((w) => corpus.includes(w))) {
            const doneMark = completed.has(item.id) ? " ✓" : "";
            items.push(`<button class="topic-link" data-go="/leccion/${escapeHtml(item.id)}"><span>${richHtml(item.title)}${doneMark}</span><span>›</span></button>`);
          }
        }
        if (items.length) {
          sections.push(`<div><div class="muted small" style="font-weight:600;margin-bottom:4px">${escapeHtml(phase.title)}</div>${items.join("")}</div>`);
        }
      }
      if (sections.length) {
        cards.push(`
          <div class="card">
            <h3 class="card-title">${escapeHtml(label)}</h3>
            <p class="muted small" style="margin:0">${richHtml(desc)}</p>
            ${sections.join("")}
          </div>`);
      }
    }
    grid.innerHTML = cards.length
      ? `<div class="grid-3">${cards.join("")}</div>`
      : `<div class="card"><h3 class="card-title">Sin coincidencias</h3><p class="muted">Prueba un término más breve o busca otro método.</p></div>`;
  }

  input.addEventListener("input", draw);
  draw();
}

export async function renderCourse(ctx, root, key) {
  const { core } = ctx.data;
  const lessons = await ctx.loadJson("lessons");
  const activities = await ctx.loadJson("activities");
  const phase = core.phases.find((p) => p.id === key);
  const unitId = key ? key.split("-")[0] : "";
  const unit = core.units.find((u) => u.id === unitId);
  if (!unit) return renderTopics(ctx, root);

  const [label, desc] = TOPIC_AREAS[unit.id];
  const edits = ctx.state.admin.lessons || {};
  const lessonLinks = (phaseId) => lessons
    .filter((l) => l.phase === phaseId)
    .map((l) => {
      const title = edits[l.id]?.title || l.title;
      return `<button class="topic-link" data-go="/leccion/${escapeHtml(l.id)}"><span>${richHtml(title)}</span><span>›</span></button>`;
    }).join("");

  if (!phase) {
    const unitPhases = core.phases.filter((p) => p.unit === unit.id);
    root.innerHTML = `
      <div>
        <span class="eyebrow">Biblioteca de temas</span>
        <h1 class="page-title">${escapeHtml(unit.title)}</h1>
        <p class="muted">${richHtml(desc)}</p>
      </div>
      <div class="actions"><button class="btn" data-go="/temas">Todos los temas</button></div>
      <div class="grid-2">
        ${unitPhases.map((p) => `
          <div class="card">
            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            <p class="muted small" style="margin:0">${richHtml(p.description)}</p>
            ${lessonLinks(p.id)}
          </div>`).join("")}
      </div>`;
    return;
  }

  const phaseActs = activities.filter((a) => a.phase === key);
  root.innerHTML = `
    <div>
      <span class="eyebrow">${escapeHtml(label)}</span>
      <h1 class="page-title">${escapeHtml(phase.title)}</h1>
      <p class="muted">${richHtml(phase.description)}</p>
    </div>
    <div class="actions">
      <button class="btn" data-go="/temas">Todos los temas</button>
      <button class="btn" data-go="/banco/${escapeHtml(key)}">Ejercicios de esta área</button>
    </div>
    <div class="grid-2">
      <div class="card"><h3 class="card-title">Temas de consulta</h3>${lessonLinks(key)}</div>
      <div class="card"><h3 class="card-title">Guías de práctica</h3>
        ${phaseActs.map((a) => `<button class="topic-link" data-go="/actividades/${escapeHtml(a.id)}"><span>${escapeHtml(a.title)}</span><span>›</span></button>`).join("")}
      </div>
    </div>`;
}

export async function renderLesson(ctx, root, key) {
  const lessons = await ctx.loadJson("lessons");
  const orig = lessons.find((l) => String(l.id) === String(key));
  if (!orig) return renderMissing(root);
  const item = { ...orig, ...(ctx.state.admin.lessons?.[key] || {}) };
  const phase = ctx.data.core.phases.find((p) => p.id === item.phase);
  const completed = new Set(ctx.state.progress?.completedLessons || []);
  const isDone = completed.has(item.id);
  const showSolutions = ctx.state.admin?.showSolutions !== false;

  root.innerHTML = `
    <div>
      <span class="eyebrow">${escapeHtml(item.complementary ? "Contenido complementario" : phase?.title || "Lección")}</span>
      <h1 class="page-title">${richHtml(item.title)}</h1>
      <p class="muted">${richHtml(item.intro)}</p>
    </div>
    <div class="actions">
      <button class="btn" data-go="/temas">Todos los temas</button>
      <button class="btn" data-go="/curso/${escapeHtml(item.phase)}">Temas relacionados</button>
      <button class="btn ${isDone ? "" : "btn-primary"}" id="lesson-toggle-done">
        ${isDone ? "✓ Lección completada (desmarcar)" : "Marcar como completada"}
      </button>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Qué encontrarás</h3>
        ${richListHtml(item.objectives)}
        <h3 class="card-title">Conceptos relacionados</h3>
        ${richListHtml(item.prerequisites)}
      </div>
      <div class="card">
        <h3 class="card-title">Interpretación</h3>
        <div>${richHtml(item.interpretation)}</div>
        <h3 class="card-title">Aplicación en ingeniería</h3>
        <div>${richHtml(item.application)}</div>
        ${item.tool ? `<div class="actions"><button class="btn btn-primary" data-go="/${escapeHtml(item.tool.replace(/^#\/?/, ""))}">Abrir herramienta</button></div>` : ""}
      </div>
    </div>

    <div class="card">
      <h3 class="card-title">Fundamento teórico</h3>
      <div>${richHtml(item.theory)}</div>
      ${(item.definitions || []).map((d) => `<div><strong>${richHtml(d.term)}</strong><div>${richHtml(d.text)}</div></div>`).join("")}
      ${item.formula ? formulaHtml(item.formula) : ""}
      <h3 class="card-title">Procedimiento</h3>
      ${richListHtml(item.procedure, true)}
    </div>

    <div class="card">
      <h3 class="card-title">Ejemplos resueltos</h3>
      ${(item.examples || []).map((ex, i) => `
        <details class="tile">
          <summary>${i + 1}. ${richHtml(ex.prompt)}</summary>
          <div class="tile-body">${richListHtml(ex.steps, true)}<strong>${richHtml(ex.answer)}</strong></div>
        </details>`).join("")}
    </div>

    <div class="card">
      <h3 class="card-title">Ejercicios propuestos</h3>
      ${(item.exercises || []).map((ex, i) => showSolutions ? `
        <details class="tile">
          <summary>${i + 1}. ${richHtml(ex.prompt)} <span class="muted small">(${escapeHtml(ex.difficulty)})</span></summary>
          <div class="tile-body">${richHtml(ex.answer)}</div>
        </details>` : `<div>${i + 1}. ${richHtml(ex.prompt)}</div>`).join("")}
      <div class="actions">
        <button class="btn" data-go="/banco/${escapeHtml(item.phase)}">Más ejercicios del tema</button>
        <button class="btn" data-go="/evaluaciones/${escapeHtml(item.phase)}">Cuestionario de práctica</button>
      </div>
    </div>

    <div class="grid-2">
      <div class="card"><h3 class="card-title">Errores frecuentes</h3>${richListHtml(item.errors)}</div>
      <div class="card">
        <h3 class="card-title">Resumen</h3>
        <div>${richHtml(item.summary)}</div>
        <h3 class="card-title">Referencias</h3>
        ${(item.references || []).map((r) => referenceHtml(ctx, r)).join("")}
      </div>
    </div>
  `;

  document.getElementById("lesson-toggle-done")?.addEventListener("click", () => {
    const list = ctx.state.progress.completedLessons || [];
    const idx = list.indexOf(item.id);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(item.id);
    ctx.state.progress.completedLessons = list;
    ctx.saveState();
    renderLesson(ctx, root, key);
  });
}

export async function renderActivities(ctx, root, key) {
  const activities = await ctx.loadJson("activities");
  if (!key) {
    root.innerHTML = `
      <div>
        <h1 class="page-title">Guías de práctica</h1>
        <p class="muted">Consulta las actividades originales del programa, sus recursos y rúbricas.</p>
      </div>
      <div class="grid-3">
        ${ctx.data.core.units.map((u) => `
          <div class="card">
            <h3 class="card-title">${escapeHtml(TOPIC_AREAS[u.id][0])}</h3>
            ${activities.filter((a) => a.phase.startsWith(u.id + "-")).map((a) =>
              `<button class="topic-link" data-go="/actividades/${escapeHtml(a.id)}"><span>${escapeHtml(a.title)}</span><span>›</span></button>`
            ).join("")}
          </div>`).join("")}
      </div>`;
    return;
  }
  const orig = activities.find((a) => String(a.id) === String(key));
  if (!orig) return renderMissing(root);
  const item = { ...orig, ...(ctx.state.admin.activities?.[key] || {}) };
  const h = item.hours;

  root.innerHTML = `
    <div>
      <span class="eyebrow">Guía de práctica · Actividad ${escapeHtml(key)}</span>
      <h1 class="page-title">${escapeHtml(item.title)}</h1>
      <p class="muted">${richHtml(item.objective)}</p>
    </div>
    <div class="actions">
      <button class="btn" data-go="/actividades">Todas las guías</button>
      <button class="btn" data-go="/curso/${escapeHtml(item.phase)}">Temas relacionados</button>
    </div>
    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Instrucciones</h3>
        <div>${richHtml(item.instructions)}</div>
        <h3 class="card-title">Modalidad y tiempo de referencia</h3>
        <div>${escapeHtml(item.mode)}</div>
        <div class="muted small">Aula ${h.classroom} h · Virtual ${h.virtual} h · Independiente ${h.independent} h</div>
        <h3 class="card-title">Producto de referencia</h3>
        <div>${richHtml(item.evidence)}</div>
        <h3 class="card-title">Recursos</h3>
        <div>${richHtml(item.resource)}</div>
      </div>
      <div class="card">
        <h3 class="card-title">Criterios de revisión</h3>
        ${richListHtml(item.criteria)}
        <h3 class="card-title">Pautas para revisar la actividad</h3>
        ${richListHtml(item.checklist)}
        ${(item.rubricLinks || []).filter((l) => externalUrlOk(l.url)).map((l) =>
          `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.label)}</a>`
        ).join("")}
        <div class="muted small">${richHtml(item.rubricStatus)}</div>
        ${item.rubric ? `<h3 class="card-title">Rúbrica editable</h3><div>${richHtml(item.rubric)}</div>` : ""}
      </div>
    </div>`;
}

export async function renderBiomedical(ctx, root, key) {
  const cases = await ctx.loadJson("cases");
  const item = key ? cases.find((c) => String(c.id) === String(key)) : null;
  if (!item) {
    root.innerHTML = `
      <div>
        <h1 class="page-title">Aplicaciones en Ingeniería Biomédica</h1>
        <p class="muted">Explora los modelos con casos educativos y simulaciones.</p>
      </div>
      <div class="grid-3">
        ${cases.map((c) => `
          <div class="card">
            <h3 class="card-title">${escapeHtml(c.title)}</h3>
            <p class="muted small" style="margin:0">${richHtml(c.phenomenon)}</p>
            <div class="actions"><button class="btn" data-go="/biomedica/${escapeHtml(c.id)}">Ver caso</button></div>
          </div>`).join("")}
      </div>`;
    return;
  }
  const labels = [
    ["Variables físicas", "variables"], ["Supuestos", "assumptions"], ["Método", "method"],
    ["Desarrollo matemático", "development"], ["Interpretación", "interpretation"], ["Límites", "limits"],
  ];
  root.innerHTML = `
    <div>
      <span class="eyebrow">Caso de estudio</span>
      <h1 class="page-title">${escapeHtml(item.title)}</h1>
      <p class="muted">${richHtml(item.phenomenon)}</p>
    </div>
    <div class="actions">
      <button class="btn" data-go="/biomedica">Todos los casos</button>
      ${item.tool ? `<button class="btn btn-primary" data-go="/${escapeHtml(item.tool.replace(/^#\/?/, ""))}">Abrir simulación</button>` : ""}
    </div>
    <div class="card"><h3 class="card-title">Modelo diferencial</h3>${formulaHtml(item.equation)}</div>
    <div class="grid-2">
      ${labels.map(([lbl, field]) => `
        <div class="card">
          <h3 class="card-title">${escapeHtml(lbl)}</h3>
          <div>${Array.isArray(item[field]) ? richListHtml(item[field]) : richHtml(item[field])}</div>
        </div>`).join("")}
    </div>
    <div class="card"><h3 class="card-title">Preguntas de análisis</h3>${richListHtml(item.questions, true)}</div>`;
}

export async function renderFormulas(ctx, root, key) {
  const all = await ctx.loadJson("formulas");
  const current = all.find((f) => f.id === key);
  const categories = [...new Set(all.map((f) => f.category))];

  root.innerHTML = `
    <div class="no-print">
      <h1 class="page-title">Formulario interactivo</h1>
      <p class="muted">Busca fórmulas, consulta cuándo se aplican, guarda favoritas o imprime/exporta a PDF.</p>
    </div>
    <div class="card no-print">
      <div class="grid-2">
        <div class="field">
          <label for="f-search">Buscar fórmula</label>
          <input id="f-search" class="input" type="search" placeholder="Por ejemplo, Laplace" />
        </div>
        <div class="field">
          <label for="f-cat">Categoría</label>
          <select id="f-cat">
            <option value="">Todas</option>
            ${categories.map((c) => `<option value="${escapeHtml(c)}" ${current?.category === c ? "selected" : ""}>${escapeHtml(c)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="actions">
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:14px;cursor:pointer">
          <input type="checkbox" id="f-fav" /> Sólo favoritas
        </label>
        <button class="btn" id="f-print">Exportar / Imprimir PDF</button>
        <span class="muted small" id="f-count"></span>
      </div>
    </div>
    <div id="f-results" style="display:flex;flex-direction:column;gap:12px"></div>
  `;

  const search = document.getElementById("f-search");
  const cat = document.getElementById("f-cat");
  const favOnly = document.getElementById("f-fav");
  const count = document.getElementById("f-count");
  const results = document.getElementById("f-results");

  function draw() {
    const term = normalizeText(search.value);
    const favs = new Set(ctx.state.favorites || []);
    let matching = all.filter((item) => {
      if (cat.value && item.category !== cat.value) return false;
      if (favOnly.checked && !favs.has(item.id)) return false;
      const hay = normalizeText(`${item.category} ${item.title} ${item.conditions} ${item.example}`);
      return hay.includes(term);
    });
    if (key) matching = [...matching].sort((a, b) => (a.id === key ? -1 : b.id === key ? 1 : 0));
    count.textContent = `${matching.length} fórmulas`;
    if (!matching.length) {
      results.innerHTML = `<div class="card"><p>No se encontraron fórmulas con estos filtros.</p></div>`;
      return;
    }
    results.innerHTML = matching.map((item) => {
      const isFav = favs.has(item.id);
      return `
        <div class="card">
          <span class="eyebrow">${escapeHtml(item.category)}</span>
          <h3 class="card-title">${escapeHtml(item.title)}</h3>
          ${formulaHtml(item.latex)}
          <div>${richHtml(item.conditions)}</div>
          <div class="muted small">${richHtml(item.example)}</div>
          <div class="actions no-print">
            <button class="btn" data-copy-id="${escapeHtml(item.id)}">Copiar LaTeX</button>
            <button class="btn" data-fav-id="${escapeHtml(item.id)}">${isFav ? "Quitar de favoritas" : "Guardar favorita"}</button>
            <button class="btn" data-go="/curso/${escapeHtml(item.phase)}">Consultar tema</button>
          </div>
        </div>`;
    }).join("");

    results.querySelectorAll("[data-copy-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = all.find((x) => x.id === btn.dataset.copyId);
        if (found) copyText(found.latex, "LaTeX copiado.");
      });
    });
    results.querySelectorAll("[data-fav-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const fid = btn.dataset.favId;
        const arr = ctx.state.favorites || [];
        const idx = arr.indexOf(fid);
        if (idx >= 0) arr.splice(idx, 1);
        else arr.push(fid);
        ctx.state.favorites = arr;
        ctx.saveState();
        draw();
      });
    });
  }

  search.addEventListener("input", draw);
  cat.addEventListener("change", draw);
  favOnly.addEventListener("change", draw);
  document.getElementById("f-print").addEventListener("click", () => window.print());
  draw();
}

export async function renderLibrary(ctx, root) {
  const lessons = await ctx.loadJson("lessons");
  const refs = [...ctx.data.core.references, ...(ctx.state.admin.refs || [])];
  root.innerHTML = `
    <div>
      <h1 class="page-title">Biblioteca y referencias</h1>
      <p class="muted">Bibliografía del curso, lecciones y recursos complementarios.</p>
    </div>
    <div class="actions"><button class="btn" data-go="/secuencia">Programa de referencia (UES)</button></div>
    <div class="card">
      <h3 class="card-title">Referencias</h3>
      ${refs.map((r) => `<div><div class="muted small">${escapeHtml(r.type || "Recurso local")}</div>${referenceHtml(ctx, r.id)}</div>`).join("")}
    </div>
    <h2 class="section-title">Referencias por tema</h2>
    <div class="grid-2">
      ${ctx.data.core.phases.map((phase) => `
        <div class="card">
          <h3 class="card-title">${escapeHtml(phase.title)}</h3>
          ${lessons.filter((l) => l.phase === phase.id).map((l) => `
            <div>
              <button class="topic-link" data-go="/leccion/${escapeHtml(l.id)}"><span>${richHtml(l.title)}</span><span>›</span></button>
              <div style="padding-left:10px">${(l.references || []).map((r) => referenceHtml(ctx, r)).join("")}</div>
            </div>`).join("")}
        </div>`).join("")}
    </div>`;
}

export function renderSequence(ctx, root) {
  const { institution, units, policies } = ctx.data.core;
  const h = institution.hours;
  root.innerHTML = `
    <div>
      <span class="eyebrow">UES · ${escapeHtml(institution.code)}</span>
      <h1 class="page-title">Programa de referencia</h1>
      <p class="muted">Consulta el documento de la universidad y los contenidos de la asignatura.</p>
    </div>
    <div class="actions"><button class="btn" data-go="/temas">Ver el índice de temas</button></div>
    <div class="grid-2">
      <div class="card">
        <h3 class="card-title">Datos del curso</h3>
        <div>${escapeHtml(institution.name)}</div>
        <div>${escapeHtml(institution.program)}</div>
        <div>Antecedente ${escapeHtml(institution.prerequisite)}</div>
        <div class="muted small">${h.classroom} h aula · ${h.virtual} h virtual · ${h.independent} h independientes · ${h.lab} h laboratorio</div>
        ${referenceHtml(ctx, "ues")}
      </div>
      <div class="card"><h3 class="card-title">Competencia general</h3><div>${richHtml(institution.competency)}</div></div>
    </div>
    <h2 class="section-title">Áreas del programa</h2>
    <div class="grid-3">
      ${units.map((u) => `
        <div class="card">
          <h3 class="card-title">${escapeHtml(u.title)}</h3>
          <div class="small">${richHtml(u.competency)}</div>
          <div class="actions"><button class="btn" data-go="/curso/${escapeHtml(u.id)}">Consultar temas</button></div>
        </div>`).join("")}
    </div>
    <div class="grid-2">
      <div class="card"><h3 class="card-title">Escala institucional</h3>${richListHtml(policies.evaluation)}</div>
      <div class="card"><h3 class="card-title">Políticas</h3><div>${richHtml(policies.description)}</div>${richListHtml(policies.topics)}</div>
    </div>`;
}

export function renderMissing(root) {
  root.innerHTML = `
    <div class="card">
      <h1 class="page-title">Página no encontrada</h1>
      <p class="muted">Selecciona un apartado en el menú.</p>
      <div class="actions"><button class="btn btn-primary" data-go="/">Ir al inicio</button></div>
    </div>`;
}
