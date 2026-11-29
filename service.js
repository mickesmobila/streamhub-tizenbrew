/* StreamHub TizenBrew-tjänst: öppnar installerade appar (t.ex. Netflix) på TV:n.
 * Hittar appen på själva TV:n via dess namn, så inga app-ID:n gissas.
 * Skrivet i ES5 eftersom äldre TV-modeller kör Node 4. */
var http = require("http");
var parseUrl = require("url").parse;
var PORT = 8093;
var ALLOWED_ORIGIN = "https://mystreamhub.lovable.app";

function norm(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }

function reply(res, origin, status, body) {
  var headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Private-Network": "true"
  };
  if (origin === ALLOWED_ORIGIN) headers["Access-Control-Allow-Origin"] = origin;
  res.writeHead(status, headers);
  res.end(body ? JSON.stringify(body) : "");
}

var server = http.createServer(function (req, res) {
  var origin = req.headers.origin;
  if (req.method === "OPTIONS") { reply(res, origin, 204, null); return; }
  // Bara StreamHub får be TV:n öppna appar.
  if (origin !== ALLOWED_ORIGIN) { reply(res, origin, 403, { ok: false, reason: "origin" }); return; }
  var url = parseUrl(req.url, true);
  if (url.pathname === "/ping") { reply(res, origin, 200, { ok: true }); return; }
  if (url.pathname !== "/launch") { reply(res, origin, 404, { ok: false, reason: "path" }); return; }
  var wanted = String(url.query.names || "").split("|").map(norm).filter(function (n) { return n.length > 0; });
  if (!wanted.length) { reply(res, origin, 400, { ok: false, reason: "names" }); return; }
  var done = false;
  function finish(status, body) { if (done) return; done = true; reply(res, origin, status, body); }
  try {
    tizen.application.getAppsInfo(function (apps) {
      var match = null;
      for (var w = 0; w < wanted.length && !match; w++) {
        for (var i = 0; i < apps.length; i++) {
          if (norm(apps[i].name) === wanted[w] && apps[i].show !== false) { match = apps[i]; break; }
        }
      }
      if (!match) { finish(404, { ok: false, reason: "not-installed" }); return; }
      try {
        tizen.application.launch(match.id,
          function () { finish(200, { ok: true, app: match.name }); },
          function () { finish(500, { ok: false, reason: "launch-failed" }); });
      } catch (e) { finish(500, { ok: false, reason: "launch-failed" }); }
    }, function () { finish(500, { ok: false, reason: "apps-unavailable" }); });
  } catch (e) { finish(500, { ok: false, reason: "apps-unavailable" }); }
});
server.on("error", function () { /* Porten används redan av en tidigare start; den fortsätter svara. */ });
server.listen(PORT, "127.0.0.1");
