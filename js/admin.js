// Panel de administrador: lista de acceso, jugadores y configuración del juego.
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, serverTimestamp, ITB_DOMAIN } from "./firebase.js?v=16";
import { createMon } from "./pokemon.js?v=16";
import { DEFAULTS } from "./config.js?v=16";
import { esc } from "./util.js?v=16";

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
    <div class="card"><h2>Gestionar un jugador</h2>
      <div class="help">Da o quita dinero, objetos y Pokémon a un jugador. Todo queda registrado en el registro de administrador.</div>
      <label>Jugador <select id="ad-p">${players.map((p) => `<option value="${esc(p.uid)}">${esc(p.username)}</option>`).join("")}</select></label>
      <div class="row"><label>Dinero (+/−) <input id="ad-money" type="number" value="0" style="width:8rem"></label>
        <label>Objeto (id, p. ej. poke-ball) <input id="ad-item" placeholder="poke-ball" style="width:12rem"></label>
        <label>Cantidad (+/−) <input id="ad-qty" type="number" value="1" style="width:6rem"></label></div>
      <p><button data-g="items">Aplicar dinero / objeto</button></p>
      <div class="row"><label>Pokémon (nº Pokédex) <input id="ad-sp" type="number" style="width:7rem" placeholder="25"></label><label>Nivel <input id="ad-lv" type="number" value="5" style="width:5rem"></label>
        <label><input id="ad-shiny" type="checkbox"> Shiny</label></div>
      <p><button data-g="give">Dar Pokémon</button> <button class="secondary" data-g="list">Ver / quitar Pokémon del jugador</button> <span id="ad-msg" class="muted"></span></p><div id="ad-mons"></div></div>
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
  const loadSv = async (uid) => { const r = doc(db, "saves", uid); const sn = await getDoc(r); if (!sn.exists()) throw new Error("Ese jugador aún no ha elegido inicial."); const sv = sn.data(); sv.boxes = (sv.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || [])); return { r, sv }; };
  const saveSv = (r, sv) => setDoc(r, { ...sv, boxes: sv.boxes.map((mons) => ({ mons })) });
  const showMons = (uid, sv) => { root.querySelector("#ad-mons").innerHTML = `<table>${[...sv.team.map((m) => [m, "equipo"]), ...sv.boxes.flat().map((m) => [m, "PC"])].map(([m, w]) => `<tr><td>${esc(m.name)} Nv.${m.level}${m.shiny ? " ✨" : ""}</td><td>${w}</td><td><button class="danger" data-g="del" data-u="${esc(uid)}" data-m="${esc(m.uid)}">Quitar</button></td></tr>`).join("")}</table>`; bindG(); };
  const bindG = () => root.querySelectorAll("[data-g]").forEach((el) => { el.onclick = async () => {
    const msg = root.querySelector("#ad-msg"); const uid = root.querySelector("#ad-p").value; const g = el.dataset.g;
    try {
      msg.textContent = "Trabajando…";
      const { r, sv } = await loadSv(el.dataset.u || uid);
      if (g === "items") {
        const dm = Math.round(+root.querySelector("#ad-money").value || 0); const id = root.querySelector("#ad-item").value.trim(); const q = Math.round(+root.querySelector("#ad-qty").value || 0);
        sv.money = Math.max(0, sv.money + dm); if (id && q) { sv.items ||= {}; sv.items[id] = Math.max(0, (sv.items[id] || 0) + q); if (!sv.items[id]) delete sv.items[id]; }
        await saveSv(r, sv); await log("admin-items", `${uid} money ${dm} item ${id} ${q}`);
      } else if (g === "give") {
        const sp = +root.querySelector("#ad-sp").value, lv = Math.min(100, Math.max(1, +root.querySelector("#ad-lv").value || 5)); if (!sp) throw new Error("Pon el nº de Pokédex.");
        const m = await createMon({ speciesId: sp, level: lv, shinyOdds: root.querySelector("#ad-shiny").checked ? 1 : state.config.shinyOdds });
        if (sv.team.length < 6 && !sv.team.some((x) => x.speciesId === sp)) sv.team.push(m); else { let b = sv.boxes.find((x) => x.length < 30); if (!b) { b = []; sv.boxes.push(b); } b.push(m); }
        await saveSv(r, sv); await log("admin-give-mon", `${uid} #${sp} Nv${lv}`);
      } else if (g === "del") {
        sv.team = sv.team.filter((m) => m.uid !== el.dataset.m); sv.boxes = sv.boxes.map((b) => b.filter((m) => m.uid !== el.dataset.m));
        if (!sv.team.length) { const first = sv.boxes.find((b) => b.length); if (first) sv.team.push(first.shift()); }
        await saveSv(r, sv); await log("admin-del-mon", `${uid} ${el.dataset.m}`);
      }
      if (g === "list" || g === "del" || g === "give") showMons(el.dataset.u || uid, sv);
      msg.innerHTML = `<span class="ok">Hecho.</span>`;
    } catch (e) { msg.innerHTML = `<span class="error">${esc(e.message)}</span>`; }
  }; });
  bindG();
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
