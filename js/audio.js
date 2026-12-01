/**
 * audio.js
 * Procedural Web Audio API sound engine:
 * - Pentatonic Japanese koto/chime ambient background loop
 * - Pitch-accurate monochord pluck based on string segment length d1
 * - Bridge slide, bamboo rotation, stone bounce, pruning snip, knot thud, win/lose stingers
 */

const STORAGE_KEY = 'bonsai_monochord_audio_v1';

// Hirajoshi-inspired pentatonic frequencies (Hz)
const PENTATONIC = [220.0, 246.94, 261.63, 329.63, 349.23, 440.0, 493.88, 523.25, 659.25];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmGain = null;
    this.sfxGain = null;

    this.settings = this._loadSettings();
    this.bgmTimer = null;
    this.bgmPlaying = false;
    this.bgmStep = 0;
    this.currentTrack = 'menu';
    this._tabHidden = false;
  }

  _loadSettings() {
    const defaults = {
      muted: false,
      bgmEnabled: true,
      sfxEnabled: true,
      master: 0.8,
      bgm: 0.55,
      sfx: 0.85,
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch {
      return defaults;
    }
  }

  saveSettings() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.bgmGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this._applyVolumes();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  _applyVolumes() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master;
    const bgmVol = this.settings.bgmEnabled !== false ? this.settings.bgm * 0.25 : 0;
    const sfxVol = this.settings.sfxEnabled !== false ? this.settings.sfx : 0;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.bgmGain.gain.setTargetAtTime(bgmVol, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(sfxVol, now, 0.03);
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    this._applyVolumes();
    this.saveSettings();
  }

  toggleMute() {
    this.updateSettings({ muted: !this.settings.muted });
    return this.settings.muted;
  }

  setMusicTrack(trackId) {
    const next = trackId || 'menu';
    if (this.currentTrack === next && this.bgmPlaying) return;
    this.currentTrack = next;
    if (this.bgmPlaying) {
      this.stopBgm();
      this.startBgm(next);
    }
  }

  stopBgm() {
    if (this.bgmTimer) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.bgmPlaying = false;
  }

  startBgm(trackId = this.currentTrack) {
    this.unlock();
    if (!this.ctx) return;
    this.currentTrack = trackId || 'menu';
    if (this.bgmPlaying) {
      this.stopBgm();
    }
    this.bgmPlaying = true;
    const TRACKS = {
      menu: { pattern: [0, 2, 4, 3, 5, 4, 2, 1], interval: 900 },
      level1: { pattern: [0, 2, 5, 4, 2, 3, 4, 0], interval: 850 },
      level2: { pattern: [1, 3, 5, 4, 6, 4, 3, 2], interval: 780 },
      level3: { pattern: [0, 4, 5, 7, 5, 4, 2, 1], interval: 720 },
      level4: { pattern: [2, 5, 6, 8, 6, 5, 3, 2], interval: 560 },
      level5: { pattern: [0, 4, 7, 8, 7, 5, 4, 2], interval: 500 },
      victory: { pattern: [0, 2, 5, 7, 8, 7, 5, 8], interval: 460 },
    };
    const cfg = TRACKS[this.currentTrack] || TRACKS.menu;
    this.bgmTimer = window.setInterval(() => {
      if (
        !this.bgmPlaying ||
        this._tabHidden ||
        !this.ctx ||
        this.ctx.state !== 'running' ||
        this.settings.muted
      ) {
        return;
      }
      const idx = cfg.pattern[this.bgmStep % cfg.pattern.length];
      const freq = PENTATONIC[idx] * (this.bgmStep % 16 >= 8 ? 0.5 : 1);
      this._playTone({
        type: 'sine',
        startFreq: freq,
        duration: 1.5,
        attack: 0.08,
        peakGain: 0.18,
        destination: this.bgmGain,
      });
      this.bgmStep += 1;
    }, cfg.interval);
  }

  setTabHidden(hidden) {
    this._tabHidden = Boolean(hidden);
    if (!this.ctx) return;
    if (this._tabHidden && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    } else if (!this._tabHidden && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  _playTone({
    type = 'sine',
    startFreq,
    endFreq = null,
    duration = 0.2,
    attack = 0,
    peakGain = 0.2,
    delay = 0,
    destination = null,
  }) {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.85);
    }

    if (attack > 0) {
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + attack);
    } else {
      gain.gain.setValueAtTime(peakGain, now);
    }
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(destination || this.sfxGain);
    osc.start(now);
    osc.stop(now + duration + 0.04);
  }

  _playSequence(notes, { type = 'sine', stepDelay = 0.08, duration = 0.6, peakGain = 0.22 }) {
    notes.forEach((freq, i) => {
      this._playTone({
        type,
        startFreq: freq,
        duration,
        peakGain,
        delay: i * stepDelay,
      });
    });
  }

  playBridgeMove(d1 = 4) {
    const baseFreq = 180 + Math.max(1, 14 - d1) * 14;
    this._playTone({
      type: 'triangle',
      startFreq: baseFreq,
      endFreq: baseFreq * 1.15,
      duration: 0.08,
      peakGain: 0.14,
    });
  }

  playPluck(d1 = 4) {
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    // Shorter string -> higher pitch (1/L physics)
    const freq = Math.min(880, Math.max(165, 1100 / Math.max(1.5, d1)));

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.65);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.75);
    osc2.stop(now + 0.75);
  }

  playBounce() {
    this._playTone({
      type: 'sine',
      startFreq: 740,
      endFreq: 980,
      duration: 0.14,
      peakGain: 0.18,
    });
  }

  playPrune() {
    this._playTone({
      type: 'sawtooth',
      startFreq: 620,
      endFreq: 220,
      duration: 0.1,
      peakGain: 0.15,
    });
  }

  playKnotHit() {
    this._playTone({
      type: 'sawtooth',
      startFreq: 140,
      endFreq: 58,
      duration: 0.28,
      peakGain: 0.28,
    });
  }

  playBellHarmonize() {
    this._playSequence([523.25, 659.25, 783.99, 1046.5], {
      type: 'sine',
      stepDelay: 0.08,
      duration: 0.75,
      peakGain: 0.22,
    });
  }

  playGameOver() {
    this._playSequence([329.63, 293.66, 220.0], {
      type: 'triangle',
      stepDelay: 0.16,
      duration: 0.45,
      peakGain: 0.22,
    });
  }

  playUiClick() {
    this._playTone({
      type: 'triangle',
      startFreq: 520,
      endFreq: 340,
      duration: 0.055,
      peakGain: 0.1,
    });
  }

  playAchievementUnlock() {
    this._playArpeggio({
      freqs: [523.25, 659.25, 783.99, 1046.5],
      stepDelay: 0.08,
      duration: 0.36,
      peakGain: 0.2,
    });
  }

  playLevelUnlock() {
    this._playArpeggio({
      freqs: [349.23, 440.0, 523.25],
      stepDelay: 0.09,
      duration: 0.3,
      peakGain: 0.18,
    });
  }
}
