export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const pretty = (slug) => cap(String(slug || "").replace(/-/g, " "));
export const money = (n) => `₽${Number(n || 0).toLocaleString("es-ES")}`;
