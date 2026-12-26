/* Velora app. Nothing big downloads on page load: the Kokoro model is
   fetched only after an explicit tap, then cached by Transformers.js in
   Cache Storage ("transformers-cache") and runs fully on-device (WASM q8,
   the PocketMind-proven path). Device TTS stays available as an instant,
   clearly-labelled robotic fallback. */
(function () {
  "use strict";
  var H = window.VeloraHelpers, I = window.VeloraIcons;
  function $(id) { return document.getElementById(id); }
  function icon(n, s) { return I.icon(n, s || 18); }

  var LS_KEY = "velora-v1";
  var state = { script: "", voice: "af_heart", style: "narration",
    speed: null, pitch: null, pauseMs: null, history: [] };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || "null");
    if (saved) for (var k in state) if (saved[k] !== undefined) state[k] = saved[k];
  } catch (e) {}
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {} }

  var kokoro = null, downloading = false, downloadCancelled = false;
  var generating = false, genCancelled = false;
  var audio = new Audio(), currentBlob = null, currentPeaks = [], currentMeta = null;
  var toastTimer = null;

  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3400);
  }
  function friendly(err) {
    var m = String((err && err.message) || err || "unknown error");
    if (/fetch|network|load/i.test(m)) return "network problem while downloading — check data and retry";
    return m.slice(0, 180);
  }

  /* ---------- IndexedDB for generated audio ---------- */
  function idb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open("velora-audio", 1);
      req.onupgradeneeded = function () { req.result.createObjectStore("takes"); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbPut(key, blob) {
    return idb().then(function (db) { return new Promise(function (res, rej) {
      var tx = db.transaction("takes", "readwrite");
      tx.objectStore("takes").put(blob, key);
      tx.oncomplete = res; tx.onerror = function () { rej(tx.error); };
    }); });
  }
  function idbGet(key) {
    return idb().then(function (db) { return new Promise(function (res, rej) {
      var rq = db.transaction("takes").objectStore("takes").get(key);
      rq.onsuccess = function () { res(rq.result || null); };
      rq.onerror = function () { rej(rq.error); };
    }); });
  }
  function idbDel(key) {
    return idb().then(function (db) { return new Promise(function (res) {
      var tx = db.transaction("takes", "readwrite");
      tx.objectStore("takes").delete(key);
      tx.oncomplete = res; tx.onerror = res;
    }); }).catch(function () {});
  }

  /* ---------- model status / consent download ---------- */
  function setModelUI(mode, msg) {
    var pill = $("modelPill"), btn = $("downloadBtn"), cancel = $("cancelDownloadBtn");
    var status = $("modelStatus");
    pill.classList.toggle("ready", mode === "ready");
    if (mode === "ready") {
      pill.textContent = "Natural voice ready";
      $("modelTitle").textContent = "Natural voice ready";
      $("modelText").textContent = "Kokoro is cached on this device and runs offline. Your script never leaves the browser.";
      btn.hidden = true; cancel.hidden = true; $("modelProgress").hidden = true;
    } else if (mode === "downloading") {
      pill.textContent = "Downloading model…";
      btn.hidden = true; cancel.hidden = false; $("modelProgress").hidden = false;
    } else {
      pill.textContent = "Model not downloaded";
      btn.hidden = false; cancel.hidden = true; $("modelProgress").hidden = true;
      btn.innerHTML = icon("download", 17) + "<span>Download voice model (" + H.MODEL.sizeLabel + ")</span>";
    }
    status.textContent = msg || "";
    status.className = "model-status" + (mode === "ready" ? " good" : "");
  }

  async function scanCache() {
    try {
      if (!window.caches) return false;
      var names = await caches.keys();
      for (var n = 0; n < names.length; n++) {
        var cache = await caches.open(names[n]);
        var keys = await cache.keys();
        for (var i = 0; i < keys.length; i++) {
          if (keys[i].url.indexOf("Kokoro-82M") !== -1) return true;
        }
      }
    } catch (e) {}
    return false;
  }

  async function loadKokoro(onProgress) {
    if (window.__VELORA_MOCK_TTS__) return window.__VELORA_MOCK_TTS__;
    var mod = await import(H.KOKORO_CDN);
    var KokoroTTS = mod.KokoroTTS || (mod.default && mod.default.KokoroTTS);
    if (!KokoroTTS || !KokoroTTS.from_pretrained) {
      throw new Error("Kokoro library loaded but its loader is missing");
    }
    return KokoroTTS.from_pretrained(H.MODEL.id, {
      dtype: H.MODEL.dtype, device: H.MODEL.device,
      progress_callback: onProgress
    });
  }

  async function downloadModel() {
    if (downloading) return;
    downloading = true; downloadCancelled = false;
    setModelUI("downloading", "Downloading… keep this tab open. Wi-Fi recommended.");
    var files = {};
    try {
      var tts = await loadKokoro(function (p) {
        if (downloadCancelled || !p) return;
        if (p.file && p.total) files[p.file] = { loaded: p.loaded || 0, total: p.total };
        var loaded = 0, total = 0;
        Object.keys(files).forEach(function (f) { loaded += files[f].loaded; total += files[f].total; });
        if (total > 0) {
          var pct = Math.min(100, Math.round(loaded / total * 100));
          $("modelProgressBar").style.width = pct + "%";
          $("modelStatus").textContent = "Downloading voice model… " + pct + "% (" +
            Math.round(loaded / 1048576) + " of " + Math.round(total / 1048576) + " MB)";
        }
      });
      if (downloadCancelled) { setModelUI("idle", "Download cancelled. Device voice preview still works."); return; }
      kokoro = tts;
      setModelUI("ready", "Done — generate your first take below.");
      toast("Natural voice ready");
    } catch (err) {
      setModelUI("idle", "");
      $("modelStatus").textContent = "Download failed: " + friendly(err);
      $("modelStatus").className = "model-status bad";
    } finally { downloading = false; }
  }

  /* ---------- script / counts / samples ---------- */
  function effective() {
    var st = H.styleById(state.style);
    return {
      style: st,
      speed: state.speed != null ? state.speed : st.speed,
      pitch: state.pitch != null ? state.pitch : st.pitch,
      pauseMs: state.pauseMs != null ? state.pauseMs : st.pauseMs
    };
  }
  function refreshCounts() {
    var text = $("script").value, eff = effective();
    $("counts").textContent = H.charCount(text) + " characters · " + H.wordCount(text) +
      " words · ~" + H.formatTime(H.estimateSeconds(text, eff.speed)) + " spoken";
  }
  function renderSamples() {
    $("samples").innerHTML = H.SAMPLES.map(function (s) {
      return '<button class="chip" data-sample="' + s.id + '">' + icon("file", 14) + " " + s.name + "</button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-sample]"), function (b) {
      b.addEventListener("click", function () {
        var s = H.SAMPLES.filter(function (x) { return x.id === b.dataset.sample; })[0];
        $("script").value = s.text; state.script = s.text; save(); refreshCounts();
        toast(s.name + " loaded");
      });
    });
  }

  /* ---------- voices & styles ---------- */
  function renderVoices() {
    $("voiceGrid").innerHTML = H.VOICES.map(function (v) {
      return '<button class="voice" role="radio" data-voice="' + v.id + '" aria-checked="' +
        (state.voice === v.id) + '"><b>' + icon("mic", 16) + v.name + "</b><span>" + v.desc +
        '</span><span class="tag">' + v.tag + "</span></button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-voice]"), function (b) {
      b.addEventListener("click", function () {
        state.voice = b.dataset.voice; save(); renderVoices();
      });
    });
  }
  var STYLE_ICONS = { narration: "book", podcast: "podcast", story: "feather",
    ad: "mega", calm: "moon", energetic: "bolt" };
  function renderStyles() {
    $("styleGrid").innerHTML = H.STYLES.map(function (s) {
      return '<button class="style" role="radio" data-style="' + s.id + '" aria-checked="' +
        (state.style === s.id) + '"><b>' + icon(STYLE_ICONS[s.id] || "wave", 16) + s.name +
        "</b><span>" + s.blurb + "</span></button>";
    }).join("");
    Array.prototype.forEach.call(document.querySelectorAll("[data-style]"), function (b) {
      b.addEventListener("click", function () {
        state.style = b.dataset.style;
        state.speed = state.pitch = state.pauseMs = null; /* preset takes over */
        save(); renderStyles(); syncSliders(); refreshCounts();
      });
    });
  }
  function syncSliders() {
    var eff = effective();
    $("speedRange").value = eff.speed;
    $("pitchRange").value = eff.pitch;
    $("pauseRange").value = eff.pauseMs;
    $("speedVal").textContent = eff.speed.toFixed(2) + "×";
    $("pitchVal").textContent = (eff.pitch > 0 ? "+" : "") + eff.pitch + " semitones";
    $("pauseVal").textContent = eff.pauseMs + " ms";
  }

  /* ---------- waveform player ---------- */
  function drawWave(progress) {
    var canvas = $("waveCanvas"), ctx = canvas.getContext("2d");
    var w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    var n = currentPeaks.length || 72, bw = w / n;
    for (var i = 0; i < n; i++) {
      var amp = Math.max(0.04, currentPeaks[i] || 0.04);
      var bh = amp * (h - 14);
      ctx.fillStyle = (i / n) <= (progress || 0) ? "#ffb454" : "#57448f";
      var x = i * bw + bw * 0.22;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, (h - bh) / 2, bw * 0.56, bh, 3);
      else ctx.rect(x, (h - bh) / 2, bw * 0.56, bh);
      ctx.fill();
    }
  }
  function showTake(blob, samples, meta) {
    currentBlob = blob; currentMeta = meta;
    currentPeaks = H.peaks(samples, 72);
    if (audio.src) URL.revokeObjectURL(audio.src);
    audio.src = URL.createObjectURL(blob);
    $("player").hidden = false;
    var link = $("downloadLink");
    link.href = audio.src;
    link.download = H.slugify(meta.title) + ".wav";
    link.innerHTML = icon("download", 16) + "<span>Download WAV</span>";
    $("shareBtn").innerHTML = icon("share", 16) + "<span>Share</span>";
    $("playerMeta").textContent = meta.voiceName + " · " + meta.styleName + " · " +
      H.formatTime(samples.length / H.MODEL.sampleRate) + " · WAV, generated on-device";
    $("playBtn").innerHTML = icon("play", 22);
    drawWave(0);
    updateTime();
  }
  function updateTime() {
    $("timeLabel").textContent = H.formatTime(audio.currentTime || 0) + " / " +
      H.formatTime(isFinite(audio.duration) ? audio.duration : 0);
    if (audio.duration) drawWave((audio.currentTime || 0) / audio.duration);
  }
  audio.addEventListener("timeupdate", updateTime);
  audio.addEventListener("loadedmetadata", updateTime);
  audio.addEventListener("ended", function () { $("playBtn").innerHTML = icon("play", 22); drawWave(0); });
  audio.addEventListener("play", function () { $("playBtn").innerHTML = icon("pause", 22); });
  audio.addEventListener("pause", function () { $("playBtn").innerHTML = icon("play", 22); });

  /* ---------- history ---------- */
  function renderHistory() {
    var list = $("historyList");
    if (!state.history.length) {
      list.innerHTML = '<p class="hint">Nothing generated yet. Your takes will live here.</p>';
      return;
    }
    list.innerHTML = state.history.map(function (h) {
      return '<div class="history-item"><div class="history-meta"><b>' + escapeHtml(h.title) +
        "</b><span>" + escapeHtml(h.voiceName) + " · " + escapeHtml(h.styleName) + " · " +
        H.formatTime(h.seconds) + " · " + new Date(h.at).toLocaleDateString() + "</span></div>" +
        '<button class="icon-btn" data-play-take="' + h.id + '" aria-label="Play take">' + icon("play", 17) + "</button>" +
        '<button class="icon-btn" data-del-take="' + h.id + '" aria-label="Delete take">' + icon("trash", 17) + "</button></div>";
    }).join("");
    Array.prototype.forEach.call(list.querySelectorAll("[data-play-take]"), function (b) {
      b.addEventListener("click", async function () {
        var blob = await idbGet(b.dataset.playTake).catch(function () { return null; });
        var meta = state.history.filter(function (h) { return h.id === b.dataset.playTake; })[0];
        if (!blob || !meta) { toast("That take's audio is no longer stored"); return; }
        var buf = await blob.arrayBuffer();
        var samples = wavSamples(new Uint8Array(buf));
        showTake(blob, samples, meta);
        audio.play();
        $("player").scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });
    Array.prototype.forEach.call(list.querySelectorAll("[data-del-take]"), function (b) {
      b.addEventListener("click", async function () {
        state.history = state.history.filter(function (h) { return h.id !== b.dataset.delTake; });
        save(); await idbDel(b.dataset.delTake); renderHistory(); toast("Take deleted");
      });
    });
  }
  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function wavSamples(bytes) {
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var n = Math.max(0, (bytes.length - 44) / 2), out = new Float32Array(n);
    for (var i = 0; i < n; i++) out[i] = view.getInt16(44 + i * 2, true) / 0x8000;
    return out;
  }

  /* ---------- generation ---------- */
  function setGenUI(busy, msg) {
    $("generateBtn").disabled = busy;
    $("genProgress").hidden = !busy;
    $("cancelGenBtn").hidden = !busy;
    if (msg != null) $("genStatus").textContent = msg;
  }
  async function generate() {
    if (generating) return;
    var text = $("script").value.trim();
    if (!text) { toast("Write or load a script first"); $("script").focus(); return; }
    if (!kokoro && !window.__VELORA_MOCK_TTS__) {
      var cached = await scanCache();
      if (!cached) {
        toast("Download the natural voice model first — or preview with device voice");
        $("modelCard").scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
      setGenUI(true, "Loading cached model…");
      try { kokoro = await loadKokoro(null); }
      catch (err) { setGenUI(false, "Model failed to load: " + friendly(err)); return; }
    }
    var tts = kokoro || window.__VELORA_MOCK_TTS__;
    var eff = effective();
    var chunks = H.chunkText(text, 320);
    generating = true; genCancelled = false;
    setGenUI(true, "Generating part 1 of " + chunks.length + "…");
    try {
      var parts = [];
      for (var i = 0; i < chunks.length; i++) {
        if (genCancelled) { setGenUI(false, "Generation cancelled."); return; }
        $("genProgressBar").style.width = Math.round(i / chunks.length * 100) + "%";
        $("genStatus").textContent = "Generating part " + (i + 1) + " of " + chunks.length +
          " with " + H.voiceById(state.voice).name + "…";
        var out = await tts.generate(chunks[i], { voice: state.voice, speed: eff.speed });
        var samples = out && (out.audio || out.samples);
        if (!samples || !samples.length) throw new Error("model returned no audio");
        parts.push(H.pitchShift(Float32Array.from(samples), eff.pitch));
      }
      var joined = H.concatWithSilence(parts, H.MODEL.sampleRate, eff.pauseMs);
      var wav = H.encodeWav(joined, H.MODEL.sampleRate);
      var blob = new Blob([wav], { type: "audio/wav" });
      var title = text.split(/\s+/).slice(0, 7).join(" ") + "…";
      var meta = { id: "take-" + Date.now(), title: title,
        voiceName: H.voiceById(state.voice).name, styleName: eff.style.name,
        seconds: Math.round(joined.length / H.MODEL.sampleRate), at: Date.now() };
      showTake(blob, joined, meta);
      state.history = H.trimHistory([meta].concat(state.history), 30);
      save(); renderHistory();
      idbPut(meta.id, blob).catch(function () {});
      setGenUI(false, "Done — " + H.formatTime(meta.seconds) + " of natural voice, ready to download.");
      $("genProgressBar").style.width = "100%";
      audio.play().catch(function () {});
    } catch (err) {
      setGenUI(false, "Generation failed: " + friendly(err));
    } finally { generating = false; }
  }

  /* ---------- device TTS fallback (labelled robotic) ---------- */
  var deviceSpeaking = false;
  function devicePreview() {
    var text = $("script").value.trim();
    if (!text) { toast("Write or load a script first"); return; }
    if (!("speechSynthesis" in window)) { toast("Device voice is not available in this browser"); return; }
    if (deviceSpeaking) { speechSynthesis.cancel(); deviceSpeaking = false; syncDeviceBtn(); return; }
    var eff = effective();
    var chunks = H.chunkText(text, 220), i = 0;
    deviceSpeaking = true; syncDeviceBtn();
    (function next() {
      if (!deviceSpeaking || i >= chunks.length) { deviceSpeaking = false; syncDeviceBtn(); return; }
      var u = new SpeechSynthesisUtterance(chunks[i++]);
      u.rate = Math.max(0.5, Math.min(2, eff.speed));
      u.pitch = Math.max(0, Math.min(2, 1 + eff.pitch / 12));
      u.onend = next; u.onerror = next;
      speechSynthesis.speak(u);
    })();
  }
  function syncDeviceBtn() {
    $("deviceBtn").innerHTML = icon("robot", 17) + "<span>" +
      (deviceSpeaking ? "Stop device voice" : "Preview with device voice (robotic)") + "</span>";
  }

  /* ---------- wire up ---------- */
  $("brandMark").innerHTML = icon("wave", 24);
  $("generateBtn").innerHTML = icon("spark", 19) + "<span>Generate natural voice</span>";
  syncDeviceBtn();
  renderSamples(); renderVoices(); renderStyles(); syncSliders(); renderHistory();
  $("script").value = state.script || "";
  refreshCounts();

  $("script").addEventListener("input", function () {
    state.script = $("script").value; save(); refreshCounts();
  });
  $("clearBtn").addEventListener("click", function () {
    $("script").value = ""; state.script = ""; save(); refreshCounts(); $("script").focus();
  });
  $("importFile").addEventListener("change", function (e) {
    var f = e.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      $("script").value = t.slice(0, 20000); state.script = $("script").value;
      save(); refreshCounts(); toast("Script imported");
    }).catch(function () { toast("Could not read that file"); });
  });
  $("speedRange").addEventListener("input", function (e) {
    state.speed = parseFloat(e.target.value); save(); syncSliders(); refreshCounts();
  });
  $("pitchRange").addEventListener("input", function (e) {
    state.pitch = parseInt(e.target.value, 10); save(); syncSliders();
  });
  $("pauseRange").addEventListener("input", function (e) {
    state.pauseMs = parseInt(e.target.value, 10); save(); syncSliders();
  });
  $("downloadBtn").addEventListener("click", downloadModel);
  $("cancelDownloadBtn").addEventListener("click", function () {
    downloadCancelled = true;
    $("modelStatus").textContent = "Cancelling… the current file may finish in the background.";
  });
  $("generateBtn").addEventListener("click", generate);
  $("cancelGenBtn").addEventListener("click", function () { genCancelled = true; });
  $("deviceBtn").addEventListener("click", devicePreview);
  $("playBtn").addEventListener("click", function () {
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  });
  $("waveCanvas").addEventListener("click", function (e) {
    if (!audio.duration) return;
    var r = e.target.getBoundingClientRect();
    audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
    updateTime();
  });
  $("shareBtn").addEventListener("click", async function () {
    if (!currentBlob) return;
    var file = new File([currentBlob], H.slugify(currentMeta && currentMeta.title) + ".wav",
      { type: "audio/wav" });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "Velora voice take" });
      } else if (navigator.share) {
        await navigator.share({ title: "Velora", text: "Made with Velora natural voice studio" });
      } else toast("Sharing is not supported here — download the WAV instead");
    } catch (e) { /* user closed the sheet */ }
  });

  scanCache().then(function (cached) {
    setModelUI(cached ? "ready" : "idle",
      cached ? "Model found in this device's cache." : "");
    if (cached) $("modelTitle").textContent = "Natural voice ready";
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" })
      .then(function (reg) { reg.update(); }).catch(function () {});
    var reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (reloaded) return; reloaded = true; location.reload();
    });
  }
})();
