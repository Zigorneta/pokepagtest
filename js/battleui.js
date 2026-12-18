// Pantalla de combate (jugador contra IA o contra un rival remoto) sobre engine.js
import { ctx, html, onLeave } from "./ctx.js?v=16";
import { esc, typeEs } from "./util.js?v=16";
import { loadSim, Duel, monToSet, aiChoose, describeLines, MECHS } from "./engine.js?v=16";
import { moveNameEs, moveDescEs } from "./data.js?v=16";
import { spriteUrl } from "./pokemon.js?v=16";
import { bagCount, itemName, itemInfo } from "./items.js?v=16";
import { api } from "./data.js?v=16";

export const TYPE_COLOR = { Normal: "#a8a77a", Fire: "#ee8130", Water: "#6390f0", Electric: "#f7d02c", Grass: "#7ac74c", Ice: "#96d9d6", Fighting: "#c22e28", Poison: "#a33ea1", Ground: "#e2bf65", Flying: "#a98ff3", Psychic: "#f95587", Bug: "#a6b91a", Rock: "#b6a136", Ghost: "#735797", Dragon: "#6f35fc", Dark: "#705746", Steel: "#b7b7ce", Fairy: "#d685ad", "???": "#777" };
export const hpColor = (p) => (p > 50 ? "#4cc16a" : p > 20 ? "#e5c038" : "#e5484d");

const MOVE_DESC = {};
export async function preloadMoveNames(mons) {
  const slugs = [...new Set(mons.flatMap((m) => m.moves))];
  const out = {};
  await Promise.all(slugs.map(async (s) => {
    try { out[s.replace(/-/g, "")] = await moveNameEs(s); } catch { /* sin nombre */ }
    try { MOVE_DESC[s.replace(/-/g, "")] = await moveDescEs(s); } catch { /* sin descripción */ }
  }));
  return out;
}

const isAlt = (p) => /^(Mega|Primal)/.test(p.forme || "");
const dispName = (p) => { const f = p.forme || ""; if (f.startsWith("Mega")) return `Mega ${p.name}${f.slice(4).replace("-", " ")}`; if (f.startsWith("Primal")) return `${p.name} Primigenio`; return p.name; };
const sprCls = (p) => (p.dyna ? "bspr dyna" : p.tera ? "bspr tera" : "bspr");
const sprStyle = (p) => (p.tera && !p.dyna ? ` style="filter:drop-shadow(0 0 6px ${TYPE_COLOR[p.tera] || "#fff"})"` : "");
const spr = (mon, snapP, sim) => { if (isAlt(snapP) && snapP.spriteid) return `https://play.pokemonshowdown.com/sprites/gen5/${snapP.spriteid}.png`; const id = mon ? (mon.formId || mon.speciesId) : sim.Dex.species.get(snapP.species).num; return spriteUrl(id, mon ? mon.shiny : false); };
// HTML completo de la pantalla de combate desde el punto de vista de `me`
export function battleHtml(duel, me, st) {
  const { sim, moveEs, mech } = st; const snap = duel.snapshot(me); const req = snap.req;
  const panel = (p, mine) => (!p ? "" : `<div class="bpanel ${mine ? "mine" : "foe"}"><div class="bhead"><strong>${esc(dispName(p))}</strong> <span class="muted">Nv. ${p.level}</span>
    ${p.status ? `<span class="badge">${esc(p.status.toUpperCase())}</span>` : ""}${p.tera ? `<span class="badge" style="background:${TYPE_COLOR[p.tera]}">Tera ${esc(p.tera)}</span>` : ""}${p.dyna ? `<span class="badge">Dynamax</span>` : ""}</div>
    <div class="hpbar"><span style="width:${p.pct}%;background:${hpColor(p.pct)}"></span></div><div class="muted">${mine ? `${p.hp}/${p.maxhp} PS` : `${p.pct}% PS`}</div></div>`);
  let actions = st.end || "";
  if (!actions) {
    if (st.waiting) actions = `<p class="muted">${esc(st.waiting)}</p>`;
    else if (req && req.forceSwitch) actions = `<p>Elige el siguiente Pokémon:</p><div class="grid">${snap.party.filter((p) => !p.fainted && !p.active).map((p) => `<button class="secondary" data-b="switch" data-i="${p.i}">${esc(p.name)} (${p.pct}%)</button>`).join("")}</div>`;
    else if (req && req.active) {
      const act = req.active[0];
      const mechKey = mech === "mega" && act.canMegaEvo ? "Megaevolucionar" : mech === "tera" && act.canTerastallize ? `Teracristalizar (${act.canTerastallize})` : mech === "dynamax" && act.canDynamax ? "Dynamax" : "";
      const moves = act.moves.map((m, i) => {
        const mv = sim.Dex.moves.get(m.id);
        const z = mech === "z" && act.canZMove && act.canZMove[i] ? `<button class="secondary zbtn" data-b="move" data-i="${i + 1}" data-z="1" title="Movimiento Z">Z</button>` : "";
        const eff = (() => {
          if (mv.category === "Status" || !snap.foe) return "";
          const types = snap.foe.types;
          if (!sim.Dex.getImmunity(mv.type, types)) return `<b class="e0">×0 · No afecta</b>`;
          const k = 2 ** sim.Dex.getEffectiveness(mv.type, types);
          const lab = k >= 4 ? "Muy superefectivo" : k > 1 ? "Superefectivo" : k < 1 ? "Poco eficaz" : "Normal";
          return `<b class="${k > 1 ? "e2" : k < 1 ? "eh" : ""}">×${String(k).replace(".", ",")} · ${lab}</b>`;
        })();
        const tip = `<span class="mvinfo" tabindex="0" aria-label="Información del movimiento">?<span class="tip"><b>${esc(moveEs[m.id] || m.move)}</b> · ${esc(typeEs(mv.type))} · ${mv.category === "Physical" ? "Físico" : mv.category === "Special" ? "Especial" : "Estado"}<br>${esc(MOVE_DESC[m.id] || mv.shortDesc || "")}<br>Potencia: ${mv.basePower || "—"} · Precisión: ${mv.accuracy === true ? "no falla" : mv.accuracy + "%"}${eff ? `<br>Contra el rival: ${eff}` : ""}</span></span>`;
        return `<div class="mvwrap"><button class="mv" style="border-color:${TYPE_COLOR[mv.type]}" data-b="move" data-i="${i + 1}" ${m.disabled || m.pp === 0 ? "disabled" : ""}><strong>${esc(moveEs[m.id] || m.move)}</strong><br><small>${esc(typeEs(mv.type))} · ${mv.category === "Status" ? "Estado" : mv.basePower ? "Pot. " + mv.basePower : "Variable"} · PP ${m.pp}/${m.maxpp}</small></button>${tip}${z}</div>`;
      }).join("");
      const sw = act.trapped ? `<p class="muted">¡No puedes cambiar de Pokémon!</p>` : `<details><summary>Cambiar Pokémon</summary><div class="grid">${snap.party.filter((p) => !p.fainted && !p.active).map((p) => `<button class="secondary" data-b="switch" data-i="${p.i}">${esc(p.name)} (${p.pct}%)</button>`).join("") || `<span class="muted">No quedan más</span>`}</div></details>`;
      actions = `${mechKey ? `<label class="mechtoggle"><input type="checkbox" data-b="mechtoggle" ${st.useMech ? "checked" : ""}> ${esc(mechKey)} este turno</label>` : ""}<div class="movegrid">${moves}</div>${sw}${st.extra || ""}`;
    }
  }
  return `<div class="card battle"><h2>${esc(st.title || "Combate")}</h2>
    <div class="field"><div class="side foe">${panel(snap.foe, false)}${snap.foe ? `<img class="${sprCls(snap.foe)}"${sprStyle(snap.foe)} src="${spr(st.foeSprite, snap.foe, sim)}" alt="">` : ""}</div>
    <div class="side me">${snap.me ? `<img class="${sprCls(snap.me)}"${sprStyle(snap.me)} src="${spr(st.mySprite, snap.me, sim)}" alt="">` : ""}${panel(snap.me, true)}</div></div>
    <div class="muted">Rival: ${snap.foeLeft} Pokémon en pie · Mecánica: ${MECHS[mech].es} · Turno ${snap.turn}${st.timer ? ` · ${st.timer}` : ""}</div>
    <div class="blog" id="blog">${st.logs.slice(-40).map((l) => `<div class="${l.startsWith("—") ? "turnl" : ""}">${esc(l)}</div>`).join("")}</div>
    <div class="bactions">${actions}</div></div>`;
}

/**
 * opts: { title, mine:[mon], foes:[mon], mech, wild, trainer, levelOverride, foeLabel, local:true }
 * Devuelve { won, lost, fled, caught: mon|null, played: Set(uid de los míos que combatieron), fainted: [foe mons], duel }
 */
export async function runBattle(opts) {
  html(`<div class="card"><p class="muted">Preparando el combate…</p></div>`);
  const sim = await loadSim();
  const mech = opts.mech || "none";
  const moveEs = await preloadMoveNames([...opts.mine, ...opts.foes]);
  const duel = new Duel(sim, {
    mech, p1: { name: "Tú", sets: opts.mine.map((m) => monToSet(sim, m, { level: opts.levelOverride, mech })) },
    p2: { name: opts.foeLabel || "Rival", sets: opts.foes.map((m) => monToSet(sim, m, { level: opts.levelOverride, mech })) },
  });
  const state = { logs: [], useMech: false, played: new Set(), over: false, busy: false, ballName: {} };
  let rate = 45;
  if (opts.wild) { try { rate = (await api(`pokemon-species/${opts.foes[0].speciesId}`)).capture_rate; } catch { /* por defecto */ } }
  const balls = Object.keys(ctx.state.save.items || {}).filter((i) => itemInfo(i)?.ball);
  for (const b of balls) state.ballName[b] = await itemName(b);
  let dead = false; onLeave(() => { dead = true; });

  const note = (lines) => { state.logs.push(...describeLines(lines, { me: "p1", moveEs, toID: sim.toID })); };
  const markPlayed = () => { duel.side("p1").pokemon.forEach((p, i) => { if (p.isActive) state.played.add(opts.mine[i].uid); }); };
  note(duel.newLines()); markPlayed();

  return new Promise((resolve) => {
    const finish = (extra = {}) => {
      const foeFainted = duel.side("p2").pokemon.map((p, i) => (p.fainted ? opts.foes[i] : null)).filter(Boolean);
      const won = duel.ended && duel.winnerSide === "p1";
      resolve({ won, lost: duel.ended && !won, fled: false, caught: null, played: state.played, fainted: foeFainted, duel, ...extra });
    };
    const draw = () => {
      if (dead) return;
      const snap = duel.snapshot("p1");
      const pick = (list, side) => { const a = duel.side(side).pokemon.find((x) => x.isActive); return (a && list.find((m) => (m.nickname || m.name) === a.name)) || list[0]; };
      const foeMon = pick(opts.foes, "p2");
      const myMon = pick(opts.mine, "p1");
      let end = "", extra = "";
      if (duel.ended || state.over) {
        const w = duel.ended && duel.winnerSide === "p1";
        end = `<p class="${(w || state.caught || state.fled) ? "okmsg" : "error"}"><strong>${state.over ? state.overMsg : w ? "¡Has ganado el combate!" : "Has perdido el combate…"}</strong></p><button data-b="done">Continuar</button>`;
      } else if (opts.wild) {
        extra = `<details><summary>Capturar</summary><div class="row">${balls.filter((b) => bagCount(ctx.state.save, b)).map((b) => `<button class="secondary" data-b="ball" data-id="${b}">${esc(state.ballName[b])} ×${bagCount(ctx.state.save, b)}</button>`).join("") || `<span class="muted">No tienes Poké Balls. Cómpralas en la Tienda.</span>`}</div><p class="muted">Lanzar una ball no gasta turno. Cuanta menos vida tenga y con estado alterado, más fácil.</p></details><button class="secondary" data-b="flee">Huir</button>`;
      }
      html(battleHtml(duel, "p1", { sim, moveEs, mech, logs: state.logs, useMech: state.useMech, title: opts.title, foeSprite: foeMon, mySprite: myMon, extra, end }));
      const lg = document.getElementById("blog"); if (lg) lg.scrollTop = lg.scrollHeight;
    };
    const step = async (choice) => {
      if (state.busy) return; state.busy = true;
      try {
        if (!duel.choose("p1", choice)) { state.logs.push("Esa acción no es válida."); state.busy = false; return draw(); }
        const aiAct = () => { if (!duel.ended && duel.needsChoice("p2")) { const c = aiChoose(duel, "p2"); if (!c || !duel.choose("p2", c)) duel.choose("p2", "default"); } };
        aiAct(); if (!duel.ended && !duel.needsChoice("p1")) aiAct();
        note(duel.newLines()); markPlayed(); state.useMech = false;
      } catch (e) { state.logs.push("Error del simulador: " + e.message); }
      state.busy = false; draw();
    };
    const throwBall = async (id) => {
      const save = ctx.state.save; const info = itemInfo(id);
      save.items[id]--; if (!save.items[id]) delete save.items[id];
      const foe = duel.side("p2").active[0];
      const mult = info.ball; const stat = ({ slp: 2, frz: 2, par: 1.5, psn: 1.5, brn: 1.5, tox: 1.5 })[foe.status] || 1;
      const a = Math.min(255, (((3 * foe.maxhp - 2 * foe.hp) * rate * mult) / (3 * foe.maxhp)) * stat);
      let shakes = 0;
      if (a >= 255) shakes = 4; else { const b = 1048560 / Math.sqrt(Math.sqrt(16711680 / a)); while (shakes < 4 && Math.random() * 65536 < b) shakes++; }
      state.logs.push(`Lanzas ${state.ballName[id]}… ${"…".repeat(shakes)}`);
      await ctx.persist();
      if (shakes === 4) { state.over = true; state.overMsg = `¡Has capturado a ${esc(opts.foes[0].name)}!`; state.caught = true; }
      else state.logs.push(shakes === 0 ? "¡Ha escapado enseguida!" : "¡Casi! Se ha escapado de la ball.");
      draw();
    };
    $app_listen(async (e) => {
      const el = e.target.closest("[data-b]"); if (!el || dead) return;
      const b = el.dataset.b;
      if (b === "done") {
        if (state.caught) return finish({ caught: opts.foes[0], won: false, lost: false });
        if (state.fled) return finish({ fled: true, won: false, lost: false });
        return finish();
      }
      if (duel.ended || state.over) return;
      if (b === "move") {
        const act = duel.request("p1")?.active?.[0]; let c = `move ${el.dataset.i}`;
        if (el.dataset.z) c += " zmove"; else if (state.useMech && act) { if (mech === "mega" && act.canMegaEvo) c += " mega"; else if (mech === "tera" && act.canTerastallize) c += " terastallize"; else if (mech === "dynamax" && act.canDynamax) c += " dynamax"; }
        step(c);
      } else if (b === "switch") step(`switch ${el.dataset.i}`);
      else if (b === "ball") throwBall(el.dataset.id);
      else if (b === "flee") { state.over = true; state.fled = true; state.overMsg = "Has huido del combate."; draw(); }
    });
    function $app_listen(fn) { const h = (e) => fn(e); ctx.$app.addEventListener("click", h); onLeave(() => ctx.$app.removeEventListener("click", h)); }
    ctx.$app.addEventListener("change", (e) => { if (e.target.dataset.b === "mechtoggle") state.useMech = e.target.checked; });
    draw();
  });
}
