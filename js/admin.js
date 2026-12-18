// Panel de administrador: lista de acceso, jugadores y configuración del juego.
import { doc, getDocs, setDoc, deleteDoc, collection, serverTimestamp, ITB_DOMAIN } from "./firebase.js";
import { DEFAULTS } from "./config.js";
import { esc } from "./util.js";

const EMAIL_RE = /^[a-z0-9._%+-]+@itb\.cat$/;

export async function adminView(root, { state, db }) {
  root.innerHTML = `<p class="muted">Cargando panel…</p>`;
  const [wl, pl] = await Promise.all([getDocs(collection(db, "whitelist")), getDocs(collection(db, "players"))]);
  const whitelist = wl.docs.map((d) => ({ email: d.id, ...d.data() })).sort((a, b) => a.email.localeCompare(b.email));
  const players = pl.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => (a.username || "").localeCompare(b.username || ""));

  const wlRows = whitelist.map((w) => `<tr><td>${esc(w.email)}</td><td>${w.blocked ? `<span class="error">bloqueado</span>` : `<span class="ok">activo</span>`}</td>
    <td class="row"><button class="secondary" data-w="toggle" data-e="${esc(w.email)}">${w.blocked ? "Desbloquear" : "Bloquear"}</button>
    <button class="danger" data-w="remove" data-e="${esc(w.email)}">Quitar</button></td></tr>`).join("");
  const plRows = players.map((p) => `<tr><td>${esc(p.username)}</td><td>${p.elo ?? "—"}</td><td>${(p.medals || []).length}</td>
    <td class="row"><button class="danger" data-p="reset" data-u="${esc(p.uid)}" data-n="${esc(p.username)}">Resetear progreso</button></td></tr>`).join("");
  const cfg = { ...DEFAULTS, ...(state.config || {}) };

  root.innerHTML = `
    <div class="card"><h1>Panel de administrador</h1>
      <div class="help">Aquí controlas quién puede entrar y los valores del juego. Los cambios de configuración se aplican a todos los jugadores la próxima vez que carguen la página.</div></div>
    <div class="card"><h2>Lista de acceso (${whitelist.length})</h2>
      <label>Añadir correos @itb.cat (uno por línea o separados por comas)</label>
      <textarea id="wl-add" placeholder="nombre.apellido.1a@itb.cat"></textarea>
      <p><button data-w="add">Añadir</button> <span id="wl-msg" class="muted"></span></p>
      <table><tr><th>Correo</th><th>Estado</th><th></th></tr>${wlRows || `<tr><td colspan="3" class="muted">Aún no hay nadie en la lista.</td></tr>`}</table></div>
    <div class="card"><h2>Jugadores (${players.length})</h2>
      <table><tr><th>Usuario</th><th>ELO</th><th>Medallas</th><th></th></tr>${plRows || `<tr><td colspan="4" class="muted">Todavía no hay jugadores.</td></tr>`}</table></div>
    <div class="card"><h2>Configuración del juego</h2>
      <label>Valores (JSON). Los que no pongas usan el valor por defecto.</label>
      <textarea id="cfg">${esc(JSON.stringify(cfg, null, 2))}</textarea>
      <p><button data-c="save">Guardar configuración</button> <button class="secondary" data-c="defaults">Restaurar valores por defecto</button> <span id="cfg-msg" class="muted"></span></p></div>`;

  const log = (action, detail) =>
    setDoc(doc(collection(db, "adminLog")), { by: state.email, action, detail, at: serverTimestamp() }).catch(() => {});
  const reload = () => adminView(root, { state, db });

  root.querySelectorAll("[data-w]").forEach((el) => el.addEventListener("click", async () => {
    const t = el.dataset.w, e = el.dataset.e;
    if (t === "add") {
      const emails = root.querySelector("#wl-add").value.toLowerCase().split(/[\s,;]+/).filter(Boolean);
      const bad = emails.filter((x) => !EMAIL_RE.test(x));
      const msg = root.querySelector("#wl-msg");
      if (!emails.length) { msg.textContent = "Escribe al menos un correo."; return; }
      if (bad.length) { msg.innerHTML = `<span class="error">No son válidos (deben acabar en ${ITB_DOMAIN}): ${esc(bad.join(", "))}</span>`; return; }
      for (const x of emails) await setDoc(doc(db, "whitelist", x), { blocked: false, addedAt: serverTimestamp() }, { merge: true });
      await log("whitelist-add", emails.join(","));
      reload();
    } else if (t === "remove") {
      if (!confirm(`¿Quitar ${e} de la lista?`)) return;
      await deleteDoc(doc(db, "whitelist", e)); await log("whitelist-remove", e); reload();
    } else if (t === "toggle") {
      const w = whitelist.find((x) => x.email === e);
      await setDoc(doc(db, "whitelist", e), { blocked: !w.blocked }, { merge: true });
      await log(w.blocked ? "unblock" : "block", e); reload();
    }
  }));
  root.querySelectorAll("[data-p]").forEach((el) => el.addEventListener("click", async () => {
    if (!confirm(`¿Resetear el progreso de ${el.dataset.n}? No se puede deshacer.`)) return;
    await deleteDoc(doc(db, "saves", el.dataset.u));
    await setDoc(doc(db, "players", el.dataset.u), { medals: [], lead: null, elo: 1000 }, { merge: true });
    await log("reset-player", el.dataset.n); reload();
  }));
  root.querySelectorAll("[data-c]").forEach((el) => el.addEventListener("click", async () => {
    const msg = root.querySelector("#cfg-msg");
    try {
      const val = el.dataset.c === "defaults" ? { ...DEFAULTS } : JSON.parse(root.querySelector("#cfg").value);
      await setDoc(doc(db, "config", "game"), val);
      state.config = { ...DEFAULTS, ...val };
      await log("config-save", JSON.stringify(val));
      msg.innerHTML = `<span class="ok">Guardado.</span>`;
      if (el.dataset.c === "defaults") reload();
    } catch (e) { msg.innerHTML = `<span class="error">${esc(e.message)}</span>`; }
  }));
}
