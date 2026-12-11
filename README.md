# EDU-DIFF Web · Ecuaciones Diferenciales (100 % en el navegador)

Versión web estática de **EDU-DIFF** lista para publicarse gratis en **GitHub Pages** o **Cloudflare Pages**, sin servidores de pago ni base de datos.

## Qué incluye

- **Contenido académico completo** en `data/*.json` dividido por módulos para carga rápida (`core.json` pesa menos de 9 KB).
- **Fórmulas con KaTeX** renderizadas directamente en el navegador y exportación a PDF vectorial mediante impresión (`Exportar / Imprimir PDF`).
- **Laboratorio con 12 simuladores** en HTML5 `<canvas>` (`js/lab-models.js` y `js/plot-canvas.js`), con campos direccionales interactivos, animaciones de resorte/circuitos y exportación CSV.
- **Banco de 1,200 ejercicios y Autoevaluaciones** con cronómetro, modo sin ayudas y registro local de progreso (`/progreso`) en `localStorage`.
- **Calculadora y Verificador simbólico** ejecutando `python/engine.py` (SymPy) dentro de un Web Worker con **Pyodide** (`workers/pyodide-worker.js`).

## Probar en tu computadora

Desde esta carpeta, ejecuta un servidor estático local (necesario para módulos ES y Web Workers):

```powershell
python -m http.server 8000
```

Abre `http://127.0.0.1:8000` en tu navegador.

## Publicar gratis en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `edu-diff-web`).
2. Sube todos los archivos de esta carpeta a la rama `main`.
3. En GitHub, ve a **Settings → Pages**.
4. En **Source**, selecciona **Deploy from a branch**, rama `main` y carpeta `/ (root)`.
5. Guarda y espera ~1 minuto: GitHub te dará tu URL `https://tu-usuario.github.io/edu-diff-web/`.

## Publicar gratis en Cloudflare Pages

1. Entra a **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Elige tu repositorio de GitHub.
3. En **Build command** déjalo vacío y en **Build output directory** pon `.` (o `/` según la interfaz).
4. Haz clic en **Save and Deploy**.

## Regenerar los datos desde `course.json`

Si actualizas el `course.json` original, vuelve a generar los archivos optimizados con:

```powershell
python scripts/build_data.py "ruta/a/course.json"
```
