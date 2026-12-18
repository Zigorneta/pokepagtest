// Guardería: cría, huevos e incubación.
import { ctx, html, toast } from "./ctx.js?v=11";
import { esc, money } from "./util.js?v=11";
import * as P from "./pokemon.js?v=11";
import { api } from "./data.js?v=11";
import { receiveMon } from "./world.js?v=11";

const cfg = () => ctx.state.config;
const save = () => ctx.state.save;
const dc = () => (save().daycare ||= { a: null, b: null, ditto: null, last: Date.now() });
const UB = new Set([793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806]);
const SUFFIX = ["alola", "galar", "hisui", "paldea"];

async function info(m) {
  const sp = await api(`pokemon-species/${m.speciesId}`);
  return { m, sp, groups: sp.egg_groups.map((g) => g.name), ditto: m.speciesId === 132, bad: sp.is_legendary || sp.is_mythical || UB.has(m.speciesId) || sp.egg_groups.some((g) => g.name === "no-eggs") };
}
const DITTO = { speciesId: 132, ditto: true };
// Devuelve { ok, why, parents:[info,info] }
export async function pairStatus() {
  const d = dc(); const list = [];
  if (d.a) list.push(await info(d.a)); if (d.b) list.push(await info(d.b));
  if (d.ditto && list.length < 2) list.push({ m: { speciesId: 132, ivs: P.randomIVs(), moves: [], item: null, owner: "ditto", shiny: !!d.ditto.shiny, gender: "none" }, sp: await api("pokemon-species/132"), groups: ["ditto"], ditto: true, bad: false, rented: true });
  if (list.length < 2) return { ok: false, why: "Necesitas dos Pokémon (o uno y un Ditto alquilado).", parents: list };
  const [x, y] = list;
  if (x.bad || y.bad) return { ok: false, why: "Los legendarios, singulares, Ultraentes y Pokémon sin grupo huevo no pueden criar.", parents: list };
  if (x.ditto && y.ditto) return { ok: false, why: "Dos Ditto no pueden criar entre sí.", parents: list };
  if (x.ditto || y.ditto) return { ok: true, parents: list };
  if (!x.groups.some((g) => y.groups.includes(g))) return { ok: false, why: "No comparten grupo huevo.", parents: list };
  const gs = [x.m.gender, y.m.gender].sort().join(",");
  if (gs !== "female,male") return { ok: false, why: "Necesitan ser un macho y una hembra.", parents: list };
  return { ok: true, parents: list };
}

async function baseSpecies(sp) {
  while (sp.evolves_from_species) sp = await api(sp.evolves_from_species.url);
  return sp;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];

async function makeEgg(parents) {
  const [x, y] = parents;
  const mother = x.ditto ? y : y.ditto ? x : (x.m.gender === "female" ? x : y);
  const father = mother === x ? y : x;
  const base = await baseSpecies(mother.sp);
  // forma regional heredada
  let pokeKey = null, label = "";
  const suf = SUFFIX.find((s) => mother.m.species && mother.m.species.includes("-" + s));
  if (suf) { const v = base.varieties.find((v) => v.pokemon.name.includes(suf)); if (v) { pokeKey = v.pokemon.name; label = ` (${suf[0].toUpperCase() + suf.slice(1)})`; } }
  const masuda = (parents.some((p) => p.rented && p.m.shiny)) || (!x.ditto && !y.ditto && x.m.owner !== y.m.owner);
  const odds = masuda ? Math.max(2, Math.round(cfg().shinyOdds / 6)) : cfg().shinyOdds;
  const mon = await P.createMon({ speciesId: base.id, level: 1, shinyOdds: odds, owner: ctx.state.username, pokeKey, formLabel: label });
  // naturaleza (Piedra Eterna)
  const everstone = parents.filter((p) => p.m.item === "everstone"); if (everstone.length) mon.nature = pick(everstone).m.nature;
  // IVs (Lazo Destino: 5, si no 3)
  const knot = parents.some((p) => p.m.item === "destiny-knot"); const n = knot ? 5 : 3;
  const stats = [...P.STATS].sort(() => Math.random() - 0.5).slice(0, n);
  for (const st of stats) mon.ivs[st] = pick(parents).m.ivs[st];
  // habilidad
  const poke = await api(`pokemon/${mon.species}`);
  const mAb = mother.m.ability; const cand = poke.abilities.find((a) => a.ability.name === mAb);
  if (cand && Math.random() < (cand.is_hidden ? 0.6 : 0.8)) { mon.ability = mAb; mon.abilityHidden = cand.is_hidden; }
  // movimientos huevo
  const eggMoves = new Set(poke.moves.filter((m) => m.version_group_details.some((d) => d.move_learn_method.name === "egg")).map((m) => m.move.name));
  const inherited = [...new Set(parents.flatMap((p) => p.m.moves || []))].filter((m) => eggMoves.has(m));
  mon.moves = [...new Set([...mon.moves, ...inherited])].slice(-4);
  mon.teraType = pick(mon.types);
  const hatchMin = Math.max(1, Math.min(60, Math.round((base.hatch_counter / 120) * 60)));
  return { id: P.newId(), speciesId: base.id, formId: mon.formId, hatchMin, hatchAt: Date.now() + hatchMin * 60000, mon };
}

async function produceEggs() {
  const d = dc(); const per = cfg().eggMinutes * 60000; const now = Date.now();
  const st = await pairStatus();
  if (!st.ok) { d.last = now; return 0; }
  let n = Math.floor((now - (d.last || now)) / per); if (n <= 0) return 0; n = Math.min(n, 12);
  save().eggs ||= [];
  for (let i = 0; i < n; i++) save().eggs.push(await makeEgg(st.parents));
  d.last = (d.last || now) + n * per; if (now - d.last > 12 * per) d.last = now;
  await ctx.persist(); return n;
}

export async function daycareView() {
  html(`<div class="card"><p class="muted">Cargando guardería…</p></div>`);
  const s = save(), d = dc();
  const gen = await produceEggs();
  const st = await pairStatus();
  const slot = (m, k) => (m ? `<div class="tile"><img src="${P.spriteUrl(m.formId || m.speciesId, m.shiny)}" alt=""><div>${esc(m.nickname || m.name)} ${P.GENDER_ICON[m.gender] || ""}<br><span class="muted">Nv. ${m.level}</span></div><button class="secondary" data-a="dc-take" data-k="${k}">Retirar</button></div>` : `<div class="tile muted">Hueco libre</div>`);
  const pool = [...s.team.map((m) => ({ m, w: "Equipo" })), ...s.boxes.flat().map((m) => ({ m, w: "PC" }))];
  const candidates = pool.filter((x) => x.m.uid !== d.a?.uid && x.m.uid !== d.b?.uid);
  const eggs = s.eggs || [];
  html(`<div class="card"><h1>Guardería</h1>
    <div class="help">Deja <strong>2 Pokémon compatibles</strong> (un macho y una hembra del mismo grupo huevo) o <strong>uno + un Ditto alquilado</strong>. Cada ${cfg().eggMinutes} minutos (sin límite) se genera un huevo, que va a la sección <strong>Huevos del PC</strong>. La Piedra Eterna fija la naturaleza y el Lazo Destino hereda más IVs. Los legendarios no crían. Un Ditto <em>shiny</em> o padres de distinto entrenador aumentan la probabilidad de huevo shiny.</div>
    ${gen ? `<p class="okmsg">¡Se han generado ${gen} huevo(s)!</p>` : ""}
    <div class="grid">${slot(d.a, "a")}${slot(d.b, "b")}${d.ditto ? `<div class="tile"><strong>Ditto${d.ditto.shiny ? " ✨" : ""}</strong><div class="muted">alquilado</div><button class="secondary" data-a="dc-ditto-off">Devolver</button></div>` : ""}</div>
    <p>${st.ok ? `<span class="okmsg">Pareja compatible: la guardería genera huevos.</span>` : `<span class="error">${esc(st.why)}</span>`}</p>
    <p class="muted">Huevos en el PC: ${eggs.length} (<a href="#/pc">ver</a>)</p>
    <h2>Dejar un Pokémon</h2>
    ${!d.a || !d.b ? `<div class="row"><select id="dc-pick">${candidates.map((x) => `<option value="${x.m.uid}">${esc(x.m.nickname || x.m.name)} Nv.${x.m.level} ${P.GENDER_ICON[x.m.gender] || ""} (${x.w})</option>`).join("")}</select><button data-a="dc-dep">Dejar</button></div>` : `<p class="muted">Los dos huecos están ocupados.</p>`}
    <h2>Alquilar Ditto</h2>${d.ditto ? `<p class="muted">Ya tienes un Ditto alquilado.</p>` : `<div class="row"><button data-a="dc-ditto">Ditto normal (${money(cfg().dittoPrice)})</button><button data-a="dc-ditto" data-shiny="1">Ditto shiny ✨ (${money(cfg().shinyDittoPrice)})</button></div>`}
    <p id="msg" class="error"></p></div>`);
}
const A = ctx.actions;
A["dc-dep"] = async () => {
  const uid = document.getElementById("dc-pick")?.value; if (!uid) return; const s = save(), d = dc();
  let m, i = s.team.findIndex((x) => x.uid === uid);
  if (i >= 0) { if (s.team.length <= 1) return toast("Tienes que llevar al menos 1 Pokémon en el equipo."); [m] = s.team.splice(i, 1); }
  else for (const b of s.boxes) { i = b.findIndex((x) => x.uid === uid); if (i >= 0) { [m] = b.splice(i, 1); break; } }
  if (!m) return; if (!d.a) d.a = m; else d.b = m; d.last = Date.now();
  await ctx.persist(); daycareView();
};
A["dc-take"] = async (el) => {
  const d = dc(); const m = d[el.dataset.k]; if (!m) return; await produceEggs(); d[el.dataset.k] = null; d.last = Date.now();
  const s = save(); if (!P.teamError(s.team, m)) s.team.push(m); else { let b = s.boxes.find((x) => x.length < 30); if (!b) { b = []; s.boxes.push(b); } b.push(m); }
  await ctx.persist(); daycareView();
};
A["dc-ditto"] = async (el) => {
  const shiny = !!el.dataset.shiny; const price = shiny ? cfg().shinyDittoPrice : cfg().dittoPrice; const s = save();
  if (s.money < price) return toast("No tienes dinero suficiente.");
  s.money -= price; dc().ditto = { shiny }; dc().last = Date.now(); await ctx.persist(); ctx.renderTop(); daycareView();
};
A["dc-ditto-off"] = async () => { await produceEggs(); dc().ditto = null; dc().last = Date.now(); await ctx.persist(); daycareView(); };

// ---------- Panel de huevos (se muestra dentro del PC) ----------
export async function eggsPanel() {
  const eggs = save().eggs || []; const now = Date.now();
  const rows = eggs.map((e) => {
    const left = e.hatchAt - now;
    return `<div class="tile"><div style="font-size:2.4rem">🥚</div><div class="muted">${left <= 0 ? "¡Listo!" : "Quedan " + (left > 3600000 ? Math.ceil(left / 3600000) + " h" : Math.ceil(left / 60000) + " min")}</div>
      ${left <= 0 ? `<button data-a="egg-open" data-id="${e.id}">Abrir</button>` : `<span class="muted">incubando</span>`}</div>`;
  }).join("");
  const ready = eggs.filter((e) => e.hatchAt <= now).length;
  return `<div class="help">Los huevos eclosionan <strong>en tiempo real</strong> (aunque no tengas la página abierta): más tiempo cuanto más raro es el Pokémon (máx. 1 hora). Al abrirlo, el Pokémon nace a nivel 1.</div>
    ${ready > 1 ? `<button data-a="egg-open-all">Abrir todos los listos (${ready})</button>` : ""}
    <div class="grid">${rows || `<p class="muted">No tienes huevos. Deja una pareja en la <a href="#/daycare">Guardería</a>.</p>`}</div>`;
}
async function open(e) {
  const s = save(); s.eggs = s.eggs.filter((x) => x.id !== e.id);
  e.mon.caughtAt = Date.now(); e.mon.owner = ctx.state.username; return `${e.mon.name}: ${receiveMon(e.mon)}`;
}
A["egg-open"] = async (el) => {
  const e = (save().eggs || []).find((x) => x.id === el.dataset.id); if (!e || e.hatchAt > Date.now()) return;
  const msg = await open(e); await ctx.persist(); await ctx.route(); toast(""); const m = document.getElementById("msg"); if (m) { m.className = "okmsg"; m.textContent = `¡Ha nacido! ${msg}`; }
};
A["egg-open-all"] = async () => {
  const ready = (save().eggs || []).filter((e) => e.hatchAt <= Date.now()); const out = [];
  for (const e of ready) out.push(await open(e));
  await ctx.persist(); await ctx.route(); const m = document.getElementById("msg"); if (m) { m.className = "okmsg"; m.textContent = `Han nacido ${out.length} Pokémon.`; }
};
