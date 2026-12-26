// Folio Dual Offline Neural TTS Web Worker
// - English: Kokoro-82M (onnx-community/Kokoro-82M-v1.0-ONNX) via kokoro-js
// - Hindi (Devanagari): Meta MMS TTS Hindi (Xenova/mms-tts-hin) via Transformers.js
// Models download once and cache automatically in browser CacheStorage.

let tts = null;
let loadingPromise = null;
let activeBackend = null;

let hindiPipe = null;
let hindiLoadingPromise = null;

async function detectDeviceAndDtype() {
  try {
    if (typeof navigator !== 'undefined' && navigator.gpu) {
      const adapter = await navigator.gpu.requestAdapter().catch(() => null);
      if (adapter) return { device: 'webgpu', dtype: 'fp32' };
    }
  } catch (e) {}
  return { device: 'wasm', dtype: 'q8' };
}

function encodeWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

async function ensureModel() {
  if (tts) return tts;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const { device, dtype } = await detectDeviceAndDtype();
    activeBackend = `${device} · ${dtype}`;
    self.postMessage({ type: 'status', engine: 'en', status: 'loading', backend: activeBackend, message: `Initializing Kokoro-82M (${device.toUpperCase()})...` });

    const mod = await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
    const { KokoroTTS } = mod;

    try {
      tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype,
        device,
        progress_callback: (info) => {
          if (info && typeof info.progress === 'number') {
            self.postMessage({ type: 'progress', engine: 'en', progress: Math.round(info.progress), file: info.file || '' });
          } else if (info && info.status) {
            self.postMessage({ type: 'status', engine: 'en', status: 'loading', backend: activeBackend, message: info.status });
          }
        }
      });
    } catch (err) {
      if (device === 'webgpu') {
        activeBackend = 'wasm · q8';
        self.postMessage({ type: 'status', engine: 'en', status: 'loading', backend: activeBackend, message: 'Falling back to WASM (q8)...' });
        tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (info) => {
            if (info && typeof info.progress === 'number') {
              self.postMessage({ type: 'progress', engine: 'en', progress: Math.round(info.progress), file: info.file || '' });
            }
          }
        });
      } else {
        throw err;
      }
    }

    self.postMessage({ type: 'ready', engine: 'en', backend: activeBackend });
    return tts;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    self.postMessage({ type: 'error', engine: 'en', error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

async function ensureHindiModel() {
  if (hindiPipe) return hindiPipe;
  if (hindiLoadingPromise) return hindiLoadingPromise;

  hindiLoadingPromise = (async () => {
    self.postMessage({ type: 'status', engine: 'hi', status: 'loading', message: 'Initializing Hindi MMS-TTS (~38 MB quantized)...' });
    const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1/+esm');
    const { pipeline } = mod;

    hindiPipe = await pipeline('text-to-speech', 'Xenova/mms-tts-hin', {
      dtype: 'q8',
      progress_callback: (info) => {
        if (info && typeof info.progress === 'number') {
          self.postMessage({ type: 'progress', engine: 'hi', progress: Math.round(info.progress), file: info.file || '' });
        } else if (info && info.status) {
          self.postMessage({ type: 'status', engine: 'hi', status: 'loading', message: info.status });
        }
      }
    });

    self.postMessage({ type: 'ready', engine: 'hi', backend: 'MMS-TTS · Hindi' });
    return hindiPipe;
  })();

  try {
    return await hindiLoadingPromise;
  } catch (err) {
    hindiLoadingPromise = null;
    self.postMessage({ type: 'error', engine: 'hi', error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

self.addEventListener('message', async (event) => {
  const msg = event.data || {};
  if (msg.type === 'load') {
    try { await ensureModel(); } catch (e) {}
    return;
  }
  if (msg.type === 'load_hindi') {
    try { await ensureHindiModel(); } catch (e) {}
    return;
  }
  if (msg.type === 'synthesize') {
    const { id, text, voice, speed, lang } = msg;
    const isHindi = lang === 'hi' || /[\u0900-\u097F]/.test(text || '');
    try {
      if (isHindi) {
        const pipe = await ensureHindiModel();
        const out = await pipe(text);
        const wavBlob = encodeWav(out.audio, out.sampling_rate || 16000);
        self.postMessage({ type: 'audio', id, blob: wavBlob, engine: 'hi' });
      } else {
        const model = await ensureModel();
        const result = await model.generate(text, {
          voice: voice || 'af_heart',
          speed: Number(speed) || 1.0
        });
        const wavBlob = typeof result.toBlob === 'function'
          ? result.toBlob()
          : encodeWav(result.audio, result.sampling_rate || 24000);
        self.postMessage({ type: 'audio', id, blob: wavBlob, engine: 'en' });
      }
    } catch (err) {
      self.postMessage({ type: 'error', id, engine: isHindi ? 'hi' : 'en', error: err && err.message ? err.message : String(err) });
    }
  }
});
