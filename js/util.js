export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const pretty = (slug) => cap(String(slug || "").replace(/-/g, " "));
export const money = (n) => `₽${Number(n || 0).toLocaleString("es-ES")}`;
const TYPES_ES = { normal: "Normal", fire: "Fuego", water: "Agua", electric: "Eléctrico", grass: "Planta", ice: "Hielo", fighting: "Lucha", poison: "Veneno", ground: "Tierra", flying: "Volador", psychic: "Psíquico", bug: "Bicho", rock: "Roca", ghost: "Fantasma", dragon: "Dragón", dark: "Siniestro", steel: "Acero", fairy: "Hada", stellar: "Astral" };
export const typeEs = (t) => TYPES_ES[String(t || "").toLowerCase()] || pretty(t);
