// Experiencia, niveles, movimientos al subir, aprendizaje y evolución.
import { api, speciesNameEs } from "./data.js?v=13";
import { STATS, MAX_EV_STAT, MAX_EV_TOTAL, MAX_LEVEL } from "./pokemon.js?v=13";

const GROWTH = {
  fast: (n) => 0.8 * n ** 3,
  "medium-fast": (n) => n ** 3,
  medium: (n) => n ** 3,
  "medium-slow": (n) => 1.2 * n ** 3 - 15 * n ** 2 + 100 * n - 140,
  slow: (n) => 1.25 * n ** 3,
  "slow-then-very-fast": (n) => (n <= 50 ? (n ** 3 * (100 - n)) / 50 : n <= 68 ? (n ** 3 * (150 - n)) / 100 : n <= 98 ? (n ** 3 * Math.floor((1911 - 10 * n) / 3)) / 500 : (n ** 3 * (160 - n)) / 100),
  "fast-then-very-slow": (n) => (n <= 15 ? n ** 3 * ((Math.floor((n + 1) / 3) + 24) / 50) : n <= 36 ? n ** 3 * ((n + 14) / 50) : n ** 3 * ((Math.floor(n / 2) + 32) / 50)),
};
export const expFor = (rate, n) => (n <= 1 ? 0 : Math.max(0, Math.floor((GROWTH[rate] || GROWTH["medium-fast"])(n))));

async function growthRate(mon) { return (await api(`pokemon-species/${mon.speciesId}`)).growth_rate.name; }

// Movimientos que se aprenden por nivel (grupo de versiones más reciente)
export async function levelMoves(mon) {
  const poke = await api(`pokemon/${mon.species}`);
  const out = [];
  for (const m of poke.moves) {
    const dets = m.version_group_details.filter((d) => d.move_learn_method.name === "level-up");
    if (!dets.length) continue;
    out.push({ name: m.move.name, lvl: dets[dets.length - 1].level_learned_at });
  }
  return out.sort((a, b) => a.lvl - b.lvl);
}

export async function relearnable(mon) {
  const all = await levelMoves(mon);
  return [...new Set(all.filter((x) => x.lvl <= mon.level).map((x) => x.name))].filter((n) => !mon.moves.includes(n));
}

// Experiencia que da derrotar a un rival
export function xpReward(foe, trainer) {
  const base = foe.baseExp ?? 60 + Math.round(foe.level / 2);
  return Math.max(1, Math.floor((base * foe.level) / 7 * (trainer ? 1.5 : 1)));
}

export function addEvs(mon, yieldEv) {
  const total = () => STATS.reduce((a, s) => a + mon.evs[s], 0);
  for (const [s, n] of Object.entries(yieldEv || {})) {
    const room = Math.min(MAX_EV_STAT - mon.evs[s], MAX_EV_TOTAL - total(), n);
    if (room > 0) mon.evs[s] += room;
  }
}

// Suma experiencia. Devuelve { levels: [niveles subidos], learned: [mov. aprendidos], pending: [mov. pendientes] }
export async function gainXp(mon, amount) {
  const rate = await growthRate(mon);
  if ((mon.xp || 0) < expFor(rate, mon.level)) mon.xp = expFor(rate, mon.level);
  mon.xp += amount;
  const res = { levels: [], learned: [], pending: [] };
  let moves = null;
  while (mon.level < MAX_LEVEL && mon.xp >= expFor(rate, mon.level + 1)) {
    mon.level++; res.levels.push(mon.level);
    moves ||= await levelMoves(mon);
    for (const m of moves.filter((x) => x.lvl === mon.level)) {
      if (mon.moves.includes(m.name) || (mon.learn || []).includes(m.name)) continue;
      if (mon.moves.length < 4) { mon.moves.push(m.name); res.learned.push(m.name); }
      else { (mon.learn ||= []).push(m.name); res.pending.push(m.name); }
    }
  }
  if (mon.level >= MAX_LEVEL) mon.xp = Math.min(mon.xp, expFor(rate, MAX_LEVEL));
  return res;
}
export async function setLevel(mon, level) { // para caramelos raros
  const rate = await growthRate(mon);
  return gainXp(mon, Math.max(0, expFor(rate, level) - (mon.xp || 0)));
}

export async function xpInfo(mon) {
  const rate = await growthRate(mon);
  const cur = Math.max(mon.xp || 0, expFor(rate, mon.level));
  return { rate, cur, next: mon.level >= MAX_LEVEL ? null : expFor(rate, mon.level + 1), floor: expFor(rate, mon.level) };
}

// ---------- Evolución ----------
// Devuelve opciones: { toSlug, toSpeciesId, trigger: 'level'|'item'|'trade', item?, ready, why }
export async function evolutionOptions(mon, { bag = {}, tradeEvent = false } = {}) {
  const species = await api(`pokemon-species/${mon.speciesId}`);
  const chain = await api(species.evolution_chain.url);
  const find = (node) => (node.species.name === species.name ? node : node.evolves_to.map(find).find(Boolean));
  const node = find(chain.chain);
  const out = [];
  if (!node) return out;
  for (const next of node.evolves_to) {
    for (const d of next.evolution_details) {
      const trig = d.trigger?.name;
      const base = { toSlug: next.species.name };
      let ok = true; const why = [];
      if (d.gender && ((d.gender === 1 && mon.gender !== "female") || (d.gender === 2 && mon.gender !== "male"))) continue;
      if (d.held_item && trig !== "trade" && mon.item !== d.held_item.name) { ok = false; why.push(`debe llevar ${d.held_item.name}`); }
      if (d.known_move && !mon.moves.includes(d.known_move.name)) { ok = false; why.push(`debe saber ${d.known_move.name}`); }
      if (d.known_move_type && !mon.types.includes(d.known_move_type.name) && false) ok = false;
      if (trig === "use-item" && d.item) out.push({ ...base, trigger: "item", item: d.item.name, ready: ok && !!bag[d.item.name], why: why.concat(bag[d.item.name] ? [] : [`necesitas ${d.item.name}`]) });
      else if (trig === "trade") out.push({ ...base, trigger: "trade", item: d.held_item?.name || null, ready: tradeEvent && (!d.held_item || mon.item === d.held_item.name), why: ["solo por intercambio (o con Cable Unión)"] });
      else if (trig === "level-up") {
        const lvl = d.min_level ?? ((d.location || d.party_species || d.needs_overworld_rain || d.relative_physical_stats != null || d.known_move_type || d.turn_upside_down) ? 36 : 1);
        if (mon.level < lvl) { ok = false; why.push(`nivel ${lvl}`); }
        out.push({ ...base, trigger: "level", ready: ok, why, special: !d.min_level && lvl === 36 });
      }
    }
  }
  return out;
}

export async function evolve(mon, toSlug, consumeItem = null) {
  const poke = await api(`pokemon/${toSlug}`);
  const species = await api(poke.species.url);
  const oldAbilities = (await api(`pokemon/${mon.species}`)).abilities;
  const idx = oldAbilities.findIndex((a) => a.ability.name === mon.ability);
  const keep = poke.abilities.find((a) => a.ability.name === mon.ability);
  const pick = keep || poke.abilities[Math.min(Math.max(idx, 0), poke.abilities.length - 1)];
  mon.speciesId = species.id; mon.formId = poke.id; mon.species = poke.name;
  if (mon.name === mon.nickname) mon.nickname = null;
  mon.name = speciesNameEs(species);
  mon.types = poke.types.map((t) => t.type.name);
  mon.ability = pick.ability.name; mon.abilityHidden = pick.is_hidden;
  mon.legend = !!(species.is_legendary || species.is_mythical);
  mon.baseExp = poke.base_experience ?? mon.baseExp;
  mon.yieldEv = Object.fromEntries(poke.stats.filter((x) => x.effort).map((x) => [{ hp: "hp", attack: "atk", defense: "def", "special-attack": "spa", "special-defense": "spd", speed: "spe" }[x.stat.name], x.effort]));
  if (consumeItem && mon.item === consumeItem) mon.item = null;
  return mon;
}
