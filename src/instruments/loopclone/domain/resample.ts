// Linear-interpolation resample of one channel to `outLen` samples. Used once, on restore, to bring
// loops saved at another sample rate onto the live context's grid (e.g. 48 kHz saved, 44.1 kHz now).
export function resample(src: Float32Array, outLen: number): Float32Array {
  if (src.length === outLen) return src;
  const out = new Float32Array(outLen);
  if (src.length === 0) return out;
  const step = src.length / outLen;
  for (let i = 0; i < outLen; i++) {
    const x = i * step;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, src.length - 1);
    const f = x - i0;
    out[i] = src[i0] * (1 - f) + src[i1] * f;
  }
  return out;
}
