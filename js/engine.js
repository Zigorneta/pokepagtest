// Motor de combate: envoltorio sobre @pkmn/sim (simulador de Pokémon Showdown) + IA + registro en español.
let simP = null;
export function loadSim() { return (simP ||= import("./vendor/sim.js")); }

export const MECHS = {
  none: { es: "Ninguna", fmt: "gen9customgame" },
  mega: { es: "Megaevolución", fmt: "gen9customgame" },
  z: { es: "Movimientos Z", fmt: "gen9customgame" },
  tera: { es: "Teracristalización", fmt: "gen9customgame" },
  dynamax: { es: "Dynamax", fmt: "gen8customgame" },
};

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Resuelve el slug de PokeAPI (p. ej. "deoxys-normal") a una especie del simulador.
export function resolveSpecies(sim, slug) {
  const { Dex, toID } = sim;
  let s = Dex.species.get(toID(slug));
  if (s.exists) return s;
  const parts = slug.split("-");
  while (parts.length > 1) {
    parts.pop();
    s = Dex.species.get(toID(parts.join("-")));
    if (s.exists) return s;
  }
  return Dex.species.get("ditto");
}

// Pokémon del juego -> set del simulador
export function monToSet(sim, mon, { level, mech } = {}) {
  const { Dex, toID } = sim;
  const dex = mech === "dynamax" ? Dex.forFormat("gen8customgame") : Dex;
  const sp = resolveSpecies({ Dex: dex, toID }, mon.species);
  const moves = (mon.moves || []).map((m) => toID(m)).filter((id) => dex.moves.get(id).exists);
  const ab = toID(mon.ability || "");
  const item = toID(mon.item || "");
  return {
    name: mon.nickname || mon.name,
    species: sp.name,
    item: dex.items.get(item).exists ? dex.items.get(item).name : "",
    ability: dex.abilities.get(ab).exists ? dex.abilities.get(ab).name : "",
    moves: moves.length ? moves : ["tackle"],
    nature: cap(mon.nature || "hardy"),
    gender: mon.gender === "male" ? "M" : mon.gender === "female" ? "F" : "",
    evs: { ...mon.evs },
    ivs: { ...mon.ivs },
    level: level || mon.level,
    shiny: !!mon.shiny,
    teraType: cap(mon.teraType || (mon.types && mon.types[0]) || "normal"),
    happiness: 255,
  };
}

// Avisos antes de confirmar el equipo (mecánica elegida y problemas)
export function teamWarnings(sim, team, mech) {
  const { Dex, toID } = sim;
  const out = [];
  if (mech === "mega") {
    const ok = team.filter((m) => { const it = Dex.items.get(toID(m.item || "")); return it.exists && it.megaStone && Object.values(it.megaStone).length; });
    if (!ok.length) out.push("Ningún Pokémon de tu equipo lleva una megapiedra: no podrás megaevolucionar. Equípalas desde la ficha de cada Pokémon.");
    team.forEach((m) => { const it = Dex.items.get(toID(m.item || "")); if (it.exists && it.megaStone) { const from = Object.keys(it.megaStone)[0]; const sp = resolveSpecies(sim, m.species); if (sp.name !== from) out.push(`${m.name} lleva ${it.name}, pero esa megapiedra es para ${from}.`); } });
  } else if (mech === "z") {
    const ok = team.filter((m) => { const it = Dex.items.get(toID(m.item || "")); return it.exists && it.zMove; });
    if (!ok.length) out.push("Ningún Pokémon de tu equipo lleva un cristal Z: no podrás usar movimientos Z.");
  } else if (mech === "dynamax") {
    const d8 = Dex.forFormat("gen8customgame");
    team.forEach((m) => { const sp = resolveSpecies({ Dex: d8, toID }, m.species); if (!d8.species.get(toID(m.species)).exists && sp.name === "Ditto" && toID(m.species) !== "ditto") out.push(`${m.name} no existe en la Gen 8 (Dynamax): se sustituirá por un Pokémon equivalente y puede comportarse distinto.`); });
  } else if (mech === "tera") {
    out.push("Cada Pokémon puede teracristalizarse una vez por combate (una sola vez por equipo).");
  }
  return out;
}

export class Duel {
  constructor(sim, { mech = "none", seed, p1, p2 }) {
    this.sim = sim; this.mech = mech;
    this.fmt = (MECHS[mech] || MECHS.none).fmt;
    this.names = { p1: p1.name, p2: p2.name };
    this.battle = new sim.Battle({ formatid: this.fmt, seed: seed || [1, 2, 3, 4].map(() => Math.floor(Math.random() * 65535)) });
    this.logPos = 0;
    this.battle.setPlayer("p1", { name: p1.name, team: sim.Teams.pack(p1.sets) });
    this.battle.setPlayer("p2", { name: p2.name, team: sim.Teams.pack(p2.sets) });
    // vista previa de equipos: se salta eligiendo el orden por defecto
    this.battle.makeChoices("default", "default");
  }
  get b() { return this.battle; }
  get ended() { return !!this.battle.ended; }
  get winnerSide() { if (!this.battle.ended) return null; const w = this.battle.winner; if (!w) return "tie"; return w === this.names.p1 && (this.names.p1 !== this.names.p2) ? "p1" : w === this.names.p2 ? "p2" : "p1"; }
  side(id) { return this.battle.sides[id === "p1" ? 0 : 1]; }
  request(id) { return this.side(id).activeRequest || null; }
  needsChoice(id) { const r = this.request(id); return !!r && !r.wait && !this.side(id).isChoiceDone(); }
  choose(id, input) {
    const ok = this.battle.choose(id, input);
    return ok;
  }
  // líneas nuevas del registro (solo las públicas)
  newLines() {
    const log = this.battle.log; const out = [];
    for (let i = this.logPos; i < log.length; i++) {
      const l = log[i];
      if (l.startsWith("|split|")) { i += 2; out.push(log[i]); continue; }
      out.push(l);
    }
    this.logPos = log.length;
    return out;
  }
  // Estado para dibujar la pantalla desde el punto de vista de `me`
  snapshot(me) {
    const foeId = me === "p1" ? "p2" : "p1";
    const pk = (p) => p && ({
      name: p.name, level: p.level, hp: p.hp, maxhp: p.maxhp, status: p.status || "", fainted: p.fainted,
      pct: p.maxhp ? Math.round((p.hp / p.maxhp) * 100) : 0, types: p.getTypes ? p.getTypes() : [], tera: p.terastallized || "", species: p.species.name, forme: p.species.forme || "", spriteid: p.species.spriteid || "",
      boosts: p.boosts, dyna: !!p.volatiles?.dynamax,
    });
    const s = this.side(me), f = this.side(foeId);
    return {
      turn: this.battle.turn, ended: this.ended,
      me: pk(s.active[0]), foe: pk(f.active[0]),
      party: s.pokemon.map((p, i) => ({ i: i + 1, name: p.name, pct: p.maxhp ? Math.round((p.hp / p.maxhp) * 100) : 0, fainted: p.fainted, active: p.isActive, status: p.status || "" })),
      foeLeft: f.pokemon.filter((p) => !p.fainted).length,
      req: this.request(me),
    };
  }
}

// ---------- IA ----------
export function aiChoose(duel, id) {
  const { Dex } = duel.sim;
  const req = duel.request(id);
  if (!req || req.wait) return null;
  const side = duel.side(id);
  const foe = duel.side(id === "p1" ? "p2" : "p1").active[0];
  const foeTypes = foe ? foe.getTypes() : ["Normal"];
  const best = (pokemon) => {
    // puntuación aproximada de un Pokémon frente al rival: HP restante + ventaja de tipo
    let sc = (pokemon.hp / pokemon.maxhp) * 50;
    for (const m of pokemon.moves || []) { const mv = Dex.moves.get(m); if (mv.category !== "Status" && mv.basePower) sc += Math.min(60, mv.basePower) * (2 ** Dex.getEffectiveness(mv.type, foeTypes)) / 4; }
    return sc;
  };
  if (req.forceSwitch) {
    const opts = side.pokemon.map((p, i) => ({ p, i })).filter(({ p }) => !p.fainted && !p.isActive);
    if (!opts.length) return "pass";
    opts.sort((a, b) => best(b.p) - best(a.p));
    return `switch ${opts[0].i + 1}`;
  }
  const act = req.active && req.active[0];
  if (!act) return "default";
  const me = side.active[0];
  const scored = [];
  act.moves.forEach((m, i) => {
    if (m.disabled || (m.pp !== undefined && m.pp <= 0)) return;
    const mv = Dex.moves.get(m.id);
    let sc;
    if (mv.category === "Status") sc = 8 + Math.random() * 20;
    else {
      const eff = foe ? 2 ** Dex.getEffectiveness(mv.type, foeTypes) : 1;
      const imm = foe ? Dex.getImmunity(mv.type, foeTypes) : true;
      const stab = me && me.getTypes().includes(mv.type) ? 1.5 : 1;
      sc = imm ? (mv.basePower || 40) * eff * stab * ((mv.accuracy === true ? 100 : mv.accuracy || 100) / 100) : 0;
    }
    scored.push({ i: i + 1, sc: sc * (0.85 + Math.random() * 0.3) });
  });
  if (!scored.length) return "move 1";
  scored.sort((a, b) => b.sc - a.sc);
  let pick = `move ${scored[0].i}`;
  if (duel.mech === "mega" && act.canMegaEvo) pick += " mega";
  else if (duel.mech === "z" && act.canZMove && Math.random() < 0.6) { const z = act.canZMove.findIndex((x, i) => x && i + 1 === scored[0].i); if (z >= 0) pick += " zmove"; }
  else if (duel.mech === "tera" && act.canTerastallize && Math.random() < 0.3) pick += " terastallize";
  else if (duel.mech === "dynamax" && act.canDynamax && Math.random() < 0.3) pick += " dynamax";
  return pick;
}

// ---------- Registro en español ----------
const STATUS_ES = { brn: "se quemó", par: "quedó paralizado", slp: "se durmió", frz: "se congeló", psn: "fue envenenado", tox: "fue gravemente envenenado" };
const STAT_ES = { atk: "Ataque", def: "Defensa", spa: "At. Esp.", spd: "Def. Esp.", spe: "Velocidad", accuracy: "Precisión", evasion: "Evasión" };
const WEATHER_ES = { RainDance: "Empieza a llover.", Sandstorm: "Se levanta una tormenta de arena.", SunnyDay: "El sol brilla intensamente.", Snow: "Empieza a nevar.", Hail: "Empieza a granizar.", none: "El clima vuelve a la normalidad." };
const who = (s) => s.split(": ").slice(1).join(": ") || s;

// moveEs: { id: nombreEs } (opcional). me/foe: etiquetas ("tu"/"el rival")
export function describeLines(lines, { me = "p1", moveEs = {}, toID }) {
  const out = [];
  const mvn = (n) => moveEs[toID(n)] || n;
  for (const l of lines) {
    if (!l || l[0] !== "|") continue;
    const a = l.slice(1).split("|");
    const k = a[0];
    if (k === "switch" || k === "drag") out.push(`${a[1].startsWith(me) ? "Sacas a" : "El rival saca a"} ${who(a[1])}.`);
    else if (k === "move") { if (!(a[4] || "").includes("[still]") && !(a[4] || "").includes("[from]lockedmove") ) out.push(`${who(a[1])} usó ${mvn(a[2])}.`); }
    else if (k === "-supereffective") out.push("¡Es muy eficaz!");
    else if (k === "-resisted") out.push("No es muy eficaz…");
    else if (k === "-immune") out.push(`No afecta a ${who(a[1])}…`);
    else if (k === "-crit") out.push("¡Golpe crítico!");
    else if (k === "-miss") out.push("¡El ataque falló!");
    else if (k === "faint") out.push(`¡${who(a[1])} se debilitó!`);
    else if (k === "-status") out.push(`${who(a[1])} ${STATUS_ES[a[2]] || a[2]}.`);
    else if (k === "-curestatus") out.push(`${who(a[1])} se curó del estado.`);
    else if (k === "-boost") out.push(`${STAT_ES[a[2]] || a[2]} de ${who(a[1])} sube${a[3] > 1 ? " mucho" : ""}.`);
    else if (k === "-unboost") out.push(`${STAT_ES[a[2]] || a[2]} de ${who(a[1])} baja${a[3] > 1 ? " mucho" : ""}.`);
    else if (k === "-weather") out.push(WEATHER_ES[a[1]] || "");
    else if (k === "-terastallize") out.push(`¡${who(a[1])} se teracristalizó al tipo ${a[2]}!`);
    else if (k === "-mega") out.push(`¡${who(a[1])} megaevolucionó!`);
    else if (k === "-burst") out.push(`¡${who(a[1])} ha liberado todo su poder!`);
    else if (k === "-zpower") out.push(`¡${who(a[1])} libera su poder Z!`);
    else if (k === "-start" && /dynamax/i.test(a[2] || "")) out.push(`¡${who(a[1])} se dynamaxea!`);
    else if (k === "-end" && /dynamax/i.test(a[2] || "")) out.push(`${who(a[1])} vuelve a su tamaño normal.`);
    else if (k === "cant") out.push(`${who(a[1])} no puede moverse.`);
    else if (k === "-ability" && a[3] && /Intimidate|intimidate/.test(a[2])) out.push(`${who(a[1])} intimida al rival.`);
    else if (k === "turn") out.push(`— Turno ${a[1]} —`);
    else if (k === "win") out.push(`Fin del combate.`);
  }
  return out.filter(Boolean);
}
