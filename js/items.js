// Catálogo de objetos, precios y efectos.
import { api, typeNameEs } from "./data.js?v=11";
import * as P from "./pokemon.js?v=11";
import { setLevel } from "./progress.js?v=11";
import { pretty } from "./util.js?v=11";

const TYPES = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
const MEGA = ["abomasite", "absolite", "aerodactylite", "aggronite", "alakazite", "altarianite", "ampharosite", "audinite", "banettite", "beedrillite", "blastoisinite", "blazikenite", "cameruptite", "charizardite-x", "charizardite-y", "diancite", "galladite", "garchompite", "gardevoirite", "gengarite", "glalitite", "gyaradosite", "heracronite", "houndoominite", "kangaskhanite", "latiasite", "latiosite", "lopunnite", "lucarionite", "manectite", "mawilite", "medichamite", "metagrossite", "mewtwonite-x", "mewtwonite-y", "pidgeotite", "pinsirite", "sablenite", "salamencite", "sceptilite", "scizorite", "sharpedonite", "slowbronite", "steelixite", "swampertite", "tyranitarite", "venusaurite"];
const ZC = ["buginium-z", "darkinium-z", "dragonium-z", "eevium-z", "electrium-z", "fairium-z", "fightinium-z", "firium-z", "flyinium-z", "ghostium-z", "grassium-z", "groundium-z", "icium-z", "incinium-z", "kommonium-z", "lunalium-z", "lycanium-z", "marshadium-z", "mewnium-z", "mimikium-z", "normalium-z", "pikanium-z", "pikashunium-z", "poisonium-z", "primarium-z", "psychium-z", "rockium-z", "snorlium-z", "solganium-z", "steelium-z", "tapunium-z", "ultranecrozium-z", "waterium-z", "aloraichium-z", "decidium-z"];
const EVO = ["fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone", "sun-stone", "shiny-stone", "dusk-stone", "dawn-stone", "ice-stone", "kings-rock", "metal-coat", "dragon-scale", "upgrade", "dubious-disc", "protector", "electirizer", "magmarizer", "reaper-cloth", "razor-claw", "razor-fang", "deep-sea-tooth", "deep-sea-scale", "prism-scale", "sweet-apple", "tart-apple", "cracked-pot", "chipped-pot", "black-augurite", "peat-block", "auspicious-armor", "malicious-armor", "linking-cord", "oval-stone", "sachet", "whipped-dream"];
const HELD = ["leftovers", "focus-sash", "choice-band", "choice-specs", "choice-scarf", "life-orb", "assault-vest", "expert-belt", "eviolite", "sitrus-berry", "lum-berry", "shell-bell", "rocky-helmet", "heavy-duty-boots", "weakness-policy", "air-balloon", "black-sludge", "muscle-band", "wise-glasses", "scope-lens", "quick-claw", "bright-powder", "charcoal", "mystic-water", "miracle-seed", "magnet", "never-melt-ice", "black-belt", "poison-barb", "soft-sand", "sharp-beak", "twisted-spoon", "silk-scarf", "spell-tag", "dragon-fang", "black-glasses", "silver-powder", "hard-stone", "fairy-feather"];
const TMS = ["earthquake", "ice-beam", "flamethrower", "thunderbolt", "surf", "psychic", "shadow-ball", "dark-pulse", "close-combat", "swords-dance", "protect", "substitute", "stealth-rock", "u-turn", "volt-switch", "toxic", "will-o-wisp", "thunder-wave", "rock-slide", "dragon-claw", "energy-ball", "focus-blast", "sludge-bomb", "stone-edge", "x-scissor", "iron-head", "play-rough", "hydro-pump", "fire-blast", "blizzard", "calm-mind", "bulk-up", "dragon-dance", "recover", "roost", "leech-seed", "spikes", "trick-room", "knock-off", "brave-bird", "flare-blitz", "wild-charge", "outrage", "giga-drain", "moonblast", "hyper-beam", "giga-impact", "rest", "sleep-talk", "hone-claws"];
const NAT = Object.keys(P.NATURES);

export const CATS = [
  { id: "aventura", es: "Aventura", help: "Poké Balls para capturar Pokémon salvajes. Mejores balls = más probabilidad de captura.", items: [
    { id: "poke-ball", price: 100, ball: 1 }, { id: "great-ball", price: 250, ball: 1.5 }, { id: "ultra-ball", price: 500, ball: 2 },
    { id: "premier-ball", price: 100, ball: 1 }, { id: "net-ball", price: 400, ball: 1.5 }, { id: "dusk-ball", price: 400, ball: 1.5 }, { id: "quick-ball", price: 700, ball: 1.5 },
    { id: "master-ball", price: 100000, ball: 255 }] },
  { id: "equipo", es: "Objetos para llevar", help: "Cada Pokémon puede llevar 1 objeto en combate. Equípalo desde su ficha.", items: HELD.map((id) => ({ id, price: 2000, held: true })) },
  { id: "mega", es: "Megapiedras", help: "Solo sirven con la mecánica Megaevolución y para el Pokémon al que corresponden.", items: MEGA.map((id) => ({ id, price: 8000, held: true })) },
  { id: "z", es: "Cristales Z", help: "Para los movimientos Z (mecánica Cristales Z).", items: ZC.map((id) => ({ id, price: 6000, held: true })) },
  { id: "tera", es: "Teralitos", help: "Cambian el teratipo de un Pokémon (consume 1).", items: TYPES.map((t) => ({ id: "tera-" + t, price: 3000, custom: { tera: t } })) },
  { id: "mt", es: "MT (discos)", help: "Enseñan un movimiento a un Pokémon compatible (un solo uso).", items: TMS.map((m) => ({ id: "tm:" + m, price: 3000, custom: { tm: m } })) },
  { id: "build", es: "Mejoras", help: "Vitaminas (+10 EVs), caramelos raros (+1 nivel), mentas (cambian la naturaleza) y cápsulas de habilidad.", items: [
    ...[["hp-up", "hp"], ["protein", "atk"], ["iron", "def"], ["calcium", "spa"], ["zinc", "spd"], ["carbos", "spe"]].map(([id, vit]) => ({ id, price: 1000, vit })),
    { id: "rare-candy", price: 3000, candy: true }, { id: "ability-capsule", price: 5000 }, { id: "ability-patch", price: 20000 },
    ...NAT.map((n) => ({ id: "mint:" + n, price: 2000, custom: { mint: n } }))] },
  { id: "evo", es: "Evolución", help: "Piedras y objetos para evolucionar a Pokémon que los necesitan. El Cable Unión evoluciona a los que evolucionan por intercambio.", items: EVO.map((id) => ({ id, price: 2500, held: true, evo: true })) },
  { id: "cria", es: "Cría", help: "Se llevan equipados en los padres de la guardería.", items: [
    { id: "everstone", price: 500, held: true }, { id: "destiny-knot", price: 1500, held: true }] },
];
const ALL = new Map(CATS.flatMap((c) => c.items.map((i) => [i.id, { ...i, cat: c.id }])));
export const itemInfo = (id) => ALL.get(id);
export const priceOf = (id, config) => (config.prices && config.prices[id]) ?? ALL.get(id)?.price ?? 1000;

const nameCache = new Map();
const esName = (names) => (names.find((x) => x.language.name === "es") || names.find((x) => x.language.name === "en") || {}).name;
export async function itemName(id) {
  if (nameCache.has(id)) return nameCache.get(id);
  let n;
  if (id.startsWith("tera-")) n = "Teralito " + (await typeNameEs(id.slice(5)).catch(() => id.slice(5)));
  else if (id.startsWith("tm:")) { try { n = "MT: " + esName((await api("move/" + id.slice(3))).names); } catch { n = "MT: " + pretty(id.slice(3)); } }
  else if (id.startsWith("mint:")) n = "Menta " + P.natureText(id.slice(5)).split(" ")[0];
  else { try { n = esName((await api("item/" + id)).names); } catch { /* sin datos */ } n ||= pretty(id); }
  nameCache.set(id, n); return n;
}
const SPR = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/";
export const itemIcon = (id) => id.startsWith("tera-") ? `${SPR}${id.slice(5)}-tera-shard.png` : id.startsWith("tm:") ? `${SPR}tm-normal.png` : id.startsWith("mint:") ? `${SPR}${id.slice(5)}-mint.png` : `${SPR}${id}.png`;

export const bagCount = (save, id) => save.items?.[id] || 0;
export function bagAdd(save, id, n = 1) { save.items ||= {}; save.items[id] = (save.items[id] || 0) + n; if (save.items[id] <= 0) delete save.items[id]; }

// Usa un objeto consumible sobre un Pokémon. Lanza Error con el motivo si no se puede.
export async function useItem(save, mon, id) {
  const it = ALL.get(id); if (!it) throw new Error("Objeto desconocido.");
  if (!bagCount(save, id)) throw new Error("No tienes ese objeto.");
  let msg;
  if (it.vit) {
    const tot = P.STATS.reduce((a, s) => a + mon.evs[s], 0);
    if (mon.evs[it.vit] >= P.MAX_EV_STAT) throw new Error("Esa estadística ya tiene el máximo de EVs (252).");
    if (tot >= P.MAX_EV_TOTAL) throw new Error("Ya tiene el máximo de EVs en total (510).");
    const n = Math.min(10, P.MAX_EV_STAT - mon.evs[it.vit], P.MAX_EV_TOTAL - tot); mon.evs[it.vit] += n; msg = `Sube ${n} EVs de ${P.STAT_ES[it.vit]}.`;
  } else if (it.candy) {
    if (mon.level >= P.MAX_LEVEL) throw new Error("Ya está al nivel máximo.");
    const r = await setLevel(mon, mon.level + 1); msg = `¡Sube al nivel ${mon.level}!` + (r.learned.length ? ` Aprende ${r.learned.join(", ")}.` : "") + (r.pending.length ? " Quiere aprender movimientos nuevos (míralo en su ficha)." : "");
  } else if (it.custom?.mint) {
    if (mon.nature === it.custom.mint) throw new Error("Ya tiene esa naturaleza."); mon.nature = it.custom.mint; msg = `Su naturaleza ahora es ${P.natureText(mon.nature)}.`;
  } else if (it.custom?.tera) {
    if (mon.teraType === it.custom.tera) throw new Error("Ya tiene ese teratipo."); mon.teraType = it.custom.tera; msg = `Su teratipo ahora es ${pretty(mon.teraType)}.`;
  } else if (it.custom?.tm) {
    const move = it.custom.tm;
    if (mon.moves.includes(move)) throw new Error("Ya conoce ese movimiento.");
    const poke = await api("pokemon/" + mon.species);
    if (!poke.moves.some((m) => m.move.name === move && m.version_group_details.some((d) => d.move_learn_method.name === "machine" || d.move_learn_method.name === "tutor"))) throw new Error("Este Pokémon no puede aprender ese movimiento.");
    if (mon.moves.length >= 4) { (mon.learn ||= []).push(move); msg = "Quiere aprender el movimiento: elige cuál olvidar más abajo."; } else { mon.moves.push(move); msg = "¡Ha aprendido el movimiento!"; }
  } else if (id === "ability-capsule" || id === "ability-patch") {
    const poke = await api("pokemon/" + mon.species);
    const normal = poke.abilities.filter((a) => !a.is_hidden), hidden = poke.abilities.find((a) => a.is_hidden);
    if (id === "ability-capsule") {
      if (normal.length < 2) throw new Error("Solo tiene una habilidad normal."); if (mon.abilityHidden) throw new Error("La habilidad oculta no se cambia con cápsula.");
      mon.ability = normal.find((a) => a.ability.name !== mon.ability).ability.name; msg = "Habilidad cambiada.";
    } else { if (!hidden) throw new Error("No tiene habilidad oculta."); if (mon.abilityHidden) throw new Error("Ya tiene la habilidad oculta."); mon.ability = hidden.ability.name; mon.abilityHidden = true; msg = "¡Tiene su habilidad oculta!"; }
  } else throw new Error("Este objeto no se usa así: si es para llevar, equípalo; si es de evolución, se usa desde la sección de evolución.");
  bagAdd(save, id, -1);
  return msg;
}
