export type RangeSound = 'fire' | 'hit' | 'reload' | 'switch' | 'inspect' | 'start' | 'end' | 'empty' | 'miss';

interface Tone {
  from: number;
  to: number;
  length: number;
  gain: number;
  wave?: OscillatorType;
  offset?: number;
}

interface Noise {
  frequency: number;
  length: number;
  gain: number;
  offset?: number;
}

export class RangeAudio {
  private context: AudioContext | null = null;
  private volume = 0.75;
  private master: GainNode | null = null;
  private input: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  async unlock() {
    try {
      if (!this.context || this.context.state === 'closed') this.createGraph();
      if (this.context?.state === 'suspended') await this.context.resume();
    } catch {
      // Audio is optional on devices with playback blocked by the browser.
    }
  }

  private createGraph() {
    const context = new AudioContext({ latencyHint: 'interactive' });
    this.context = context;
    this.master = context.createGain();
    this.input = context.createGain();
    this.master.gain.value = this.volume * this.volume;
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -11;
    limiter.knee.value = 17;
    limiter.ratio.value = 5;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.16;
    this.input.connect(limiter);
    limiter.connect(this.master);
    this.master.connect(context.destination);

    const length = Math.round(context.sampleRate * 0.34);
    this.noiseBuffer = context.createBuffer(1, length, context.sampleRate);
    const noise = this.noiseBuffer.getChannelData(0);
    // Seeded noise makes the tool's sound consistent across repeat runs.
    let state = 5771;
    const random = () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000 * 2 - 1;
    };
    for (let i = 0; i < noise.length; i++) noise[i] = random();

    const air = context.createConvolver();
    const tail = context.createBuffer(2, length, context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const buffer = tail.getChannelData(channel);
      const delay = Math.round(context.sampleRate * (channel === 0 ? 0.012 : 0.018));
      for (let i = delay; i < length; i++) {
        const t = (i - delay) / context.sampleRate;
        buffer[i] = random() * Math.exp(-22 * t) * Math.min(1, t * 90) * 0.25;
      }
    }
    air.buffer = tail;
    const returnMix = context.createGain();
    returnMix.gain.value = 0.19;
    this.input.connect(air);
    air.connect(returnMix);
    returnMix.connect(limiter);
  }

  setVolume(volume: number) {
    this.volume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.75;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(this.volume * this.volume, this.context.currentTime, 0.045);
    }
  }

  private tone(context: AudioContext, input: AudioNode, start: number, spec: Tone) {
    const t = start + (spec.offset ?? 0);
    const osc = context.createOscillator();
    const envelope = context.createGain();
    osc.type = spec.wave ?? 'sine';
    osc.frequency.setValueAtTime(spec.from, t);
    osc.frequency.exponentialRampToValueAtTime(spec.to, t + spec.length);
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.exponentialRampToValueAtTime(spec.gain, t + 0.007);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + spec.length);
    osc.connect(envelope);
    envelope.connect(input);
    osc.start(t);
    osc.stop(t + spec.length + 0.006);
    osc.onended = () => {
      osc.disconnect();
      envelope.disconnect();
    };
  }

  private noise(context: AudioContext, input: AudioNode, start: number, spec: Noise) {
    const t = start + (spec.offset ?? 0);
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = this.noiseBuffer;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(spec.frequency, t);
    filter.frequency.exponentialRampToValueAtTime(spec.frequency * 0.32, t + spec.length);
    filter.Q.value = 1.1;
    envelope.gain.setValueAtTime(0.001, t);
    envelope.gain.exponentialRampToValueAtTime(spec.gain, t + 0.003);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + spec.length);
    source.connect(filter).connect(envelope).connect(input);
    source.start(t);
    source.stop(t + spec.length + 0.006);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
  }

  play(event: RangeSound, emitterIndex = 0) {
    const context = this.context;
    const input = this.input;
    if (!context || !input || context.state !== 'running' || this.volume === 0) return;
    const start = context.currentTime + 0.006;
    const tone = (spec: Tone) => this.tone(context, input, start, spec);
    const noise = (spec: Noise) => this.noise(context, input, start, spec);

    switch (event) {
      case 'fire':
        if (emitterIndex === 1) {
          tone({ from: 1210, to: 260, length: 0.128, gain: 0.26, wave: 'triangle' });
          tone({ from: 235, to: 67, length: 0.149, gain: 0.31, offset: 0.011 });
          tone({ from: 1970, to: 384, length: 0.074, gain: 0.12, offset: 0.019 });
          noise({ frequency: 3250, length: 0.110, gain: 0.26 });
        } else {
          tone({ from: 196, to: 52, length: 0.115, gain: 0.44 });
          tone({ from: 690, to: 154, length: 0.101, gain: 0.24, wave: 'triangle' });
          noise({ frequency: 2300, length: 0.089, gain: 0.35 });
        }
        break;
      case 'hit':
        tone({ from: 1070, to: 760, length: 0.104, gain: 0.23 });
        tone({ from: 1580, to: 1370, length: 0.13, gain: 0.16, offset: 0.035 });
        noise({ frequency: 4300, length: 0.041, gain: 0.15 });
        break;
      case 'reload':
        noise({ frequency: 1700, length: 0.15, gain: 0.25, offset: 0.14 });
        tone({ from: 445, to: 254, length: 0.12, gain: 0.21, wave: 'triangle', offset: 0.19 });
        tone({ from: 315, to: 520, length: 0.185, gain: 0.12, wave: 'triangle', offset: 0.41 });
        noise({ frequency: 1900, length: 0.079, gain: 0.24, offset: 0.87 });
        tone({ from: 647, to: 747, length: 0.15, gain: 0.18, offset: 0.90 });
        tone({ from: 970, to: 1060, length: 0.09, gain: 0.09, offset: 0.97 });
        break;
      case 'switch':
        noise({ frequency: 1350, length: 0.19, gain: 0.23 });
        tone({ from: emitterIndex ? 425 : 310, to: emitterIndex ? 610 : 455, length: 0.12, gain: 0.21, wave: 'triangle', offset: 0.21 });
        break;
      case 'inspect':
        noise({ frequency: 930, length: 0.19, gain: 0.12, offset: 0.12 });
        tone({ from: 362, to: 397, length: 0.17, gain: 0.085, offset: 0.28 });
        break;
      case 'start':
        tone({ from: 278, to: 281, length: 0.19, gain: 0.20, wave: 'triangle' });
        tone({ from: 416, to: 422, length: 0.21, gain: 0.21, offset: 0.10 });
        tone({ from: 559, to: 620, length: 0.39, gain: 0.22, offset: 0.21 });
        break;
      case 'end':
        tone({ from: 622, to: 598, length: 0.19, gain: 0.19 });
        tone({ from: 420, to: 412, length: 0.24, gain: 0.20, offset: 0.10 });
        tone({ from: 279, to: 276, length: 0.37, gain: 0.18, wave: 'triangle', offset: 0.2 });
        break;
      case 'empty':
      case 'miss':
        tone({ from: 240, to: 205, length: 0.095, gain: 0.13, wave: 'triangle' });
        break;
    }
  }

  async dispose() {
    const context = this.context;
    this.context = null;
    this.input = this.master = this.noiseBuffer = null;
    if (context && context.state !== 'closed') await context.close();
  }
}
