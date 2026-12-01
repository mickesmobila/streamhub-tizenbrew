/* StreamHub TizenBrew-tjänst: öppnar installerade appar (t.ex. Netflix) på TV:n.
 * TizenBrew saknar behörighet att lista appar, så tjänsten startar i första hand via
 * Samsungs egen appstartare (127.0.0.1:8001) med kända app-ID:n som StreamHub skickar,
 * därefter via tizen.application, och sist via appnamn om TV:n tillåter att appar listas.
 * När den öppnade appen stängs (t.ex. Netflix avslutas) visas StreamHub igen.
 * Skrivet i ES5 eftersom äldre TV-modeller kör Node 4. */
var http = require("http");
var parseUrl = require("url").parse;
var VERSION = "1.3.0";
var PORT = 8093;
var REST_PORT = typeof __STREAMHUB_REST_PORT__ === "number" ? __STREAMHUB_REST_PORT__ : 8001;
var ALLOWED_ORIGIN = "https://mystreamhub.lovable.app";
var WATCH_MS = typeof __STREAMHUB_WATCH_MS__ === "number" ? __STREAMHUB_WATCH_MS__ : 2000;
var ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

function norm(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function list(value, max) {
  return String(value || "").split("|").filter(function (v) { return v.length > 0; }).slice(0, max);
}
function ids(value) { return list(value, 4).filter(function (v) { return ID_PATTERN.test(v); }); }
function errName(e) { return e && (e.name || e.code || e.message) ? String(e.name || e.code || e.message).slice(0, 40) : "error"; }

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

/* Samsung Smart View REST: GET visar om appen finns, POST startar den. */
function rest(method, id, done) {
  var finished = false;
  function end(status, body) { if (finished) return; finished = true; done(status, body); }
  var req = http.request({ host: "127.0.0.1", port: REST_PORT, method: method, path: "/api/v2/applications/" + id }, function (res) {
    var chunks = "";
    res.on("data", function (c) { chunks += c; });
    res.on("end", function () { end(res.statusCode || 0, chunks); });
  });
  req.on("error", function (e) { end(0, errName(e)); });
  req.setTimeout(2500, function () { req.abort(); end(0, "timeout"); });
  req.end();
}
function installedViaRest(id, done) {
  rest("GET", id, function (status, body) {
    var info = null;
    try { info = JSON.parse(body); } catch (e) {}
    done(status === 200 && info && info.id ? null : "rest-" + (status || body), info);
  });
}

function statusViaRest(id, done) {
  rest("GET", id, function (status, body) {
    var info = null;
    try { info = JSON.parse(body); } catch (e) {}
    done(status === 200 && info && typeof info.running === "boolean" ? info : null);
  });
}

function tizenApp() { return typeof tizen !== "undefined" && tizen && tizen.application ? tizen.application : null; }
function findByName(names, done) {
  var app = tizenApp();
  if (!app || typeof app.getAppsInfo !== "function") { done("no-tizen", null); return; }
  try {
    app.getAppsInfo(function (apps) {
      for (var w = 0; w < names.length; w++) {
        for (var i = 0; i < apps.length; i++) {
          if (norm(apps[i].name) === names[w] && apps[i].show !== false) { done(null, apps[i]); return; }
        }
      }
      done("not-listed", null);
    }, function (e) { done("list-" + errName(e), null); });
  } catch (e) { done("list-" + errName(e), null); }
}
function launchTizen(id, done) {
  var app = tizenApp();
  if (!app || typeof app.launch !== "function") { done("no-tizen"); return; }
  try { app.launch(id, function () { done(null); }, function (e) { done("launch-" + errName(e)); }); }
  catch (e) { done("launch-" + errName(e)); }
}

/* Återgång: bevakar den öppnade appen och visar StreamHub (TizenBrew) igen när appen stängs.
 * En app som bara göms (Home-knappen, byte till en annan app) lämnas i fred. */
var watch = null;
var watchStatus = null;
function setStatus(state) { if (watchStatus) watchStatus = { app: watchStatus.app, state: state }; }
function stopWatch(state) {
  if (watch && watch.timer) clearTimeout(watch.timer);
  watch = null;
  if (state) setStatus(state);
}
function ownAppId() {
  var app = tizenApp();
  try { return app.getAppInfo().packageId + ".TizenBrewStandalone"; } catch (e) { return "xvvl3S1bvH.TizenBrewStandalone"; }
}
function showStreamHub() {
  var id = ownAppId();
  launchTizen(id, function (err) {
    if (!err) { setStatus("returned"); return; }
    rest("POST", id, function (status) { setStatus(status >= 200 && status < 300 ? "returned" : "return-failed"); });
  });
}
function watchApp(candidates, appName) {
  stopWatch(null);
  watchStatus = { app: appName, state: "starting" };
  var current = { timer: null, id: null, seen: false, polls: 0, misses: 0 };
  watch = current;
  var startPolls = Math.ceil(30000 / WATCH_MS), maxPolls = Math.ceil(6 * 3600000 / WATCH_MS);
  function later() { if (watch === current) current.timer = setTimeout(tick, WATCH_MS); }
  function find(list, done) {
    if (!list.length) { done(null, null); return; }
    statusViaRest(list[0], function (info) { if (info) done(list[0], info); else find(list.slice(1), done); });
  }
  function seen(info) {
    if (watch !== current) return;
    current.polls++;
    if (!info) { current.misses++; if (current.misses >= 3) stopWatch("lost"); else later(); return; }
    current.misses = 0;
    if (info.running && info.visible) { current.seen = true; setStatus("open"); }
    else if (current.seen && !info.running) { stopWatch("closed"); showStreamHub(); return; }
    else if (current.seen) setStatus("hidden");
    else if (current.polls >= startPolls) { stopWatch("not-seen"); return; }
    if (current.polls >= maxPolls) stopWatch("timeout"); else later();
  }
  function tick() {
    if (watch !== current) return;
    if (current.id) { statusViaRest(current.id, seen); return; }
    find(candidates, function (id, info) {
      if (watch !== current) return;
      if (!id) { stopWatch("no-status"); return; }
      current.id = id; seen(info);
    });
  }
  later();
}

/* Kör stegen i ordning tills ett lyckas; varje steg rapporterar sitt utfall. */
function attempt(query, dryRun, done) {
  var names = list(query.names, 4).map(norm).filter(function (n) { return n.length > 0; });
  var store = ids(query.store);
  var tizenIds = ids(query.tizen);
  var steps = [];
  var queue = [];
  store.forEach(function (id) {
    queue.push(function (next) {
      installedViaRest(id, function (err, info) {
        if (err) { steps.push("samsung:" + id + ":" + err); next(); return; }
        if (dryRun) { steps.push("samsung:" + id + ":found"); done({ ok: true, via: "samsung", app: info.name || id, steps: steps }); return; }
        rest("POST", id, function (status) {
          if (status >= 200 && status < 300) { watchApp([id], info.name || id); done({ ok: true, via: "samsung", app: info.name || id, steps: steps }); return; }
          steps.push("samsung:" + id + ":start-" + status); next();
        });
      });
    });
  });
  tizenIds.forEach(function (id) {
    if (dryRun) return;
    queue.push(function (next) {
      launchTizen(id, function (err) {
        if (!err) { watchApp(store.concat([id]), id); done({ ok: true, via: "tizen", app: id, steps: steps }); return; }
        steps.push("tizen:" + id + ":" + err); next();
      });
    });
  });
  if (names.length) queue.push(function (next) {
    findByName(names, function (err, match) {
      if (err) { steps.push("name:" + err); next(); return; }
      if (dryRun) { steps.push("name:found"); done({ ok: true, via: "name", app: match.name, steps: steps }); return; }
      launchTizen(match.id, function (launchErr) {
        if (!launchErr) { watchApp(store.concat([match.id]), match.name); done({ ok: true, via: "name", app: match.name, steps: steps }); return; }
        steps.push("name:" + launchErr); next();
      });
    });
  });
  (function run() {
    var step = queue.shift();
    if (!step) { done({ ok: false, reason: "not-opened", steps: steps }); return; }
    step(run);
  })();
}

function handle(req, res) {
  var origin = req.headers.origin;
  if (req.method === "OPTIONS") { reply(res, origin, 204, null); return; }
  // Bara StreamHub får be TV:n öppna appar.
  if (origin !== ALLOWED_ORIGIN) { reply(res, origin, 403, { ok: false, reason: "origin" }); return; }
  var url = parseUrl(req.url, true);
  if (url.pathname === "/ping") { reply(res, origin, 200, { ok: true, version: VERSION, watch: watchStatus }); return; }
  // StreamHub syns igen: sluta bevaka så att en senare stängning inte tar över skärmen.
  if (url.pathname === "/stop") { stopWatch(watch ? "back" : null); reply(res, origin, 200, { ok: true, version: VERSION, watch: watchStatus }); return; }
  if (url.pathname !== "/launch" && url.pathname !== "/check") { reply(res, origin, 404, { ok: false, reason: "path" }); return; }
  var sent = false;
  attempt(url.query, url.pathname === "/check", function (result) {
    if (sent) return; sent = true;
    result.version = VERSION;
    result.watch = watchStatus;
    reply(res, origin, result.ok ? 200 : 404, result);
  });
}

if (typeof module !== "undefined" && module.exports) module.exports.handle = handle;
if (typeof __STREAMHUB_NO_LISTEN__ === "undefined") {
  var server = http.createServer(handle);
  server.on("error", function () { /* Porten används redan av en tidigare start; den fortsätter svara. */ });
  server.listen(PORT, "127.0.0.1");
}
