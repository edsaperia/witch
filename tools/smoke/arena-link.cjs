// The Fight Arena's own address (arena/index.html; Ed, 2026-12-04: "I'd like to be able to open edsaperia.github.io/witch/arena and
// it opens the arena with a random battle. Use the loading screen (stars) while it loads."): serves the built game (dist/) under
// /witch/ as GitHub Pages does (a folder's address without its slash redirected to it), opens /witch/arena, and checks that it lands
// on the game's page with a fight's link (?fight=<seed>&creator=0), the arena set up (her pack, the panel) and ready; with
// ?loading=1 (the stars are off under automation otherwise) that the loading screen was up while it loaded and has faded away after.
// Fails on any page or console error. Times the load to game:frame1. ARENA_SHOT=<file.png> saves a screenshot after the fade.
// Run `npm run build` first, then `node tools/smoke/arena-link.cjs [dist]`.
const http = require("http");
const fs = require("fs");
const path = require("path");
let playwright;
try { playwright = require("playwright"); } catch { playwright = require("/opt/node22/lib/node_modules/playwright"); }

const root = path.resolve(process.argv[2] || path.join(__dirname, "../../dist")), BASE = "/witch/";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm", ".ttf": "font/ttf" };
const t0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s]`, ...a);

function serve() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (!url.pathname.startsWith(BASE)) { res.writeHead(404); res.end(); return; }
    const p = path.join(root, decodeURIComponent(url.pathname.slice(BASE.length)));
    if (!p.startsWith(root) || !fs.existsSync(p)) { res.writeHead(404); res.end(); return; }
    if (fs.statSync(p).isDirectory() && !url.pathname.endsWith("/")) { res.writeHead(301, { location: url.pathname + "/" + url.search }); res.end(); return; } // (as Pages does)
    const file = fs.statSync(p).isDirectory() ? path.join(p, "index.html") : p;
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r(server)));
}

async function main() {
  if (!fs.existsSync(path.join(root, "arena/index.html"))) { console.error(`FAIL no arena/index.html in ${root}`); process.exit(1); }
  const server = await serve(), port = server.address().port;
  const browser = await playwright.chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const errors = [], results = [];
  const check = (ok, what) => { results.push(`${ok ? "ok  " : "FAIL"} ${what}`); log(ok ? "ok  " : "FAIL", what); if (!ok) errors.push(what); };
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on("pageerror", e => errors.push(`page error: ${e.message}`));
  page.on("console", m => { if (m.type() === "error") errors.push(`console error: ${m.text()}`); });
  try {
    await page.goto(`http://127.0.0.1:${port}${BASE}arena?loading=1`);
    await page.waitForURL(u => new URL(u).searchParams.has("fight"), { timeout: 30000 });
    const landed = new URL(page.url());
    check(landed.pathname === BASE, `lands on the game's page (${landed.pathname})`);
    check(Number(landed.searchParams.get("fight")) > 0 && landed.searchParams.get("creator") === "0", `with a fight's link (${landed.search})`);
    await page.waitForFunction(() => document.getElementById("loading-screen"), null, { timeout: 30000 });
    check(true, "the loading screen is up while it loads");
    await page.waitForFunction(() => window.witch && window.witch.ready, null, { timeout: 300000, polling: 500 });
    log("game ready");
    const arena = await page.evaluate(() => ({ ids: window.witch.game.arena?.ids?.length ?? 0, empty: !!window.witch.game.map.empty, panel: !!document.getElementById("fight-arena") }));
    check(arena.ids > 0, `the arena's pack is set up (${arena.ids} creatures)`);
    check(arena.empty && arena.panel, "on the empty island, the Fight Arena's panel up");
    await page.waitForFunction(() => !document.getElementById("loading-screen"), null, { timeout: 60000, polling: 250 });
    check(true, "the loading screen has faded away");
    await page.waitForFunction(() => performance.getEntriesByName("game:frame1").length > 0, null, { timeout: 60000, polling: 250 });
    const marks = await page.evaluate(() => Object.fromEntries(["witch:ready", "game:frame1"].map(n => [n, Math.round(performance.getEntriesByName(n)[0]?.startTime ?? -1)])));
    log(`marks (ms from the game page's start): ${JSON.stringify(marks)}`);
    check(new URL(page.url()).searchParams.has("fight"), `the address still carries the fight (${new URL(page.url()).search})`);
    if (process.env.ARENA_SHOT) await page.screenshot({ path: process.env.ARENA_SHOT });
  } catch (e) {
    errors.push(`threw: ${e.message}`);
  } finally {
    await browser.close(); server.close();
  }
  for (const e of errors) if (!results.some(r => r.endsWith(e))) console.error(`FAIL ${e}`);
  process.exit(errors.length ? 1 : 0);
}
main();
