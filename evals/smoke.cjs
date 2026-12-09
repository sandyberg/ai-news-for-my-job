// Run: PROFILE=<id> node evals/smoke.cjs <screenshot dir>   (dev dependency: npm install && npx playwright install chromium)
// Smoke test: serve artifact/, stub window.claude (db with in-memory votes), click through the page.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
// Serves artifact/index.html plus out/<PROFILE>/data as data/ (PROFILE env, default mitch).
const base = path.join(__dirname, ".."), shots = process.argv[2], prof = process.env.PROFILE || "mitch";
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split("?")[0]); const f = u === "/" ? base + "/artifact/index.html" : u.startsWith("/data/") ? base + "/out/" + prof + u : base + "/artifact" + u; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html" : "application/json" }); r.end(b); }); }).listen(8765);
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [name, vp, scheme] of [["desktop", { width: 1400, height: 1000 }, "dark"], ["phone", { width: 390, height: 844 }, "light"]]) {
    const p = await b.newPage({ viewport: vp, colorScheme: scheme });
    p.on("pageerror", (e) => errs.push(name + ": " + e.message)); p.on("console", (m) => m.type() === "error" && errs.push(name + " console: " + m.text()));
    await p.addInitScript(() => {
      const store = {};
      const coll = (path) => ({ doc: (id) => ({ set: async (d) => { store[path + "/" + id] = d; }, delete: async () => { delete store[path + "/" + id]; } }),
        onSnapshot: (cb) => { window.__snap = () => cb({ docs: Object.entries(store).filter(([k]) => k.startsWith(path + "/")).map(([k, v]) => ({ id: k.split("/").pop(), data: () => v })) }); window.__snap(); } });
      window.claude = { use: async (n) => n === "db" ? { collection: coll } : n === "user" ? { id: async () => "me" } : null };
    });
    await p.goto("http://localhost:8765/");
    await p.waitForSelector(".item"); await p.waitForTimeout(400);
    console.log(name, "cards:", await p.locator(".item").count(), "| groups:", await p.locator(".item .mem").count(), "| header:", await p.locator("#mCount").innerText());
    await p.screenshot({ path: `${shots}/${name}-top.png` });
    const dayBtns = p.locator("#days .tab");
    if (await dayBtns.count() > 1) {
      const first = await p.locator(".item").count(), lbls = await dayBtns.allInnerTexts();
      await dayBtns.nth(1).click(); await p.waitForTimeout(400);
      const second = await p.locator(".item").count(), pressed = await p.locator('#days .tab[aria-pressed="true"]').innerText();
      console.log(name, "days:", lbls.join(" | "), "| cards", first, "->", second, "after", pressed);
      await p.screenshot({ path: `${shots}/${name}-day2.png` });
      // Later checks need a group card: stay on whichever day has one.
      for (let k = 0; k < await dayBtns.count(); k++) { await dayBtns.nth(k).click(); await p.waitForTimeout(300); if (await p.locator(".item .mem").count()) break; }
    }
    if (fs.existsSync(base + "/out/" + prof + "/data/audio")) {
      const br = p.locator("#brief"); await br.waitFor({ state: "visible", timeout: 5000 });
      console.log(name, "briefing:", await p.textContent("#bMeta"), "|", (await p.textContent("#bNote")).slice(0, 60));
      await p.click("#brief summary"); await br.screenshot({ path: `${shots}/${name}-brief.png` }); await p.click("#brief summary");
    }
    const g = p.locator(".item:has(.mem)").first(); await g.scrollIntoViewIfNeeded(); await g.screenshot({ path: `${shots}/${name}-group.png` });
    // open reader on a group member
    await g.locator(".mem .ttl").first().click(); await p.waitForSelector("#rArt .rh, #rArt p"); await p.waitForTimeout(300);
    console.log(name, "reader title:", (await p.locator("#rTitle").innerText()).slice(0, 60), "| blocks:", await p.locator("#rArt p, #rArt li, #rArt .rh").count());
    await p.screenshot({ path: `${shots}/${name}-reader.png` });
    await p.locator("#rRead").check(); await p.keyboard.press("Escape");
    console.log(name, "reader closed:", await p.locator("#reader").isHidden(), "| after reading 1 member, header:", await p.locator("#mCount").innerText());
    // mark group all read -> card disappears
    const before = await p.locator(".item").count();
    await p.locator(".item:has(.mem)").first().locator("input[data-read]").click(); await p.waitForTimeout(300);
    console.log(name, "cards before/after marking a group read:", before, await p.locator(".item").count());
    // single item via digest chip
    console.log(name, "no plot/briefing:", await p.locator("#plot, #bullets, #tryCard").count() === 0);
    // whole-card click opens the reader; controls don't
    const single = p.locator(".item.tap").first();
    await single.locator(".sum").click(); await p.waitForSelector("#reader:not([hidden])");
    console.log(name, "card body click opens reader:", (await p.locator("#rTitle").innerText()).slice(0, 50));
    await p.keyboard.press("Escape");
    await p.locator(".item.tap").first().locator(".vote button").first().click(); await p.waitForTimeout(200);
    console.log(name, "Useful click leaves reader closed:", await p.locator("#reader").isHidden());
    await p.locator(".item.tap").first().locator("input[data-read]").click(); await p.waitForTimeout(200);
    console.log(name, "checkbox click leaves reader closed:", await p.locator("#reader").isHidden());
    const row = p.locator(".mem li.tap").first(); await row.locator(".small").click(); await p.waitForSelector("#reader:not([hidden])");
    console.log(name, "group row click (on its date) opens reader:", (await p.locator("#rTitle").innerText()).slice(0, 50));
    await p.keyboard.press("Escape");
    const sw = await p.evaluate(() => document.documentElement.scrollWidth); console.log(name, "page scrollWidth:", sw, "viewport:", vp.width);
  }
  console.log("errors:", errs.length ? errs : "none");
  await b.close(); srv.close();
})().catch((e) => { console.error(e); srv.close(); process.exit(1); });
