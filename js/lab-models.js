// Port completo en JavaScript de los 12 modelos matemáticos de lab_models.py.

export function shown(v) {
  if (!Number.isFinite(v)) return "sin definir";
  return Number(v.toPrecision(5)).toString();
}

export function texNumber(v) {
  const num = shown(v);
  if (!Number.isFinite(v) || !num.includes("e")) return num;
  const [coeff, exp] = num.split("e");
  return `${coeff}\\times 10^{${parseInt(exp, 10)}}`;
}

const FUNCTIONS = {
  sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt,
  exp: Math.exp, ln: Math.log, log: Math.log, abs: Math.abs,
  sinh: Math.sinh, senh: Math.sinh, cosh: Math.cosh,
  atan: Math.atan, asin: Math.asin, acos: Math.acos,
};

const OPERATIONS = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "^": (a, b) => Math.pow(a, b),
};

const PRECEDENCE = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 3 };
const NUMBER_RE = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const TOKEN_RE = /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-zA-Z]+|\S/g;

export function compileRhs(rawSource) {
  let source = String(rawSource ?? "").trim().replace(/^\s*(?:y\s*['′]|dy\s*\/\s*dx)\s*=\s*/i, "");
  if (!source || source.length > 220) {
    throw new Error("Introduce un lado derecho de hasta 220 caracteres.");
  }
  source = source
    .replace(/−/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/\*\*/g, "^");
  const tokens = source.match(TOKEN_RE) || [];
  if (tokens.length > 85) {
    throw new Error("La expresión excede el número de operaciones permitidas.");
  }
  let pos = 0;
  let autonomous = true;
  const peek = () => (pos < tokens.length ? tokens[pos] : "");

  function atom() {
    const token = peek();
    pos++;
    if (token === "+" || token === "-") {
      const child = expression(3);
      return token === "+" ? child : (x, y) => -child(x, y);
    }
    if (token === "(") {
      const child = expression(1);
      if (peek() !== ")") throw new Error("Cierra todos los paréntesis.");
      pos++;
      return child;
    }
    if (NUMBER_RE.test(token)) {
      const val = parseFloat(token);
      if (!Number.isFinite(val)) throw new Error("Usa constantes numéricas finitas.");
      return () => val;
    }
    if (token === "x" || token === "t") {
      autonomous = false;
      return (x) => x;
    }
    if (token === "y") return (_x, y) => y;
    if (["xy", "yx", "ty", "yt"].includes(token)) {
      autonomous = false;
      return (x, y) => x * y;
    }
    if (token === "pi" || token === "e") {
      const c = token === "pi" ? Math.PI : Math.E;
      return () => c;
    }
    if (token in FUNCTIONS && peek() === "(") {
      const child = atom();
      const fn = FUNCTIONS[token];
      return (x, y) => fn(child(x, y));
    }
    throw new Error("Usa x, y, números, paréntesis y funciones como sin, cos, exp o sqrt.");
  }

  function expression(minPrec) {
    let left = atom();
    while (peek()) {
      const next = peek();
      const implicit = next === "(" || /^[a-zA-Z0-9.]$/.test(next[0]);
      const sym = implicit ? "*" : next;
      const prec = PRECEDENCE[sym] || 0;
      if (prec < minPrec) break;
      if (!implicit) pos++;
      const right = expression(sym === "^" ? prec : prec + 1);
      const op = OPERATIONS[sym];
      const prevLeft = left;
      left = (x, y) => op(prevLeft(x, y), right(x, y));
    }
    return left;
  }

  const tree = expression(1);
  if (pos !== tokens.length) throw new Error("Hay un símbolo o paréntesis fuera de lugar.");
  const evaluate = (x, y) => {
    try {
      const r = tree(x, y);
      return Number.isFinite(r) ? r : NaN;
    } catch {
      return NaN;
    }
  };
  return { evaluate, autonomous };
}

function sample(end, fn, count = 161) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = (end * i) / (count - 1);
    out.push([x, fn(x)]);
  }
  return out;
}

function addVector(a, b, scale) {
  return a.map((v, i) => v + scale * b[i]);
}

function rk4(right, t, state, dt) {
  const k1 = right(t, state);
  const k2 = right(t + dt / 2, addVector(state, k1, dt / 2));
  const k3 = right(t + dt / 2, addVector(state, k2, dt / 2));
  const k4 = right(t + dt, addVector(state, k3, dt));
  return state.map((u, i) => u + (dt * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i])) / 6);
}

function integrate(right, initial, end, rate = 1, count = 161) {
  const curve = [[0, ...initial]];
  let state = [...initial];
  const frameDt = end / (count - 1);
  const substeps = Math.max(1, Math.ceil(frameDt * rate * 4));
  const dt = frameDt / substeps;
  for (let i = 1; i < count; i++) {
    for (let n = 0; n < substeps; n++) {
      state = rk4(right, (i - 1) * frameDt + n * dt, state, dt);
    }
    if (!state.every((v) => Number.isFinite(v) && Math.abs(v) < 1e12)) break;
    curve.push([i * frameDt, ...state]);
  }
  return curve;
}

function slopeCurve(evaluate, initial, endpoint, width, height) {
  let [x, y] = initial;
  const pts = [[x, y]];
  const count = Math.min(450, Math.max(2, Math.ceil(Math.abs(endpoint - x) / (width / 190))));
  const dt = (endpoint - x) / count;
  for (let i = 0; i < count; i++) {
    const [nextY] = rk4((t, st) => [evaluate(t, st[0])], x, [y], dt);
    if (!Number.isFinite(nextY) || Math.abs(nextY - y) > height * 0.45 || Math.abs(nextY) > 8 * height) break;
    x += dt;
    y = nextY;
    pts.push([x, y]);
  }
  return pts;
}

function equilibria(evaluate, ymin, ymax) {
  const xs = Array.from({ length: 201 }, (_, i) => ymin + (i * (ymax - ymin)) / 200);
  const ys = xs.map((x) => evaluate(0, x));
  const roots = [];
  xs.forEach((x, i) => { if (ys[i] === 0) roots.push(x); });
  for (let i = 0; i < xs.length - 1; i++) {
    let left = xs[i], right = xs[i + 1];
    if (ys[i] * ys[i + 1] < 0) {
      for (let k = 0; k < 38; k++) {
        const mid = (left + right) / 2;
        if (evaluate(0, left) * evaluate(0, mid) > 0) left = mid;
        else right = mid;
      }
      const root = (left + right) / 2;
      if (Math.abs(evaluate(0, root)) < 1e-7) roots.push(root);
    }
  }
  return roots.sort((a, b) => a - b);
}

function slopeField(v, fields, selection) {
  const { evaluate, autonomous } = compileRhs(fields.rhs);
  const { xmin, xmax, ymin, ymax } = v;
  const width = xmax - xmin;
  const height = ymax - ymin;
  if (width <= 0 || height <= 0) throw new Error("Cada mínimo debe ser menor que su máximo.");
  const initial = selection.length ? [...selection] : [[v.x0, v.y0]];
  const vectors = [];
  const singular = [];
  for (let j = 0; j < 15; j++) {
    const y = ymin + (j * height) / 14;
    for (let i = 0; i < 19; i++) {
      const x = xmin + (i * width) / 18;
      const slope = evaluate(x, y);
      const dx = width * 0.019;
      const dy = slope * dx;
      if (!Number.isFinite(dy)) singular.push([x, y]);
      else {
        const scale = Math.hypot(1, dy / (height * 0.027));
        vectors.push([x, y, dx / scale, dy / scale]);
      }
    }
  }
  const series = initial.map((start, idx) => {
    const back = slopeCurve(evaluate, start, xmin, width, height);
    const fwd = slopeCurve(evaluate, start, xmax, width, height);
    return [`Curva ${idx + 1}`, [...back.slice(1).reverse(), ...fwd]];
  });
  const last = initial[initial.length - 1];
  const initSlope = evaluate(last[0], last[1]);
  const notes = [
    Number.isFinite(initSlope)
      ? `Pendiente en el último dato inicial: $y'=${texNumber(initSlope)}$.`
      : "La pendiente no está definida en el último dato inicial.",
    `Muestras en las que $f$ no es finita: ${singular.length}.`,
    "Para Picard–Lindelöf, comprueba continuidad de $f$ y Lipschitz local en $y$ alrededor del dato inicial.",
  ];
  if (autonomous) {
    const roots = equilibria(evaluate, ymin, ymax);
    if (roots.length >= 200) notes.push("La pendiente se anuló en todas las muestras de altura.");
    else if (roots.length) notes.push("Equilibrios detectados: " + roots.map((r) => `$y=${texNumber(r)}$`).join(", ") + ".");
    else notes.push("El muestreo no encontró equilibrios. Puede pasar por alto raíces sin cambio de signo.");
  }
  return {
    plot: { series, xLabel: "x", yLabel: "y", xLimits: [xmin, xmax], yLimits: [ymin, ymax], vectors, markers: initial, singular, arrows: false },
    notes,
  };
}

function population(v) {
  const { initial, rate, capacity, until } = v;
  const exp = sample(until, (t) => initial * Math.exp(rate * t));
  const logistic = sample(until, (t) => capacity / (1 + (capacity / initial - 1) * Math.exp(-rate * t)));
  return {
    plot: { series: [["Exponencial", exp], ["Logístico", logistic]], xLabel: "Tiempo (h)", yLabel: "Población" },
    notes: [`Los equilibrios logísticos son $P=0$ y $P=${texNumber(capacity)}$ individuos.`],
  };
}

function cooling(v) {
  const { initial, ambient, rate, until } = v;
  const curve = sample(until, (t) => ambient + (initial - ambient) * Math.exp(-rate * t));
  return {
    plot: { series: [["Cuerpo", curve], ["Ambiente", [[0, ambient], [until, ambient]]]], xLabel: "Tiempo (min)", yLabel: "Temperatura (°C)" },
    notes: [`El exceso se reduce a la mitad en $${texNumber(Math.log(2) / rate)}\\,\\mathrm{min}$.`],
  };
}

function decay(label, v) {
  const curve = sample(v.until, (t) => v.initial * Math.exp(-v.rate * t));
  const portion = (100 * curve[curve.length - 1][1]) / v.initial;
  return {
    plot: { series: [["Remanente", curve]], xLabel: "Tiempo (h)", yLabel: label },
    notes: [`Constante de decaimiento: $${texNumber(v.rate)}\\,\\mathrm{h}^{-1}$. Al final permanece $${texNumber(portion)}\\%$ de la cantidad inicial.`],
  };
}

function circuits(v, fields) {
  const rc = fields.circuit === "rc";
  const { resistance: r, capacitance: c, inductance, voltage, initial, until } = v;
  const [tau, target] = rc ? [r * c, voltage] : [inductance / r, voltage / r];
  const state = (t) => target + (initial - target) * Math.exp(-t / tau);
  const other = sample(until, (t) => (rc ? (voltage - state(t)) / r : voltage - r * state(t)));
  const names = rc ? ["Tensión del capacitor (V)", "Corriente (A)"] : ["Corriente (A)", "Tensión del inductor (V)"];
  const [stateName, unit] = rc ? ["V_{\\mathrm{c}}", "V"] : ["i", "A"];
  return {
    plot: { series: [[names[0], sample(until, state)], [names[1], other]], xLabel: "Tiempo (s)", yLabel: "Valores por serie" },
    notes: [`Constante de tiempo: $\\tau=${texNumber(tau)}\\,\\mathrm{s}$. Equilibrio: $${stateName}=${texNumber(target)}\\,\\mathrm{${unit}}$.`],
  };
}

function springModel(v) {
  const { mass: m, damping: c, stiffness: k, force, omega, initial, velocity, until } = v;
  const acc = (t, x, sp) => (force * Math.cos(omega * t) - c * sp - k * x) / m;
  const path = integrate((t, s) => [s[1], acc(t, s[0], s[1])], [initial, velocity], until, Math.max(omega, c / m, Math.sqrt(k / m)));
  const critical = 2 * Math.sqrt(m * k);
  const regime = c === 0 ? "sin amortiguamiento" : Math.abs(c - critical) <= 0.04 ? "crítico" : c < critical ? "subamortiguado" : "sobreamortiguado";
  return {
    plot: {
      series: [
        ["Posición (m)", path.map(([t, x]) => [t, x])],
        ["Velocidad (m/s)", path.map(([t, , sp]) => [t, sp])],
        ["Aceleración (m/s²)", path.map(([t, x, sp]) => [t, acc(t, x, sp)])],
      ],
      xLabel: "Tiempo (s)", yLabel: "Valores por serie",
    },
    notes: [
      `Régimen libre ${regime}. Amortiguamiento crítico: $c_{\\mathrm{cr}}=${texNumber(critical)}\\,\\mathrm{N\\cdot s/m}$.`,
      `Frecuencia natural: $\\omega_0=${texNumber(Math.sqrt(k / m))}\\,\\mathrm{rad/s}$.`,
    ],
  };
}

function rlcModel(v) {
  const { inductance: L, resistance: R, capacitance: C, voltage, omega, charge, current, until } = v;
  const freq = 1 / Math.sqrt(L * C);
  const path = integrate((t, s) => [s[1], (voltage * Math.cos(omega * t) - R * s[1] - s[0] / C) / L], [charge, current], until, Math.max(omega, R / L, freq));
  return {
    plot: {
      series: [
        ["Carga (C)", path.map(([t, q]) => [t, q])],
        ["Corriente (A)", path.map(([t, , i]) => [t, i])],
      ],
      xLabel: "Tiempo (s)", yLabel: "Valores por serie",
    },
    notes: [`Frecuencia natural: $\\omega_0=${texNumber(freq)}\\,\\mathrm{rad/s}$. Resistencia crítica: $R_{\\mathrm{cr}}=${texNumber(2 * Math.sqrt(L / C))}\\,\\Omega$.`],
  };
}

function parseVector(text) {
  const parts = text.trim().split(/[\s,]+/).filter(Boolean);
  if (!parts.length) throw new Error();
  return parts.map((p) => {
    const n = Number(p.replace(/−/g, "-"));
    if (!Number.isFinite(n)) throw new Error();
    return n;
  });
}

function parseSystem(fields) {
  try {
    if (["matrix", "forcing", "initial"].some((k) => (fields[k] || "").length > 250)) throw new Error();
    const rows = fields.matrix.trim().split(/[;\n]+/).filter((r) => r.trim()).map(parseVector);
    const b = parseVector(fields.forcing);
    const init = parseVector(fields.initial);
    const size = rows.length;
    if (!(size >= 2 && size <= 4 && b.length === size && init.length === size && rows.every((r) => r.length === size))) {
      throw new Error();
    }
    if ([...rows.flat(), ...b, ...init].some((x) => !Number.isFinite(x) || Math.abs(x) > 30)) throw new Error();
    return { rows, b, initial: init };
  } catch {
    throw new Error("Usa una matriz cuadrada de 2 a 4 filas, dos vectores del mismo tamaño y entradas reales entre −30 y 30.");
  }
}

function linearRoot(rows, rhs) {
  const n = rows.length;
  const mat = rows.map((r, i) => [...r, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(mat[r][col]) > Math.abs(mat[pivot][col])) pivot = r;
    if (Math.abs(mat[pivot][col]) < 1e-10) return null;
    [mat[pivot], mat[col]] = [mat[col], mat[pivot]];
    const scale = mat[col][col];
    mat[col] = mat[col].map((v) => v / scale);
    for (let r = 0; r < n; r++) {
      if (r !== col) mat[r] = addVector(mat[r], mat[col], -mat[r][col]);
    }
  }
  return mat.map((r) => r[n]);
}

function spectrum2x2(rows) {
  const [[a, b], [c, d]] = rows;
  const trace = a + d;
  const disc = trace * trace - 4 * (a * d - b * c);
  if (disc < 0) {
    const real = trace / 2;
    const imag = Math.sqrt(-disc) / 2;
    const behavior = Math.abs(real) < 1e-10 ? "centro lineal" : real < 0 ? "espiral atractora" : "espiral repulsora";
    return [
      `Valores propios: $\\lambda=${texNumber(real)}\\pm ${texNumber(imag)}i$. El equilibrio, cuando existe, es de tipo ${behavior}.`,
      `Para la raíz con parte imaginaria positiva, un vector propio es $(${texNumber(b)},\\,${texNumber(real - a)}+${texNumber(imag)}i)$.`,
    ];
  }
  const r1 = (trace + Math.sqrt(disc)) / 2;
  const r2 = (trace - Math.sqrt(disc)) / 2;
  const roots = [r1, r2];
  const behavior = roots.every((r) => r < 0) ? "atractor" : roots.every((r) => r > 0) ? "repulsor" : r1 * r2 < 0 ? "silla" : "una raíz nula; revisa sus direcciones propias";
  const details = [`Valores propios: $${texNumber(r1)}$ y $${texNumber(r2)}$. Comportamiento: ${behavior}.`];
  const seen = new Set();
  for (const val of roots) {
    const key = val.toFixed(10);
    if (seen.has(key)) continue;
    seen.add(key);
    let dir = [b, val - a];
    if (Math.hypot(dir[0], dir[1]) < 1e-10) dir = [val - d, c];
    const label = Math.hypot(dir[0], dir[1]) >= 1e-10 ? `$(${texNumber(dir[0])}, ${texNumber(dir[1])})$` : "cualquier vector no nulo";
    details.push(`Para $\\lambda=${texNumber(val)}$, un vector propio es ${label}.`);
  }
  return details;
}

function spectrumHigherDim(rows) {
  const n = rows.length;
  const mul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const trace = (A) => A.reduce((s, r, i) => s + r[i], 0);
  const eye = () => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  const coeffs = [1];
  let B = rows.map((r) => [...r]);
  for (let k = 1; k <= n; k++) {
    const ck = -trace(B) / k;
    coeffs.push(ck);
    if (k < n) {
      const I = eye();
      const Bplus = B.map((r, i) => r.map((v, j) => v + ck * I[i][j]));
      B = mul(rows, Bplus);
    }
  }
  const cmul = ([ar, ai], [br, bi]) => [ar * br - ai * bi, ar * bi + ai * br];
  const cdiv = ([ar, ai], [br, bi]) => {
    const d = br * br + bi * bi || 1e-30;
    return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
  };
  const csub = ([ar, ai], [br, bi]) => [ar - br, ai - bi];
  const cadd = ([ar, ai], [br, bi]) => [ar + br, ai + bi];
  const evalPoly = (z) => {
    let acc = [coeffs[0], 0];
    for (let i = 1; i < coeffs.length; i++) acc = cadd(cmul(acc, z), [coeffs[i], 0]);
    return acc;
  };
  let roots = Array.from({ length: n }, (_, i) => {
    const ang = (2 * Math.PI * i) / n + 0.37;
    const rad = 1 + 0.4 * i;
    return [rad * Math.cos(ang), rad * Math.sin(ang)];
  });
  for (let iter = 0; iter < 80; iter++) {
    for (let i = 0; i < n; i++) {
      let denom = [1, 0];
      for (let j = 0; j < n; j++) {
        if (i !== j) denom = cmul(denom, csub(roots[i], roots[j]));
      }
      roots[i] = csub(roots[i], cdiv(evalPoly(roots[i]), denom));
    }
  }
  const fmtC = ([re, im]) => {
    if (Math.abs(im) < 1e-7) return texNumber(re);
    if (Math.abs(re) < 1e-7) return `${texNumber(im)}i`;
    return `${texNumber(re)} ${im > 0 ? "+" : "-"} ${texNumber(Math.abs(im))}i`;
  };
  const notes = roots.map((z) => `$\\lambda \\approx ${fmtC(z)}$`);
  const summary = `Valores propios aproximados: ${notes.join(", ")}.`;
  if (roots.every(([re]) => re < -1e-7)) return [summary, "Todas las partes reales son negativas. El equilibrio es asintóticamente estable."];
  if (roots.some(([re]) => re > 1e-7)) return [summary, "Hay al menos una parte real positiva. Cualquier equilibrio es inestable."];
  return [summary, "Hay partes reales cercanas a cero. Revisa multiplicidades para decidir la estabilidad."];
}

function systemModel(v, fields) {
  const { rows, b: forcing, initial } = parseSystem(fields);
  const size = rows.length;
  const right = (_t, st) => rows.map((row, idx) => forcing[idx] + row.reduce((acc, a, j) => acc + a * st[j], 0));
  const rate = Math.max(...rows.map((r) => r.reduce((s, val) => s + Math.abs(val), 0)));
  const trajectory = integrate(right, initial, v.until, rate);
  const eq = linearRoot(rows, forcing.map((x) => -x));
  const notes = [
    eq ? `Equilibrio único: $(${eq.map(texNumber).join(", ")})$.`
       : "La matriz es singular. El sistema $AX+b=0$ puede ser incompatible o admitir infinitos equilibrios.",
  ];
  if (trajectory.length < 161) notes.push("La integración se truncó al superar el límite numérico de la visualización.");
  const plot = {
    series: Array.from({ length: size }, (_, i) => [`x${i + 1}`, trajectory.map((row) => [row[0], row[i + 1]])]),
    xLabel: "Tiempo (s)", yLabel: "Componentes",
  };
  if (size !== 2) {
    notes.push(...spectrumHigherDim(rows));
    notes.push("Se integraron todas las componentes. El retrato de fase está disponible para dimensión dos.");
    return { plot, notes, phase: null };
  }
  notes.push(...spectrum2x2(rows));
  const span = v.span;
  const [cx, cy] = eq && Math.max(...eq.map(Math.abs)) < 60 ? eq : [0, 0];
  const arrows = [];
  for (let i = -8; i <= 8; i++) {
    for (let j = -6; j <= 6; j++) {
      const x = cx + (i * span) / 8;
      const y = cy + (j * span) / 6;
      const [dx, dy] = right(0, [x, y]);
      const len = Math.hypot(dx, dy);
      if (len) arrows.push([x, y, (dx / len) * span * 0.038, (dy / len) * span * 0.038]);
    }
  }
  const offset = span * 0.65;
  const curves = [
    trajectory,
    ...[[cx + offset, cy], [cx - offset, cy], [cx, cy + offset], [cx, cy - offset]].map((st) =>
      integrate(right, st, v.until, rate, 81)
    ),
  ];
  const phase = {
    series: curves.map((curve, i) => [`Trayectoria ${i + 1}`, curve.map(([, x, y]) => [x, y])]),
    xLabel: "x₁", yLabel: "x₂",
    xLimits: [cx - span, cx + span], yLimits: [cy - span, cy + span],
    vectors: arrows, markers: eq ? [eq] : [], arrows: true,
  };
  return { plot, notes, phase };
}

function heat(v) {
  const { alpha, until: time, edge, amplitude } = v;
  const divisions = 40;
  const dx = 1 / divisions;
  const count = Math.max(1, Math.ceil((time * alpha) / (0.45 * dx * dx)));
  const dt = time / count;
  const ratio = (alpha * dt) / (dx * dx);
  const xs = Array.from({ length: divisions + 1 }, (_, i) => i * dx);
  const initial = xs.map((x) => edge + amplitude * Math.sin(Math.PI * x));
  initial[0] = initial[initial.length - 1] = edge;
  let temp = [...initial];
  for (let step = 0; step < count; step++) {
    const next = [edge];
    for (let i = 1; i < temp.length - 1; i++) {
      next.push((1 - 2 * ratio) * temp[i] + ratio * (temp[i - 1] + temp[i + 1]));
    }
    next.push(edge);
    temp = next;
  }
  const analytic = initial.map((val) => edge + (val - edge) * Math.exp(-alpha * Math.PI * Math.PI * time));
  const error = Math.max(...temp.map((num, i) => Math.abs(num - analytic[i])));
  return {
    plot: {
      series: [
        ["Diferencias finitas", xs.map((x, i) => [x, temp[i]])],
        ["Perfil inicial", xs.map((x, i) => [x, initial[i]])],
        ["Modo analítico", xs.map((x, i) => [x, analytic[i]])],
      ],
      xLabel: "Posición (m)", yLabel: "Temperatura (°C)",
    },
    notes: [
      `$\\Delta x=${texNumber(dx)}\\,\\mathrm{m}$ y $\\Delta t=${texNumber(dt)}\\,\\mathrm{s}$.`,
      `$\\frac{\\alpha\\,\\Delta t}{(\\Delta x)^2}=${texNumber(ratio)}\\leq 0.5$.`,
      `Error máximo frente al modo analítico: $${texNumber(error)}\\,{}^\\circ\\mathrm{C}$.`,
    ],
  };
}

function wave(v) {
  const k = (v.mode * Math.PI) / 2;
  const omega = k * v.speed;
  const initial = sample(2, (x) => v.amplitude * Math.sin(k * x));
  const curve = initial.map(([x, y]) => [x, y * Math.cos(omega * v.until)]);
  return {
    plot: {
      series: [["Perfil actual", curve], ["Perfil inicial", initial]],
      xLabel: "Posición (m)", yLabel: "Desplazamiento (cm)",
      yLimits: [-1.2 * v.amplitude, 1.2 * v.amplitude],
    },
    notes: [`Frecuencia angular: $\\omega=${texNumber(omega)}\\,\\mathrm{rad/s}$. Nodos interiores: ${Math.trunc(v.mode) - 1}.`],
  };
}

function potential(v) {
  const k = (v.mode * Math.PI) / v.length;
  const y = v.height * v.fraction;
  const factor = Math.sinh(k * y) / Math.sinh(k * v.height);
  const border = sample(v.length, (x) => v.amplitude * Math.sin(k * x));
  const curve = border.map(([x, val]) => [x, val * factor]);
  return {
    plot: { series: [["Corte horizontal", curve], ["Borde superior", border]], xLabel: "Posición x (m)", yLabel: "Potencial (V)" },
    notes: [`Corte a $y=${texNumber(y)}\\,\\mathrm{m}$. Factor de amplitud: $${texNumber(factor)}$.`],
  };
}

const P = (key, label, minimum, maximum, step, def, unit = "") => ({ key, label, minimum, maximum, step, default: def, unit });
const duration = (maximum = 20, def = 10, unit = "s") => P("until", "Tiempo final", 1, maximum, 0.5, def, unit);
const halfLife = (def) => {
  const ln2 = Math.log(2);
  return [
    P("half", "Vida media", 1, 24, 0.1, def, "h"),
    P("rate", "Constante de decaimiento", ln2 / 24, ln2, 0.005, ln2 / def, "h⁻¹"),
  ];
};

export const LAB_MODELS = [
  {
    key: "campo", title: "Campos direccionales",
    description: "Estudia la pendiente en cada punto y agrega hasta cinco datos iniciales con los controles o haciendo clic en la gráfica. Las curvas usan Runge–Kutta de orden cuatro.",
    equations: ["y'=f(x,y)"],
    parameters: [
      P("xmin", "x mínimo", -12, 10, 0.5, -4), P("xmax", "x máximo", -10, 12, 0.5, 4),
      P("ymin", "y mínimo", -12, 10, 0.5, -3), P("ymax", "y máximo", -10, 12, 0.5, 3),
      P("x0", "x inicial", -8, 8, 0.25, 0), P("y0", "y inicial", -8, 8, 0.25, 0.5),
    ],
    fields: [{ key: "rhs", label: "Lado derecho f(x,y)", default: "y*(1-y)" }],
    questions: ["¿Dónde cambia de signo la pendiente?", "Prueba $1/x$ y localiza los puntos singulares."],
    predict: slopeField,
  },
  {
    key: "poblacion", title: "Crecimiento poblacional",
    description: "Compara el crecimiento exponencial y el logístico desde el mismo estado inicial. El modelo logístico incorpora una capacidad de carga.",
    equations: ["P_{\\mathrm{exp}}'=rP_{\\mathrm{exp}}", "P_{\\mathrm{log}}'=rP_{\\mathrm{log}}\\left(1-\\frac{P_{\\mathrm{log}}}{K}\\right)"],
    parameters: [
      P("initial", "Población inicial", 5, 100, 5, 25, "individuos"), P("rate", "Tasa", 0.05, 1, 0.05, 0.35, "h⁻¹"),
      P("capacity", "Capacidad de carga", 20, 500, 10, 150, "individuos"), duration(24, 10, "h"),
    ],
    fields: [],
    questions: ["¿Cuándo se separan apreciablemente las curvas?", "¿Qué pasa cuando $P_0$ supera $K$?"],
    predict: population,
  },
  {
    key: "enfriamiento", title: "Enfriamiento de Newton",
    description: "Sigue la temperatura de un cuerpo que intercambia calor con un ambiente de temperatura constante.",
    equations: ["T'=-k(T-T_{\\mathrm{a}})", "T(t)=T_{\\mathrm{a}}+(T_0-T_{\\mathrm{a}})e^{-kt}"],
    parameters: [
      P("initial", "Temperatura inicial", 0, 100, 1, 75, "°C"), P("ambient", "Temperatura ambiente", 0, 50, 1, 23, "°C"),
      P("rate", "Constante de intercambio", 0.02, 0.4, 0.01, 0.12, "min⁻¹"), duration(60, 30, "min"),
    ],
    fields: [],
    questions: ["¿Cómo afecta $k$ a la pendiente inicial?", "¿Puede este modelo describir calentamiento?"],
    predict: cooling,
  },
  {
    key: "decaimiento", title: "Decaimiento radiactivo",
    description: "Representa la cantidad remanente de un radionúclido con una constante física fija. La constante y la vida media se ajustan entre sí.",
    equations: ["N'=-\\lambda N", "\\lambda=\\frac{\\ln 2}{t_{1/2}}"],
    parameters: [P("initial", "Cantidad inicial", 10, 200, 5, 100, "unidades"), ...halfLife(6), duration(60, 30, "h")],
    fields: [],
    questions: ["¿Qué fracción queda tras tres vidas medias?", "¿Cómo cambia la pendiente inicial con $\\lambda$?"],
    predict: (v) => decay("Cantidad normalizada", v),
  },
  {
    key: "farmacocinetica", title: "Farmacocinética de eliminación",
    description: "Observa la eliminación lineal en un compartimento con mezcla instantánea. Los parámetros son educativos. No utilices el modelo para determinar dosis clínicas.",
    equations: ["C'=-k_{\\mathrm{e}}C", "C(t)=C_0e^{-k_{\\mathrm{e}}t}"],
    parameters: [P("initial", "Concentración inicial", 1, 30, 1, 12, "mg/L"), ...halfLife(4), duration(48, 20, "h")],
    fields: [],
    questions: ["¿Cuándo llega la concentración al 25 %?", "¿Qué supuesto cambiaría con una eliminación saturable?"],
    predict: (v) => decay("Concentración (mg/L)", v),
  },
  {
    key: "rc-rl", title: "Circuitos RC y RL",
    description: "Sigue el transitorio ante una fuente constante. Ajusta la fuente a cero y el estado inicial a un valor positivo para simular una descarga.",
    equations: ["RC V_{\\mathrm{c}}'+V_{\\mathrm{c}}=V_{\\mathrm{s}}", "Li'+Ri=V_{\\mathrm{s}}"],
    parameters: [
      P("resistance", "Resistencia", 1, 20, 0.5, 8, "Ω"), P("capacitance", "Capacitancia", 0.05, 1, 0.05, 0.25, "F"),
      P("inductance", "Inductancia", 0.1, 10, 0.1, 2, "H"), P("voltage", "Fuente constante", 0, 15, 0.5, 5, "V"),
      P("initial", "Estado inicial", 0, 12, 0.5, 0), duration(30, 12),
    ],
    fields: [{ key: "circuit", label: "Circuito", default: "rc", options: [["rc", "RC · tensión inicial en V"], ["rl", "RL · corriente inicial en A"]] }],
    questions: ["¿Qué parámetro alarga el transitorio?", "¿Cuál es el valor final cuando se retira la fuente?"],
    apparatus: "circuit",
    predict: circuits,
  },
  {
    key: "masa", title: "Masa, resorte y amortiguador",
    description: "El resorte almacena energía, el amortiguador disipa energía y la fuerza periódica puede reponerla.",
    equations: ["m x''+c x'+k x=F_0\\cos(\\omega t)"],
    parameters: [
      P("mass", "Masa", 0.5, 5, 0.1, 1, "kg"), P("stiffness", "Rigidez", 1, 25, 0.5, 9, "N/m"),
      P("damping", "Amortiguamiento", 0, 12, 0.1, 1.2, "N·s/m"), P("force", "Amplitud de fuerza", 0, 6, 0.2, 0, "N"),
      P("omega", "Frecuencia de excitación", 0.2, 8, 0.2, 3, "rad/s"), P("initial", "Posición inicial", -2, 2, 0.1, 0.8, "m"),
      P("velocity", "Velocidad inicial", -3, 3, 0.1, 0, "m/s"), duration(25, 12),
    ],
    fields: [],
    questions: ["¿Qué separa respuestas libres oscilatorias y no oscilatorias?", "¿Qué sucede al excitar sin amortiguamiento a la frecuencia natural?"],
    apparatus: "spring",
    predict: springModel,
  },
  {
    key: "rlc", title: "Circuito RLC",
    description: "La segunda ley de Kirchhoff conduce a una ecuación de segundo orden. La corriente es la derivada de la carga.",
    equations: ["Lq''+Rq'+\\frac{q}{C}=V_0\\cos(\\omega t)", "i=q'"],
    parameters: [
      P("inductance", "Inductancia", 0.1, 3, 0.1, 1, "H"), P("resistance", "Resistencia", 0, 18, 0.25, 1.5, "Ω"),
      P("capacitance", "Capacitancia", 0.05, 1, 0.05, 0.25, "F"), P("voltage", "Amplitud de la fuente", 0, 10, 0.5, 0, "V"),
      P("omega", "Frecuencia de la fuente", 0.2, 8, 0.2, 2, "rad/s"), P("charge", "Carga inicial", -2, 2, 0.1, 0.8, "C"),
      P("current", "Corriente inicial", -3, 3, 0.1, 0, "A"), duration(25, 12),
    ],
    fields: [],
    questions: ["¿Cómo cambia el transitorio con $R$?", "¿Cuándo tienen signos opuestos la carga y la corriente?"],
    apparatus: "circuit",
    predict: rlcModel,
  },
  {
    key: "sistemas", title: "Sistemas acoplados",
    description: "Introduce una matriz constante real de dos a cuatro dimensiones y dos vectores. Separa filas con punto y coma y valores con espacios.",
    equations: ["\\mathbf{X}'=A\\mathbf{X}+\\mathbf{b}"],
    parameters: [duration(18, 6), P("span", "Radio de la ventana de fase", 1, 20, 0.5, 4)],
    fields: [
      { key: "matrix", label: "Matriz A", default: "1 1; 1 -1" },
      { key: "forcing", label: "Vector independiente b", default: "0 0" },
      { key: "initial", label: "Vector inicial X(0)", default: "0.5 1" },
    ],
    questions: ["¿Qué direcciones atraen o repelen las trayectorias?", "¿Qué cambia en el equilibrio al mover $\\mathbf{b}$?"],
    predict: systemModel,
  },
  {
    key: "calor", title: "Calor y difusión",
    description: "Una barra didáctica de 1 m tiene ambos extremos a la misma temperatura. El paso temporal se ajusta al criterio de estabilidad.",
    equations: ["\\frac{\\partial T}{\\partial t}=\\alpha\\frac{\\partial^2 T}{\\partial x^2}", "T(0,t)=T(1,t)=T_{\\mathrm{b}}"],
    parameters: [
      P("alpha", "Difusividad", 0.01, 0.2, 0.005, 0.08, "m²/s"), P("edge", "Temperatura de los extremos", 0, 40, 1, 20, "°C"),
      P("amplitude", "Exceso térmico inicial", 2, 60, 1, 35, "°C"), P("until", "Tiempo mostrado", 0, 6, 0.05, 1.2, "s"),
    ],
    fields: [],
    questions: ["¿Cómo cambia el perfil al aumentar $\\alpha$?", "¿Cuándo alcanza un máximo el error frente al modo analítico?"],
    predict: heat,
  },
  {
    key: "onda", title: "Propagación de ondas",
    description: "Explora modos de una cuerda de 2 m con extremos fijos y velocidad inicial cero.",
    equations: ["\\frac{\\partial^2 u}{\\partial t^2}=c^2\\frac{\\partial^2 u}{\\partial x^2}", "u(x,t)=A\\sin\\!\\left(\\frac{n\\pi x}{L}\\right)\\cos\\!\\left(\\frac{cn\\pi t}{L}\\right)"],
    parameters: [
      P("speed", "Velocidad de propagación", 0.5, 5, 0.1, 2, "m/s"), P("mode", "Modo n", 1, 8, 1, 2),
      P("amplitude", "Amplitud", 0.2, 3, 0.1, 1, "cm"), P("until", "Tiempo mostrado", 0, 6, 0.025, 0.25, "s"),
    ],
    fields: [],
    questions: ["¿Cuántos nodos interiores aparecen?", "¿Cómo cambia el período al duplicar el modo?"],
    predict: wave,
  },
  {
    key: "potencial", title: "Distribución de potencial",
    description: "En un rectángulo, tres bordes se fijan a potencial cero y el superior recibe un seno. Compara el borde con un corte interior.",
    equations: ["\\frac{\\partial^2 V}{\\partial x^2}+\\frac{\\partial^2 V}{\\partial y^2}=0", "V(x,y)=A\\sin\\!\\left(\\frac{n\\pi x}{L}\\right)\\frac{\\sinh(n\\pi y/L)}{\\sinh(n\\pi H/L)}"],
    parameters: [
      P("length", "Ancho L", 0.5, 4, 0.1, 2, "m"), P("height", "Alto H", 0.5, 4, 0.1, 2, "m"),
      P("fraction", "Altura relativa y/H", 0, 1, 0.05, 0.5), P("mode", "Modo n", 1, 4, 1, 1),
      P("amplitude", "Amplitud en el borde superior", 1, 20, 0.5, 8, "V"),
    ],
    fields: [],
    questions: ["¿Cómo cambia la amplitud al acercarse al borde inferior?", "¿Qué modo se atenúa más a media altura?"],
    predict: potential,
  },
];

export const LAB_MODEL_BY_KEY = Object.fromEntries(LAB_MODELS.map((m) => [m.key, m]));
