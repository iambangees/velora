/* Velora unit tests — pure helpers. */
const H = require("./site/helpers.js");
const fs = require("fs");
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log("ok -", m); } else { fail++; console.error("FAIL:", m); } }

ok(H.VOICES.length === 12, "12 voices in library");
ok(new Set(H.VOICES.map(v => v.id)).size === 12, "voice ids unique");
ok(H.voiceById("nope").id === "af_heart", "unknown voice falls back");
ok(H.STYLES.length === 6, "6 style presets");
ok(H.STYLES.map(s => s.id).join() === "narration,podcast,story,ad,calm,energetic", "style set exact");
ok(H.styleById("calm").speed < H.styleById("energetic").speed, "calm slower than energetic");
ok(H.SAMPLES.length === 4 && H.SAMPLES.every(s => s.text.length > 80), "4 substantial samples");
ok(H.SAMPLES[0].text.includes("Ember Crown"), "StoryForge excerpt sample present");

const chunks = H.chunkText("One sentence here. Another one follows!\n\nNew paragraph starts. And ends?", 40);
ok(chunks.length === 2 && chunks[1].startsWith("New paragraph"), "paragraph break is a chunk boundary");
ok(chunks.every(c => c.length <= 40), "chunks within limit");
ok(H.chunkText("").length === 0 && H.chunkText("   ").length === 0, "empty text no chunks");
const long = H.chunkText("word ".repeat(300), 100);
ok(long.length > 5 && long.every(c => c.length <= 100), "long run-on chunked by words");
const joined = H.chunkText("Hello world. This is Velora.", 320);
ok(joined.length === 1, "short script one chunk");

ok(H.estimateSeconds("one two three four five six seven eight nine ten", 1) >= 3, "estimate sane");
ok(H.estimateSeconds("", 1) === 0, "estimate empty zero");
ok(H.formatTime(75) === "1:15" && H.formatTime(5) === "0:05", "formatTime");
ok(H.wordCount(" a  b c ") === 3 && H.charCount("abc") === 3, "counts");

const sine = Float32Array.from({ length: 2400 }, (_, i) => Math.sin(i / 10) * 0.5);
ok(H.pitchShift(sine, 0).length === 2400, "pitch 0 identity length");
ok(H.pitchShift(sine, 12).length === 1200, "+12 semitones halves length");
ok(H.pitchShift(sine, -12).length === 4800, "-12 semitones doubles length");
const cat = H.concatWithSilence([new Float32Array(100).fill(0.5), new Float32Array(100).fill(0.5)], 24000, 500);
ok(cat.length === 100 + 12000 + 100, "silence gap inserted: " + cat.length);
ok(cat[5000] === 0, "gap is silent");
ok(H.concatWithSilence([sine], 24000, 500).length === 2400, "single part no gap");

const wav = H.encodeWav(sine, 24000);
ok(wav.length === 44 + 2400 * 2, "wav size exact");
ok(String.fromCharCode(...wav.slice(0, 4)) === "RIFF", "wav RIFF header");
ok(String.fromCharCode(...wav.slice(8, 12)) === "WAVE", "wav WAVE header");
const view = new DataView(wav.buffer);
ok(view.getUint32(24, true) === 24000, "wav sample rate 24k");
ok(view.getUint16(34, true) === 16, "wav 16-bit");
const loud = H.encodeWav(Float32Array.from([2, -2]), 24000);
const lv = new DataView(loud.buffer);
ok(lv.getInt16(44, true) === 0x7fff && lv.getInt16(46, true) === -0x8000, "wav clamps clipping");

const pk = H.peaks(sine, 72);
ok(pk.length === 72 && pk.every(p => p >= 0 && p <= 1), "peaks bounded");
ok(H.trimHistory([1, 2, 3], 2).length === 2, "history trimmed");
ok(H.slugify("Hello, World! This is a take") === "hello-world-this-is-a-take", "slugify");

const html = fs.readFileSync(__dirname + "/site/index.html", "utf8");
const app = fs.readFileSync(__dirname + "/site/app.js", "utf8");
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(html), "no emoji in HTML source");
ok(html.includes("robotic"), "device fallback labelled robotic");
ok(html.includes("86–92 MB"), "download size stated before consent");
ok(app.includes("Download the natural voice model first"), "generate gates on consent clearly");
ok(!app.includes("speechSynthesis.speak") || app.includes("devicePreview"), "device TTS only in fallback path");

console.log(`\n${pass}/${pass + fail} unit tests passed`);
process.exit(fail ? 1 : 0);
