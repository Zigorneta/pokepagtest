// Acceso a PokeAPI con caché (memoria + IndexedDB) para no repetir peticiones.
const BASE = "https://pokeapi.co/api/v2/";
const mem = new Map();
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open("pokeitb-cache", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}
async function idbGet(key) {
  const db = await openDB();
  if (!db) return undefined;
  return new Promise((resolve) => {
    const r = db.transaction("kv").objectStore("kv").get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => resolve(undefined);
  });
}
async function idbSet(key, val) {
  const db = await openDB();
  if (!db) return;
  try { db.transaction("kv", "readwrite").objectStore("kv").put(val, key); } catch { /* sin caché */ }
}

export async function api(path) {
  const url = path.startsWith("http") ? path : BASE + path;
  if (mem.has(url)) return mem.get(url);
  const p = (async () => {
    const cached = await idbGet(url);
    if (cached) return cached;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`PokeAPI ${res.status} en ${path}`);
    const json = await res.json();
    idbSet(url, json);
    return json;
  })();
  mem.set(url, p);
  try { return await p; } catch (e) { mem.delete(url); throw e; }
}

const pickLang = (names, lang = "es") =>
  (names.find((n) => n.language.name === lang) || names.find((n) => n.language.name === "en") || {}).name;

export const speciesNameEs = (species) => pickLang(species.names) || species.name;
export const moveNameEs = async (slug) => pickLang((await api(`move/${slug}`)).names) || slug;
export const moveDescEs = async (slug) => {
  const m = await api(`move/${slug}`);
  const f = [...(m.flavor_text_entries || [])].reverse().find((x) => x.language.name === "es");
  return f ? f.flavor_text.replace(/\s+/g, " ").trim() : "";
};
export const abilityNameEs = async (slug) => pickLang((await api(`ability/${slug}`)).names) || slug;
export const typeNameEs = async (slug) => pickLang((await api(`type/${slug}`)).names) || slug;

// ---- Evoluciones: texto legible de cómo evoluciona ----
function evoCondition(d) {
  const parts = [];
  const trig = d.trigger?.name;
  if (trig === "trade") parts.push(d.held_item ? `intercambio llevando ${d.held_item.name}` : "por intercambio");
  else if (trig === "use-item" && d.item) parts.push(`usando el objeto ${d.item.name}`);
  else if (d.min_level) parts.push(`al nivel ${d.min_level}`);
  else if (trig === "level-up") parts.push("al subir de nivel");
  else if (trig) parts.push(`(${trig})`);
  if (d.min_happiness) parts.push(`con amistad ≥ ${d.min_happiness}`);
  if (d.min_affection) parts.push(`con afecto ≥ ${d.min_affection}`);
  if (d.time_of_day) parts.push(d.time_of_day === "day" ? "de día" : d.time_of_day === "night" ? "de noche" : `(${d.time_of_day})`);
  if (d.known_move) parts.push(`sabiendo ${d.known_move.name}`);
  if (d.known_move_type) parts.push(`sabiendo un movimiento de tipo ${d.known_move_type.name}`);
  if (d.location) parts.push(`en ${d.location.name}`);
  if (d.held_item && trig !== "trade") parts.push(`llevando ${d.held_item.name}`);
  if (d.gender === 1) parts.push("solo hembras");
  if (d.gender === 2) parts.push("solo machos");
  if (d.needs_overworld_rain) parts.push("con lluvia");
  if (d.relative_physical_stats !== null && d.relative_physical_stats !== undefined) parts.push("según sus estadísticas de Ataque/Defensa");
  if (d.party_species) parts.push(`con ${d.party_species.name} en el equipo`);
  return parts.join(", ") || "condición especial";
}

export async function evolutionLines(speciesId) {
  const species = await api(`pokemon-species/${speciesId}`);
  const chain = await api(species.evolution_chain.url);
  const lines = [];
  const walk = async (node) => {
    const from = await api(`pokemon-species/${node.species.name}`);
    for (const next of node.evolves_to) {
      const to = await api(`pokemon-species/${next.species.name}`);
      const how = next.evolution_details.map(evoCondition).join(" — o — ");
      lines.push({ from: speciesNameEs(from), to: speciesNameEs(to), how, fromSlug: node.species.name, toSlug: next.species.name });
      await walk(next);
    }
  };
  await walk(chain.chain);
  return lines;
}
