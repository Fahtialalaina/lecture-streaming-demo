import http from "node:http";
import { findBook } from "./catalog.js";
import { canRead } from "./access.js";

// Utilisateurs factices pour la démo (en vrai : session + base).
const USERS = {
  "token-awa": { id: "u1", country: "SN", subscription: { plan: "weekly", status: "paid", startedAt: new Date().toISOString() } },
  "token-expired": { id: "u2", country: "CI", subscription: { plan: "daily", status: "paid", startedAt: "2020-01-01T00:00:00Z" } },
};

export function handle(req, res) {
  const user = USERS[(req.headers.authorization || "").replace("Bearer ", "")];
  const m = req.url.match(/^\/books\/(\w+)\/read$/);
  if (m) {
    const book = findBook(m[1]);
    const access = canRead(user, book);
    if (!access.ok) return send(res, access.reason === "introuvable" ? 404 : 403, access);
    return send(res, 200, { url: `https://cdn.example/${book.id}?sig=demo` });
  }
  // Téléchargement pour lecture hors ligne (app mobile).
  const d = req.url.match(/^\/books\/(\w+)\/download$/);
  if (d) {
    const book = findBook(d[1]);
    if (!user || !book) return send(res, 404, { error: "not_found" });
    return send(res, 200, { url: `https://cdn.example/${book.id}/offline.epub?sig=demo`, ttlDays: 30 });
  }
  if (req.url === "/health") return send(res, 200, { ok: true });
  send(res, 404, { error: "not_found" });
}

function send(res, code, body) {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  http.createServer(handle).listen(3000, () => console.log("http://localhost:3000"));
}
