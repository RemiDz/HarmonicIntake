const NOISE_THRESHOLD = 0.003;
const MIN_FREQ = 50;
const MAX_FREQ = 600;

// Module-level reusable buffers — allocated once, reused every frame
// to avoid GC pressure from ~60 allocations/second
let _normalizedBuf: Float32Array | null = null;
let _autocorrBuf: Float64Array | null = null;

/**
 * Detect the fundamental frequency from a time-domain audio buffer
 * using autocorrelation with parabolic interpolation.
 *
 * @param buffer - Float32Array from AnalyserNode.getFloatTimeDomainData()
 * @param sampleRate - AudioContext sample rate (typically 44100 or 48000)
 * @param previousHz Last accepted pitch, used only to follow a fading hum
 * @returns Detected frequency in Hz, or -1 if silence/no pitch detected
 */
export function detectPitch(buffer: Float32Array, sampleRate: number, previousHz = 0): number {
  const n = buffer.length;

  if (n < 4 || !Number.isFinite(sampleRate) || sampleRate <= 0) return -1;

  // Remove microphone DC offset before applying the existing RMS gate.
  let mean = 0;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    mean += buffer[i];
    energy += buffer[i] * buffer[i];
  }
  mean /= n;
  const rms = Math.sqrt(energy / n - mean * mean);
  // A capture device can attenuate a sustained tone. Only continue tracking
  // a quiet signal if it stays periodic and close to an established pitch.
  const quiet = rms < NOISE_THRESHOLD;
  if (!Number.isFinite(rms) || rms < 0.001 || (quiet && !previousHz)) return -1;

  if (!_normalizedBuf || _normalizedBuf.length !== n) {
    _normalizedBuf = new Float32Array(n);
  }
  for (let i = 0; i < n; i++) {
    _normalizedBuf[i] = (buffer[i] - mean) / rms;
  }

  // Include shorter lags so a high tone cannot be mistaken for its octave
  // below. Keep one extra neighbour for interpolation at the low limit.
  const searchEnd = Math.min(Math.ceil(sampleRate / MIN_FREQ), Math.floor(n / 2));
  if (!_autocorrBuf || _autocorrBuf.length < searchEnd + 2) {
    _autocorrBuf = new Float64Array(searchEnd + 2);
  }

  // Normalise each correlation by the energy of the two overlapping
  // segments. Otherwise the shrinking window pulls the peak sharp.
  let overlapEnergy = 2 * n;
  for (let lag = 1; lag <= searchEnd + 1; lag++) {
    overlapEnergy -= _normalizedBuf[n - lag] ** 2 + _normalizedBuf[lag - 1] ** 2;
    let sum = 0;
    for (let i = 0; i < n - lag; i++) {
      sum += _normalizedBuf[i] * _normalizedBuf[i + lag];
    }
    _autocorrBuf[lag] = overlapEnergy > 0 ? (2 * sum) / overlapEnergy : 0;
  }

  let interpolatedLag = -1;
  let best = quiet ? 0.6 : 0.35; // Minimum confidence
  let foundDip = false;
  for (let lag = 2; lag <= searchEnd; lag++) {
    const prev = _autocorrBuf[lag - 1];
    const curr = _autocorrBuf[lag];
    const next = _autocorrBuf[lag + 1];
    // Ignore small fluctuations on the initial slope near zero lag.
    if (curr <= 0) foundDip = true;
    if (!foundDip || curr <= prev || curr < next) continue;

    // Fit a parabola through each local maximum and its two neighbours.
    // The correction points toward the higher neighbour.
    const delta = (next - prev) / (2 * (2 * curr - prev - next));
    const peak = curr + (delta * (next - prev)) / 4;
    // Overlap is already normalised. Give shorter lags only a small
    // tie-break advantage so a strong second harmonic does not outrank
    // a better match at the full period when the voice changes colour.
    const score = peak * (1 - (0.25 * lag) / n);
    if (score > best) {
      best = score;
      interpolatedLag = lag + delta;
    }
  }

  if (interpolatedLag <= 0) return -1;
  const freq = sampleRate / interpolatedLag;
  if (quiet && Math.abs(freq / previousHz - 1) > 0.08) return -1;
  // Allow for sub-cent interpolation error at the two inclusive limits.
  if (freq < MIN_FREQ - 0.01 || freq > MAX_FREQ + 0.01) return -1;
  return Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq));
}
