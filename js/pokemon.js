// Lógica de Pokémon: naturalezas, estadísticas (fórmula de 9.ª gen), IVs, EVs, género y creación.
import { api, speciesNameEs } from "./data.js?v=13";

export const STATS = ["hp", "atk", "def", "spa", "spd", "spe"];
export const STAT_ES = { hp: "PS", atk: "Ataque", def: "Defensa", spa: "At. Esp.", spd: "Def. Esp.", spe: "Velocidad" };
export const MAX_EV_STAT = 252;
export const MAX_EV_TOTAL = 510;
export const MAX_LEVEL = 100;

// [sube, baja] — null/null = neutra. Nombre en español.
export const NATURES = {
  hardy: { es: "Fuerte", up: null, down: null },
  lonely: { es: "Huraña", up: "atk", down: "def" },
  brave: { es: "Audaz", up: "atk", down: "spe" },
  adamant: { es: "Firme", up: "atk", down: "spa" },
  naughty: { es: "Pícara", up: "atk", down: "spd" },
  bold: { es: "Osada", up: "def", down: "atk" },
  docile: { es: "Dócil", up: null, down: null },
  relaxed: { es: "Plácida", up: "def", down: "spe" },
  impish: { es: "Agitada", up: "def", down: "spa" },
  lax: { es: "Floja", up: "def", down: "spd" },
  timid: { es: "Miedosa", up: "spe", down: "atk" },
  hasty: { es: "Activa", up: "spe", down: "def" },
  serious: { es: "Seria", up: null, down: null },
  jolly: { es: "Alegre", up: "spe", down: "spa" },
  naive: { es: "Ingenua", up: "spe", down: "spd" },
  modest: { es: "Modesta", up: "spa", down: "atk" },
  mild: { es: "Afable", up: "spa", down: "def" },
  quiet: { es: "Mansa", up: "spa", down: "spe" },
  bashful: { es: "Tímida", up: null, down: null },
  rash: { es: "Alocada", up: "spa", down: "spd" },
  calm: { es: "Serena", up: "spd", down: "atk" },
  gentle: { es: "Amable", up: "spd", down: "def" },
  sassy: { es: "Grosera", up: "spd", down: "spe" },
  careful: { es: "Cauta", up: "spd", down: "spa" },
  quirky: { es: "Rara", up: null, down: null },
};

export function natureText(key) {
  const n = NATURES[key];
  if (!n) return "";
  if (!n.up) return `${n.es} (neutra)`;
  return `${n.es} (+${STAT_ES[n.up]}, −${STAT_ES[n.down]})`;
}

export function calcStat(stat, base, iv, ev, level, nature) {
  const core = Math.floor(((2 * base + iv + Math.floor(ev / 4)) * level) / 100);
  if (stat === "hp") return base === 1 ? 1 : core + level + 10; // Shedinja
  const n = NATURES[nature] || {};
  const mult = n.up === stat ? 1.1 : n.down === stat ? 0.9 : 1;
  return Math.floor((core + 5) * mult);
}

export function calcStats(baseStats, ivs, evs, level, nature) {
  const out = {};
  for (const s of STATS) out[s] = calcStat(s, baseStats[s], ivs[s], evs[s], level, nature);
  return out;
}

export const rand = (n) => Math.floor(Math.random() * n);
export const randomIVs = () => Object.fromEntries(STATS.map((s) => [s, rand(32)]));
export const zeroEVs = () => Object.fromEntries(STATS.map((s) => [s, 0]));
export const newId = () => crypto.randomUUID();

export function validEVs(evs) {
  const vals = STATS.map((s) => evs[s]);
  return vals.every((v) => v >= 0 && v <= MAX_EV_STAT) && vals.reduce((a, b) => a + b, 0) <= MAX_EV_TOTAL;
}

// Ultraentes (números de la Pokédex nacional)
const ULTRA_BEASTS = new Set([793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806]);

const STAT_API = { hp: "hp", attack: "atk", defense: "def", "special-attack": "spa", "special-defense": "spd", speed: "spe" };

export function baseStatsOf(pokemonJson) {
  const out = {};
  for (const s of pokemonJson.stats) out[STAT_API[s.stat.name]] = s.base_stat;
  return out;
}

function pickMoves(pokemonJson, level) {
  const learn = [];
  for (const m of pokemonJson.moves) {
    const dets = m.version_group_details.filter((d) => d.move_learn_method.name === "level-up");
    if (!dets.length) continue;
    const d = dets[dets.length - 1]; // el grupo de versiones más reciente
    if (d.level_learned_at <= level) learn.push({ name: m.move.name, lvl: d.level_learned_at });
  }
  learn.sort((a, b) => a.lvl - b.lvl);
  return learn.slice(-4).map((x) => x.name);
}

function rollGender(genderRate) {
  if (genderRate === -1) return "none";
  return Math.random() * 8 < genderRate ? "female" : "male";
}

/**
 * Crea un Pokémon nuevo con datos reales de PokeAPI.
 * opts: { speciesId, level, nature?, shinyOdds? }
 */
export async function createMon({ speciesId, level, nature, shinyOdds = 4096, owner = null, pokeKey = null, formLabel = "", ivMin = 0 }) {
  const [poke, species] = await Promise.all([api(`pokemon/${pokeKey || speciesId}`), api(`pokemon-species/${speciesId}`)]);
  const abilities = poke.abilities;
  const normal = abilities.filter((a) => !a.is_hidden);
  const hidden = abilities.filter((a) => a.is_hidden);
  const useHidden = hidden.length > 0 && Math.random() < 0.05;
  const abilityPick = useHidden ? hidden[0] : normal[rand(normal.length)];
  const natureKeys = Object.keys(NATURES);
  const types = poke.types.map((t) => t.type.name);
  return {
    uid: newId(),
    speciesId,
    formId: poke.id,
    species: poke.name,
    name: speciesNameEs(species) + formLabel,
    baseExp: poke.base_experience ?? null,
    yieldEv: Object.fromEntries(poke.stats.filter((x) => x.effort).map((x) => [STAT_API[x.stat.name], x.effort])),
    nickname: null,
    level,
    xp: 0,
    learn: [],
    nature: nature || natureKeys[rand(natureKeys.length)],
    gender: rollGender(species.gender_rate),
    shiny: rand(shinyOdds) === 0,
    ability: abilityPick.ability.name,
    abilityHidden: useHidden,
    ivs: Object.fromEntries(STATS.map((st) => [st, Math.max(ivMin, rand(32))])),
    evs: zeroEVs(),
    moves: pickMoves(poke, level),
    item: null,
    teraType: types[rand(types.length)],
    types,
    legend: !!(species.is_legendary || species.is_mythical),
    ultraBeast: ULTRA_BEASTS.has(speciesId),
    owner,
    caughtAt: Date.now(),
  };
}

// Reglas de equipo: 6 máx., sin repetir especie, 1 legendario/singular máx., 1 Ultraente máx.
export function teamError(team, mon) {
  if (team.length >= 6) return "El equipo ya tiene 6 Pokémon.";
  if (team.some((m) => m.speciesId === mon.speciesId)) return "No puedes tener dos Pokémon de la misma especie en el equipo.";
  if (mon.legend && team.some((m) => m.legend)) return "Solo puedes llevar 1 legendario (o singular) en el equipo.";
  if (mon.ultraBeast && team.some((m) => m.ultraBeast)) return "Solo puedes llevar 1 Ultraente en el equipo.";
  return null;
}

export const spriteUrl = (id, shiny = false) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${shiny ? "shiny/" : ""}${id}.png`;
export const artUrl = (id, shiny = false) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${shiny ? "shiny/" : ""}${id}.png`;

export const GENDER_ICON = { male: "♂", female: "♀", none: "" };
