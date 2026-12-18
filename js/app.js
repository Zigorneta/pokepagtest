import {
  auth, db, ADMIN_EMAIL, ITB_DOMAIN, login, logout, onAuthStateChanged, getRedirectResult,
  doc, getDoc, setDoc, deleteDoc, serverTimestamp,
} from "./firebase.js?v=7";
import { DEFAULTS, STARTERS } from "./config.js?v=7";
import * as P from "./pokemon.js?v=7";
import { api, speciesNameEs, moveNameEs, abilityNameEs, evolutionLines } from "./data.js?v=7";
import { esc, pretty, money } from "./util.js?v=7";
import { adminView } from "./admin.js?v=7";
import { ctx, runCleanups } from "./ctx.js?v=7";
import { searchView, shopView, bagView, combatsView, storyView, mechUi } from "./world.js?v=7";
import { daycareView, eggsPanel } from "./daycare.js?v=7";
import { rankingView, profileView, tradeListView, tradeView, pvpLobbyView, pvpView } from "./social.js?v=7";
import { monExtras, typesView, helpView, matchup } from "./monmenu.js?v=7";

const state = {
  user: null, email: "", username: "", isAdmin: false,
  access: "loading", save: null, config: { ...DEFAULTS }, error: null,
  starterGen: 0, starterId: null, starterNature: "hardy",
  box: 0,
};
const $app = document.getElementById("app");
const $top = document.getElementById("top");
ctx.state = state; ctx.$app = $app;

// ---------- Acceso y carga de datos ----------
async function checkAccess() {
  if (state.isAdmin) return true;
  if (!state.email.endsWith(ITB_DOMAIN)) return false;
  const snap = await getDoc(doc(db, "whitelist", state.email));
  return snap.exists() && snap.data().blocked !== true;
}
async function loadConfig() {
  try {
    const snap = await getDoc(doc(db, "config", "game"));
    state.config = { ...DEFAULTS, ...(snap.exists() ? snap.data() : {}) };
  } catch { state.config = { ...DEFAULTS }; }
}
async function loadSave() {
  const snap = await getDoc(doc(db, "saves", state.user.uid));
  state.save = snap.exists() ? snap.data() : null;
  // Firestore no admite arrays anidados: las cajas se guardan como [{mons:[...]}]
  if (state.save) state.save.boxes = (state.save.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || []));
  if (state.save && !state.save.boxes.length) state.save.boxes = [[]];
}
async function persist() {
  const data = { ...state.save, boxes: state.save.boxes.map((mons) => ({ mons })) };
  await setDoc(doc(db, "saves", state.user.uid), data);
  const lead = state.save.team[0];
  await setDoc(doc(db, "players", state.user.uid), {
    username: state.username,
    medals: state.save.medals || [],
    lead: lead ? { speciesId: lead.speciesId, name: lead.name, level: lead.level, shiny: lead.shiny, gender: lead.gender } : null,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}
async function ensureElo() {
  const ref = doc(db, "players", state.user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists() || snap.data().elo === undefined) await setDoc(ref, { elo: 1000 }, { merge: true });
}

onAuthStateChanged(auth, async (user) => {
  state.user = user; state.save = null; state.error = null;
  if (!user) { state.access = "out"; return route(); }
  state.email = (user.email || "").toLowerCase();
  state.username = state.email.split("@")[0];
  state.isAdmin = state.email === ADMIN_EMAIL;
  state.access = "loading"; route();
  try {
    state.access = (await checkAccess()) ? "ok" : "denied";
    if (state.access === "ok") { await loadConfig(); await loadSave(); }
  } catch (e) { state.access = "error"; state.error = e; }
  route();
});
getRedirectResult(auth).catch(() => {});
window.addEventListener("hashchange", route);

// ---------- Cabecera ----------
function renderTop() {
  const h = location.hash || "#/";
  const link = (href, label) => `<a href="${href}" class="${h === href ? "active" : ""}">${label}</a>`;
  if (state.access !== "ok") {
    $top.innerHTML = `<a class="brand" href="#/">PokéITB</a>` +
      (state.user ? `<div class="who">${esc(state.email)} <button class="secondary" data-a="logout">Salir</button></div>` : "");
    return;
  }
  $top.innerHTML = `<a class="brand" href="#/">PokéITB</a>
    <nav>${link("#/", "Inicio")}${state.save ? link("#/team", "Equipo") + link("#/pc", "PC") + link("#/search", "Buscar") + link("#/shop", "Tienda") + link("#/battle", "Combates") + link("#/story", "Historia") + link("#/ranking", "Ranking") + (state.inPvp ? "" : link("#/types", "Tipos")) + link("#/help", "Ayuda") : ""}${state.isAdmin ? link("#/admin", "Admin") : ""}</nav>
    <div class="who"><span>${esc(state.username)}</span>${state.save ? `<strong>${money(state.save.money)}</strong>` : ""}
    <button class="secondary" data-a="logout">Salir</button></div>`;
}

// ---------- Router ----------
async function route() {
  runCleanups(); renderTop();
  try {
    const hash = location.hash || "#/";
    if (hash === "#/creditos") return await credits();
    if (state.access === "loading") return ($app.innerHTML = `<p class="muted">Cargando…</p>`);
    if (state.access === "out") return loginView();
    if (state.access === "denied") return deniedView();
    if (state.access === "error") return errorView(state.error);
    if (hash === "#/admin" && state.isAdmin) return await adminView($app, { state, db });
    if (!state.save) return await starterView();
    if (hash === "#/team") return await teamView();
    if (hash === "#/pc") return await pcView();
    if (hash.startsWith("#/mon/")) return await monView(hash.slice(6));
    if (hash === "#/search") return await searchView();
    if (hash === "#/shop") return await shopView();
    if (hash === "#/bag") return await bagView();
    if (hash === "#/battle") return await combatsView();
    if (hash === "#/story") return await storyView();
    if (hash.startsWith("#/story/")) return await storyView(hash.slice(8));
    if (hash === "#/ranking") return await rankingView();
    if (hash.startsWith("#/player/")) return await profileView(hash.slice(9));
    if (hash === "#/daycare") return await daycareView();
    if (hash === "#/trade") return await tradeListView();
    if (hash.startsWith("#/trade/")) return await tradeView(hash.slice(8));
    if (hash === "#/pvp") return await pvpLobbyView();
    if (hash.startsWith("#/pvp/")) return await pvpView(hash.slice(6));
    if (hash === "#/types") return await typesView();
    if (hash === "#/help") return helpView();
    return await homeView();
  } catch (e) { errorView(e); }
}

// ---------- Vistas ----------
function loginView() {
  $app.innerHTML = `<div class="card"><h1>Bienvenido a PokéITB</h1>
    <p>Un juego de Pokémon para jugar con tus compañeros del ITB: elige tu inicial, forma tu equipo, entrena y combate.</p>
    <p class="muted">Para entrar necesitas tu cuenta <strong>@itb.cat</strong> y que el administrador te haya dado acceso.</p>
    <button data-a="login">Entrar con Google</button></div>`;
}
function deniedView() {
  $app.innerHTML = `<div class="card"><h1>Sin acceso</h1>
    <p>La cuenta <strong>${esc(state.email)}</strong> no tiene permiso para entrar.</p>
    <p class="muted">Solo pueden entrar cuentas <strong>@itb.cat</strong> que el administrador haya añadido a la lista. Si crees que es un error, pídele que te añada y vuelve a entrar.</p>
    <button class="secondary" data-a="logout">Entrar con otra cuenta</button></div>`;
}
function errorView(e) {
  console.error(e);
  $app.innerHTML = `<div class="card"><h1>Ha ocurrido un error</h1><p class="error">${esc(e?.message || e)}</p>
    <button class="secondary" onclick="location.reload()">Recargar</button></div>`;
}

function credits() {
  $app.innerHTML = `<div class="card"><h1>Créditos y avisos</h1>
    <p>PokéITB es un <strong>proyecto de fans sin ánimo de lucro</strong>, hecho con fines educativos. No está afiliado, patrocinado ni respaldado por Nintendo, Game Freak, Creatures ni The Pokémon Company. Pokémon y sus nombres son marcas de sus propietarios.</p>
    <ul>
      <li>Datos de Pokémon, movimientos y habilidades: <a href="https://pokeapi.co/" target="_blank" rel="noopener">PokéAPI</a>.</li>
      <li>Sprites: <a href="https://github.com/PokeAPI/sprites" target="_blank" rel="noopener">PokeAPI/sprites</a>.</li>
      <li>Datos que no están en PokéAPI: <a href="https://bulbapedia.bulbagarden.net/" target="_blank" rel="noopener">Bulbapedia</a>, bajo licencia
        <a href="https://creativecommons.org/licenses/by-nc-sa/2.5/" target="_blank" rel="noopener">CC BY-NC-SA 2.5</a>.</li>
    </ul><a class="btn secondary" href="#/">Volver</a></div>`;
}

async function starterView() {
  const g = STARTERS[state.starterGen];
  const names = await Promise.all(g.ids.map(async (id) => speciesNameEs(await api(`pokemon-species/${id}`))));
  const tabs = STARTERS.map((s, i) => `<button class="${i === state.starterGen ? "on" : ""}" data-a="gen" data-i="${i}">Gen ${s.gen} · ${s.region}</button>`).join("");
  const tiles = g.ids.map((id, i) => `<div class="tile pick ${state.starterId === id ? "on" : ""}" data-a="pick" data-id="${id}">
      <img src="${P.artUrl(id)}" alt="${esc(names[i])}" loading="lazy"><div><strong>${esc(names[i])}</strong></div></div>`).join("");
  const natures = Object.entries(P.NATURES).map(([k]) => `<option value="${k}" ${k === state.starterNature ? "selected" : ""}>${esc(P.natureText(k))}</option>`).join("");
  $app.innerHTML = `<div class="card"><h1>Elige tu Pokémon inicial</h1>
    <div class="help">¡Es tu primer compañero! Puedes elegir cualquiera de los iniciales de las 9 generaciones. La <strong>naturaleza</strong> hace que mejore una estadística y empeore otra (las neutras no cambian nada).</div>
    <div class="tabs">${tabs}</div><div class="grid">${tiles}</div>
    <label>Naturaleza</label><select data-a="nature">${natures}</select>
    <p><button data-a="confirm-starter" ${state.starterId ? "" : "disabled"}>Elegir este Pokémon</button></p>
    <p class="muted">Empezarás con ${money(state.config.startMoney)}.</p><p id="msg" class="error"></p></div>`;
}

async function monCard(m, actions) {
  return `<div class="tile">
    <img src="${P.spriteUrl(m.formId || m.speciesId, m.shiny)}" alt="${esc(m.name)}">
    <div><strong>${esc(m.nickname || m.name)}</strong> ${P.GENDER_ICON[m.gender] || ""}</div>
    <div class="muted">Nv. ${m.level}</div>
    <div>${m.shiny ? `<span class="badge shiny">Shiny</span>` : ""}${m.legend ? `<span class="badge legend">Legendario</span>` : ""}</div>
    <div class="row" style="justify-content:center;margin-top:.4rem"><a class="btn secondary" href="#/mon/${m.uid}">Ver</a>${actions}</div></div>`;
}

async function homeView() {
  const team = await Promise.all(state.save.team.map((m) => monCard(m, "")));
  const tile = (to, t, d) => `<div class="tile clk" data-a="go" data-to="${to}"><strong>${t}</strong><div class="muted">${d}</div></div>`;
  const soon = [tile("#/search", "Buscar Pokémon", "Salvajes y capturas"), tile("#/shop", "Tienda", "Objetos y Poké Balls"), tile("#/battle", "Combates", "Entrenadores y PvP"), tile("#/story", "Modo historia", "Gimnasios y legendarios"), tile("#/ranking", "Ranking", "ELO y perfiles"), tile("#/daycare", "Guardería", "Cría y huevos"), tile("#/trade", "Intercambios", "Con otros jugadores"), tile("#/bag", "Mochila", "Tus objetos")].join("");
  $app.innerHTML = `<div class="card"><h1>Hola, ${esc(state.username)}</h1>
    <div class="help"><strong>¿Cómo se juega?</strong> Tienes un <em>equipo</em> de hasta 6 Pokémon y un <em>PC</em> donde guardar el resto.
    Cada Pokémon tiene nivel, naturaleza y estadísticas propias. Busca y captura Pokémon, compra objetos, completa el modo historia, cría huevos, intercambia y combate contra tus compañeros. Si lo necesitas, mira la sección <a href="#/help">Ayuda</a>.
    Dentro de cada Pokémon encontrarás una explicación de sus estadísticas.</div>
    <h2>Tu equipo</h2><div class="grid">${team.join("")}</div></div>
    <div class="card"><h2>Secciones</h2><div class="grid">
      ${tile("#/team", "Equipo", "Tus Pokémon activos")}${tile("#/pc", "PC", "Cajas y huevos")}${soon}</div></div>
    <div class="card"><h2>Mi cuenta</h2>
      <p class="muted">Puedes empezar de cero o borrar tus datos cuando quieras.</p>
      <div class="row"><button class="secondary" data-a="reset">Resetear mi progreso</button>
      <button class="danger" data-a="wipe">Borrar mis datos y salir</button></div></div>`;
}

async function teamView() {
  const t = state.save.team;
  const cards = await Promise.all(t.map((m) => monCard(m, `<button class="secondary" data-a="to-pc" data-uid="${m.uid}">Al PC</button>`)));
  $app.innerHTML = `<div class="card"><h1>Tu equipo (${t.length}/6)</h1>
    <div class="help">Máximo 6 Pokémon, sin repetir especie. Solo puedes llevar 1 legendario (o singular) y 1 Ultraente.</div>
    <div class="grid">${cards.join("")}</div><p id="msg" class="error"></p></div>`;
}

async function pcView() {
  const boxes = state.save.boxes;
  const eggsTab = state.box === -1;
  const b = eggsTab ? 0 : Math.min(state.box, boxes.length - 1);
  const tabs = boxes.map((_, i) => `<button class="${i === b && !eggsTab ? "on" : ""}" data-a="box" data-i="${i}">Caja ${i + 1}</button>`).join("") + `<button class="${eggsTab ? "on" : ""}" data-a="box" data-i="-1">🥚 Huevos (${(state.save.eggs || []).length})</button>`;
  if (eggsTab) { $app.innerHTML = `<div class="card"><h1>PC · Huevos</h1><div class="tabs">${tabs}</div>${await eggsPanel()}<p id="msg"></p></div>`; return; }
  const cards = await Promise.all(boxes[b].map((m) => monCard(m, `<button class="secondary" data-a="to-team" data-uid="${m.uid}">Al equipo</button>`)));
  $app.innerHTML = `<div class="card"><h1>PC</h1>
    <div class="help">Aquí se guardan los Pokémon que no llevas en el equipo. En el PC sí puedes tener especies repetidas. Cada caja tiene 30 huecos.</div>
    <div class="tabs">${tabs}</div>
    <p class="muted">Equipo: ${state.save.team.length}/6 · Caja ${b + 1}: ${boxes[b].length}/30</p>
    <div class="grid">${cards.join("") || `<p class="muted">Esta caja está vacía.</p>`}</div><p id="msg" class="error"></p></div>`;
}

function findMon(uid) {
  let i = state.save.team.findIndex((m) => m.uid === uid);
  if (i >= 0) return { mon: state.save.team[i], where: "team", i };
  for (let b = 0; b < state.save.boxes.length; b++) {
    i = state.save.boxes[b].findIndex((m) => m.uid === uid);
    if (i >= 0) return { mon: state.save.boxes[b][i], where: "box", b, i };
  }
  return null;
}

async function monView(uid) {
  const f = findMon(uid);
  if (!f) return ($app.innerHTML = `<div class="card"><p>No encuentro ese Pokémon.</p><a class="btn secondary" href="#/">Volver</a></div>`);
  const m = f.mon;
  $app.innerHTML = `<p class="muted">Cargando…</p>`;
  const [poke, abilityEs, evo] = await Promise.all([api(`pokemon/${m.species}`), abilityNameEs(m.ability), evolutionLines(m.speciesId)]);
  const base = P.baseStatsOf(poke);
  const stats = P.calcStats(base, m.ivs, m.evs, m.level, m.nature);
  const moves = await Promise.all(m.moves.map(moveNameEs));
  const nat = P.NATURES[m.nature];
  const rows = P.STATS.map((s) => {
    const mark = nat.up === s ? " ▲" : nat.down === s ? " ▼" : "";
    return `<tr><td>${P.STAT_ES[s]}${mark}</td><td><strong>${stats[s]}</strong></td><td>${base[s]}</td><td>${m.ivs[s]}</td><td>${m.evs[s]}</td>
      <td style="width:30%"><div class="bar"><span style="width:${Math.min(100, (stats[s] / 400) * 100)}%"></span></div></td></tr>`;
  }).join("");
  const evoHtml = evo.length
    ? `<ul>${evo.map((e) => `<li>${esc(e.from)} → <strong>${esc(e.to)}</strong>: ${esc(pretty(e.how))}</li>`).join("")}</ul>`
    : `<p class="muted">Este Pokémon no evoluciona.</p>`;
  const evTotal = P.STATS.reduce((a, s) => a + m.evs[s], 0);
  const action = f.where === "team"
    ? `<button class="secondary" data-a="to-pc" data-uid="${m.uid}" data-back="1">Mandar al PC</button>`
    : `<button class="secondary" data-a="to-team" data-uid="${m.uid}" data-back="1">Llevar al equipo</button>`;
  $app.innerHTML = `<div class="card"><div class="mon-head">
      <img src="${P.artUrl(m.formId || m.speciesId, m.shiny)}" alt="${esc(m.name)}">
      <div><h1>${esc(m.nickname || m.name)} ${P.GENDER_ICON[m.gender] || ""}</h1>
        <div>Nv. ${m.level} · ${m.types.map((t) => `<span class="badge">${esc(pretty(t))}</span>`).join("")}
        ${m.shiny ? `<span class="badge shiny">Shiny</span>` : ""}${m.legend ? `<span class="badge legend">Legendario</span>` : ""}</div>
        <p>Naturaleza: <strong>${esc(P.natureText(m.nature))}</strong><br>Habilidad: <strong>${esc(abilityEs)}</strong>${m.abilityHidden ? " (oculta)" : ""}<br>
        Teratipo: <strong>${esc(pretty(m.teraType))}</strong> · Objeto: <strong>${esc(m.item || "ninguno")}</strong></p>
        ${action} <a class="btn secondary" href="#/">Volver</a></div></div>
      <p id="msg" class="error"></p></div>
    <div class="card"><h2>Estadísticas</h2>
      <div class="help">Las <strong>estadísticas</strong> finales dependen de las <em>base</em> de la especie, los <em>IVs</em> (0–31, talento natural), los <em>EVs</em> (entrenamiento, máx. 252 por estadística y 510 en total) y la naturaleza (▲ sube, ▼ baja).</div>
      <table><tr><th></th><th>Total</th><th>Base</th><th>IV</th><th>EV</th><th></th></tr>${rows}</table>
      <p class="muted">EVs totales: ${evTotal}/${P.MAX_EV_TOTAL}</p></div>
    <div class="card"><h2>Movimientos</h2><ul>${moves.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
    <div class="card"><h2>Evolución</h2>${evoHtml}</div>
    <div class="card"><h2>Debilidades</h2><div id="weak" class="muted">Calculando…</div></div>
    <div id="extras"><p class="muted">Cargando opciones…</p></div>`;
  monExtras(m).then((h) => { const el = document.getElementById("extras"); if (el) el.innerHTML = h; });
  matchup(m.types).then((mm) => { const el = document.getElementById("weak"); if (el) el.innerHTML = Object.entries(mm).filter(([, v]) => v !== 1).sort((a, b) => b[1] - a[1]).map(([t, v]) => `<span class="badge">${pretty(t)} ×${v}</span>`).join(" ") || "Sin debilidades ni resistencias."; });
}

// ---------- Acciones ----------
async function moveToPc(uid, back) {
  const f = findMon(uid);
  if (!f || f.where !== "team") return;
  if (state.save.team.length <= 1) return say("Tienes que llevar al menos 1 Pokémon en el equipo.");
  state.save.team.splice(f.i, 1);
  let box = state.save.boxes.find((b) => b.length < 30);
  if (!box) { box = []; state.save.boxes.push(box); }
  box.push(f.mon);
  await persist(); renderTop(); back ? (location.hash = "#/team") : route();
}
async function moveToTeam(uid, back) {
  const f = findMon(uid);
  if (!f || f.where !== "box") return;
  const err = P.teamError(state.save.team, f.mon);
  if (err) return say(err);
  state.save.boxes[f.b].splice(f.i, 1);
  state.save.team.push(f.mon);
  await persist(); renderTop(); back ? (location.hash = "#/team") : route();
}
const say = (t) => { const el = document.getElementById("msg"); if (el) el.textContent = t; };

async function confirmStarter() {
  if (!state.starterId) return;
  const btn = $app.querySelector('[data-a="confirm-starter"]');
  btn.disabled = true; btn.textContent = "Creando…";
  try {
    const mon = await P.createMon({
      speciesId: state.starterId, level: state.config.startLevel,
      nature: state.starterNature, shinyOdds: state.config.shinyOdds, owner: state.username,
    });
    state.save = { money: state.config.startMoney, items: {}, team: [mon], boxes: [[]], medals: [], createdAt: Date.now() };
    await persist(); await ensureElo();
    location.hash = "#/";
    route();
  } catch (e) { say(e.message); btn.disabled = false; btn.textContent = "Elegir este Pokémon"; }
}

async function wipeData() {
  await deleteDoc(doc(db, "saves", state.user.uid));
  await deleteDoc(doc(db, "players", state.user.uid));
  state.save = null;
}

document.addEventListener("click", async (ev) => {
  const el = ev.target.closest("[data-a]");
  if (!el) return;
  const a = el.dataset.a;
  try {
    if (ctx.actions[a]) { if (el.tagName === "SELECT") return; await ctx.actions[a](el); return; }
    if (a === "login") await login();
    else if (a === "logout") { await logout(); location.hash = "#/"; }
    else if (a === "gen") { state.starterGen = +el.dataset.i; state.starterId = null; starterView(); }
    else if (a === "pick") { state.starterId = +el.dataset.id; starterView(); }
    else if (a === "confirm-starter") await confirmStarter();
    else if (a === "box") { state.box = +el.dataset.i; pcView(); }
    else if (a === "to-pc") await moveToPc(el.dataset.uid, el.dataset.back);
    else if (a === "to-team") await moveToTeam(el.dataset.uid, el.dataset.back);
    else if (a === "reset") { if (confirm("Se borrará todo tu progreso y empezarás de nuevo. ¿Seguro?")) { await wipeData(); route(); } }
    else if (a === "wipe") { if (confirm("Se borrarán todos tus datos del juego y cerrarás sesión. ¿Seguro?")) { await wipeData(); await logout(); } }
  } catch (e) { errorView(e); }
});
document.addEventListener("change", async (ev) => {
  const a = ev.target.dataset.a;
  if (a === "nature") state.starterNature = ev.target.value;
  else if (a && ctx.actions[a] && ev.target.tagName === "SELECT") await ctx.actions[a](ev.target);
});
ctx.persist = persist; ctx.route = route; ctx.renderTop = renderTop; ctx.say = say;
