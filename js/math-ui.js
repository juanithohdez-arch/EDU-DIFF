// Utilidades de renderizado KaTeX, HTML seguro, descargas y portapapeles.

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function normalizeText(str) {
  return String(str ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function renderKatexString(latex, displayMode = false) {
  const clean = String(latex ?? "")
    .trim()
    .replace(/\\begin\{matrix\*\}/g, "\\begin{matrix}")
    .replace(/\\end\{matrix\*\}/g, "\\end{matrix}");
  if (!clean) return "";
  if (window.katex) {
    try {
      return window.katex.renderToString(clean, { displayMode, throwOnError: false, strict: false });
    } catch {
      return `<code>${escapeHtml(clean)}</code>`;
    }
  }
  return `<code>${escapeHtml(clean)}</code>`;
}

// Convierte texto con $...$, $$...$$, \(...\) o \[...\] a HTML con KaTeX.
export function richHtml(text) {
  const raw = String(text ?? "");
  if (!raw) return "";
  const regex = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g;
  let last = 0;
  let out = "";
  let match;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > last) {
      out += escapeHtml(raw.slice(last, match.index)).replace(/\n/g, "<br>");
    }
    const display = match[1] ?? match[2];
    const inline = match[3] ?? match[4];
    if (display !== undefined) out += renderKatexString(display, true);
    else out += renderKatexString(inline, false);
    last = regex.lastIndex;
  }
  if (last < raw.length) {
    out += escapeHtml(raw.slice(last)).replace(/\n/g, "<br>");
  }
  return out;
}

export function formulaHtml(latex, displayMode = true) {
  return `<div class="formula-box">${renderKatexString(latex, displayMode)}</div>`;
}

// Vista previa ligera en el navegador para expresiones matemáticas escritas por el estudiante.
export function previewLatex(raw) {
  let s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^(\$[\s\S]*\$|\\\[[\s\S]*\\\]|\\\([\s\S]*\\\))$/.test(s)) {
    return s.replace(/^\$\$?|\$\$?$/g, "").replace(/^\\\[|\\\]$|^\\\(|\\\)$/g, "");
  }
  s = s
    .replace(/−/g, "-")
    .replace(/×|·/g, "\\cdot ")
    .replace(/⁰/g, "^0").replace(/¹/g, "^1").replace(/²/g, "^2").replace(/³/g, "^3")
    .replace(/⁴/g, "^4").replace(/⁵/g, "^5").replace(/⁶/g, "^6").replace(/⁷/g, "^7")
    .replace(/⁸/g, "^8").replace(/⁹/g, "^9")
    .replace(/′/g, "'").replace(/″/g, "''").replace(/‴/g, "'''")
    .replace(/\*\*/g, "^")
    .replace(/<=/g, "\\le ")
    .replace(/>=/g, "\\ge ")
    .replace(/!=/g, "\\ne ")
    .replace(/\b(arcsen|arcsin)\b/g, "\\arcsin")
    .replace(/\barccos\b/g, "\\arccos")
    .replace(/\barctan\b/g, "\\arctan")
    .replace(/\b(sen|sin)\b/g, "\\sin")
    .replace(/\bcos\b/g, "\\cos")
    .replace(/\btan\b/g, "\\tan")
    .replace(/\b(senh|sinh)\b/g, "\\sinh")
    .replace(/\bcosh\b/g, "\\cosh")
    .replace(/\btanh\b/g, "\\tanh")
    .replace(/\bexp\b/g, "\\exp")
    .replace(/\bln\b/g, "\\ln")
    .replace(/\blog\b/g, "\\log")
    .replace(/\bpi\b/g, "\\pi")
    .replace(/\bsqrt\(([^()]+)\)/g, "\\sqrt{$1}")
    .replace(/C(\d+)/g, "C_{$1}");
  return s;
}

export function toast(message) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

export async function copyText(text, message = "Copiado al portapapeles.") {
  try {
    await navigator.clipboard.writeText(String(text));
    toast(message);
  } catch {
    toast("No se pudo copiar automáticamente.");
  }
}

export function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function externalUrlOk(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}
