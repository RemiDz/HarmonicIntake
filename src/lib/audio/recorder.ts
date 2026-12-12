const FFT_SIZE = 4096;
const SMOOTHING = 0.5;

export interface AudioRecorderHandle {
  analyser: AnalyserNode;
  sampleRate: number;
  getTimeDomainData: () => Float32Array;
  getFrequencyData: () => Float32Array;
  stop: () => void;
}

/** Start on a user gesture. Some browsers leave resume pending indefinitely. */
export async function resumeAudio(ctx: AudioContext, signal: AbortSignal) {
  if (ctx.state === 'running') return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let cancel!: () => void;
  const interrupted = new Promise<void>((_, reject) => {
    cancel = () => reject(new DOMException('Audio startup interrupted', 'AbortError'));
    signal.addEventListener('abort', cancel, { once: true });
    timeout = setTimeout(cancel, 5000);
  });
  try {
    await Promise.race([ctx.resume(), interrupted]);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}

/** Prepare the microphone before the breathing guide. No audio is sent to the speakers. */
export async function startRecording(
  signal = new AbortController().signal,
  onInterrupted?: () => void,
): Promise<AudioRecorderHandle> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
    throw new DOMException('Microphone capture is unavailable', 'NotSupportedError');
  }
  if (signal.aborted) throw new DOMException('Recording cancelled', 'AbortError');

  const ctx = new AudioContext();
  let stream: MediaStream | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let analyser: AnalyserNode | undefined;
  let mutedOutput: GainNode | undefined;
  let stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    signal.removeEventListener('abort', stop);
    ctx.removeEventListener('statechange', checkAudio);
    stream?.getTracks().forEach((track) => {
      track.removeEventListener('ended', interrupt);
      track.stop();
    });
    source?.disconnect();
    analyser?.disconnect();
    mutedOutput?.disconnect();
    if (ctx.state !== 'closed') void ctx.close().catch(() => {});
  }

  function interrupt() {
    if (stopped) return;
    stop();
    onInterrupted?.();
  }

  function checkAudio() {
    if (ctx.state !== 'running') interrupt();
  }

  signal.addEventListener('abort', stop, { once: true });
  try {
    // Unlock Web Audio synchronously with the button tap. The permission sheet
    // can remain open as long as needed, independent of the resume timeout.
    const ready = resumeAudio(ctx, signal).catch(() => {});
    const granted = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 1 },
      },
    });
    if (signal.aborted) {
      // getUserMedia cannot be cancelled while the system prompt is open.
      granted.getTracks().forEach((track) => track.stop());
      throw new DOMException('Recording cancelled', 'AbortError');
    }
    stream = granted;
    await ready;
    if (signal.aborted) throw new DOMException('Recording cancelled', 'AbortError');
    if (
      ctx.state !== 'running' ||
      stream.getTracks().some((track) => track.readyState === 'ended')
    ) {
      throw new DOMException('Microphone did not start', 'NotReadableError');
    }
    source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    analyser.smoothingTimeConstant = SMOOTHING;
    // Keep a complete rendering path even on engines that stop pulling
    // unconnected analysis nodes. Mute it before connecting the microphone.
    mutedOutput = ctx.createGain();
    mutedOutput.gain.value = 0;
    mutedOutput.connect(ctx.destination);
    analyser.connect(mutedOutput);
    source.connect(analyser);
    const activeAnalyser = analyser;

    const timeDomainBuffer = new Float32Array(analyser.fftSize);
    const frequencyBuffer = new Float32Array(analyser.frequencyBinCount);
    stream.getTracks().forEach((track) => track.addEventListener('ended', interrupt));
    ctx.addEventListener('statechange', checkAudio);

    return {
      analyser,
      sampleRate: ctx.sampleRate,
      getTimeDomainData() {
        activeAnalyser.getFloatTimeDomainData(timeDomainBuffer);
        return timeDomainBuffer;
      },
      getFrequencyData() {
        activeAnalyser.getFloatFrequencyData(frequencyBuffer);
        return frequencyBuffer;
      },
      stop,
    };
  } catch (error) {
    stop();
    throw error;
  }
}
