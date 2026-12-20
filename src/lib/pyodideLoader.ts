/**
 * The one place that starts the Python engine (Pyodide). Everything that runs Python in the app goes through here.
 *
 *  - Core Python only (packages = ''): started from the copy that ships inside the app, so it works offline.
 *    If that copy cannot be reached for any reason, it falls back to the internet copy.
 *  - With libraries (pandas, numpy, matplotlib): engine and libraries come from the internet copy (cached afterwards).
 *    With no internet, the bundled core starts instead, so Run still works for everything that needs only core Python.
 *
 * The version below must match the "pyodide" devDependency; a test enforces it.
 */
const CDN = 'https://cdn.jsdelivr.net/pyodide/v0.26.1/full/'
const LOCAL = 'dbi-py://runtime/'

function addScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out loading ${src}`)), 20000)
    const script = document.createElement('script')
    script.src = src
    script.onload = () => { clearTimeout(timer); resolve() }
    script.onerror = () => { clearTimeout(timer); reject(new Error(`Could not load the Python engine from ${src}`)) }
    document.head.appendChild(script)
  })
}

async function start(base: string): Promise<any> {
  if (!(window as any).loadPyodide) await addScript(`${base}pyodide.js`)
  return (window as any).loadPyodide({ indexURL: base })
}

/**
 * Downloads the libraries the given code imports (pandas, numpy, matplotlib...). Needs the internet the first time;
 * afterwards they are cached. Never throws: returns false when they could not be fetched (for example offline), so the
 * core language keeps working and the learner is told what is missing instead of the Run button staying dead.
 */
export async function addPackages(pyodide: any, code: string): Promise<boolean> {
  if (!code.trim()) return true
  try { await pyodide.loadPackagesFromImports(code); return true } catch (err) { console.warn('[Python] libraries could not be downloaded', err); return false }
}

export async function loadPythonEngine(packages: string): Promise<any> {
  if (!packages) {
    try { return await start(LOCAL) } catch (err) { console.warn('[Python] bundled engine unavailable, using the internet copy', err) }
    return start(CDN)
  }
  // Libraries are only published next to the internet copy, so with libraries wanted the engine comes from there. With no
  // internet, fall back to the bundled core: plain Python still runs, and importing a library explains what is missing.
  try {
    const pyodide = await start(CDN)
    await addPackages(pyodide, packages)
    return pyodide
  } catch (err) {
    console.warn('[Python] internet copy unavailable, using the bundled core language only', err)
    return start(LOCAL)
  }
}
