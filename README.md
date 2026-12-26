# Velora — natural voice studio

**Live: https://iambangees.github.io/velora/**

Turn scripts into natural speech, entirely on your device. Velora runs the
free, open **Kokoro-82M** voice model in the browser — no account, no
per-character billing, and your script never leaves your device.

## Features

- **12 synthetic voices** (US and UK) from the Kokoro voice pack
- **6 style presets** — Narration, Podcast, Story, Ad, Calm, Energetic —
  each setting speed, pitch and pause length, all adjustable by slider
- **Long scripts** are chunked on sentence and paragraph boundaries with
  progress and cancel; paragraph breaks become natural pauses
- **Waveform player** with seek, share sheet support and **WAV download**
- **Take history** stored locally (IndexedDB), replayable and deletable
- **Sample scripts** including a story excerpt, podcast intro and ad read
- **Instant device-voice preview** while the natural model downloads
  (clearly labelled — it is the robotic system voice, not Velora's model)
- Installable PWA; works offline once the model is cached

## How it works

Nothing downloads on page load. Tapping **Download voice model** fetches
Kokoro-82M (ONNX, q8, ~86–92 MB) via
[kokoro-js](https://www.npmjs.com/package/kokoro-js) /
Transformers.js, caches it in the browser, and runs inference locally
(WASM). Generation, pitch shifting, silence insertion and WAV encoding
all happen client-side.

## Honest limits

- English voices are natural; Hausa and Pidgin are not in this free model.
- Exports are WAV (lossless). MP3 encoding is not built in.
- Pitch shifting resamples the audio, so higher pitch runs slightly shorter.
- No voice cloning — Velora does not imitate real people.

## Run locally

```bash
# any static server works
npx serve site
# tests (browser test uses a mocked model)
node test-unit.js
node test-browser.js
```

## Tech

Vanilla HTML/CSS/JS, custom inline SVG icons, Kokoro-82M via kokoro-js,
service worker (network-first, cache as offline fallback).

Part of the [Bangees](https://iambangees.github.io/bangees-hub/) project family.
