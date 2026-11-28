import type { AudioTelemetry } from "../types";

export interface NoiseMetrics {
  rawRms: number;
  filteredRms: number;
  noiseFloorRms: number;
  snrDb: number;
  isSpeechDetected: boolean;
}

export interface RecordedClip {
  audioBase64: string;
  mimeType: string;
  filename: string;
  telemetry: AudioTelemetry;
}

/**
 * Web Audio API bandpass noise-suppression pipeline:
 * Mic -> [Highpass 250Hz] -> [Lowpass 3400Hz] -> Analyser + 16kHz Mono WAV capture
 * with Auto-VAD pause detection (1.2s silence after speech).
 */
export class FilteredAudioCapture {
  private stream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private highpass: BiquadFilterNode | null = null;
  private lowpass: BiquadFilterNode | null = null;
  private rawAnalyser: AnalyserNode | null = null;
  private filteredAnalyser: AnalyserNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;

  private chunks: Float32Array[] = [];
  private sampleRate = 48000;
  private startTime = 0;
  private noiseFilterEnabled = true;
  private noiseFloor = 0.003;
  private hasSpoken = false;
  private silenceStartMs: number | null = null;
  private rafId: number | null = null;
  private peakAmplitude = 0;
  private sumSquares = 0;
  private totalSamples = 0;
  private speechRmsSumSquares = 0;
  private speechFrameCount = 0;
  private maxFilteredRms = 0;
  private autoVadEnabled = false;
  private onAutoStopCallback: (() => void) | null = null;
  private onMetricsCallback: ((m: NoiseMetrics) => void) | null = null;

  async start(options: {
    noiseFilterEnabled: boolean;
    autoVadEnabled: boolean;
    onMetrics: (metrics: NoiseMetrics) => void;
    onAutoStop: () => void;
  }): Promise<void> {
    this.stopMediaOnly();
    this.noiseFilterEnabled = options.noiseFilterEnabled;
    this.autoVadEnabled = options.autoVadEnabled;
    this.onMetricsCallback = options.onMetrics;
    this.onAutoStopCallback = options.onAutoStop;

    this.chunks = [];
    this.hasSpoken = false;
    this.silenceStartMs = null;
    this.noiseFloor = 0.003;
    this.peakAmplitude = 0;
    this.sumSquares = 0;
    this.totalSamples = 0;
    this.speechRmsSumSquares = 0;
    this.speechFrameCount = 0;
    this.maxFilteredRms = 0;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioCtx = new Ctx();
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }
    this.sampleRate = this.audioCtx.sampleRate;
    this.startTime = performance.now();

    this.sourceNode = this.audioCtx.createMediaStreamSource(this.stream);
    this.rawAnalyser = this.audioCtx.createAnalyser();
    this.rawAnalyser.fftSize = 1024;

    this.highpass = this.audioCtx.createBiquadFilter();
    this.highpass.type = "highpass";
    this.highpass.frequency.value = 250; // Cuts diesel tractor & wind rumble
    this.highpass.Q.value = 0.707;

    this.lowpass = this.audioCtx.createBiquadFilter();
    this.lowpass.type = "lowpass";
    this.lowpass.frequency.value = 3400; // Cuts metallic factory/mandi screech
    this.lowpass.Q.value = 0.707;

    this.filteredAnalyser = this.audioCtx.createAnalyser();
    this.filteredAnalyser.fftSize = 1024;

    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);
    this.silentGain = this.audioCtx.createGain();
    this.silentGain.gain.value = 0;

    this.sourceNode.connect(this.rawAnalyser);
    if (this.noiseFilterEnabled) {
      this.sourceNode.connect(this.highpass);
      this.highpass.connect(this.lowpass);
      this.lowpass.connect(this.filteredAnalyser);
    } else {
      this.sourceNode.connect(this.filteredAnalyser);
    }

    this.filteredAnalyser.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioCtx.destination);

    this.processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input.length);
      copy.set(input);
      this.chunks.push(copy);

      for (let i = 0; i < copy.length; i += 1) {
        const abs = Math.abs(copy[i]);
        if (abs > this.peakAmplitude) this.peakAmplitude = abs;
        this.sumSquares += copy[i] * copy[i];
      }
      this.totalSamples += copy.length;
    };

    this.pumpMetrics();
  }

  setNoiseFilter(enabled: boolean): void {
    if (!this.audioCtx || !this.sourceNode || !this.highpass || !this.lowpass || !this.filteredAnalyser) {
      this.noiseFilterEnabled = enabled;
      return;
    }
    if (this.noiseFilterEnabled === enabled) return;
    this.noiseFilterEnabled = enabled;

    try {
      this.sourceNode.disconnect();
      this.highpass.disconnect();
      this.lowpass.disconnect();
      if (this.rawAnalyser) {
        this.sourceNode.connect(this.rawAnalyser);
      }
      if (enabled) {
        this.sourceNode.connect(this.highpass);
        this.highpass.connect(this.lowpass);
        this.lowpass.connect(this.filteredAnalyser);
      } else {
        this.sourceNode.connect(this.filteredAnalyser);
      }
    } catch {
      // Ignore graph race during teardown
    }
  }

  private pumpMetrics = (): void => {
    if (!this.rawAnalyser || !this.filteredAnalyser) return;
    const rawBuf = new Float32Array(this.rawAnalyser.fftSize);
    const filtBuf = new Float32Array(this.filteredAnalyser.fftSize);
    this.rawAnalyser.getFloatTimeDomainData(rawBuf);
    this.filteredAnalyser.getFloatTimeDomainData(filtBuf);

    const rawRms = computeRms(rawBuf);
    const filteredRms = computeRms(filtBuf);

    // Track rolling ambient noise floor during quiet frames
    if (filteredRms < this.noiseFloor * 1.4) {
      this.noiseFloor = this.noiseFloor * 0.92 + filteredRms * 0.08;
    }
    const safeFloor = Math.max(0.001, this.noiseFloor);
    const snrDb = Math.max(0, Math.min(35, 20 * Math.log10(Math.max(filteredRms, safeFloor) / safeFloor)));
    if (filteredRms > this.maxFilteredRms) {
      this.maxFilteredRms = filteredRms;
    }

    const speechThreshold = Math.max(0.01, this.noiseFloor * 2.2);
    const isSpeech = filteredRms > speechThreshold;

    const now = performance.now();
    if (isSpeech) {
      this.hasSpoken = true;
      this.silenceStartMs = null;
      this.speechRmsSumSquares += filteredRms * filteredRms;
      this.speechFrameCount += 1;
    } else if (this.autoVadEnabled && this.hasSpoken) {
      if (this.silenceStartMs === null) {
        this.silenceStartMs = now;
      } else if (now - this.silenceStartMs >= 1200) {
        this.onAutoStopCallback?.();
        return;
      }
    }

    this.onMetricsCallback?.({
      rawRms,
      filteredRms,
      noiseFloorRms: this.noiseFloor,
      snrDb,
      isSpeechDetected: isSpeech,
    });

    this.rafId = requestAnimationFrame(this.pumpMetrics);
  };

  stopAndEncode(): RecordedClip {
    const durationMs = Math.max(100, Math.round(performance.now() - this.startTime));
    const overallRms = this.totalSamples > 0 ? Math.sqrt(this.sumSquares / this.totalSamples) : 0;
    const activeSpeechRms =
      this.speechFrameCount > 0
        ? Math.sqrt(this.speechRmsSumSquares / this.speechFrameCount)
        : Math.max(overallRms, this.maxFilteredRms, this.peakAmplitude * 0.3);
    const safeFloor = Math.max(0.001, this.noiseFloor);
    const effectiveSnrDb = Math.max(
      0,
      Math.min(35, 20 * Math.log10(Math.max(activeSpeechRms, safeFloor) / safeFloor))
    );

    const merged = mergeFloat32Chunks(this.chunks, this.totalSamples);
    const resampled = downsampleBuffer(merged, this.sampleRate, 16000);
    const wavBytes = encodeWav16BitMono(resampled, 16000);
    const audioBase64 = uint8ToBase64(wavBytes);

    this.stopMediaOnly();

    return {
      audioBase64,
      mimeType: "audio/wav",
      filename: `bolisetu_${Date.now()}.wav`,
      telemetry: {
        rms: Number(activeSpeechRms.toFixed(4)),
        peak: Number(this.peakAmplitude.toFixed(4)),
        snr_db: Number(effectiveSnrDb.toFixed(2)),
        duration_ms: durationMs,
        noise_filter_enabled: this.noiseFilterEnabled,
      },
    };
  }

  stopMediaOnly(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.processor?.disconnect();
    this.silentGain?.disconnect();
    this.filteredAnalyser?.disconnect();
    this.lowpass?.disconnect();
    this.highpass?.disconnect();
    this.rawAnalyser?.disconnect();
    this.sourceNode?.disconnect();
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
    }
    if (this.audioCtx && this.audioCtx.state !== "closed") {
      void this.audioCtx.close();
    }
    this.stream = null;
    this.audioCtx = null;
    this.sourceNode = null;
    this.highpass = null;
    this.lowpass = null;
    this.rawAnalyser = null;
    this.filteredAnalyser = null;
    this.processor = null;
    this.silentGain = null;
  }
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / Math.max(1, samples.length));
}

function mergeFloat32Chunks(chunks: Float32Array[], totalLength: number): Float32Array {
  const result = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function downsampleBuffer(buffer: Float32Array, inputRate: number, outputRate: number): Float32Array {
  if (inputRate === outputRate || buffer.length === 0) return buffer;
  const ratio = inputRate / outputRate;
  const newLength = Math.max(1, Math.round(buffer.length / ratio));
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWav16BitMono(samples: Float32Array, sampleRate: number): Uint8Array {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Uint8Array(buffer);
}

function writeAscii(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i += 1) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
