// Local semantic embeddings for the memory: a small multilingual model (multilingual-e5-small, 384 dimensions,
// about 130 MB) that runs on this computer with ONNX Runtime. It downloads once into ~/.mindbase/models; after that
// it works offline and nothing leaves the machine. If it cannot load, the memory falls back to keyword search.
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

export const MODEL = 'Xenova/multilingual-e5-small';
export const DIMS = 384;
export const MODELS_DIR = join(process.env.MINDBASE_HOME || join(homedir(), '.mindbase'), 'models');

let pipe = null;
let loading = null;
let lastError = null;

export const isReady = () => !!pipe;
export const status = () => ({ ready: !!pipe, loading: !!loading && !pipe, error: lastError, model: MODEL, cached: existsSync(join(MODELS_DIR, ...MODEL.split('/'))) });

// Start loading (and downloading the first time) without waiting for it.
export function warm() {
  if (pipe || loading) return loading;
  loading = (async () => {
    try {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.cacheDir = MODELS_DIR;
      env.allowLocalModels = true;
      pipe = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
      lastError = null;
      return pipe;
    } catch (e) {
      lastError = String(e?.message || e).slice(0, 300);
      loading = null;
      return null;
    }
  })();
  return loading;
}

// e5 models expect "query: " for searches and "passage: " for stored text. Returns normalized Float32Arrays.
export async function embed(texts, kind = 'passage', { wait = true } = {}) {
  if (!pipe) {
    if (!wait) return null;
    await warm();
    if (!pipe) return null;
  }
  const out = [];
  for (let i = 0; i < texts.length; i += 16) {
    const batch = texts.slice(i, i + 16).map((t) => `${kind}: ${String(t || '').slice(0, 2000)}`);
    const res = await pipe(batch, { pooling: 'mean', normalize: true });
    const data = res.data;
    for (let j = 0; j < batch.length; j++) out.push(Float32Array.from(data.subarray(j * DIMS, (j + 1) * DIMS)));
  }
  return out;
}

export function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export const toBlob = (v) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
export const fromBlob = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
