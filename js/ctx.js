// Contexto compartido entre app.js y los módulos de cada sección.
export const ctx = { state: null, persist: null, route: null, $app: null, say: null, renderTop: null, actions: {}, cleanups: [] };
// Registra funciones a ejecutar al salir de la vista actual (cerrar listeners, temporizadores…)
export function onLeave(fn) { ctx.cleanups.push(fn); }
export function runCleanups() { const c = ctx.cleanups; ctx.cleanups = []; c.forEach((f) => { try { f(); } catch { /* nada */ } }); }
export const html = (s) => { ctx.$app.innerHTML = s; };
export const toast = (t) => { const el = document.getElementById("msg"); if (el) { el.className = "error"; el.textContent = t; } };
export const ok = (t) => { const el = document.getElementById("msg"); if (el) { el.className = "okmsg"; el.textContent = t; } };
