import { CHORDS } from './chord-mapping.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.activeVoices = [];
    this.currentChord = null;
    this.volume = 0.4;
    this.dynamics = 0.6;
    this.muted = false;
    this.instrument = 'piano';
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  unlockAndPing() {
    this.ensureContext();
    if (!this.ctx || this.muted) return;

    try {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(this.volume * this.dynamics * 0.35, 0.04), now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 0.14);
    } catch (e) {
      // Ignore audio initialization errors
    }
  }

  setDynamics(factor) {
    const clamped = Math.max(0.15, Math.min(1.0, Number(factor) || 0.6));
    this.dynamics = clamped;
    if (!this.ctx || this.activeVoices.length === 0) return;

    const now = this.ctx.currentTime;
    const baseCutoff = this.getFilterCutoff();
    const targetCutoff = baseCutoff * (0.45 + this.dynamics * 0.85);
    const targetVoiceGain = 0.08 + this.dynamics * 0.24;

    this.activeVoices.forEach(({ noteGain, filter }) => {
      try {
        noteGain.gain.setTargetAtTime(targetVoiceGain, now, 0.04);
        if (filter) {
          filter.frequency.setTargetAtTime(targetCutoff, now, 0.04);
        }
      } catch (e) {
        // Ignore audio scheduling errors
      }
    });
  }

  setVolume(val) {
    this.volume = val;
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setMuted(isMuted) {
    this.muted = isMuted;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  setInstrument(name) {
    this.instrument = name;
    if (this.currentChord) {
      const prev = this.currentChord;
      this.stopChord();
      this.playChord(prev);
    }
  }

  getWaveType() {
    switch (this.instrument) {
      case 'guitar': return 'sawtooth';
      case 'synth': return 'square';
      case 'musicbox': return 'sine';
      case 'warmpad': return 'triangle';
      case 'retro': return 'square';
      case 'piano':
      default: return 'triangle';
    }
  }

  getFilterCutoff() {
    switch (this.instrument) {
      case 'musicbox': return 3400;
      case 'warmpad': return 950;
      case 'retro': return 1800;
      case 'synth': return 1400;
      default: return 2200;
    }
  }

  getOctaveMultiplier() {
    if (this.instrument === 'musicbox') return 2;
    if (this.instrument === 'warmpad') return 0.5;
    return 1;
  }

  playChord(chordName) {
    if (!chordName || !CHORDS[chordName]) return;
    if (this.currentChord === chordName) return;

    this.ensureContext();
    this.stopChord();

    const now = this.ctx.currentTime;
    const chord = CHORDS[chordName];
    const wave = this.getWaveType();
    const cutoff = this.getFilterCutoff() * (0.45 + this.dynamics * 0.85);
    const oct = this.getOctaveMultiplier();
    const attackTime = this.instrument === 'warmpad' ? 0.25 : 0.06;
    const peakGain = 0.08 + this.dynamics * 0.24;

    const voiceGroup = [];
    chord.freqs.forEach((freq) => {
      const osc = this.ctx.createOscillator();
      const noteGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = wave;
      osc.frequency.setValueAtTime(freq * oct, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);

      noteGain.gain.setValueAtTime(0.0001, now);
      noteGain.gain.linearRampToValueAtTime(peakGain, now + attackTime);

      osc.connect(filter);
      filter.connect(noteGain);
      noteGain.connect(this.masterGain);
      osc.start(now);

      voiceGroup.push({ osc, noteGain, filter });
    });

    this.activeVoices = voiceGroup;
    this.currentChord = chordName;
  }

  stopChord() {
    if (!this.ctx || this.activeVoices.length === 0) {
      this.currentChord = null;
      return;
    }
    const now = this.ctx.currentTime;
    const oldVoices = this.activeVoices;
    this.activeVoices = [];
    this.currentChord = null;

    oldVoices.forEach(({ osc, noteGain }) => {
      try {
        noteGain.gain.cancelScheduledValues(now);
        noteGain.gain.setValueAtTime(Math.max(noteGain.gain.value, 0.0001), now);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        osc.stop(now + 0.22);
      } catch (e) {
        // Ignore already stopped oscillators
      }
    });
  }
}