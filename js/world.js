// Mundo: regiones, búsqueda de Pokémon, tienda, mochila, combates contra entrenadores y modo historia.
import { ctx, html, toast } from "./ctx.js?v=15";
import { esc, money, pretty } from "./util.js?v=15";
import * as P from "./pokemon.js?v=15";
import { api, speciesNameEs, typeNameEs } from "./data.js?v=15";
import { runBattle } from "./battleui.js?v=15";
import { MECHS } from "./engine.js?v=15";
import { CATS, itemName, itemIcon, priceOf, bagAdd, bagCount, itemInfo } from "./items.js?v=15";
import { gainXp, xpReward, addEvs } from "./progress.js?v=15";

const UB = new Set([793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806]);
export const REGIONS = {
  kanto: { es: "Kanto", r: [1, 151] }, johto: { es: "Johto", r: [152, 251] }, hoenn: { es: "Hoenn", r: [252, 386] },
  sinnoh: { es: "Sinnoh", r: [387, 493] }, teselia: { es: "Teselia", r: [494, 649] }, kalos: { es: "Kalos", r: [650, 721] },
  alola: { es: "Alola", r: [722, 809], suffix: "alola", forms: [19, 20, 26, 27, 28, 37, 38, 50, 51, 52, 53, 74, 75, 76, 88, 89, 103, 105] },
  galar: { es: "Galar", r: [810, 898], suffix: "galar", forms: [52, 77, 78, 79, 80, 83, 110, 122, 144, 145, 146, 199, 222, 263, 264, 554, 555, 562, 618] },
  hisui: { es: "Hisui", r: [899, 905], suffix: "hisui", forms: [58, 59, 100, 101, 128, 157, 211, 215, 503, 549, 570, 571, 628, 705, 706, 713, 724] },
  paldea: { es: "Paldea", r: [906, 1025], suffix: "paldea", forms: [128, 194] },
};
export const ZONES = { grass: ["Hierba alta", "grassland"], forest: ["Bosque", "forest"], cave: ["Cueva", "cave"], mountain: ["Montaña", "mountain"], sea: ["Mar", "sea"], shore: ["Playa / orilla", "waters-edge"], city: ["Ciudad", "urban"], rough: ["Terreno rocoso", "rough-terrain"] };
const TYPE_ZONES = { normal: ["grass", "city"], fire: ["mountain", "rough"], water: ["sea", "shore"], electric: ["city", "grass"], grass: ["grass", "forest"], ice: ["mountain", "cave"], fighting: ["rough", "mountain"], poison: ["cave", "city"], ground: ["rough", "cave"], flying: ["mountain", "grass"], psychic: ["city", "grass"], bug: ["forest", "grass"], rock: ["cave", "rough"], ghost: ["cave", "city"], dragon: ["mountain", "cave"], dark: ["city", "forest"], steel: ["city", "cave"], fairy: ["grass", "forest"] };
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = (n, a = 1, b = 100) => Math.max(a, Math.min(b, n));

export const teamAvgLevel = () => { const t = ctx.state.save.team; return Math.round(t.reduce((a, m) => a + m.level, 0) / t.length); };
export const highestLevel = () => Math.max(...[...ctx.state.save.team, ...ctx.state.save.boxes.flat()].map((m) => m.level), 1);
const cfg = () => ctx.state.config;

// Enlace interno que funciona aunque ya estés en esa ruta
ctx.actions.go = (el) => { const to = el.dataset.to; if (location.hash === to) ctx.route(); else location.hash = to; };

// ---------- Mecánica de combate ----------
const MECH_KEY = "pokeitb.mech";
export function loadMech() {
  if (!ctx.state.mech) { try { const v = localStorage.getItem(MECH_KEY); if (v && MECHS[v]) ctx.state.mech = v; } catch { /* sin almacenamiento */ } }
  return ctx.state.mech || "none";
}
export function mechUi(id = "mech") {
  const cur = loadMech();
  return `<div class="help"><strong>Mecánica de combate:</strong> elige una para este combate. <em>Megaevolución</em> y <em>Cristales Z</em> necesitan llevar equipada la megapiedra / el cristal; <em>Dynamax</em> usa las reglas de Gen 8; la <em>Teracristalización</em> usa el teratipo de cada Pokémon.</div>
    <select id="${id}" data-a="mech">${Object.entries(MECHS).map(([k, v]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${v.es}</option>`).join("")}</select>`;
}
ctx.actions.mech = (el) => { ctx.state.mech = el.value; try { localStorage.setItem(MECH_KEY, el.value); } catch { /* sin almacenamiento */ } };

// ---------- Búsqueda de Pokémon salvajes ----------
const minLvCache = {};
/** Nivel mínimo realista para encontrar una especie: el mayor requisito de su línea evolutiva. */
export async function minLevelOf(sp) {
  if (minLvCache[sp.name] != null) return minLvCache[sp.name];
  let res = 1;
  try {
    const chain = await api(sp.evolution_chain.url);
    const walk = (node, acc) => {
      if (node.species.name === sp.name) return acc;
      for (const next of node.evolves_to) {
        const d = next.evolution_details || [];
        const lv = d.length ? Math.min(...d.map((x) => (x.trigger?.name === "level-up" ? (x.min_level ?? 20) : 30))) : 20;
        const r = walk(next, Math.max(acc, lv));
        if (r != null) return r;
      }
      return null;
    };
    res = walk(chain.chain, 1) ?? 1;
  } catch { res = 1; }
  return (minLvCache[sp.name] = res);
}
async function pickWild(regionKey, zoneKey, level) {
  const R = REGIONS[regionKey]; const zoneHab = ZONES[zoneKey][1];
  for (let tries = 0; tries < 250; tries++) {
    let id, form = null;
    if (R.forms && Math.random() < 0.3) { id = choice(R.forms); form = R.suffix; } else id = rnd(R.r[0], R.r[1]);
    if (UB.has(id)) continue;
    const sp = await api(`pokemon-species/${id}`);
    if (sp.is_legendary || sp.is_mythical || sp.is_baby) continue;
    if (level < await minLevelOf(sp)) continue;
    let pokeKey = null, label = "";
    if (form) { const v = sp.varieties.find((x) => x.pokemon.name.includes(form)); if (!v) continue; pokeKey = v.pokemon.name; label = ` (${REGIONS[regionKey].es})`; }
    let fits;
    const poke = await api(`pokemon/${pokeKey || id}`);
    if (sp.habitat && !form) fits = sp.habitat.name === zoneHab;
    else fits = poke.types.some((t) => (TYPE_ZONES[t.type.name] || []).includes(zoneKey));
    if (!fits) continue;
    if (Math.random() > 0.15 + (sp.capture_rate / 255) * 0.85) continue;
    return P.createMon({ speciesId: id, level, shinyOdds: cfg().shinyOdds, pokeKey, formLabel: label });
  }
  throw new Error("No he encontrado ningún Pokémon en esa zona. Prueba otra.");
}

export async function searchView() {
  const s = ctx.state; s.sr ||= "kanto"; s.sz ||= "grass";
  const nm = {}; for (const k of Object.keys(s.save.items || {})) nm[k] = await itemName(k);
  html(`<div class="card"><h1>Buscar Pokémon</h1>
    <div class="help">Elige una <strong>región</strong> y una <strong>zona</strong> y busca. Aparecerán Pokémon salvajes de un nivel parecido al de tu equipo (±5). Puedes combatirlos y <strong>capturarlos con Poké Balls</strong> (cómpralas en la Tienda).</div>
    <div class="row"><label>Región <select data-a="sr">${Object.entries(REGIONS).map(([k, v]) => `<option value="${k}" ${k === s.sr ? "selected" : ""}>${v.es}</option>`).join("")}</select></label>
    <label>Zona <select data-a="sz">${Object.entries(ZONES).map(([k, v]) => `<option value="${k}" ${k === s.sz ? "selected" : ""}>${v[0]}</option>`).join("")}</select></label></div>
    ${mechUi()}
    <p class="muted">Tienes ${Object.entries(s.save.items || {}).filter(([k]) => itemInfo(k)?.ball).map(([k, n]) => `${n}× ${nm[k]}`).join(", ") || "0 Poké Balls"}.</p>
    <p><button data-a="search-go">Buscar</button></p><p id="msg" class="error"></p></div>${s.wild ? "" : ""}`);
}
ctx.actions.sr = (el) => { ctx.state.sr = el.value; };
ctx.actions.sz = (el) => { ctx.state.sz = el.value; };
ctx.actions["search-go"] = async (el) => {
  el.disabled = true; el.textContent = "Buscando…";
  try {
    const avg = teamAvgLevel(); const lvl = clamp(avg + rnd(-5, 5));
    const mon = await pickWild(ctx.state.sr, ctx.state.sz, lvl);
    ctx.state.wild = mon;
    html(`<div class="card" style="text-align:center"><h1>¡Un ${esc(mon.name)} salvaje!</h1><img src="${P.artUrl(mon.formId, mon.shiny)}" style="max-width:220px" alt="">
      <p>Nv. ${mon.level} ${P.GENDER_ICON[mon.gender] || ""} ${mon.shiny ? `<span class="badge shiny">¡Shiny!</span>` : ""}</p>
      <p class="muted">Tipo: ${mon.types.map(pretty).join(" / ")}</p>
      <div class="row" style="justify-content:center"><button data-a="wild-fight">Combatir</button><button class="secondary" data-a="search-go">Buscar otro</button><button class="secondary" data-a="go" data-to="#/search">Volver</button></div></div>`);
  } catch (e) { html(`<div class="card"><p class="error">${esc(e.message)}</p><button class="secondary" data-a="go" data-to="#/search">Volver</button></div>`); }
};
ctx.actions["wild-fight"] = async () => {
  const mon = ctx.state.wild; if (!mon) return;
  const res = await runBattle({ title: `Salvaje: ${mon.name} Nv. ${mon.level}`, mine: ctx.state.save.team, foes: [mon], mech: loadMech(), wild: true, foeLabel: "Salvaje" });
  await afterBattle(res, { foes: [mon], trainer: false, back: "#/search", captureMon: res.caught });
};

// ---------- Resultado del combate: XP, EVs, dinero, captura ----------
export async function applyXp(res, foes, trainer) {
  const save = ctx.state.save; const lines = [];
  const part = save.team.slice();
  if (!res.won && !res.caught) return lines;
  const defeated = res.caught ? [] : res.fainted;
  const total = defeated.reduce((a, f) => a + xpReward(f, trainer), 0) || (res.caught ? xpReward(foes[0], false) : 0);
  const each = Math.max(1, Math.floor(total / Math.max(1, part.length)));
  for (const m of part) {
    const r = await gainXp(m, each);
    if (res.played.has(m.uid)) defeated.forEach((f) => addEvs(m, f.yieldEv));
    let t = `${m.nickname || m.name}: +${each} PX`;
    if (r.levels.length) t += ` → ¡sube al nivel ${m.level}!`;
    if (r.learned.length) t += ` Aprende ${r.learned.join(", ")}.`;
    if (r.pending.length) t += ` Quiere aprender ${r.pending.join(", ")} (ve a su ficha).`;
    lines.push(t);
  }
  return lines;
}
export function receiveMon(mon) {
  const save = ctx.state.save;
  mon.owner = ctx.state.username; mon.caughtAt = Date.now();
  if (!P.teamError(save.team, mon)) { save.team.push(mon); return "Se une a tu equipo."; }
  let box = save.boxes.find((b) => b.length < 30); if (!box) { box = []; save.boxes.push(box); }
  box.push(mon); return "Se ha enviado al PC.";
}
export async function afterBattle(res, { foes, trainer, back, reward = 0, captureMon = null, extra = [] }) {
  const save = ctx.state.save; let lines = [];
  if (res.caught && captureMon) lines.push(`¡${captureMon.name} capturado! ${receiveMon(captureMon)}`);
  lines = lines.concat(await applyXp(res, foes, trainer));
  if (res.won && reward) { save.money += reward; lines.push(`Ganas ${money(reward)}.`); }
  lines = lines.concat(extra);
  if (res.lost && !lines.length) lines.push("Tus Pokémon se recuperan en el Centro Pokémon (la salud se restaura al terminar cada combate).");
  await ctx.persist(); ctx.renderTop();
  html(`<div class="card"><h1>${res.won ? "¡Victoria!" : res.caught ? "¡Captura!" : res.fled ? "Has huido" : "Derrota"}</h1>
    <ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
    <div class="row"><button data-a="go" data-to="${back}">Continuar</button><button class="secondary" data-a="go" data-to="#/">Inicio</button></div></div>`);
}

// ---------- Entrenadores IA ----------
const TRAINERS = ["Joven Álex", "Excursionista Nuria", "Nadador Pau", "Karateka Marc", "Científica Laia", "Pescador Biel", "Domadora Júlia", "Ranger Oriol", "Cazabichos Aina", "Mochilera Clara", "Cinturón Negro Hugo", "Doble pareja", "Veterano Joan"];
export async function genTeam({ region = null, n = 3, level = 20, type = null, spread = 2, ivMin = 0 }) {
  const range = region ? REGIONS[region].r : [1, 1025];
  let ids;
  if (type) {
    const t = await api(`type/${type}`);
    ids = t.pokemon.map((p) => +p.pokemon.url.split("/").filter(Boolean).pop()).filter((id) => id >= range[0] && id <= range[1] && !UB.has(id));
    if (ids.length < 3) ids = t.pokemon.map((p) => +p.pokemon.url.split("/").filter(Boolean).pop()).filter((id) => id <= 1025 && !UB.has(id));
  } else ids = Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i).filter((id) => !UB.has(id));
  const team = []; const used = new Set(); let guard = 0;
  while (team.length < n && guard++ < 250) {
    const id = choice(ids); if (used.has(id)) continue; used.add(id);
    const sp = await api(`pokemon-species/${id}`);
    if (sp.is_legendary || sp.is_mythical || sp.is_baby) continue;
    const lv = clamp(level + rnd(-spread, spread));
    if (lv < await minLevelOf(sp)) continue;
    const m = await P.createMon({ speciesId: id, level: lv, shinyOdds: 1e9, ivMin });
    team.push(m);
  }
  return team;
}

export async function combatsView() {
  const s = ctx.state; s.tr ||= "kanto";
  html(`<div class="card"><h1>Combates</h1>
    <div class="help">Combate contra <strong>entrenadores</strong> (IA) para ganar dinero y experiencia, o reta a otros jugadores en <strong>PvP</strong>. Si pierdes contra un entrenador normal no pierdes nada.</div>
    <h2>Entrenadores</h2>
    <div class="row"><label>Región del entrenador <select data-a="tr">${Object.entries(REGIONS).map(([k, v]) => `<option value="${k}" ${k === s.tr ? "selected" : ""}>${v.es}</option>`).join("")}</select></label></div>
    ${mechUi()}
    <p>Premio por ganar: <strong>${money(cfg().trainerReward)}</strong></p>
    <p><button data-a="trainer-fight">Buscar entrenador</button></p><p id="msg" class="error"></p></div>
    <div class="card"><h2>Contra jugadores</h2><p class="muted">Combates PvP con apuestas y ranking ELO.</p>
    <button data-a="go" data-to="#/pvp">Ir al PvP</button> <button class="secondary" data-a="go" data-to="#/ranking">Ranking</button></div>`);
}
ctx.actions.tr = (el) => { ctx.state.tr = el.value; };
ctx.actions["trainer-fight"] = async (el) => {
  el.disabled = true; el.textContent = "Buscando rival…";
  try {
    const avg = teamAvgLevel(); const foes = await genTeam({ region: ctx.state.tr, n: clamp(ctx.state.save.team.length, 1, 6), level: avg, spread: 3 });
    const name = choice(TRAINERS);
    const res = await runBattle({ title: `Entrenador: ${name}`, mine: ctx.state.save.team, foes, mech: loadMech(), foeLabel: name });
    await afterBattle(res, { foes, trainer: true, back: "#/battle", reward: cfg().trainerReward });
  } catch (e) { html(`<div class="card"><p class="error">${esc(e.message)}</p><button class="secondary" data-a="go" data-to="#/battle">Volver</button></div>`); }
};

// ---------- Tienda y mochila ----------
export async function shopView() {
  const s = ctx.state; s.shopCat ||= "aventura";
  const cat = CATS.find((c) => c.id === s.shopCat);
  html(`<div class="card"><h1>Tienda</h1><p class="muted">Tienes <strong>${money(s.save.money)}</strong>.</p>
    <div class="tabs">${CATS.map((c) => `<button class="${c.id === s.shopCat ? "on" : ""}" data-a="shopcat" data-id="${c.id}">${c.es}</button>`).join("")}</div>
    <div class="help">${esc(cat.help)}</div><p class="muted">Cargando…</p></div>`);
  const names = await Promise.all(cat.items.map((i) => itemName(i.id)));
  const rows = cat.items.map((it, i) => `<tr><td><img src="${itemIcon(it.id)}" width="32" height="32" alt="" loading="lazy" onerror="this.style.visibility='hidden'"></td><td>${esc(names[i])}</td>
    <td>${money(priceOf(it.id, cfg()))}</td><td>×${bagCount(s.save, it.id)}</td><td><button data-a="buy" data-id="${esc(it.id)}">Comprar</button> <button class="secondary" data-a="buy" data-id="${esc(it.id)}" data-n="5">×5</button></td></tr>`).join("");
  html(`<div class="card"><h1>Tienda</h1><p class="muted">Tienes <strong>${money(s.save.money)}</strong> · <a href="#/bag">Mochila</a></p>
    <div class="tabs">${CATS.map((c) => `<button class="${c.id === s.shopCat ? "on" : ""}" data-a="shopcat" data-id="${c.id}">${c.es}</button>`).join("")}</div>
    <div class="help">${esc(cat.help)}</div><div style="overflow-x:auto"><table>${rows}</table></div><p id="msg" class="error"></p></div>`);
}
ctx.actions.shopcat = (el) => { ctx.state.shopCat = el.dataset.id; shopView(); };
ctx.actions.buy = async (el) => {
  const n = +(el.dataset.n || 1), id = el.dataset.id, cost = priceOf(id, cfg()) * n, s = ctx.state;
  if (s.save.money < cost) return toast(`Te faltan ${money(cost - s.save.money)}.`);
  s.save.money -= cost; bagAdd(s.save, id, n); await ctx.persist(); ctx.renderTop();
  const y = scrollY; await shopView(); scrollTo(0, y); toast("");
};

export async function bagView() {
  const s = ctx.state; const ids = Object.keys(s.save.items || {});
  const names = await Promise.all(ids.map(itemName));
  html(`<div class="card"><h1>Mochila</h1><div class="help">Los objetos de mejora se usan desde la <strong>ficha de cada Pokémon</strong>; los objetos para llevar también se equipan allí.</div>
    <table>${ids.map((id, i) => `<tr><td><img src="${itemIcon(id)}" width="32" height="32" alt="" onerror="this.style.visibility='hidden'"></td><td>${esc(names[i])}</td><td>×${s.save.items[id]}</td></tr>`).join("") || `<tr><td class="muted">Mochila vacía. Visita la <a href="#/shop">Tienda</a>.</td></tr>`}</table></div>`);
}

// ---------- Modo historia ----------
const GYMS = {
  kanto: { leaders: [["Brock", "rock", "Medalla Roca"], ["Misty", "water", "Medalla Cascada"], ["Teniente Surge", "electric", "Medalla Trueno"], ["Erika", "grass", "Medalla Arcoíris"], ["Koga", "poison", "Medalla Alma"], ["Sabrina", "psychic", "Medalla Pantano"], ["Blaine", "fire", "Medalla Volcán"], ["Giovanni", "ground", "Medalla Tierra"]], elite: "Alto Mando de Kanto", choose: [144, 145, 146], others: [150, 151] },
  johto: { leaders: [["Pegaso", "flying", "Medalla Céfiro"], ["Antón", "bug", "Medalla Colmena"], ["Blanca", "normal", "Medalla Llanura"], ["Morti", "ghost", "Medalla Niebla"], ["Yasmina", "steel", "Medalla Mineral"], ["Aníbal", "ice", "Medalla Glaciar"], ["Fredo", "fighting", "Medalla Tormenta"], ["Débora", "dragon", "Medalla Dragón"]].map((x, i) => x), elite: "Alto Mando de Johto", choose: [249, 250, 245], others: [243, 244, 251] },
  hoenn: { leaders: [["Petra", "rock", "Medalla Piedra"], ["Marcial", "fighting", "Medalla Puño"], ["Erico", "electric", "Medalla Dinamo"], ["Candela", "fire", "Medalla Calor"], ["Norman", "normal", "Medalla Equilibrio"], ["Alana", "flying", "Medalla Pluma"], ["Vito y Leti", "psychic", "Medalla Mente"], ["Plubio", "water", "Medalla Lluvia"]], elite: "Alto Mando de Hoenn", choose: [383, 382, 384], others: [377, 378, 379, 380, 381, 385, 386] },
  sinnoh: { leaders: [["Roco", "rock", "Medalla Lítica"], ["Gardenia", "grass", "Medalla Bosque"], ["Brega", "fighting", "Medalla Adoquín"], ["Mananti", "water", "Medalla Ciénaga"], ["Fantina", "ghost", "Medalla Reliquia"], ["Acerón", "steel", "Medalla Mina"], ["Candice", "ice", "Medalla Iceberg"], ["Lectro", "electric", "Medalla Faro"]], elite: "Alto Mando de Sinnoh", choose: [483, 484, 487], others: [480, 481, 482, 485, 486, 488, 491, 492, 493] },
  teselia: { leaders: [["Millo, Camus y Maíz", "grass", "Medalla Trío"], ["Aloe", "normal", "Medalla Básica"], ["Camus", "bug", "Medalla Insecto"], ["Camila", "electric", "Medalla Voltio"], ["Yakón", "ground", "Medalla Temblor"], ["Gerania", "flying", "Medalla Jet"], ["Junco", "ice", "Medalla Glacial"], ["Lirio", "dragon", "Medalla Leyenda"]], elite: "Alto Mando de Teselia", choose: [643, 644, 646], others: [638, 639, 640, 641, 642, 645, 647, 648, 649] },
  kalos: { leaders: [["Violeta", "bug", "Medalla Bicho"], ["Lino", "rock", "Medalla Acantilado"], ["Corelia", "fighting", "Medalla Pelea"], ["Amaro", "grass", "Medalla Plantas"], ["Lem", "electric", "Medalla Voltaje"], ["Valeria", "fairy", "Medalla Hada"], ["Astrid", "psychic", "Medalla Psíquica"], ["Frigg", "ice", "Medalla Iceberg"]], elite: "Alto Mando de Kalos", choose: [716, 717, 718], others: [719, 720, 721] },
  alola: { leaders: [["Ilima", "normal", "Prueba de Ilima"], ["Lana", "water", "Prueba de Lana"], ["Kiawe", "fire", "Prueba de Kiawe"], ["Mallow", "grass", "Prueba de Mallow"], ["Sophocles", "electric", "Prueba de Sophocles"], ["Acerola", "ghost", "Prueba de Acerola"], ["Mina", "fairy", "Prueba de Mina"], ["Hapu", "ground", "Prueba de Hapu"]], elite: "Liga Pokémon de Alola", choose: [791, 792, 800], others: [785, 786, 787, 788, 801, 802, 807] },
  galar: { leaders: [["Millo", "grass", "Medalla Planta"], ["Nessa", "water", "Medalla Agua"], ["Kabu", "fire", "Medalla Fuego"], ["Alister", "ghost", "Medalla Fantasma"], ["Operina", "fairy", "Medalla Hada"], ["Gordie", "rock", "Medalla Roca"], ["Piers", "dark", "Medalla Siniestra"], ["Roi", "dragon", "Medalla Dragón"]], elite: "Torneo de Campeones de Galar", choose: [888, 889, 890], others: [894, 895, 896, 897, 898] },
  paldea: { leaders: [["Kata", "bug", "Medalla Bicho"], ["Brais", "grass", "Medalla Planta"], ["Iono", "electric", "Medalla Eléctrica"], ["Kofu", "water", "Medalla Agua"], ["Laura", "normal", "Medalla Normal"], ["Ryme", "ghost", "Medalla Fantasma"], ["Tulia", "psychic", "Medalla Psíquica"], ["Grusha", "ice", "Medalla Hielo"]], elite: "Alto Mando de Paldea", choose: [1007, 1008, 1024], others: [1001, 1002, 1003, 1004, 1014, 1015, 1016, 1017] },
};
const GYM_LEVEL = [10, 16, 22, 28, 34, 40, 46, 52], GYM_SIZE = [2, 2, 3, 3, 4, 4, 5, 5];
export const medalLabel = (key) => { const [r, i] = key.split(":"); return GYMS[r]?.leaders[+i]?.[2] || key; };
const story = (r) => { const s = ctx.state.save; s.story ||= {}; return (s.story[r] ||= { gyms: 0, elite: false, legend: null, quests: {} }); };

export async function storyView(region) {
  if (!region || !REGIONS[region] || !GYMS[region]) {
    html(`<div class="card"><h1>Modo historia</h1><div class="help">Recorre cada región: derrota a sus <strong>8 líderes</strong> (si pierdes pagas una multa), vence a la liga final y <strong>elige 1 legendario</strong> como recompensa. Los demás legendarios se consiguen superando misiones de combate y luego capturándolos. Puedes jugar las regiones en el orden que quieras.</div>
      <div class="grid">${Object.keys(GYMS).map((r) => { const st = story(r); return `<div class="tile" data-a="go" data-to="#/story/${r}"><strong>${REGIONS[r].es}</strong><div class="muted">${st.gyms}/8 medallas${st.elite ? " · Liga ✔" : ""}</div></div>`; }).join("")}</div></div>`);
    return;
  }
  const G = GYMS[region], st = story(region), s = ctx.state;
  const leaders = await Promise.all(G.leaders.map(async (l) => [l, await typeNameEs(l[1]).catch(() => l[1])]));
  const gymRows = leaders.map(([l, tes], i) => `<tr><td>${i + 1}. ${esc(l[0])}</td><td>${esc(tes)}</td><td>Nv. ${GYM_LEVEL[i]}</td><td>${i < st.gyms ? "✔ " + esc(l[2]) : i === st.gyms ? `<button data-a="gym" data-r="${region}" data-i="${i}">Retar</button>` : `<span class="muted">Bloqueado</span>`}</td></tr>`).join("");
  let eliteHtml = `<p class="muted">Consigue las 8 medallas para desbloquearlo.</p>`;
  if (st.gyms >= 8 && !st.elite) eliteHtml = `<button data-a="elite" data-r="${region}">Desafiar: ${esc(G.elite)} (Nv. 60)</button>`;
  else if (st.elite) eliteHtml = `<p>✔ Liga superada.</p>`;
  let legendHtml = "";
  if (st.elite && !st.legend) {
    const names = await Promise.all(G.choose.map(async (id) => speciesNameEs(await api(`pokemon-species/${id}`))));
    legendHtml = `<h2>Elige tu legendario</h2><div class="help">Como premio por superar la liga puedes llevarte <strong>uno</strong>. Será de nivel ${clamp(highestLevel() + 10)} (tu Pokémon más alto +10).</div><div class="grid">${G.choose.map((id, i) => `<div class="tile pick" data-a="legend-pick" data-r="${region}" data-id="${id}"><img src="${P.artUrl(id)}" alt=""><div><strong>${esc(names[i])}</strong></div></div>`).join("")}</div>`;
  } else if (st.legend) legendHtml = `<p>✔ Legendario elegido: ${esc(speciesNameEs(await api(`pokemon-species/${st.legend}`)))}.</p>`;
  let quests = "";
  if (st.gyms >= 4) {
    const rows = await Promise.all(G.others.map(async (id) => {
      const sp = await api(`pokemon-species/${id}`); const q = st.quests[id] || { step: 0, caught: false }; const nm = speciesNameEs(sp);
      const act = q.caught ? "✔ Capturado" : q.step >= 3 ? `<button data-a="quest-wild" data-r="${region}" data-id="${id}">Encontrarlo</button>` : `<button data-a="quest-step" data-r="${region}" data-id="${id}">Misión (${q.step}/3)</button>`;
      return `<tr><td><img src="${P.spriteUrl(id)}" width="40" alt=""></td><td>${esc(nm)}</td><td>${act}</td></tr>`;
    }));
    quests = `<div class="card"><h2>Leyendas de ${REGIONS[region].es}</h2><div class="help">Supera 3 combates de misión para que el legendario aparezca y puedas intentar capturarlo (a nivel ${clamp(highestLevel() + 10)}; son difíciles de capturar: usa buenas Poké Balls).</div><table>${rows.join("")}</table></div>`;
  } else quests = `<div class="card"><h2>Leyendas</h2><p class="muted">Consigue 4 medallas en esta región para desbloquear las misiones de legendarios.</p></div>`;
  html(`<div class="card"><h1>${REGIONS[region].es}</h1><button class="secondary" data-a="go" data-to="#/story">← Regiones</button>
    <div class="row"><button class="secondary" data-a="go" data-to="#/search">Explorar (buscar Pokémon)</button><button class="secondary" data-a="go" data-to="#/battle">Entrenadores</button></div>
    ${mechUi()}<h2>Gimnasios</h2><p class="muted">Si pierdes contra un líder, pagas ${money(cfg().gymLoss)}. Ganar da ${money(cfg().gymReward)}.</p><table>${gymRows}</table>
    <h2>Liga</h2>${eliteHtml}${legendHtml}<p id="msg" class="error"></p></div>${quests}`);
}

async function leaderBattle({ region, title, type, level, n, back, win, reward, loss = 0, ivMin = 20 }) {
  const s = ctx.state.save; const fee = Math.min(loss, s.money);
  s.money -= fee; await ctx.persist(); ctx.renderTop(); // la multa se paga al empezar; si ganas se devuelve
  html(`<div class="card"><p class="muted">Preparando el combate…</p></div>`);
  let res, foes;
  try {
    foes = await genTeam({ region, n, level, type, spread: 1, ivMin });
    res = await runBattle({ title, mine: s.team, foes, mech: loadMech(), foeLabel: title });
  } catch (e) { s.money += fee; await ctx.persist(); return html(`<div class="card"><p class="error">${esc(e.message)}</p><button class="secondary" data-a="go" data-to="${back}">Volver</button></div>`); }
  const extra = [];
  if (res.won) { s.money += fee; await win(extra); } else if (fee) extra.push(`Pierdes ${money(fee)}.`);
  await afterBattle(res, { foes, trainer: true, back, reward: res.won ? reward : 0, extra });
}
ctx.actions.gym = async (el) => {
  const r = el.dataset.r, i = +el.dataset.i, st = story(r); if (st.gyms !== i) return;
  const [name, type, medal] = GYMS[r].leaders[i];
  await leaderBattle({ region: r, title: `Líder ${name}`, type, level: GYM_LEVEL[i], n: GYM_SIZE[i], back: `#/story/${r}`, reward: cfg().gymReward, loss: cfg().gymLoss, win: async (extra) => { st.gyms = i + 1; (ctx.state.save.medals ||= []).push(`${r}:${i}`); extra.push(`¡Consigues: ${medal}!`); } });
};
ctx.actions.elite = async (el) => {
  const r = el.dataset.r, st = story(r);
  await leaderBattle({ region: r, title: GYMS[r].elite, type: null, level: 60, n: 6, back: `#/story/${r}`, reward: cfg().gymReward * 4, loss: cfg().gymLoss * 2, ivMin: 25, win: async (extra) => { st.elite = true; extra.push("¡Has superado la liga! Ya puedes elegir tu legendario."); } });
};
ctx.actions["legend-pick"] = async (el) => {
  const r = el.dataset.r, st = story(r); if (!st.elite || st.legend) return;
  const id = +el.dataset.id; const mon = await P.createMon({ speciesId: id, level: clamp(highestLevel() + 10), shinyOdds: cfg().shinyOdds });
  st.legend = id; const m = receiveMon(mon); await ctx.persist(); ctx.renderTop();
  html(`<div class="card"><h1>¡${esc(mon.name)} es tuyo!</h1><img src="${P.artUrl(mon.formId, mon.shiny)}" style="max-width:220px" alt=""><p>Nv. ${mon.level}. ${esc(m)}</p><button data-a="go" data-to="#/story/${r}">Continuar</button></div>`);
};
ctx.actions["quest-step"] = async (el) => {
  const r = el.dataset.r, id = +el.dataset.id, st = story(r); const q = (st.quests[id] ||= { step: 0, caught: false });
  await leaderBattle({ region: r, title: `Misión ${q.step + 1}/3`, type: null, level: clamp(highestLevel()), n: clamp(ctx.state.save.team.length, 2, 6), back: `#/story/${r}`, reward: cfg().trainerReward * 2, loss: 0, ivMin: 15, win: async (extra) => { q.step++; extra.push(q.step >= 3 ? "¡Misión completada! El legendario te espera." : `Misión ${q.step}/3 superada.`); } });
};
ctx.actions["quest-wild"] = async (el) => {
  const r = el.dataset.r, id = +el.dataset.id, st = story(r); const q = (st.quests[id] ||= { step: 0, caught: false });
  if (q.step < 3 || q.caught) return;
  html(`<div class="card"><p class="muted">Se acerca algo enorme…</p></div>`);
  const mon = await P.createMon({ speciesId: id, level: clamp(highestLevel() + 10), shinyOdds: cfg().shinyOdds });
  const res = await runBattle({ title: `¡${mon.name}! Nv. ${mon.level}`, mine: ctx.state.save.team, foes: [mon], mech: loadMech(), wild: true, foeLabel: "Legendario" });
  const extra = [];
  if (res.caught) { q.caught = true; }
  else if (res.won) extra.push(`${mon.name} ha huido herido. ¡Vuelve a intentarlo!`);
  await afterBattle(res, { foes: [mon], trainer: false, back: `#/story/${r}`, captureMon: res.caught ? mon : null, extra });
};
