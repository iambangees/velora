/* Velora helpers — pure logic shared by app + Node tests (UMD). */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.VeloraHelpers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var KOKORO_CDN = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";
  var MODEL = {
    id: "onnx-community/Kokoro-82M-v1.0-ONNX",
    dtype: "q8", device: "wasm",
    sizeLabel: "~86–92 MB", sampleRate: 24000
  };

  /* Kokoro-82M voice ids (kokoro-js). Labels describe the voice pack,
     not a real person — these are synthetic voices. */
  var VOICES = [
    { id: "af_heart", name: "Heart", desc: "Warm female · US", tag: "Narration favourite" },
    { id: "af_bella", name: "Bella", desc: "Bright female · US", tag: "Energetic" },
    { id: "af_nicole", name: "Nicole", desc: "Soft female · US", tag: "Calm" },
    { id: "af_sarah", name: "Sarah", desc: "Clear female · US", tag: "Explainer" },
    { id: "af_sky", name: "Sky", desc: "Light female · US", tag: "Story" },
    { id: "am_michael", name: "Michael", desc: "Steady male · US", tag: "Podcast" },
    { id: "am_adam", name: "Adam", desc: "Deep male · US", tag: "Trailer" },
    { id: "am_eric", name: "Eric", desc: "Friendly male · US", tag: "Ad reads" },
    { id: "bf_emma", name: "Emma", desc: "Polished female · UK", tag: "Audiobook" },
    { id: "bf_isabella", name: "Isabella", desc: "Elegant female · UK", tag: "Drama" },
    { id: "bm_george", name: "George", desc: "Classic male · UK", tag: "Documentary" },
    { id: "bm_lewis", name: "Lewis", desc: "Grounded male · UK", tag: "News" }
  ];

  /* Style presets: speed multiplier passed to the model, pitch shift in
     semitones applied by resampling, silence inserted between chunks. */
  var STYLES = [
    { id: "narration", name: "Narration", blurb: "Steady audiobook pace", speed: 1.0, pitch: 0, pauseMs: 350 },
    { id: "podcast", name: "Podcast", blurb: "Conversational, close-mic feel", speed: 1.05, pitch: -1, pauseMs: 220 },
    { id: "story", name: "Story", blurb: "Slower, room for drama", speed: 0.92, pitch: 0, pauseMs: 550 },
    { id: "ad", name: "Ad", blurb: "Punchy and bright", speed: 1.12, pitch: 1, pauseMs: 160 },
    { id: "calm", name: "Calm", blurb: "Slow, soft, meditative", speed: 0.85, pitch: -2, pauseMs: 700 },
    { id: "energetic", name: "Energetic", blurb: "Fast, upbeat, hype", speed: 1.22, pitch: 2, pauseMs: 120 }
  ];

  var SAMPLES = [
    { id: "storyforge", name: "StoryForge excerpt", kind: "Story",
      text: "The Ember Crown was never meant for a head. Mira learned that the night the forge went dark and every bell in Veyra rang backwards. She lifted the crown with both hands, and the mountain held its breath. Somewhere below, soldiers shouted her name. Then the vision vanished, leaving ash on her fingertips." },
    { id: "podcast", name: "Podcast intro", kind: "Podcast",
      text: "Welcome back to the show. Today we are talking about building in public, shipping small, and why your first version does not need to be perfect. It just needs to exist. Let us get into it." },
    { id: "ad", name: "Product ad", kind: "Ad",
      text: "Tired of robotic read-aloud voices? Velora turns your script into natural speech, right on your device. No account. No per-character bill. Just type, generate, and download." },
    { id: "calm", name: "Calm minute", kind: "Calm",
      text: "Breathe in slowly. Hold. And let it go. There is nowhere else you need to be for the next sixty seconds. Just this breath, and the quiet between sounds." }
  ];

  function voiceById(id) {
    for (var i = 0; i < VOICES.length; i++) if (VOICES[i].id === id) return VOICES[i];
    return VOICES[0];
  }
  function styleById(id) {
    for (var i = 0; i < STYLES.length; i++) if (STYLES[i].id === id) return STYLES[i];
    return STYLES[0];
  }

  /* Split a script into speakable chunks. Paragraph breaks become chunk
     boundaries so the style pause lands where the writer breathed. */
  function chunkText(text, maxChars) {
    var limit = maxChars || 320;
    var paras = String(text == null ? "" : text).split(/\n\s*\n/);
    var chunks = [];
    paras.forEach(function (para) {
      var clean = para.replace(/\s+/g, " ").trim();
      if (!clean) return;
      var sentences = clean.match(/[^.!?…]+[.!?…]+["'”’)\]]*\s*|[^.!?…]+$/g) || [clean];
      var current = "";
      sentences.forEach(function (s) {
        s = s.trim();
        if (!s) return;
        while (s.length > limit) {
          if (current) { chunks.push(current); current = ""; }
          var cut = s.lastIndexOf(" ", limit);
          if (cut <= 0) cut = limit;
          chunks.push(s.slice(0, cut).trim());
          s = s.slice(cut).trim();
        }
        if ((current + " " + s).trim().length > limit) {
          if (current) chunks.push(current);
          current = s;
        } else current = (current + " " + s).trim();
      });
      if (current) chunks.push(current);
    });
    return chunks;
  }

  function estimateSeconds(text, speed) {
    var words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
    if (!words) return 0;
    return Math.round(words / (2.6 * (speed || 1))); /* ~156 wpm at 1x */
  }
  function formatTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  function charCount(text) { return String(text || "").length; }
  function wordCount(text) {
    var t = String(text || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }

  /* Pitch shift by resampling: +semitones = higher + shorter. Honest
     tradeoff, labelled in the UI. Linear interpolation is fine here. */
  function pitchShift(samples, semitones) {
    if (!semitones) return Float32Array.from(samples);
    var ratio = Math.pow(2, semitones / 12);
    var outLen = Math.max(1, Math.floor(samples.length / ratio));
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var pos = i * ratio, lo = Math.floor(pos), hi = Math.min(samples.length - 1, lo + 1);
      var frac = pos - lo;
      out[i] = samples[lo] * (1 - frac) + samples[hi] * frac;
    }
    return out;
  }

  function concatWithSilence(parts, sampleRate, pauseMs) {
    var gap = Math.round((pauseMs || 0) / 1000 * sampleRate);
    var total = 0, i;
    for (i = 0; i < parts.length; i++) total += parts[i].length + (i ? gap : 0);
    var out = new Float32Array(total), at = 0;
    for (i = 0; i < parts.length; i++) {
      if (i) at += gap;
      out.set(parts[i], at);
      at += parts[i].length;
    }
    return out;
  }

  function encodeWav(samples, sampleRate) {
    var rate = sampleRate || MODEL.sampleRate;
    var buffer = new ArrayBuffer(44 + samples.length * 2);
    var view = new DataView(buffer);
    function writeStr(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    writeStr(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVEfmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    writeStr(36, "data"); view.setUint32(40, samples.length * 2, true);
    for (var i = 0; i < samples.length; i++) {
      var s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buffer);
  }

  function peaks(samples, buckets) {
    var n = buckets || 72, out = [], per = Math.max(1, Math.floor(samples.length / n));
    for (var b = 0; b < n; b++) {
      var max = 0, start = b * per;
      for (var i = start; i < Math.min(samples.length, start + per); i++) {
        var a = Math.abs(samples[i]); if (a > max) max = a;
      }
      out.push(Math.round(max * 1000) / 1000);
    }
    return out;
  }

  function trimHistory(list, max) {
    return (list || []).slice(0, max || 30);
  }
  function slugify(text) {
    return String(text || "velora").toLowerCase().replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "").slice(0, 40) || "velora";
  }

  return {
    KOKORO_CDN: KOKORO_CDN, MODEL: MODEL, VOICES: VOICES, STYLES: STYLES,
    SAMPLES: SAMPLES, voiceById: voiceById, styleById: styleById,
    chunkText: chunkText, estimateSeconds: estimateSeconds,
    formatTime: formatTime, charCount: charCount, wordCount: wordCount,
    pitchShift: pitchShift, concatWithSilence: concatWithSilence,
    encodeWav: encodeWav, peaks: peaks, trimHistory: trimHistory,
    slugify: slugify
  };
});
