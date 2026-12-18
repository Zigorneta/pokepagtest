// Ficha ampliada del Pokémon: objetos, movimientos, evolución, IVs/EVs; y la calculadora de tipos.
import { ctx, html, toast } from "./ctx.js?v=16";
import { esc, money, pretty, typeEs } from "./util.js?v=16";
import * as P from "./pokemon.js?v=16";
import { api, moveNameEs, moveDescEs, typeNameEs } from "./data.js?v=16";
import { itemName, itemInfo, bagAdd, bagCount, useItem, CATS } from "./items.js?v=16";
import { relearnable, evolutionOptions, evolve, xpInfo } from "./progress.js?v=16";

const cfg = () => ctx.state.config;
const find = (uid) => { const s = ctx.state.save; const m = s.team.find((x) => x.uid === uid) || s.boxes.flat().find((x) => x.uid === uid); return m; };
const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];

// Multiplicador de daño de cada tipo atacante contra unos tipos defensores
export async function matchup(defTypes) {
  const rel = await Promise.all(TYPES.map(async (t) => [t, (await api(`type/${t}`)).damage_relations]));
  const out = {};
  for (const [atk, r] of rel) {
    let m = 1;
    for (const d of defTypes) {
      if (r.double_damage_to.some((x) => x.name === d)) m *= 2;
      if (r.half_damage_to.some((x) => x.name === d)) m *= 0.5;
      if (r.no_damage_to.some((x) => x.name === d)) m *= 0;
    }
    out[atk] = m;
  }
  return out;
}


const CLASS_ES = { physical: "Físico", special: "Especial", status: "Estado" };
/** Globo "?" con la información de un movimiento (sin rival: no hay efectividad). */
async function moveTip(slug, name) {
  let m, desc = "";
  try { m = await api(`move/${slug}`); desc = await moveDescEs(slug); } catch { return ""; }
  return `<span class="mvinfo l" tabindex="0" aria-label="Información del movimiento">?<span class="tip"><b>${esc(name)}</b> · ${esc(typeEs(m.type.name))} · ${CLASS_ES[m.damage_class.name] || ""}<br>${esc(desc)}<br>Potencia: ${m.power ?? "—"} · Precisión: ${m.accuracy == null ? "no falla" : m.accuracy + "%"} · PP ${m.pp ?? "—"}</span></span>`;
}
export async function monExtras(mon) {
  const s = ctx.state.save, items = s.items || {};
  const xp = await xpInfo(mon);
  const itemIds = Object.keys(items);
  const names = Object.fromEntries(await Promise.all(itemIds.map(async (i) => [i, await itemName(i)])));
  const held = itemIds.filter((i) => itemInfo(i)?.held);
  const usable = itemIds.filter((i) => { const it = itemInfo(i); return it && !it.held && !it.ball; });
  const heldName = mon.item ? await itemName(mon.item) : "ninguno";
  const mv = await Promise.all(mon.moves.map(moveNameEs));
  const mvTips = await Promise.all(mon.moves.map((slug, i) => moveTip(slug, mv[i])));
  // aprendizaje pendiente
  let pending = "";
  if (mon.learn?.length) {
    const nm = await moveNameEs(mon.learn[0]);
    pending = `<div class="help"><strong>${esc(mon.nickname || mon.name)} quiere aprender ${esc(nm)}.</strong> ${await moveTip(mon.learn[0], nm)} ¿Qué movimiento olvida?
      <div class="row">${mon.moves.map((m, i) => `<button class="secondary" data-a="mon-forget" data-uid="${mon.uid}" data-i="${i}">${esc(mv[i])}</button>${mvTips[i]}`).join("")}<button class="secondary" data-a="mon-skip" data-uid="${mon.uid}">No aprenderlo</button></div></div>`;
  }
  const rel = (await relearnable(mon)).slice(0, 80);
  const relNames = await Promise.all(rel.map(moveNameEs));
  const evo = await evolutionOptions(mon, { bag: items, tradeEvent: bagCount(s, "linking-cord") > 0 });
  const evoHtml = (await Promise.all(evo.map(async (e) => {
    const to = await api(`pokemon-species/${(await api("pokemon/" + e.toSlug)).species.name}`);
    const nm = (to.names.find((n) => n.language.name === "es") || {}).name || e.toSlug;
    const itemTxt = e.item ? ` (${await itemName(e.item)})` : "";
    return `<li><strong>${esc(nm)}</strong>${esc(itemTxt)} — ${e.trigger === "level" ? "por nivel" : e.trigger === "item" ? "con objeto" : "por intercambio"}${e.special ? " (condición especial sustituida por nivel 36)" : ""}
      ${e.ready ? `<button data-a="mon-evolve" data-uid="${mon.uid}" data-to="${esc(e.toSlug)}" data-item="${esc(e.item || "")}">Evolucionar</button>` : `<span class="muted">${esc(e.why.join(", ") || "aún no")}</span>`}</li>`;
  }))).join("");
  const ivRows = P.STATS.map((st) => `<label class="chk"><input type="checkbox" data-lock="${st}"> ${P.STAT_ES[st]} (${mon.ivs[st]})</label>`).join("");
  const barPct = xp.next ? Math.round(((xp.cur - xp.floor) / (xp.next - xp.floor)) * 100) : 100;
  return `${pending}
  <div class="card"><h2>Experiencia</h2><div class="bar"><span style="width:${barPct}%"></span></div>
    <p class="muted">${xp.next ? `${xp.cur - xp.floor}/${xp.next - xp.floor} PX para el nivel ${mon.level + 1}` : "Nivel máximo"}</p></div>
  <div class="card"><h2>Movimientos</h2><ul>${mv.map((x, i) => `<li>${esc(x)} ${mvTips[i]}</li>`).join("")}</ul>
    ${rel.length ? `<h3>Recordar movimiento (${money(cfg().relearnCost)})</h3><div class="row"><select id="relearn" data-a="relearn-pick">${rel.map((m, i) => `<option value="${m}">${esc(relNames[i])}</option>`).join("")}</select>
    ${mon.moves.length >= 4 ? `<select id="relearn-forget">${mv.map((x, i) => `<option value="${i}">olvidar: ${esc(x)}</option>`).join("")}</select>` : ""}
    <button data-a="mon-relearn" data-uid="${mon.uid}">Recordar</button> <span id="relinfo"></span></div>` : ""}</div>
  <div class="card"><h2>Objetos</h2>
    <p>Objeto equipado: <strong>${esc(heldName)}</strong> ${mon.item ? `<button class="secondary" data-a="mon-unequip" data-uid="${mon.uid}">Quitar</button>` : ""}</p>
    ${held.length ? `<div class="row"><select id="equip">${held.map((i) => `<option value="${esc(i)}">${esc(names[i])} ×${items[i]}</option>`).join("")}</select><button data-a="mon-equip" data-uid="${mon.uid}">Equipar</button></div>` : `<p class="muted">No tienes objetos para llevar (Tienda → Objetos para llevar, Megapiedras, Cristales Z…).</p>`}
    <h3>Usar objeto</h3>${usable.length ? `<div class="row"><select id="useit">${usable.map((i) => `<option value="${esc(i)}">${esc(names[i])} ×${items[i]}</option>`).join("")}</select><button data-a="mon-use" data-uid="${mon.uid}">Usar</button></div>` : `<p class="muted">Sin vitaminas, caramelos, mentas, MT ni cápsulas en la mochila.</p>`}
    <p id="msg"></p></div>
  <div class="card"><h2>Entrenamiento</h2>
    <div class="help"><strong>EVs:</strong> puntos de entrenamiento (máx. 252 por estadística, 510 en total). Se ganan al combatir y con vitaminas. Reiniciarlos es <strong>gratis</strong>.</div>
    <button class="secondary" data-a="mon-evreset" data-uid="${mon.uid}">Reiniciar EVs</button>
    <h3>Cambiar IVs (re-tirada)</h3><div class="help">Se vuelven a sortear los IVs (0–31). Marca los que quieras <strong>bloquear</strong>. Coste: ${money(cfg().ivRerollBase)} + ${money(cfg().ivLockExtra)} por cada IV bloqueado.</div>
    <div class="row">${ivRows}</div><button data-a="mon-ivreroll" data-uid="${mon.uid}">Re-tirar IVs</button></div>
  <div class="card"><h2>Evolución (acciones)</h2>${evoHtml ? `<ul>${evoHtml}</ul>` : `<p class="muted">No hay evoluciones disponibles para este Pokémon.</p>`}
    <p class="muted">Por intercambio: se evoluciona al recibirlo de otro jugador (o usando un Cable Unión). Condiciones como lugar, hora o amistad se simplifican.</p></div>`;
}

const after = async (mon, msg) => { await ctx.persist(); ctx.renderTop(); await ctx.route(); toast(""); const el = document.getElementById("msg"); if (el && msg) { el.className = "okmsg"; el.textContent = msg; } };
const A = ctx.actions;
A["mon-equip"] = async (el) => {
  const m = find(el.dataset.uid); const id = document.getElementById("equip")?.value; if (!id) return;
  const s = ctx.state.save; if (m.item) bagAdd(s, m.item, 1);
  bagAdd(s, id, -1); m.item = id; await after(m, "Objeto equipado.");
};
A["mon-unequip"] = async (el) => { const m = find(el.dataset.uid); bagAdd(ctx.state.save, m.item, 1); m.item = null; await after(m, "Objeto devuelto a la mochila."); };
A["mon-use"] = async (el) => {
  const m = find(el.dataset.uid); const id = document.getElementById("useit")?.value; if (!id) return;
  try { const msg = await useItem(ctx.state.save, m, id); await after(m, msg); } catch (e) { toast(e.message); }
};
A["mon-forget"] = async (el) => { const m = find(el.dataset.uid); const mvn = m.learn.shift(); m.moves[+el.dataset.i] = mvn; await after(m, "¡Movimiento aprendido!"); };
A["mon-skip"] = async (el) => { const m = find(el.dataset.uid); m.learn.shift(); await after(m); };
A["relearn-pick"] = async (el) => { const t = document.getElementById("relinfo"); if (t) t.innerHTML = await moveTip(el.value, el.options[el.selectedIndex].text); };
A["mon-relearn"] = async (el) => {
  const m = find(el.dataset.uid), s = ctx.state.save; const mv = document.getElementById("relearn").value;
  if (s.money < cfg().relearnCost) return toast("No tienes dinero suficiente.");
  const f = document.getElementById("relearn-forget"); if (m.moves.length >= 4) m.moves[+f.value] = mv; else m.moves.push(mv);
  s.money -= cfg().relearnCost; await after(m, "Movimiento recordado.");
};
A["mon-evolve"] = async (el) => {
  const m = find(el.dataset.uid), s = ctx.state.save; const item = el.dataset.item;
  const old = m.name; const e = (await evolutionOptions(m, { bag: s.items || {} })).find((x) => x.toSlug === el.dataset.to && x.ready); if (!e) return toast("Todavía no cumple las condiciones.");
  if (e.trigger === "item" && !bagCount(s, item)) return toast("No tienes ese objeto.");
  if (e.trigger === "item") bagAdd(s, item, -1);
  await evolve(m, el.dataset.to, e.trigger === "level" ? item : null);
  await after(m, `¡${old} ha evolucionado a ${m.name}!`);
};
A["mon-evreset"] = async (el) => { const m = find(el.dataset.uid); m.evs = P.zeroEVs(); await after(m, "EVs reiniciados."); };
A["mon-ivreroll"] = async (el) => {
  const m = find(el.dataset.uid), s = ctx.state.save;
  const locks = [...document.querySelectorAll("[data-lock]:checked")].map((x) => x.dataset.lock);
  if (locks.length >= 6) return toast("No puedes bloquear todos los IVs.");
  const cost = cfg().ivRerollBase + cfg().ivLockExtra * locks.length;
  if (s.money < cost) return toast(`Necesitas ${money(cost)}.`);
  if (!confirm(`Re-tirar IVs por ${money(cost)}? Los IVs actuales se perderán (salvo los bloqueados).`)) return;
  for (const st of P.STATS) if (!locks.includes(st)) m.ivs[st] = P.rand(32);
  s.money -= cost; await after(m, `IVs re-tirados (${money(cost)}).`);
};

// ---------- Calculadora de tipos ----------
export async function typesView() {
  if (ctx.state.inPvp) return html(`<div class="card"><p>La calculadora de tipos no está disponible durante un combate contra otro jugador.</p></div>`);
  const st = ctx.state; st.tcA ||= "fire"; st.tcD1 ||= "grass"; st.tcD2 ||= "";
  const names = Object.fromEntries(await Promise.all(TYPES.map(async (t) => [t, await typeNameEs(t)])));
  const opt = (sel, none) => (none ? `<option value="">—</option>` : "") + TYPES.map((t) => `<option value="${t}" ${t === sel ? "selected" : ""}>${esc(names[t])}</option>`).join("");
  const def = [st.tcD1, st.tcD2].filter(Boolean); const m = await matchup(def);
  const label = (x) => (x === 0 ? "No afecta (×0)" : x === 0.25 ? "×¼" : x === 0.5 ? "×½" : x === 1 ? "×1" : x === 2 ? "×2" : "×4");
  html(`<div class="card"><h1>Calculadora de tipos</h1><div class="help">Mira qué tan eficaz es un tipo de ataque contra el tipo (o doble tipo) del rival. ×2 = muy eficaz, ×½ = poco eficaz, ×0 = no afecta. <strong>No está disponible dentro de combates contra jugadores reales.</strong></div>
    <div class="row"><label>Ataque <select data-a="tc-a">${opt(st.tcA)}</select></label><label>Rival tipo 1 <select data-a="tc-d1">${opt(st.tcD1)}</select></label><label>Rival tipo 2 <select data-a="tc-d2">${opt(st.tcD2, true)}</select></label></div>
    <p style="font-size:1.4rem"><strong>${esc(names[st.tcA])}</strong> → ${def.map((d) => esc(names[d])).join(" / ")}: <strong>${label(m[st.tcA])}</strong></p>
    <h2>Lo que le hace daño a ${def.map((d) => esc(names[d])).join(" / ")}</h2>
    <table>${[4, 2, 1, 0.5, 0.25, 0].map((v) => { const l = TYPES.filter((t) => m[t] === v); return l.length ? `<tr><td>${label(v)}</td><td>${l.map((t) => esc(names[t])).join(", ")}</td></tr>` : ""; }).join("")}</table></div>`);
}
A["tc-a"] = (el) => { ctx.state.tcA = el.value; typesView(); };
A["tc-d1"] = (el) => { ctx.state.tcD1 = el.value; typesView(); };
A["tc-d2"] = (el) => { ctx.state.tcD2 = el.value; typesView(); };

export function helpView() {
  html(`<div class="card"><h1>Cómo se juega</h1>
    <p>No hace falta saber de Pokémon. Esta es la idea:</p>
    <ol><li><strong>Tienes un equipo</strong> de hasta 6 Pokémon y un PC para guardar más.</li>
    <li><strong>Busca Pokémon</strong> en regiones y zonas, combátelos y <strong>captúralos con Poké Balls</strong> (se compran en la Tienda).</li>
    <li><strong>Combate</strong> contra entrenadores para ganar dinero y <strong>experiencia</strong>: con ella suben de nivel, aprenden movimientos y evolucionan.</li>
    <li>En el <strong>Modo historia</strong> vences a los líderes de cada región y consigues legendarios.</li>
    <li>Cría Pokémon en la <strong>Guardería</strong> (huevos), <strong>intercambia</strong> con compañeros y <strong>reta</strong> a otros jugadores en PvP para subir en el <strong>Ranking</strong>.</li></ol>
    <h2>Combate en 30 segundos</h2><p>Cada Pokémon tiene hasta 4 movimientos con un <em>tipo</em> (Fuego, Agua…). Algunos tipos son más fuertes contra otros: usa la <a href="#/types">calculadora de tipos</a>. Gana quien deja sin Pokémon al rival.</p>
    <h2>Mecánicas</h2><p><strong>Megaevolución</strong> y <strong>Cristales Z</strong> necesitan un objeto equipado; <strong>Dynamax</strong> agranda al Pokémon 3 turnos; la <strong>Teracristalización</strong> cambia su tipo.</p>
    <p class="muted">Aviso: el juego funciona sin servidor propio, así que un jugador técnico podría alterar sus propios datos. Juega limpio.</p></div>`);
}
