// Cliente asíncrono para ejecutar engine.py en un Web Worker con timeout y reinicio seguro.
const TIMEOUT_MS = 22000;

class EngineClient {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.statusMessage = "";
    this.listeners = new Set();
    this.pending = new Map();
    this.seq = 0;
  }

  onStatus(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emitStatus(status, message) {
    this.ready = status === "ready";
    this.statusMessage = message || "";
    for (const fn of this.listeners) fn({ status, message });
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const worker = new Worker("workers/pyodide-worker.js");
    worker.onmessage = (event) => {
      const msg = event.data || {};
      if (msg.type === "status") {
        this.emitStatus(msg.status, msg.message);
        return;
      }
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.type === "error") entry.reject(new Error(msg.error || "Error del motor simbólico."));
      else entry.resolve(msg.data);
    };
    worker.onerror = (err) => {
      this.resetWorker(err?.message || "El trabajador matemático se detuvo inesperadamente.");
    };
    this.worker = worker;
    return worker;
  }

  resetWorker(reason) {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
    }
    this.pending.clear();
  }

  warmup() {
    const worker = this.ensureWorker();
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Se agotó el tiempo al cargar SymPy en el navegador."));
      }, 90000);
      this.pending.set(id, { resolve, reject, timer });
      worker.postMessage({ id, type: "warmup" });
    });
  }

  compute(action, payload) {
    const worker = this.ensureWorker();
    const id = ++this.seq;
    const timeout = this.ready ? TIMEOUT_MS : 90000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.resetWorker("Se agotó el tiempo de cálculo. Simplifica la expresión e intenta de nuevo.");
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      worker.postMessage({ id, type: "compute", action, payload });
    });
  }
}

export const engineClient = new EngineClient();
