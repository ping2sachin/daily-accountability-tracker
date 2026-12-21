// Pure helpers (DOM lookup, escaping, dates, download). No state.
export function createUtils(ctx) {
  const { day } = ctx;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const round = (v, d = 0) => { const f = 10 ** d; return Math.round(v * f) / f; };

  function todayKey() { return dateKey(new Date()); }
  function dateKey(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function addDays(key, n) {
    const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() + n); return dateKey(d);
  }
  function prettyDate(key) {
    return new Date(`${key}T12:00:00`).toLocaleDateString(undefined,
      { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  function download(filename, text, type = "text/plain") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return { todayKey, dateKey, addDays, prettyDate, download, $, esc, clamp01, round };
}
