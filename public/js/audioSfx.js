/**
 * Now Caption — Web Audio API Synthesizer for Word-Synced Auto SFX + Voice Enhancer
 */

class AudioSfxEngine {
  constructor() {
    this.ctx = null;
    this.sourceNode = null;
    this.highpass = null;
    this.presence = null;
    this.compressor = null;
    this.enhancerEnabled = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  attachVideoVoiceEnhancer(videoEl) {
    const ctx = this.ensureContext();
    if (!ctx || this.sourceNode || !videoEl) return;
    try {
      this.sourceNode = ctx.createMediaElementSource(videoEl);
      this.highpass = ctx.createBiquadFilter();
      this.highpass.type = 'highpass';
      this.highpass.frequency.value = 20;

      this.presence = ctx.createBiquadFilter();
      this.presence.type = 'peaking';
      this.presence.frequency.value = 3200;
      this.presence.Q.value = 1.1;
      this.presence.gain.value = 0;

      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -24;
      this.compressor.ratio.value = 1;

      this.sourceNode
        .connect(this.highpass)
        .connect(this.presence)
        .connect(this.compressor)
        .connect(ctx.destination);
    } catch {
      // Element already connected or unsupported
    }
  }

  setVoiceEnhancer(enabled) {
    this.enhancerEnabled = Boolean(enabled);
    if (!this.highpass || !this.presence || !this.compressor) return;
    if (this.enhancerEnabled) {
      this.highpass.frequency.value = 90;
      this.presence.gain.value = 4.5;
      this.compressor.threshold.value = -22;
      this.compressor.ratio.value = 4;
    } else {
      this.highpass.frequency.value = 20;
      this.presence.gain.value = 0;
      this.compressor.threshold.value = -24;
      this.compressor.ratio.value = 1;
    }
  }

  playSfx(type) {
    if (!type || type === 'off') return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'pop') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.065);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } else if (type === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1150, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (type === 'ding') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(987.77, now);
      osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.08);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (type === 'whoosh') {
      const bufferSize = Math.floor(ctx.sampleRate * 0.16);
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(450, now);
      filter.frequency.exponentialRampToValueAtTime(2200, now + 0.14);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      noise.connect(filter).connect(gain).connect(ctx.destination);
      noise.start(now);
    }
  }
}

export const audioSfx = new AudioSfxEngine();
