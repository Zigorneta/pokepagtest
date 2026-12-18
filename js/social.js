// Ranking, perfiles, intercambios (con depósito) y PvP sincronizado por Firestore.
import { db, doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, onSnapshot, runTransaction, arrayUnion } from "./firebase.js?v=11";
import { ctx, html, toast, onLeave } from "./ctx.js?v=11";
import { esc, money, pretty } from "./util.js?v=11";
import * as P from "./pokemon.js?v=11";
import { medalLabel, receiveMon, REGIONS, mechUi } from "./world.js?v=11";
import { evolutionOptions, evolve } from "./progress.js?v=11";
import { loadSim, Duel, monToSet, describeLines, teamWarnings, MECHS } from "./engine.js?v=11";
import { battleHtml, preloadMoveNames } from "./battleui.js?v=11";

const me = () => ctx.state.user.uid;
const myName = () => ctx.state.username;
const A = ctx.actions;
const go = (h) => { if (location.hash === h) ctx.route(); else location.hash = h; };

// ---------- Ranking y perfiles ----------
async function allPlayers() {
  const snap = await getDocs(collection(db, "players"));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}
export async function rankingView() {
  html(`<div class="card"><p class="muted">Cargando ranking…</p></div>`);
  const list = (await allPlayers()).sort((a, b) => (b.elo ?? 1000) - (a.elo ?? 1000));
  html(`<div class="card"><h1>Ranking ELO</h1><div class="help">El <strong>ELO</strong> sube al ganar combates PvP y baja al perder. Solo cuentan los combates a <strong>nivel 50</strong> o <strong>nivel 100</strong>. Todos empiezan con 1000.</div>
    <table><tr><th>#</th><th></th><th>Jugador</th><th>ELO</th><th>Medallas</th></tr>${list.map((p, i) => `<tr class="clk" data-a="go" data-to="#/player/${p.uid}"><td>${i + 1}</td>
    <td>${p.lead ? `<img src="${P.spriteUrl(p.lead.formId || p.lead.speciesId, p.lead.shiny)}" width="40" alt="">` : ""}</td><td>${esc(p.username)}${p.uid === me() ? " (tú)" : ""}</td><td><strong>${p.elo ?? 1000}</strong></td><td>${(p.medals || []).length}</td></tr>`).join("")}</table></div>`);
}
export async function profileView(uid) {
  html(`<div class="card"><p class="muted">Cargando perfil…</p></div>`);
  const snap = await getDoc(doc(db, "players", uid));
  if (!snap.exists()) return html(`<div class="card"><p>No encuentro a ese jugador.</p><a class="btn secondary" href="#/ranking">Ranking</a></div>`);
  const p = snap.data();
  html(`<div class="card"><h1>${esc(p.username)}</h1><p>ELO: <strong>${p.elo ?? 1000}</strong> · Victorias PvP: ${p.wins || 0} · Derrotas: ${p.losses || 0}</p>
    <h2>Primer Pokémon</h2>${p.lead ? `<div class="tile" style="max-width:160px"><img src="${P.artUrl(p.lead.formId || p.lead.speciesId, p.lead.shiny)}" alt=""><div><strong>${esc(p.lead.name)}</strong> ${P.GENDER_ICON[p.lead.gender] || ""}<br><span class="muted">Nv. ${p.lead.level}</span></div></div><p class="muted">Solo se muestra el primero del equipo, sin su build.</p>` : `<p class="muted">Sin Pokémon.</p>`}
    <h2>Medallas (${(p.medals || []).length})</h2>${(p.medals || []).length ? (p.medals || []).map((m) => `<span class="badge">${esc(medalLabel(m))}</span>`).join(" ") : `<p class="muted">Todavía ninguna.</p>`}
    ${uid !== me() ? `<div class="row" style="margin-top:1rem"><button data-a="pvp-new" data-to-uid="${uid}">Retar a combate</button><button class="secondary" data-a="trade-new" data-to-uid="${uid}">Proponer intercambio</button></div>` : ""}
    <p id="msg" class="error"></p></div>`);
}

// ---------- Intercambios ----------
const tradesCol = () => collection(db, "trades");
export async function tradeListView() {
  html(`<div class="card"><p class="muted">Cargando intercambios…</p></div>`);
  const [qa, qb, players] = await Promise.all([getDocs(query(tradesCol(), where("a", "==", me()))), getDocs(query(tradesCol(), where("b", "==", me()))), allPlayers()]);
  const trades = [...qa.docs, ...qb.docs].map((d) => ({ id: d.id, ...d.data() }));
  html(`<div class="card"><h1>Intercambios</h1><div class="help">Elige un jugador y propón un intercambio. Cada uno ofrece un Pokémon (queda en depósito) y, cuando <strong>los dos confirmáis</strong>, se intercambian a la vez. Los Pokémon que evolucionan por intercambio evolucionan al recibirlos.</div>
    <div class="row"><select id="trade-with">${players.filter((p) => p.uid !== me()).map((p) => `<option value="${p.uid}">${esc(p.username)}</option>`).join("")}</select><button data-a="trade-new">Nuevo intercambio</button></div>
    <h2>Mis intercambios</h2>${trades.length ? `<table>${trades.map((t) => `<tr class="clk" data-a="go" data-to="#/trade/${t.id}"><td>${esc(t.aName)} ⇄ ${esc(t.bName)}</td><td>${t.status === "done" ? "Completado" : t.status === "cancelled" ? "Cancelado" : "Abierto"}</td></tr>`).join("")}</table>` : `<p class="muted">Ninguno.</p>`}<p id="msg" class="error"></p></div>`);
}
A["trade-new"] = async (el) => {
  const other = el.dataset.toUid || document.getElementById("trade-with")?.value; if (!other) return;
  const snap = await getDoc(doc(db, "players", other)); if (!snap.exists()) return toast("Ese jugador no existe.");
  const ref = doc(tradesCol());
  await setDoc(ref, { a: me(), b: other, aName: myName(), bName: snap.data().username, aMon: null, bMon: null, aOk: false, bOk: false, aClaimed: false, bClaimed: false, status: "open", created: Date.now() });
  go(`#/trade/${ref.id}`);
};
const side = (t) => (t.a === me() ? "a" : "b");
export async function tradeView(id) {
  const ref = doc(db, "trades", id);
  html(`<div class="card"><p class="muted">Cargando…</p></div>`);
  const un = onSnapshot(ref, async (snap) => {
    if (!snap.exists()) return html(`<div class="card"><p>Este intercambio ya no existe.</p><button data-a="go" data-to="#/trade">Volver</button></div>`);
    const t = snap.data(); const s = side(t), o = s === "a" ? "b" : "a";
    const mine = t[s + "Mon"], theirs = t[o + "Mon"];
    const sv = ctx.state.save;
    const pool = [...sv.team.map((m) => ({ m, w: "Equipo" })), ...sv.boxes.flat().map((m) => ({ m, w: "PC" }))];
    const card = (m) => (m ? `<div class="tile"><img src="${P.spriteUrl(m.formId || m.speciesId, m.shiny)}" alt=""><div><strong>${esc(m.nickname || m.name)}</strong> ${P.GENDER_ICON[m.gender] || ""}<br><span class="muted">Nv. ${m.level}</span></div></div>` : `<div class="tile muted">Nada todavía</div>`);
    let body;
    if (t.status === "done") {
      body = t[s + "Claimed"] ? `<p class="okmsg">¡Intercambio completado! Ya tienes tu Pokémon.</p><button data-a="go" data-to="#/trade">Volver</button>` : `<p class="okmsg">¡Los dos habéis confirmado!</p><button data-a="trade-claim" data-id="${id}">Recibir Pokémon</button>`;
    } else if (t.status === "cancelled") {
      body = mine ? `<p class="error">Intercambio cancelado.</p><button data-a="trade-retract" data-id="${id}">Recuperar mi Pokémon</button>` : `<p class="error">Intercambio cancelado.</p><button data-a="go" data-to="#/trade">Volver</button>`;
    } else {
      body = `${mine ? `<button class="secondary" data-a="trade-retract" data-id="${id}">Retirar mi oferta</button>` : `<div class="row"><select id="trade-pick">${pool.map((x) => `<option value="${x.m.uid}">${esc(x.m.nickname || x.m.name)} Nv.${x.m.level} (${x.w})</option>`).join("")}</select><button data-a="trade-offer" data-id="${id}">Ofrecer</button></div>`}
        <p>${t[s + "Ok"] ? `✔ Has confirmado. Esperando a ${esc(t[o + "Name"])}…` : mine && theirs ? `<button data-a="trade-confirm" data-id="${id}">Confirmar intercambio</button>` : `<span class="muted">Ambos tenéis que ofrecer un Pokémon para poder confirmar.</span>`}</p>
        ${t[o + "Ok"] ? `<p class="muted">${esc(t[o + "Name"])} ya ha confirmado.</p>` : ""}
        <button class="danger" data-a="trade-cancel" data-id="${id}">Cancelar intercambio</button>`;
    }
    html(`<div class="card"><h1>${esc(t.aName)} ⇄ ${esc(t.bName)}</h1><div class="help">Si cambias de oferta, las confirmaciones se anulan. Revisa el Pokémon del otro jugador antes de confirmar.</div>
      <div class="row"><div><h3>Tu oferta</h3>${card(mine)}</div><div><h3>Oferta de ${esc(t[o + "Name"])}</h3>${card(theirs)}</div></div>${body}<p id="msg" class="error"></p></div>`);
  });
  onLeave(un);
}
A["trade-offer"] = async (el) => {
  const uid = document.getElementById("trade-pick")?.value; if (!uid) return; const tref = doc(db, "trades", el.dataset.id), sref = doc(db, "saves", me());
  try {
    await runTransaction(db, async (tx) => {
      const [ts, ss] = await Promise.all([tx.get(tref), tx.get(sref)]); const t = ts.data(), s = side(t);
      if (t.status !== "open" || t[s + "Mon"]) throw new Error("No se puede ofrecer ahora.");
      const sv = ss.data(); sv.boxes = (sv.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || []));
      let m, i = sv.team.findIndex((x) => x.uid === uid);
      if (i >= 0) { if (sv.team.length <= 1) throw new Error("Debes quedarte con al menos 1 Pokémon en el equipo."); [m] = sv.team.splice(i, 1); }
      else for (const b of sv.boxes) { i = b.findIndex((x) => x.uid === uid); if (i >= 0) { [m] = b.splice(i, 1); break; } }
      if (!m) throw new Error("No encuentro ese Pokémon.");
      tx.set(sref, { ...sv, boxes: sv.boxes.map((mons) => ({ mons })) });
      tx.update(tref, { [s + "Mon"]: m, aOk: false, bOk: false });
    });
    ctx.state.save = (await getDoc(doc(db, "saves", me()))).data(); fixSave();
  } catch (e) { toast(e.message); }
};
function fixSave() { const sv = ctx.state.save; sv.boxes = (sv.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || [])); if (!sv.boxes.length) sv.boxes = [[]]; }
async function retract(id) {
  const tref = doc(db, "trades", id), sref = doc(db, "saves", me());
  await runTransaction(db, async (tx) => {
    const [ts, ss] = await Promise.all([tx.get(tref), tx.get(sref)]); const t = ts.data(), s = side(t); const m = t[s + "Mon"]; if (!m) return;
    const sv = ss.data(); sv.boxes = (sv.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || []));
    if (!P.teamError(sv.team, m)) sv.team.push(m); else { let b = sv.boxes.find((x) => x.length < 30); if (!b) { b = []; sv.boxes.push(b); } b.push(m); }
    tx.set(sref, { ...sv, boxes: sv.boxes.map((mons) => ({ mons })) });
    tx.update(tref, { [s + "Mon"]: null, aOk: false, bOk: false });
  });
  ctx.state.save = (await getDoc(doc(db, "saves", me()))).data(); fixSave();
}
A["trade-retract"] = async (el) => { try { await retract(el.dataset.id); } catch (e) { toast(e.message); } };
A["trade-confirm"] = async (el) => {
  const tref = doc(db, "trades", el.dataset.id);
  await runTransaction(db, async (tx) => {
    const t = (await tx.get(tref)).data(), s = side(t), o = s === "a" ? "b" : "a";
    if (!t.aMon || !t.bMon || t.status !== "open") throw new Error("Faltan ofertas.");
    tx.update(tref, { [s + "Ok"]: true, ...(t[o + "Ok"] ? { status: "done" } : {}) });
  }).catch((e) => toast(e.message));
};
A["trade-cancel"] = async (el) => { if (confirm("¿Cancelar el intercambio?")) await updateDoc(doc(db, "trades", el.dataset.id), { status: "cancelled" }); };
A["trade-claim"] = async (el) => {
  const tref = doc(db, "trades", el.dataset.id), sref = doc(db, "saves", me()); let msg = "";
  try {
    await runTransaction(db, async (tx) => {
      const [ts, ss] = await Promise.all([tx.get(tref), tx.get(sref)]); const t = ts.data(), s = side(t), o = s === "a" ? "b" : "a";
      if (t.status !== "done" || t[s + "Claimed"]) throw new Error("Nada que recibir.");
      const m = t[o + "Mon"]; const sv = ss.data(); sv.boxes = (sv.boxes || []).map((b) => (Array.isArray(b) ? b : b.mons || []));
      if (!P.teamError(sv.team, m)) sv.team.push(m); else { let b = sv.boxes.find((x) => x.length < 30); if (!b) { b = []; sv.boxes.push(b); } b.push(m); }
      tx.set(sref, { ...sv, boxes: sv.boxes.map((mons) => ({ mons })) });
      if (t[o + "Claimed"]) tx.delete(tref); else tx.update(tref, { [s + "Claimed"]: true });
    });
    ctx.state.save = (await getDoc(doc(db, "saves", me()))).data(); fixSave();
  } catch (e) { return toast(e.message); }
  await tradeEvolveReceived(el.dataset.id);
  await ctx.persist(); ctx.renderTop(); go("#/trade");
};
async function tradeEvolveReceived() {
  const sv = ctx.state.save; const all = [...sv.team, ...sv.boxes.flat()];
  for (const m of all) {
    if (m.owner === ctx.state.username || m.tradeEvo === false) continue; // solo Pokémon de otros entrenadores
    const opts = (await evolutionOptions(m, { tradeEvent: true })).filter((e) => e.trigger === "trade" && e.ready);
    if (opts.length) { await evolve(m, opts[0].toSlug, opts[0].item); }
  }
}

// ---------- PvP ----------
const battlesCol = () => collection(db, "battles");
export async function pvpLobbyView() {
  html(`<div class="card"><p class="muted">Cargando…</p></div>`);
  const [qa, qb, players] = await Promise.all([getDocs(query(battlesCol(), where("a", "==", me()))), getDocs(query(battlesCol(), where("b", "==", me()))), allPlayers()]);
  const bs = [...qa.docs, ...qb.docs].map((d) => ({ id: d.id, ...d.data() }));
  const sv = ctx.state.save;
  html(`<div class="card"><h1>Combates PvP</h1><div class="help">Reta a un compañero. Podéis jugar con vuestros niveles, o todos a <strong>nivel 50</strong> / <strong>nivel 100</strong> (solo estos cuentan para el ELO). Cada uno elige <strong>una mecánica</strong> y el juego sortea cuál se usa entre las dos elecciones. Puedes <strong>apostar dinero</strong> (sin máximo, hasta lo que tenga cada uno). En PvP no se usan objetos de la mochila ni la calculadora de tipos.</div>
    <div class="row"><label>Rival <select id="pv-opp">${players.filter((p) => p.uid !== me()).map((p) => `<option value="${p.uid}" ${ctx.state.pvOpp === p.uid ? "selected" : ""}>${esc(p.username)} (ELO ${p.elo ?? 1000})</option>`).join("")}</select></label>
    <label>Niveles <select id="pv-level"><option value="own">Los míos</option><option value="50">Todos a 50 (ELO)</option><option value="100">Todos a 100 (ELO)</option></select></label>
    <label>Tiempo <select id="pv-timed"><option value="0">Sin límite</option><option value="1">5 min por turno</option></select></label>
    <label>Apuesta <input type="number" id="pv-bet" min="0" max="${sv.money}" value="0" style="width:8rem"></label></div>
    ${mechUi("pv-mech")}
    <p><button data-a="pvp-create">Enviar reto</button></p><p id="msg" class="error"></p></div>
    <div class="card"><h2>Mis combates</h2>${bs.length ? `<table>${bs.map((b) => `<tr class="clk" data-a="go" data-to="#/pvp/${b.id}"><td>${esc(b.aName)} vs ${esc(b.bName)}</td><td>${{ invited: "Reto pendiente", picking: "Eligiendo equipos", active: "En curso", done: "Terminado" }[b.status] || b.status}</td></tr>`).join("")}</table>` : `<p class="muted">Ninguno.</p>`}</div>`);
}
A["pvp-new"] = (el) => { ctx.state.pvOpp = el.dataset.toUid; go("#/pvp"); };
A["pvp-create"] = async () => {
  const opp = document.getElementById("pv-opp")?.value; if (!opp) return;
  const level = document.getElementById("pv-level").value, timed = document.getElementById("pv-timed").value === "1", bet = Math.max(0, Math.floor(+document.getElementById("pv-bet").value || 0));
  if (bet > ctx.state.save.money) return toast("No tienes tanto dinero para apostar.");
  const os = await getDoc(doc(db, "players", opp));
  const ref = doc(battlesCol());
  await setDoc(ref, { a: me(), b: opp, aName: myName(), bName: os.data().username, status: "invited", level, timed, turnSec: ctx.state.config.turnSeconds, bet, mechA: ctx.state.mech || "none", created: Date.now(), choices: [], settled: {} });
  go(`#/pvp/${ref.id}`);
};

const sideOf = (b) => (b.a === me() ? "a" : "b");
export async function pvpView(id) {
  const ref = doc(db, "battles", id);
  ctx.state.inPvp = true; onLeave(() => { ctx.state.inPvp = false; });
  html(`<div class="card"><p class="muted">Cargando combate…</p></div>`);
  const sim = await loadSim();
  let duel = null, applied = 0, logs = [], moveEs = {}, useMech = false, last = null, timerH = null, settledLocal = false, pending = false;
  const stepStart = (b) => { const ch = b.choices || []; const k = applied; const prev = ch.filter((c) => c.k === k - 1); return prev.length ? Math.max(...prev.map((c) => c.t)) : b.startedAt || Date.now(); };
  const build = async (b) => {
    const lvl = b.level === "own" ? undefined : +b.level;
    duel = new Duel(sim, { mech: b.mech, seed: b.seed, p1: { name: "Jugador A", sets: b.aSets }, p2: { name: "Jugador B", sets: b.bSets } });
    logs = describeLines(duel.newLines(), { me: sideOf(b) === "a" ? "p1" : "p2", moveEs, toID: sim.toID }); applied = 0; void lvl;
    const slugs = [...b.aSets, ...b.bSets].flatMap((s) => s.moves); for (const m of slugs) moveEs[m] = (await sim.Dex.moves.get(m)).name;
  };
  const advance = (b) => {
    const mep = sideOf(b) === "a" ? "p1" : "p2"; const ch = b.choices || [];
    for (let guard = 0; guard < 400 && !duel.ended; guard++) {
      const needed = ["p1", "p2"].filter((s) => duel.needsChoice(s)); if (!needed.length) break;
      const entries = needed.map((s) => ch.find((c) => c.k === applied && c.s === (s === "p1" ? "a" : "b")));
      if (entries.some((e) => !e)) break;
      needed.forEach((s, i) => duel.choose(s, entries[i].c));
      applied++; logs.push(...describeLines(duel.newLines(), { me: mep, moveEs, toID: sim.toID }));
    }
  };
  const settle = async (b, winner) => {
    if (settledLocal || b.settled?.[me()]) return; settledLocal = true;
    const sv = ctx.state.save, iAm = sideOf(b), won = winner === iAm;
    if (b.bet) { if (won) sv.money += b.bet; else sv.money = Math.max(0, sv.money - b.bet); }
    const pref = doc(db, "players", me()); const upd = { wins: 0, losses: 0 };
    const ps = (await getDoc(pref)).data() || {};
    let elo = ps.elo ?? 1000;
    if (b.level === "50" || b.level === "100") { const opp = iAm === "a" ? b.bElo : b.aElo; const E = 1 / (1 + 10 ** ((opp - elo) / 400)); elo = Math.round(elo + 32 * ((won ? 1 : 0) - E)); }
    upd.wins = (ps.wins || 0) + (won ? 1 : 0); upd.losses = (ps.losses || 0) + (won ? 0 : 1);
    await setDoc(pref, { elo, wins: upd.wins, losses: upd.losses }, { merge: true });
    await ctx.persist(); ctx.renderTop();
    await updateDoc(ref, { [`settled.${me()}`]: true, ...(b.status !== "done" ? { status: "done", winner } : {}) });
    const fresh = (await getDoc(ref)).data(); if (fresh?.settled && fresh.settled[b.a] && fresh.settled[b.b]) await deleteDoc(ref);
  };
  const draw = (b) => {
    last = b; const s = sideOf(b), mep = s === "a" ? "p1" : "p2";
    if (b.status === "invited") return drawInvite(b);
    if (b.status === "picking") return drawPick(b);
    if (!duel) return;
    const winnerSide = b.status === "done" && b.winner ? b.winner : duel.ended ? (duel.winnerSide === mep ? s : (s === "a" ? "b" : "a")) : null;
    const over = !!winnerSide; const won = winnerSide === s;
    const needsMe = !over && duel.needsChoice(mep); const iSent = (b.choices || []).some((c) => c.k === applied && c.s === s);
    let waiting = null, timer = "";
    if (!over && (!needsMe || iSent)) waiting = "Esperando al rival…";
    let claim = "";
    if (b.timed && !over) {
      const left = Math.round((stepStart(b) + b.turnSec * 1000 - Date.now()) / 1000);
      timer = left > 0 ? `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "⏱ tiempo agotado";
      if (left <= 0 && waiting) claim = `<button class="danger" data-a="pvp-timeout" data-id="${id}">El rival no responde: reclamar la victoria</button>`;
      if (left > 0 && left < b.turnSec * 0.2 && needsMe && !iSent) timer += " · ¡Date prisa o perderás por tiempo!";
    }
    const end = over ? `<p class="${won ? "okmsg" : "error"}"><strong>${won ? "¡Has ganado!" : "Has perdido."}</strong></p><button data-a="go" data-to="#/pvp">Salir</button>` : "";
    html(battleHtml(duel, mep, { sim, moveEs, mech: b.mech, logs, useMech, title: `${b.aName} vs ${b.bName}${b.bet ? " · apuesta " + money(b.bet) : ""}${b.level !== "own" ? " · Nv. " + b.level : ""}`, waiting: waiting && !over ? waiting : null, end, timer }) + (over ? "" : `<div class="card">${claim}<button class="secondary" data-a="pvp-forfeit" data-id="${id}">Rendirse</button></div>`));
    const lg = document.getElementById("blog"); if (lg) lg.scrollTop = lg.scrollHeight;
    if (over) settle(b, winnerSide);
  };
  const drawInvite = (b) => {
    const s = sideOf(b);
    const terms = `<ul><li>Niveles: <strong>${b.level === "own" ? "los de cada uno" : "todos a " + b.level}</strong>${b.level === "own" ? " (no cuenta para ELO)" : " (cuenta para ELO)"}</li><li>Tiempo: <strong>${b.timed ? "5 min por turno (si no respondes, pierdes)" : "sin límite"}</strong></li><li>Apuesta: <strong>${money(b.bet)}</strong></li></ul>`;
    if (s === "a") return html(`<div class="card"><h1>Reto enviado a ${esc(b.bName)}</h1>${terms}<p class="muted">Esperando respuesta…</p><button class="danger" data-a="pvp-decline" data-id="${id}">Cancelar reto</button></div>`);
    html(`<div class="card"><h1>${esc(b.aName)} te reta</h1>${terms}${mechUi("pv-mech-b")}<p class="muted">El juego elegirá al azar entre tu mecánica y la de ${esc(b.aName)}.</p>
      <div class="row"><button data-a="pvp-accept" data-id="${id}">Aceptar</button><button class="danger" data-a="pvp-decline" data-id="${id}">Rechazar</button></div><p id="msg" class="error"></p></div>`);
  };
  const drawPick = (b) => {
    const s = sideOf(b), sv = ctx.state.save;
    if (b[s + "Sets"]) return html(`<div class="card"><h1>Equipo confirmado</h1><p class="muted">Esperando a que el rival confirme el suyo…</p><p>Mecánica del combate: <strong>${MECHS[b.mech].es}</strong></p></div>`);
    const order = (ctx.state.pvOrder ||= sv.team.map((m) => m.uid)).filter((u) => sv.team.some((m) => m.uid === u));
    sv.team.forEach((m) => { if (!order.includes(m.uid)) order.push(m.uid); }); ctx.state.pvOrder = order;
    const by = Object.fromEntries(sv.team.map((m) => [m.uid, m]));
    html(`<div class="card"><h1>Elige tu equipo</h1><p>Mecánica del combate (sorteada): <strong>${MECHS[b.mech].es}</strong> · Niveles: <strong>${b.level === "own" ? "propios" : b.level}</strong></p>
      <div class="help">Se usa tu equipo actual en este orden (el primero sale a combatir). Cambia el orden con ↑ o modifica tu equipo en la sección Equipo antes de confirmar.</div>
      <table>${order.map((u, i) => `<tr><td>${i + 1}</td><td><img src="${P.spriteUrl(by[u].formId || by[u].speciesId, by[u].shiny)}" width="40" alt=""></td><td>${esc(by[u].nickname || by[u].name)} Nv.${by[u].level}</td><td>${by[u].item ? esc(pretty(by[u].item)) : "—"}</td><td>${i ? `<button class="secondary" data-a="pvp-up" data-i="${i}">↑</button>` : ""}</td></tr>`).join("")}</table>
      <p><button data-a="pvp-confirm-team" data-id="${id}">Confirmar equipo</button></p><p id="msg" class="error"></p></div>`);
  };
  const un = onSnapshot(ref, async (snap) => {
    if (!snap.exists()) return html(`<div class="card"><p>Este combate ya ha terminado o no existe.</p><button data-a="go" data-to="#/pvp">Volver</button></div>`);
    const b = snap.data();
    if (b.status === "declined") return html(`<div class="card"><p class="error">El reto fue rechazado o cancelado.</p><button data-a="go" data-to="#/pvp">Volver</button></div>`);
    if ((b.status === "active" || b.status === "done") && b.aSets && b.bSets) {
      if (!duel) await build(b);
      advance(b);
      if (b.status === "active" && duel.ended && !pending) { /* se liquida en draw */ }
    }
    draw(b);
  });
  timerH = setInterval(() => { if (last && last.status === "active" && last.timed) draw(last); }, 1000);
  onLeave(() => { un(); clearInterval(timerH); });
  // clics del combate
  const h = async (e) => {
    const el = e.target.closest("[data-b]"); if (!el || !last || !duel || last.status !== "active") return;
    const s = sideOf(last), mep = s === "a" ? "p1" : "p2";
    if (!duel.needsChoice(mep) || (last.choices || []).some((c) => c.k === applied && c.s === s)) return;
    let c; const b = el.dataset.b;
    if (b === "move") { const act = duel.request(mep)?.active?.[0]; c = `move ${el.dataset.i}`; if (el.dataset.z) c += " zmove"; else if (useMech && act) { if (last.mech === "mega" && act.canMegaEvo) c += " mega"; else if (last.mech === "tera" && act.canTerastallize) c += " terastallize"; else if (last.mech === "dynamax" && act.canDynamax) c += " dynamax"; } }
    else if (b === "switch") c = `switch ${el.dataset.i}`; else return;
    useMech = false;
    await updateDoc(ref, { choices: arrayUnion({ k: applied, s, c, t: Date.now() }) });
  };
  ctx.$app.addEventListener("click", h); onLeave(() => ctx.$app.removeEventListener("click", h));
  const ch = (e) => { if (e.target.dataset.b === "mechtoggle") useMech = e.target.checked; };
  ctx.$app.addEventListener("change", ch); onLeave(() => ctx.$app.removeEventListener("change", ch));
}
A["pvp-accept"] = async (el) => {
  const ref = doc(db, "battles", el.dataset.id); const b = (await getDoc(ref)).data();
  if (b.bet > ctx.state.save.money) return toast("No tienes dinero suficiente para esa apuesta.");
  const mechB = ctx.state.mech || "none"; const mech = Math.random() < 0.5 ? b.mechA : mechB;
  await updateDoc(ref, { status: "picking", mechB, mech });
};
A["pvp-decline"] = async (el) => { await updateDoc(doc(db, "battles", el.dataset.id), { status: "declined" }); setTimeout(() => deleteDoc(doc(db, "battles", el.dataset.id)).catch(() => {}), 1500); go("#/pvp"); };
A["pvp-up"] = (el) => { const o = ctx.state.pvOrder, i = +el.dataset.i; [o[i - 1], o[i]] = [o[i], o[i - 1]]; ctx.route(); };
A["pvp-confirm-team"] = async (el) => {
  const ref = doc(db, "battles", el.dataset.id); const b = (await getDoc(ref)).data(), s = sideOf(b), sv = ctx.state.save;
  const sim = await loadSim(); const by = Object.fromEntries(sv.team.map((m) => [m.uid, m])); const team = ctx.state.pvOrder.map((u) => by[u]).filter(Boolean);
  const warns = teamWarnings(sim, team, b.mech);
  const msg = `Vas a combatir con la mecánica: ${MECHS[b.mech].es}.\n\n${warns.length ? "Avisos:\n- " + warns.join("\n- ") + "\n\n" : "Sin problemas detectados.\n\n"}Una vez confirmado NO podrás cambiar el equipo. ¿Confirmar equipo?`;
  if (!confirm(msg)) return;
  const lvl = b.level === "own" ? undefined : +b.level;
  const sets = team.map((m) => monToSet(sim, m, { level: lvl, mech: b.mech }));
  const elo = ((await getDoc(doc(db, "players", me()))).data() || {}).elo ?? 1000;
  await updateDoc(ref, { [s + "Sets"]: sets, [s + "Elo"]: elo });
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref); const d = snap.data();
    if (d.status === "picking" && d.aSets && d.bSets) tx.update(ref, { status: "active", seed: [0, 1, 2, 3].map(() => Math.floor(Math.random() * 65535)), startedAt: Date.now() });
  });
};
A["pvp-forfeit"] = async (el) => { if (!confirm("¿Rendirte? Perderás el combate.")) return; const ref = doc(db, "battles", el.dataset.id); const b = (await getDoc(ref)).data(); await updateDoc(ref, { status: "done", winner: sideOf(b) === "a" ? "b" : "a" }); };
A["pvp-timeout"] = async (el) => { const ref = doc(db, "battles", el.dataset.id); const b = (await getDoc(ref)).data(); await updateDoc(ref, { status: "done", winner: sideOf(b), timeout: true }); };
