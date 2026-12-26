/* Velora browser test — puppeteer, mocked Kokoro model. */
const http = require("http");
const fs = require("fs");
const path = require("path");
const puppeteer = require("/home/hatch/workspace/demo-video/node_modules/puppeteer");

const root = path.join(__dirname, "site");
const mime = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p === "/") p = "/index.html";
  fs.readFile(path.join(root, p), (err, data) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": mime[path.extname(p)] || "text/plain" });
    res.end(data);
  });
});

let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("ok -", m); } else { fail++; console.error("FAIL:", m); } }

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await puppeteer.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage",
    "--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.setViewport({ width: 420, height: 900 });

  /* Mock Kokoro BEFORE app scripts run: sine "voice" per chunk. */
  await page.evaluateOnNewDocument(() => {
    window.__mockCalls = [];
    window.__VELORA_MOCK_TTS__ = {
      generate: async (text, opts) => {
        window.__mockCalls.push({ text, voice: opts.voice, speed: opts.speed });
        const n = 24000; /* 1 second per chunk */
        const audio = new Float32Array(n);
        for (let i = 0; i < n; i++) audio[i] = Math.sin(i / 18) * 0.4 * Math.min(1, i / 2000);
        return { audio, sampling_rate: 24000 };
      }
    };
  });
  await page.goto(url, { waitUntil: "networkidle0" });

  ok(await page.$eval(".brand-text", el => el.textContent.includes("Velora")), "brand renders");
  ok((await page.$$(".voice")).length === 12, "12 voice cards");
  ok((await page.$$(".style")).length === 6, "6 style cards");
  ok((await page.$$(".chip")).length === 4, "4 sample chips");
  const emoji = await page.evaluate(() => /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(document.body.innerText));
  ok(!emoji, "zero emoji in rendered DOM");
  ok(await page.$eval("#downloadBtn", el => el.textContent.includes("86")), "consent button states size");
  ok(await page.$eval("#deviceBtn", el => el.textContent.toLowerCase().includes("robotic")),
    "device fallback labelled robotic");

  /* Load StoryForge sample */
  await page.evaluate(() => document.querySelector('[data-sample="storyforge"]').click());
  const script = await page.$eval("#script", el => el.value);
  ok(script.includes("Ember Crown"), "sample script loads");
  ok(await page.$eval("#counts", el => /characters/.test(el.textContent)), "counts update");

  /* Pick voice + style */
  await page.evaluate(() => document.querySelector('[data-voice="bm_george"]').click());
  await page.evaluate(() => document.querySelector('[data-style="story"]').click());
  ok(await page.$eval('[data-voice="bm_george"]', el => el.getAttribute("aria-checked") === "true"),
    "voice selection sticks");
  ok(await page.$eval("#speedVal", el => el.textContent.includes("0.92")), "story style sets speed");

  /* Generate with mocked model (long enough for 2 chunks at 320 limit? force) */
  await page.evaluate(() => {
    const ta = document.getElementById("script");
    ta.value = ("The crown burned with a quiet light. ".repeat(12)) + "\n\n" +
      ("And the mountain answered in embers. ".repeat(4));
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.click("#generateBtn");
  await page.waitForFunction(() => !document.getElementById("player").hidden, { timeout: 8000 });
  const calls = await page.evaluate(() => window.__mockCalls);
  ok(calls.length >= 2, "chunked generation: " + calls.length + " chunks");
  ok(calls.every(c => c.voice === "bm_george"), "selected voice passed to model");
  ok(calls.every(c => Math.abs(c.speed - 0.92) < 0.001), "style speed passed to model");
  ok(await page.$eval("#genStatus", el => el.textContent.startsWith("Done")), "done status");
  const dl = await page.$eval("#downloadLink", el => ({ href: el.href, name: el.download }));
  ok(dl.href.startsWith("blob:") && dl.name.endsWith(".wav"), "WAV download ready: " + dl.name);
  ok(await page.$eval("#playerMeta", el => el.textContent.includes("George")), "player meta names voice");
  ok((await page.$$(".history-item")).length === 1, "history records take");

  /* Persistence across reload */
  await page.reload({ waitUntil: "networkidle0" });
  ok((await page.$$(".history-item")).length === 1, "history persists");
  ok(await page.$eval('[data-voice="bm_george"]', el => el.getAttribute("aria-checked") === "true"),
    "voice persists");

  /* 360px no overflow */
  await page.setViewport({ width: 360, height: 800 });
  await new Promise(r => setTimeout(r, 300));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > 361);
  ok(!overflow, "360px no horizontal overflow");
  await page.setViewport({ width: 420, height: 900 });
  ok(await page.$eval("#cancelGenBtn", el => el.offsetParent === null), "cancel hidden when idle");
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise(r => setTimeout(r, 250));
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-home.png"), fullPage: false });

  ok(errors.length === 0, "no page errors" + (errors.length ? ": " + errors.join("; ") : ""));
  await browser.close(); server.close();
  console.log(`\n${pass}/${pass + fail} browser tests passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
