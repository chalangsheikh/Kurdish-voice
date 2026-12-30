// The listening part of Kurdish Voice. It runs in a Web Worker, on the visitor's own device.
// Speech model: Homam Kurdish Voice v2.6 by Ayoob Nazi, CC BY-SA 4.0.
"use strict";
const RATE = 16000, MELS = 80, BLANK = 0, UNK = 2, VOCAB = 500, DIM = 512;

/* ---------- sound -> log-mel features (same maths as Kaldi) ---------- */
const WIN = 400, HOP = 160, NFFT = 512;
const povey = Float64Array.from({ length: WIN }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WIN - 1))) ** 0.85);
const melOf = (f) => 1127 * Math.log(1 + f / 700);
const bank = (() => {
  const lo = melOf(20), hi = melOf(RATE / 2 - 400), step = (hi - lo) / (MELS + 1), out = [];
  for (let m = 0; m < MELS; m++) {
    const left = lo + m * step, mid = left + step, right = mid + step, w = [];
    let first = -1;
    for (let k = 0; k < NFFT / 2; k++) {
      const x = melOf((k * RATE) / NFFT);
      if (x > left && x < right) {
        if (first < 0) first = k;
        w.push(x <= mid ? (x - left) / (mid - left) : (right - x) / (right - mid));
      }
    }
    out.push([first, w]);
  }
  return out;
})();
const cosT = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / NFFT));
const sinT = Float64Array.from({ length: NFFT / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / NFFT));
const swap = Uint16Array.from({ length: NFFT }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) r |= ((i >> b) & 1) << (8 - b); return r; });

function fft(re, im) {
  for (let i = 0; i < NFFT; i++) { const j = swap[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= NFFT; size *= 2) {
    const half = size / 2, jump = NFFT / size;
    for (let i = 0; i < NFFT; i += size) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, c = cosT[k * jump], s = sinT[k * jump];
      const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}

function features(pcm) {
  const n = pcm.length, T = Math.floor((n + HOP / 2) / HOP), out = new Float32Array(T * MELS);
  const re = new Float64Array(NFFT), im = new Float64Array(NFFT);
  for (let t = 0; t < T; t++) {
    re.fill(0); im.fill(0);
    let mean = 0;
    for (let i = 0; i < WIN; i++) {
      let s = t * HOP + HOP / 2 - WIN / 2 + i;
      while (s < 0 || s >= n) s = s < 0 ? -s - 1 : 2 * n - 1 - s;
      re[i] = pcm[s]; mean += pcm[s];
    }
    mean /= WIN;
    for (let i = 0; i < WIN; i++) re[i] -= mean;
    for (let i = WIN - 1; i > 0; i--) re[i] -= 0.97 * re[i - 1];
    re[0] -= 0.97 * re[0];
    for (let i = 0; i < WIN; i++) re[i] *= povey[i];
    fft(re, im);
    for (let m = 0; m < MELS; m++) {
      const [first, w] = bank[m];
      let e = 0;
      for (let k = 0; k < w.length; k++) { const j = first + k; e += w[k] * (re[j] * re[j] + im[j] * im[j]); }
      out[t * MELS + m] = Math.log(Math.max(e, 1.1920929e-7));
    }
  }
  return { data: out, frames: T };
}

/* ---------- features -> words ---------- */
let rt, enc, dec, joi, words;
const heard = new Map(); // decoder answers already computed, by the last two word pieces

async function context(a, b) {
  const key = a * VOCAB + b;
  if (!heard.has(key)) {
    const y = new rt.Tensor("int64", BigInt64Array.of(BigInt(a), BigInt(b)), [1, 2]);
    heard.set(key, (await dec.run({ y })).decoder_out.data);
  }
  return heard.get(key);
}

const addLog = (a, b) => { const m = Math.max(a, b); return m + Math.log1p(Math.exp(Math.min(a, b) - m)); };
const spell = (ids) => ids.map((i) => words[i]).join("").replace(/▁/g, " ").trim();

/** Beam search. Returns the best readings, most likely first. */
async function transcribe(pcm, width) {
  if (pcm.length < RATE * 0.3) return [];
  const f = features(pcm);
  const e = (await enc.run({
    x: new rt.Tensor("float32", f.data, [1, f.frames, MELS]),
    x_lens: new rt.Tensor("int64", BigInt64Array.of(BigInt(f.frames)), [1]),
  })).encoder_out;
  const T = e.dims[1];
  let beam = [{ ids: [], score: 0 }];
  for (let t = 0; t < T; t++) {
    const n = beam.length, eo = new Float32Array(n * DIM), co = new Float32Array(n * DIM);
    const frame = e.data.subarray(t * DIM, (t + 1) * DIM);
    for (let h = 0; h < n; h++) {
      const s = beam[h].ids, L = s.length;
      eo.set(frame, h * DIM);
      co.set(await context(L > 1 ? s[L - 2] : BLANK, L ? s[L - 1] : BLANK), h * DIM);
    }
    const logit = (await joi.run({ encoder_out: new rt.Tensor("float32", eo, [n, DIM]), decoder_out: new rt.Tensor("float32", co, [n, DIM]) })).logit.data;
    const next = new Map();
    for (let h = 0; h < n; h++) {
      const row = logit.subarray(h * VOCAB, (h + 1) * VOCAB);
      let top = -Infinity, sum = 0;
      for (const v of row) if (v > top) top = v;
      for (const v of row) sum += Math.exp(v - top);
      const base = beam[h].score - top - Math.log(sum);
      const picks = [];
      for (let i = 0; i < VOCAB; i++) if (row[i] > top - 9) picks.push(i);
      picks.sort((a, b) => row[b] - row[a]).length = Math.min(width, picks.length);
      for (const i of picks) {
        const ids = i === BLANK || i === UNK ? beam[h].ids : [...beam[h].ids, i], key = ids.join();
        const score = base + row[i], old = next.get(key);
        if (old) old.score = addLog(old.score, score); else next.set(key, { ids, score });
      }
    }
    beam = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width);
  }
  beam.sort((a, b) => b.score / (b.ids.length + 2) - a.score / (a.ids.length + 2));
  return [...new Set(beam.map((b) => spell(b.ids)))].filter(Boolean);
}

async function open(runtime, files, options) {
  rt = runtime;
  words = [];
  for (const line of files.tokens.split("\n")) { const cut = line.lastIndexOf(" "); if (cut > 0) words[+line.slice(cut + 1)] = line.slice(0, cut); }
  enc = await rt.InferenceSession.create(files.encoder, options);
  dec = await rt.InferenceSession.create(files.decoder, options);
  joi = await rt.InferenceSession.create(files.joiner, options);
}

/* ---------- worker side ---------- */
if (typeof importScripts === "function") {
  const STORE = "kurdish-voice-model-1";
  const SIZE = { encoder: 31669069, decoder: 2093081, joiner: 259483, engine: 11815498 };
  const total = Object.values(SIZE).reduce((a, b) => a + b);
  const got = {};
  const report = () => postMessage({ type: "progress", part: Math.min(1, Object.values(got).reduce((a, b) => a + b, 0) / total) });

  async function fetchFile(name, url) {
    let store = null;
    try { store = await caches.open(STORE); const hit = await store.match(url); if (hit) { const b = await hit.arrayBuffer(); if (b.byteLength === SIZE[name]) { got[name] = SIZE[name]; report(); return b; } } } catch { store = null; }
    const res = await fetch(url);
    if (!res.ok) throw new Error(name + " " + res.status);
    const reader = res.body.getReader(), buf = new Uint8Array(SIZE[name]);
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > buf.length) throw new Error(name + " size");
      buf.set(value, at); at += value.length; got[name] = at; report();
    }
    if (at !== buf.length) throw new Error(name + " cut short");
    if (store) try { await store.put(url, new Response(buf)); } catch { /* no room to keep it: fine */ }
    return buf.buffer;
  }

  let ready = null;
  function load() {
    return (ready ||= (async () => {
      const at = (p) => new URL(p, self.location.href).href;
      const [encoder, decoder, joiner, wasm, tokens] = await Promise.all([
        fetchFile("encoder", at("models/encoder.onnx")), fetchFile("decoder", at("models/decoder.onnx")), fetchFile("joiner", at("models/joiner.onnx")),
        fetchFile("engine", at("ort/ort-wasm-simd-threaded.wasm")), fetch(at("models/tokens.txt")).then((r) => r.text()),
      ]);
      importScripts(at("ort/ort.wasm.min.js"));
      self.ort.env.wasm.wasmBinary = wasm;
      self.ort.env.wasm.wasmPaths = at("ort/");
      self.ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      await open(self.ort, { encoder: new Uint8Array(encoder), decoder: new Uint8Array(decoder), joiner: new Uint8Array(joiner), tokens }, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      await transcribe(new Float32Array(RATE), 1); // warm up
    })().catch((e) => { ready = null; throw e; }));
  }

  let line = Promise.resolve();
  onmessage = ({ data }) => {
    line = line.then(async () => {
      try {
        await load();
        if (data.type === "load") postMessage({ type: "ready" });
        if (data.type === "hear") postMessage({ type: "heard", id: data.id, texts: await transcribe(data.pcm, data.width) });
      } catch (e) { postMessage({ type: "error", id: data.id, during: data.type, message: String((e && e.message) || e) }); }
    });
  };
}
if (typeof module !== "undefined") module.exports = { features, transcribe, open };
