/* Web Worker que ejecuta python/engine.py dentro del navegador usando Pyodide + SymPy. */
let pyodide = null;
let readyPromise = null;

async function ensureReady() {
  if (pyodide) return pyodide;
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    self.postMessage({ type: "status", status: "loading", message: "Cargando Python (Pyodide) en el navegador…" });
    importScripts("https://cdn.jsdelivr.net/pyodide/v0.27.2/full/pyodide.js");
    pyodide = await loadPyodide();
    self.postMessage({ type: "status", status: "loading", message: "Cargando motor simbólico SymPy (solo la primera vez)…" });
    await pyodide.loadPackage("sympy");
    self.postMessage({ type: "status", status: "loading", message: "Inicializando motor matemático…" });
    const response = await fetch("../python/engine.py");
    if (!response.ok) throw new Error("No se pudo descargar python/engine.py");
    const source = await response.text();
    pyodide.FS.writeFile("engine.py", source);
    await pyodide.runPythonAsync(`
import json
from engine import dispatch

def _js_dispatch(action, payload_json):
    payload = json.loads(payload_json)
    try:
        result = dispatch(action, payload)
        return json.dumps({"ok": True, "data": result}, ensure_ascii=False, allow_nan=False)
    except Exception as exc:
        return json.dumps({"ok": False, "error": str(exc) or "El motor no admitió este cálculo."}, ensure_ascii=False)
`);
    self.postMessage({ type: "status", status: "ready", message: "Motor simbólico listo." });
    return pyodide;
  })();
  try {
    return await readyPromise;
  } catch (err) {
    readyPromise = null;
    pyodide = null;
    throw err;
  }
}

self.onmessage = async (event) => {
  const { id, type, action, payload } = event.data || {};
  if (type === "warmup") {
    try {
      await ensureReady();
      self.postMessage({ id, type: "warmup_done" });
    } catch (err) {
      self.postMessage({ id, type: "error", error: err?.message || String(err) });
    }
    return;
  }
  if (type === "compute") {
    try {
      const py = await ensureReady();
      const fn = py.globals.get("_js_dispatch");
      const raw = fn(action, JSON.stringify(payload || {}));
      const parsed = JSON.parse(raw);
      if (!parsed.ok) {
        self.postMessage({ id, type: "error", error: parsed.error });
      } else {
        self.postMessage({ id, type: "result", data: parsed.data });
      }
    } catch (err) {
      self.postMessage({ id, type: "error", error: err?.message || String(err) });
    }
  }
};
