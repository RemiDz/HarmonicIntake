function sinc(x: number): number {
  return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
}

// The Blackman window used by AnalyserNode spreads a sinusoid over the
// surrounding bins. Its cosine terms give these shifted sinc responses.
function blackmanResponse(offset: number): number {
  return (
    0.42 * sinc(offset) +
    0.25 * (sinc(offset - 1) + sinc(offset + 1)) +
    0.04 * (sinc(offset - 2) + sinc(offset + 2))
  );
}

/**
 * Estimate harmonic-to-noise ratio from an AnalyserNode spectrum in dB.
 * Compare the first 12 harmonics with residual power up to 4 kHz.
 */
function splitPower(
  frequencyData: Float32Array,
  fundamental: number,
  sampleRate: number,
  fftSize: number,
) {
  if (!Number.isFinite(fundamental) || fundamental <= 0) return { harmonicPower: 0, noisePower: 0 };

  const binHz = sampleRate / fftSize;
  const spacing = fundamental / binHz;
  const maxBin = Math.min(frequencyData.length, Math.ceil(4000 / binHz));
  let harmonicPower = 0;
  let noisePower = 0;

  for (let bin = 1; bin < maxBin; bin++) {
    if (!Number.isFinite(frequencyData[bin])) continue;
    const power = 10 ** (frequencyData[bin] / 10);
    // Assign each bin to at most one harmonic, even when lobes overlap.
    const harmonic = Math.round(bin / spacing);
    const centre = harmonic * spacing;
    const offset = bin - centre;
    const peakBin = Math.round(centre);
    let matched = 0;

    // Blackman's main lobe ends three bins from the fractional centre.
    // Cap each bin by the expected leakage from its harmonic, allowing
    // 1 dB for pitch rounding and smoothing. Excess power stays in noise.
    if (
      harmonic >= 1 &&
      harmonic <= 12 &&
      harmonic * fundamental <= 4000 &&
      Math.abs(offset) < 3 &&
      Number.isFinite(frequencyData[peakBin])
    ) {
      const ratio = blackmanResponse(offset) / blackmanResponse(peakBin - centre);
      const peakPower = 10 ** ((frequencyData[peakBin] + 1) / 10);
      matched = Math.min(power, peakPower * ratio * ratio);
    }
    harmonicPower += matched;
    noisePower += power - matched;
  }

  return { harmonicPower, noisePower };
}

function ratioDb({ harmonicPower, noisePower }: { harmonicPower: number; noisePower: number }) {
  if (harmonicPower <= 0) return 0;
  if (noisePower <= 0) return 50;
  return Math.min(50, 10 * Math.log10(harmonicPower / noisePower));
}

export function calculateHNR(
  frequencyData: Float32Array,
  fundamental: number,
  sampleRate: number,
  fftSize: number,
) {
  return ratioDb(splitPower(frequencyData, fundamental, sampleRate, fftSize));
}

// Compare each spectrum with its own detected pitch. Analysing an averaged
// spectrum at a single mean pitch misclassifies changes of note as noise.
export function recordingHNR(
  spectra: Float32Array[],
  pitches: number[],
  sampleRate: number,
  fftSize: number,
) {
  if (spectra.length !== pitches.length)
    throw Error('Each spectrum requires a corresponding pitch.');
  let harmonicPower = 0;
  let noisePower = 0;
  for (let i = 0; i < spectra.length; i++) {
    const power = splitPower(spectra[i], pitches[i], sampleRate, fftSize);
    harmonicPower += power.harmonicPower;
    noisePower += power.noisePower;
  }
  return ratioDb({ harmonicPower, noisePower });
}
