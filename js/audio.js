// Background music auto-playback (assets/bgm.m4a) + synthesized spatial firework SFX.
// The full trimmed 3:31 BGM loops independently from the 65s show timeline. Its audio clock
// drives beat-snap lookups for the four fly-through crown nodes (see js/beatSync.js);
// no runtime spectrum analysis is needed, so the show stays light and deterministic.
// Firework booms, rising rocket air-whooshes, and Shaku-dama crackle sit beneath the song for extra presence.

export class MusicEngine {
  constructor(src = './assets/bgm.m4a') {
    this.src = src;
    this.audioEl = new Audio(src);
    this.audioEl.autoplay = true;
    this.audioEl.loop = true;
    this.audioEl.preload = 'auto';
    this.audioEl.crossOrigin = 'anonymous';
    this.audioEl.volume = 0.88;

    this.ctx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuf = null;

    this.isPlaying = false;
    this._lastBoomTime = 0;
    this._lastLaunchTime = 0;
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    const mediaSrc = this.ctx.createMediaElementSource(this.audioEl);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.94;

    mediaSrc.connect(this.musicGain);
    this.musicGain.connect(this.ctx.destination);

    // Cinema pyrotechnic SFX bus (presence-calibrated to sit organically beside the soundtrack!)
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.56;
    this.sfxGain.connect(this.ctx.destination);

    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * 2.0);
    this.noiseBuf = this.ctx.createBuffer(1, len, rate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
  }

  async play() {
    this._ensureContext();
    try {
      await this.audioEl.play();
      this.isPlaying = true;
      return true;
    } catch {
      this.isPlaying = false;
      return false;
    }
  }

  // Audio clock (seconds) used to place the four fly-through crowns on real
  // beats of the BGM. Returns null while music is paused, loading or blocked.
  getCurrentTime() {
    if (!this.isPlaying || this.audioEl.paused || this.audioEl.readyState < 2) return null;
    const t = this.audioEl.currentTime;
    return Number.isFinite(t) ? t : null;
  }

  // Seek used by the debug jump helper; keeps normal playback untouched.
  seek(tSec) {
    const duration = this.audioEl.duration;
    if (!Number.isFinite(duration) || duration <= 1) return Promise.resolve(false);
    const target = ((tSec % duration) + duration) % duration;
    if (Math.abs(this.audioEl.currentTime - target) < 0.02) return Promise.resolve(true);
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => {
        this.audioEl.removeEventListener('seeked', done);
        clearTimeout(timer);
        resolve(true);
      };
      this.audioEl.addEventListener('seeked', done, { once: true });
      timer = setTimeout(done, 1500);
      this.audioEl.currentTime = target;
    });
  }

  // Delicate rising firework rocket air-whoosh (subtle spatial ascent sound from the harbor waterline!)
  playRocketLaunch(pan = 0, isHero = false) {
    if (!this.ctx || !this.sfxGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    if (!isHero && now - this._lastLaunchTime < 0.28) return;
    this._lastLaunchTime = now;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const out = panner || this.sfxGain;
    if (panner) {
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(this.sfxGain);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = isHero ? 2.4 : 3.2;
    bp.frequency.setValueAtTime(isHero ? 520 : 680, now);
    bp.frequency.exponentialRampToValueAtTime(isHero ? 1950 : 2200, now + (isHero ? 0.65 : 0.45));

    const g = this.ctx.createGain();
    const peak = isHero ? 0.22 : 0.11;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isHero ? 0.72 : 0.48));

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random() * 0.6);
    src.stop(now + (isHero ? 0.75 : 0.52));
  }

  // Cinema 3-layer spatial firework explosion: Sub-Bass Harbor Thump + Gunpowder Air-Crack + Lingering Crackle Sizzle!
  playFireworkBoom(scale = 1.0, pan = 0, type = 'chrysanthemum') {
    if (!this.ctx || !this.sfxGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    const isMega = type === 'shakuCrackle' || scale >= 1.85;
    if (!isMega && now - this._lastBoomTime < 0.065) return;
    this._lastBoomTime = now;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const out = panner || this.sfxGain;
    if (panner) {
      panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
      panner.connect(this.sfxGain);
    }

    const s = Math.min(1.6, Math.max(0.4, scale));

    // 1) Deep chest-thump harbor sub-bass shockwave (78Hz -> 26Hz)
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isMega ? 86 : 74, now);
    sub.frequency.exponentialRampToValueAtTime(25, now + (isMega ? 0.55 : 0.36));
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(Math.min(0.55, (isMega ? 0.48 : 0.28) * s), now);
    subG.gain.exponentialRampToValueAtTime(0.0001, now + (isMega ? 0.62 : 0.40));
    sub.connect(subG);
    subG.connect(out);
    sub.start(now);
    sub.stop(now + (isMega ? 0.65 : 0.44));

    // 2) Crisp mid-air gunpowder pop + harbor echo decay
    const pop = this.ctx.createBufferSource();
    pop.buffer = this.noiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isMega ? 1100 : 760, now);
    lp.frequency.exponentialRampToValueAtTime(120, now + (isMega ? 0.85 : 0.48));
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(Math.min(0.58, (isMega ? 0.50 : 0.34) * s), now);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + (isMega ? 0.95 : 0.54));
    pop.connect(lp);
    lp.connect(pg);
    pg.connect(out);
    pop.start(now, Math.random() * 0.5);
    pop.stop(now + (isMega ? 1.0 : 0.58));

    // 3) Sparkling high-frequency Hanabi crackle / golden rain sizzle!
    const crackleDur = type === 'shakuCrackle' ? 2.4 : type === 'kamuroWillow' || type === 'strobeWillow' ? 1.35 : 0.92;
    const crackle = this.ctx.createBufferSource();
    crackle.buffer = this.noiseBuf;
    crackle.loop = true;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.Q.value = 1.2;
    hp.frequency.setValueAtTime(type === 'shakuCrackle' ? 6200 : 5200, now + 0.04);
    const cg = this.ctx.createGain();
    const peakC = (type === 'shakuCrackle' ? 0.34 : 0.16) * Math.min(1.4, s);
    cg.gain.setValueAtTime(0.0001, now + 0.03);
    cg.gain.linearRampToValueAtTime(peakC, now + (type === 'shakuCrackle' ? 0.25 : 0.12));
    cg.gain.exponentialRampToValueAtTime(0.0001, now + crackleDur);
    crackle.connect(hp);
    hp.connect(cg);
    cg.connect(out);
    crackle.start(now + 0.03, Math.random() * 0.6);
    crackle.stop(now + crackleDur + 0.05);
  }

}
