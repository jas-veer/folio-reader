// Folio Kokoro-82M Offline Neural TTS Web Worker
// Runs 100% locally in the browser using WebGPU (when available) or WASM fallback.
// Model weights (~90 MB q8 on WASM) are cached automatically after the first download.

let tts = null;
let loadingPromise = null;
let activeBackend = null;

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
    self.postMessage({ type: 'status', status: 'loading', backend: activeBackend, message: `Initializing Kokoro-82M (${device.toUpperCase()})...` });

    const mod = await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
    const { KokoroTTS } = mod;

    try {
      tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype,
        device,
        progress_callback: (info) => {
          if (info && typeof info.progress === 'number') {
            self.postMessage({
              type: 'progress',
              progress: Math.round(info.progress),
              file: info.file || ''
            });
          } else if (info && info.status) {
            self.postMessage({ type: 'status', status: 'loading', backend: activeBackend, message: info.status });
          }
        }
      });
    } catch (err) {
      // If WebGPU fails mid-init on an older driver, transparently fall back to WASM q8
      if (device === 'webgpu') {
        activeBackend = 'wasm · q8';
        self.postMessage({ type: 'status', status: 'loading', backend: activeBackend, message: 'Falling back to WASM (q8)...' });
        tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
          dtype: 'q8',
          device: 'wasm',
          progress_callback: (info) => {
            if (info && typeof info.progress === 'number') {
              self.postMessage({ type: 'progress', progress: Math.round(info.progress), file: info.file || '' });
            }
          }
        });
      } else {
        throw err;
      }
    }

    self.postMessage({ type: 'ready', backend: activeBackend });
    return tts;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    self.postMessage({ type: 'error', error: err && err.message ? err.message : String(err) });
    throw err;
  }
}

self.addEventListener('message', async (event) => {
  const msg = event.data || {};
  if (msg.type === 'load') {
    try { await ensureModel(); } catch (e) {}
    return;
  }
  if (msg.type === 'synthesize') {
    const { id, text, voice, speed } = msg;
    try {
      const model = await ensureModel();
      const result = await model.generate(text, {
        voice: voice || 'af_heart',
        speed: Number(speed) || 1.0
      });
      let wavBlob;
      if (typeof result.toBlob === 'function') {
        wavBlob = result.toBlob();
      } else {
        wavBlob = encodeWav(result.audio, result.sampling_rate || 24000);
      }
      self.postMessage({ type: 'audio', id, blob: wavBlob });
    } catch (err) {
      self.postMessage({ type: 'error', id, error: err && err.message ? err.message : String(err) });
    }
  }
});
