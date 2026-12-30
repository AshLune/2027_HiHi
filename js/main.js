import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { PhotorealPyroEngine } from './pyroEngine.js';
import { NightSkyHorizon } from './skyHorizon.js';
import { FPVDroneDirector, FINALE_START } from './fpvFlight.js';
import { CROSSING_2027_LEAD_IN } from './crossing2027.js';
import { PhotoFireworks } from './photoFireworks.js';
import { MusicEngine } from './audio.js';
import { pickBeatForCue } from './beatSync.js';
import { BGM_BEAT_TIMES, BGM_DURATION } from './bgmBeats.js';

// 逍遥 default beat fireworks: on each strong beat (every second BGM beat),
// release a uniformly random integer 1-3 random shells, launched 0.48 s early
// so the blooms land on the beat. Launch times are kept in audio time
// [0, BGM_DURATION) so the music's own loop wraps the schedule seamlessly.
const XIAOYAO_BEAT_STRIDE = 2;
const XIAOYAO_BEAT_LAUNCH_LEAD = 0.48;
const XIAOYAO_BEAT_LAUNCH_TIMES = BGM_BEAT_TIMES.filter((_, i) => i % XIAOYAO_BEAT_STRIDE === 0)
  .map((beatTime) => {
    const launchAt = beatTime - XIAOYAO_BEAT_LAUNCH_LEAD;
    return ((launchAt % BGM_DURATION) + BGM_DURATION) % BGM_DURATION;
  })
  .sort((a, b) => a - b);
const roundBeatSec = (v) => Math.round(v * 1000) / 1000;

// Bump together with the ?v= query in index.html when releasing. The line makes
// it easy to confirm which bundle the browser actually loaded after a deploy
// (GitHub Pages caches JS for about ten minutes).
console.info('[2027 HiHi] build 20261230z3 · default 巡航 auto-requests Pointer Lock on load; if the browser requires a gesture, the first click or keypress captures and the bottom hint appears');

class FPVFireworksApp {
  constructor() {
    this.stage = document.getElementById('stage');
    this.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
    this.elapsed = 0;
    this._avgFrameMs = 16.7;
    this._reflectInterval = this.isMobile ? 3 : 2;
    this._perfTier = 1; // 1 = FULL CINEMA | 2 = Balanced (auto on <34fps) | 3 = Smooth Rescue (auto on <22fps / software GPU)
    this._lowFpsSec = 0;
    this._highFpsSec = 0;
    this._beatSnapHistory = [];
    this._flythroughBoomHistory = [];
    this._photoBurstHistory = [];
    this._xyBeatLastAudio = null;
    this._xyBeatHistory = [];
    this._xyVolleySeq = 0;
    this._manualShotHistory = [];
    this._musicStartAligned = false;
    // One-shot startup capture: try Pointer Lock as soon as the default 巡航
    // page loads. Desktop browsers normally require a user gesture, so if that
    // first request is refused, the first click or keypress retries it. Once a
    // capture succeeds this is disarmed: Esc must never auto-recapture.
    this._autoCapturePending = false;
    this._autoCaptureClick = null;
    this._autoCaptureKey = null;
    this._mouseLockPending = false;
    this._lookPointerFine =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
        : true;

    this._initRenderer();
    this._initScene();
    this._initUI();
    this._initInputs();
    this._armAutoMouseCapture();
    this._exposeDebug();

    this.director.seedOpeningVolley();
    this._startMusicOnEntry();

    this._clock = new THREE.Clock();
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // EffectComposer renders offscreen; disabling default MSAA saves VRAM & boosts FPS!
      powerPreference: 'high-performance',
    });
    const maxDpr = this._computeSafeDpr();
    this._curDpr = maxDpr;
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.stage.appendChild(this.renderer.domElement);

    // Detect pure software WebGL renderers (SwiftShader/llvmpipe) & integrated GPUs (Intel Iris Xe / UHD / Vega)
    this._gpuName = 'unknown';
    this._isIntegratedGpu = this.isMobile;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) this._gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'unknown');
      if (/intel|uhd|iris|hd graphics|vega|swiftshader|llvmpipe|mesa/i.test(this._gpuName)) {
        this._isIntegratedGpu = true;
      }
      if (/swiftshader|llvmpipe|software/i.test(this._gpuName)) {
        this._perfTier = 3;
        document.body.classList.add('perf-tier-3');
      }
    } catch {}
    this._curDpr = this._computeSafeDpr();
    this.renderer.setPixelRatio(this._curDpr);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010207);

    this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.4, 3400);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Keep crisp full-DPR scene buffer; run soft Gaussian bloom consistently at CSS viewport resolution
    // (fixes 2.25× oversized initial bloom pass on 1.5x HiDPI Chrome — identical silky glow, ZERO blocky mips!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,
      0.72,
      0.60
    );
    // Wide silky knee (`0.32`) removes hard luminosity cutoff flicker.
    if (this.bloomPass.highPassUniforms && this.bloomPass.highPassUniforms.smoothWidth) {
      this.bloomPass.highPassUniforms.smoothWidth.value = 0.32;
    }
    // Fix Three.js UnrealBloomPass's truncated box-like blur kernel: default sigma = kernelRadius
    // leaves 0.80 weight at the kernel edge (±2 half-res texels = visible 10-14px square halos on
    // isolated fading embers!). Replace with true tapering Gaussian weights (< 0.045 at edge ->
    // < 0.2% corner energy) so every bloom halo is perfectly circular & silky at all brightness levels.
    const bloomKernelRadii = [3, 5, 7, 9, 11];
    this.bloomPass.separableBlurMaterials.forEach((mat, idx) => {
      const k = bloomKernelRadii[idx] || 5;
      const sigma = Math.max(0.85, (k - 0.5) * 0.36);
      const coeffs = [];
      for (let i = 0; i < k; i++) {
        const g = Math.exp((-0.5 * i * i) / (sigma * sigma));
        const taper = Math.cos((i / k) * Math.PI * 0.5);
        coeffs.push(g * taper);
      }
      mat.uniforms.gaussianCoefficients.value = coeffs;
    });
    this.composer.addPass(this.bloomPass);
    this.bloomPass.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new OutputPass());
  }

  // Universal pixel-budget DPR cap: keeps 720p/1080p razor sharp while protecting 2K/4K/HiDPI Chrome & iGPUs
  // from rendering 4M–8M pixels per frame!
  // Full-quality default DPR (`1.5` desktop / `1.25` mobile); only eases down silently when a real device drops FPS!
  _computeSafeDpr() {
    const native = window.devicePixelRatio || 1;
    const hardCap = this.isMobile ? 1.25 : 1.5;
    if (this._perfTier === 3) return Math.min(native, this.isMobile ? 0.85 : 0.90);
    if (this._perfTier === 2) return Math.min(native, this.isMobile ? 1.0 : 1.1);
    return Math.min(native, hardCap);
  }

  _applyPerfTier(tier) {
    if (this._perfTier === tier) return;
    this._perfTier = tier;
    document.body.classList.toggle('perf-tier-2', tier === 2);
    document.body.classList.toggle('perf-tier-3', tier === 3);
    if (this.renderer && this.composer && this.bloomPass) {
      this._curDpr = this._computeSafeDpr();
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setPixelRatio(this._curDpr);
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    }
    if (this.horizon) {
      this.horizon.uniforms.uPixelRatio.value = this._curDpr;
    }
    if (this.pyro && this.pyro.sparkMat) {
      this.pyro.sparkMat.uniforms.uPixelRatio.value = this._curDpr;
    }
  }

  _initScene() {
    this.music = new MusicEngine('./assets/bgm.m4a');
    this.horizon = new NightSkyHorizon(this.scene, this.isMobile, this.renderer, !this._isIntegratedGpu);
    this.photoFireworks = new PhotoFireworks({ isMobile: this.isMobile });

    this.pyro = new PhotorealPyroEngine(
      this.scene,
      (pos, scale, type) => {
        if (type === 'flyThroughCrown' && this.director) {
          const t = this.music.getCurrentTime();
          this._flythroughBoomHistory.push({
            audioTime: t,
            loopTime: this.director.loopTime,
          });
          if (this._flythroughBoomHistory.length > 24) this._flythroughBoomHistory.shift();
        }
        const dx = pos.x - this.camera.position.x;
        const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
        this.music.playFireworkBoom(scale, pan, type);
      },
      (pos, col, intensity) => this.horizon.setFlash(pos, col, intensity),
      (pos, isHero) => {
        const dx = pos.x - this.camera.position.x;
        const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
        this.music.playRocketLaunch(pan, isHero);
      },
      this.isMobile,
      // Light one-shot camera jolt only at actual firework detonations. This is
      // separate from onBoomAudio, so secondary shaku crackle waves and
      // sub-bursts never shake the camera.
      (pos, scale, type) => {
        if (!this.director) return;
        const dist = pos.distanceTo(this.camera.position);
        const isHero = type === '2027' || type === 'countdown' || type === 'shakuDama';
        const proximity = isHero ? 1.0 : THREE.MathUtils.clamp(1 - dist / 180, 0.08, 1.0);
        const base =
          type === '2027'
            ? 0.16
            : type === 'countdown'
              ? 0.11
              : type === 'shakuDama'
                ? 0.22
                : type === 'flyThroughCrown'
                  ? 0.26
                  : 0.14;
        this.director.addExplosionShake(base * proximity);
      }
    );
    this.photoFireworks.setReleaseHandler((payload) => this.pyro.spawnPhotoEmbers(payload));

    this.director = new FPVDroneDirector(this.camera, this.pyro, (strength) => {
      if (this.el && this.el.timelinePulse) {
        this.el.timelinePulse.style.opacity = String(Math.min(0.36, 0.20 * strength));
        clearTimeout(this._pulseTimer);
        this._pulseTimer = setTimeout(() => {
          this.el.timelinePulse.style.opacity = '0';
        }, 120);
      }
    });
    this.director.jumpTo(0);
    this.director.setFlythroughBeatResolver((cue, loopTime) => this._resolveFlythroughBeat(cue, loopTime));
    this.director.setFinaleBeatResolver((nominalBloom, loopTime) => this._resolveFinaleBeat(nominalBloom, loopTime));
    this.director.setPhotoHandlers(
      (index) => this._onPhotoFireworkLaunch(index),
      (index, target, facing) => this._onPhotoFireworkBurst(index, target, facing)
    );

  }

  _initUI() {
    this.el = {
      timelinePulse: document.getElementById('timeline-pulse'),
      timelineCruise: document.getElementById('timeline-cruise'),
      timelineXiaoyao: document.getElementById('timeline-xiaoyao'),
      btnSalvo: document.getElementById('btn-salvo'),
      btnCrossing2027: document.getElementById('btn-crossing2027'),
      statusToast: document.getElementById('status-toast'),
    };

    this.el.timelineCruise.addEventListener('click', () => this._setTimeline('cruise'));
    this.el.timelineXiaoyao.addEventListener('click', () => this._setTimeline('xiaoyao'));
    this._syncTimelineUI();

    this._warmTimelinePulse();

    this.el.btnSalvo.addEventListener('click', () => {
      if (this.photoFireworks.isBlocking) return;
      this.director.fireWaterfrontWave();
      this._showStatus('跨海齐射');
    });

    // Bottom-right manual 跨越2027 trigger (also bound to G). It is the way to
    // replay the module after the single automatic first-lap embedding. Like
    // 齐射 it yields while the photo fireworks own the sky. 跨越2027 is a time
    // module, not a timeline: in 巡航 it is embedded at the end of the lap; in
    // 逍遥 it is invoked independently without switching timelines.
    this.el.btnCrossing2027.addEventListener('click', () => {
      if (this.photoFireworks.isBlocking) return;
      this._playCrossing2027();
    });

  }

  // The full-screen golden pulse overlay animates opacity on every beat punch and
  // during the vocal slow-mo look (this glow is visual only; fireworks keep 1x).
  // Its gradient is expensive to rasterise for the first
  // time at full viewport size: if that happens when the first punch hits, or when
  // the slow-mo visual starts, the compositor stalls for 50-80ms on the beat,
  // which reads as the fireworks just before the photo sequence freezing and then resuming.
  // Promote the layer in CSS (`will-change` + translateZ) and prime it once here
  // with a near-invisible opacity so later opacity changes only touch the already
  // rasterised compositor layer and never block the show.
  _warmTimelinePulse() {
    const el = this.el && this.el.timelinePulse;
    if (!el) return;
    el.style.transition = 'none';
    el.style.opacity = '0.002';
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          el.style.opacity = '';
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              el.style.transition = '';
            });
          });
        }, 120);
      });
    });
  }

  _toggleTimeline() {
    // Shift toggles the two timelines; the top-right mode window calls
    // _setTimeline directly. 跨越2027 is a module, not a timeline.
    this._setTimeline(this.director.mode === 'cruise' ? 'xiaoyao' : 'cruise');
  }

  _setTimeline(next) {
    if (this.director.mode === next) {
      // Clicking the already-selected entry is a natural way to recapture the
      // mouse after Esc in either timeline (the click is a valid user gesture).
      this._requestMouseLock();
      return;
    }
    // Shift can be pressed while a look drag is still held; end it and give the
    // pointer capture back before the mode (and camera rig) changes.
    if (this._cancelLookDrag) this._cancelLookDrag();
    this.director.setMode(next);
    this.photoFireworks.reset();
    this._photoBurstHistory.length = 0;
    this.pyro.clear();
    this._xyBeatLastAudio = null;
    this._manualShotHistory.length = 0;

    if (next === 'xiaoyao') {
      // Free-flight timeline: stop the 65s show clock and clear scheduled show
      // effects. BGM keeps playing; the automatic beat fireworks below follow
      // the audio clock instead of the show clock.
      this._xyBeatHistory.length = 0;
      this.director.loopTime = 0;
      this.director.prevLoopTime = 0;
    } else {
      // Re-entering 巡航 always restarts the show at 0. Whether the embedded
      // module appears at the end is decided by the once-per-page automatic flag
      // in the director; re-entry must not re-arm it.
      this.director.jumpTo(0);
      this.director.seedOpeningVolley();
    }

    // Both timelines capture the mouse; moving between them keeps an existing
    // capture, and a mode-window click can re-acquire it after Esc. A
    // keyboard-initiated Shift request may be refused by Chrome on a fresh page;
    // pointerlockerror then shows the "click the stage" hint.
    this._requestMouseLock();
    this._syncTimelineUI();
  }

  // 跨越2027 is a time module, not its own timeline. Manual trigger in 巡航 keeps
  // the existing lap-embedded path (arm this lap, clear the sky and jump to the
  // camera lead-in). In 逍遥 the module plays independently on its own overlay:
  // the timeline stays 逍遥, the mode window highlight and the Pointer Lock
  // capture are untouched, and the module hands the camera back to free flight
  // when it wraps. A second trigger during the module is ignored.
  _playCrossing2027() {
    if (this.photoFireworks.isBlocking) return;
    if (this.director.isModuleOverlayActive()) return;
    // G can be pressed while a look drag is still held; end it before jumping.
    if (this._cancelLookDrag) this._cancelLookDrag();
    if (this.director.mode === 'xiaoyao') {
      // Independent module invocation inside 逍遥: keep the mode, UI and mouse
      // capture. Only the module clock/cues/camera are enabled.
      this.director.beginCrossing2027Overlay();
    } else {
      if (this.director.mode !== 'cruise') this.director.setMode('cruise');
      this.director.armCrossing2027();
    }
    this.photoFireworks.reset();
    this._photoBurstHistory.length = 0;
    this.pyro.clear();
    this.director.jumpTo(CROSSING_2027_LEAD_IN);
    this._forceReflect = true;
    this._xyBeatLastAudio = null;
    this._manualShotHistory.length = 0;
    this._syncTimelineUI();
  }

  _syncTimelineUI() {
    const mode = this.director.mode;
    document.body.classList.toggle('timeline-cruise', mode === 'cruise');
    document.body.classList.toggle('timeline-xiaoyao', mode === 'xiaoyao');
    const setActive = (btn, on) => {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    };
    setActive(this.el.timelineCruise, mode === 'cruise');
    setActive(this.el.timelineXiaoyao, mode === 'xiaoyao');
  }

  // 巡航 and 逍遥 both capture the mouse while active: the OS cursor is replaced
  // by the centre reticle and Esc releases it. In 逍遥 relative movement steers
  // the flight; in 巡航 a held-left drag looks around as before. Browsers require
  // a user gesture, so this runs from _setTimeline (mode-window click or Shift
  // keydown) and from the stage's capture click. A mode-window / stage click is
  // always a valid gesture; Chrome may refuse the keyboard-initiated request on
  // a fresh page, in which case pointerlockerror shows a "click the stage" hint
  // and the next click captures. Esc releases the capture; clicking the stage
  // requests it again.
  _requestMouseLock() {
    if (!this._lookPointerFine) return;
    const dom = this.renderer.domElement;
    if (!dom || document.pointerLockElement === dom) return;
    if (this._mouseLockPending) return;
    if (typeof dom.requestPointerLock !== 'function') return;
    this._mouseLockPending = true;
    try {
      const pending = dom.requestPointerLock();
      if (pending && typeof pending.catch === 'function') {
        pending.catch(() => {
          this._mouseLockPending = false;
        });
      }
    } catch {
      this._mouseLockPending = false;
    }
  }

  // Startup-only auto capture for the default 巡航 entry. The initial request
  // is issued without a gesture (some environments may allow it). If a browser
  // refuses it, the first click anywhere or keypress retries with a valid
  // gesture. The pending guard in _requestMouseLock prevents duplicate requests
  // when the clicked control (mode tab, stage, etc.) already requested a lock.
  _armAutoMouseCapture() {
    if (!this._lookPointerFine) return;
    this._autoCapturePending = true;
    this._autoCaptureClick = () => {
      if (!this._autoCapturePending || document.pointerLockElement === this.renderer.domElement) return;
      this._requestMouseLock();
    };
    this._autoCaptureKey = (e) => {
      if (!this._autoCapturePending || e.repeat || e.key === 'Escape') return;
      this._requestMouseLock();
    };
    // Bubble phase: let a clicked control finish its own action (and any lock
    // request it makes) before we retry.
    window.addEventListener('click', this._autoCaptureClick);
    window.addEventListener('keydown', this._autoCaptureKey);
    this._requestMouseLock();
  }

  _disarmAutoMouseCapture() {
    this._autoCapturePending = false;
    if (this._autoCaptureClick) {
      window.removeEventListener('click', this._autoCaptureClick);
      this._autoCaptureClick = null;
    }
    if (this._autoCaptureKey) {
      window.removeEventListener('keydown', this._autoCaptureKey);
      this._autoCaptureKey = null;
    }
  }

  async _startMusicOnEntry() {
    const tryPlay = async () => {
      const playing = await this.music.play();
      return playing && (!this.music.ctx || this.music.ctx.state === 'running');
    };
    if (await tryPlay()) {
      this._alignMusicStart();
      return;
    }

    // Browsers may block unmuted autoplay until the first interaction.
    // Keep trying silently so music starts automatically without any manual switch.
    let unlocking = false;
    const unlock = async () => {
      if (unlocking) return;
      unlocking = true;
      const started = await tryPlay();
      unlocking = false;
      if (!started) return;
      this._alignMusicStart();
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('touchstart', unlock, true);
  }

  // When the BGM starts together with the opening, match the show clock to the
  // audio clock so the first lap's strong-beat choices line up with the
  // planned 12.56/23.56/36.56/48.56s beat anchors (e.g. first lap 12.40/24.03/37.13/48.42s).
  // If the browser blocked autoplay for a while, do not rewind the running
  // show: the live beat resolver simply snaps upcoming crowns to the current
  // music position instead.
  _alignMusicStart() {
    if (this._musicStartAligned) return;
    const audioNow = this.music.getCurrentTime();
    if (audioNow === null || !this.director) return;
    this._musicStartAligned = true;
    // At startup the BGM element can begin a beat before the first visual frame.
    // Align the show clock even when loopTime is still exactly 0; during a late
    // autoplay unlock (loopTime >= 1.5) keep the uninterrupted show running and
    // let the live beat resolver snap the upcoming nodes instead.
    if (this.director.mode === 'cruise' && this.director.loopTime < 1.5) {
      this.director.jumpTo(audioNow);
    }
  }

  _showStatus(msg) {
    this.el.statusToast.textContent = msg;
    this.el.statusToast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.statusToast.classList.remove('show');
    }, 2800);
  }

  // One random single shell shared by mouse clicks, the Space key and the
  // automatic 逍遥 beat loop. No forced type or palette: fireAhead picks both
  // randomly for every shot and returns what it launched.
  _fireSingleShell(nx = 0, ny = 0, source = 'manual') {
    if (this.photoFireworks.isBlocking) return null;
    const shot = this.director.fireAhead(nx, ny, false);
    if (source === 'manual' && shot) {
      // Test-visible record of manual shots (mouse click / Space); the auto
      // beat loop passes 'beat' and has its own history.
      const audioNow = this.music.getCurrentTime();
      this._manualShotHistory.push({
        audioTime: audioNow === null ? null : roundBeatSec(audioNow),
        nx: roundBeatSec(nx),
        ny: roundBeatSec(ny),
        type: shot.type,
        palette: shot.palette,
      });
      if (this._manualShotHistory.length > 24) this._manualShotHistory.shift();
    }
    return shot;
  }

  // 逍遥 auto-fire: every second beat (strong beat) releases 1-3 random-style
  // shells, with the count drawn uniformly from {1, 2, 3} for each volley, at
  // random spots in the forward sky. The rocket lift-off is scheduled 0.48 s
  // before the beat so the blooms land on the beat. Runs only in 逍遥 and only
  // while the audio clock is actually playing; escaping the mode, pausing the
  // BGM, or a hidden tab clears the edge tracker and never bursts past beats.
  _updateXiaoyaoBeatFireworks() {
    // 逍遥's automatic beat fireworks pause while it hosts the 跨越2027 module
    // overlay, then resume on the next strong beat after the module wraps.
    if (this.director.mode !== 'xiaoyao' || this.director.isModuleOverlayActive()) {
      this._xyBeatLastAudio = null;
      return;
    }
    const audioNow = this.music.getCurrentTime();
    if (audioNow === null) {
      this._xyBeatLastAudio = null;
      return;
    }
    const last = this._xyBeatLastAudio;
    this._xyBeatLastAudio = audioNow;
    if (last === null || document.hidden) return;

    let segments;
    if (audioNow >= last) {
      // A long jump means a seek or a stalled/hidden tab: resync, never catch up
      // by launching a volley of overdue shells.
      if (audioNow - last > 0.35) return;
      segments = [[last, audioNow]];
    } else {
      // The BGM element looped: (last, BGM_DURATION] then [0, audioNow].
      if (BGM_DURATION - last + audioNow > 0.35) return;
      segments = [[last, BGM_DURATION], [0, audioNow]];
    }

    for (const launchAt of XIAOYAO_BEAT_LAUNCH_TIMES) {
      if (!segments.some(([a, b]) => launchAt > a && launchAt <= b)) continue;
      this._fireXiaoyaoBeatShell(launchAt);
    }
  }

  _fireXiaoyaoBeatShell(launchAt) {
    const beatAt = (((launchAt + XIAOYAO_BEAT_LAUNCH_LEAD) % BGM_DURATION) + BGM_DURATION) % BGM_DURATION;
    // Uniform integer 1, 2 or 3 for this strong beat.
    const count = 1 + Math.floor(Math.random() * 3);
    const volley = ++this._xyVolleySeq;
    for (let index = 0; index < count; index++) {
      const nx = (Math.random() * 2 - 1) * 0.64;
      const ny = 0.02 + Math.random() * 0.54;
      const shot = this._fireSingleShell(nx, ny, 'beat');
      if (!shot) continue;
      const audioAtFire = this.music.getCurrentTime();
      this._xyBeatHistory.push({
        volley,
        index,
        count,
        launchAt: roundBeatSec(launchAt),
        beatAt: roundBeatSec(beatAt),
        audioAtFire: roundBeatSec(audioAtFire === null ? launchAt : audioAtFire),
        type: shot.type,
        palette: shot.palette,
        nx: roundBeatSec(nx),
        ny: roundBeatSec(ny),
      });
    }
    // Keep about 80 strong-beat volleys even when every volley fires 3 shells.
    while (this._xyBeatHistory.length > 240) this._xyBeatHistory.shift();
  }

  _initInputs() {
    const dom = this.renderer.domElement;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let dragMoved = 0;
    let pointerType = '';
    let lookActive = false;
    let activePointerId = null;
    let hoverX = 0;
    let hoverY = 0;

    const isCruise = () => this.director.mode === 'cruise';
    const isXiaoyaoLocked = () => this.director.mode === 'xiaoyao' && document.pointerLockElement === dom;
    let wasPointerLocked = false;

    // Pointer Lock captures the mouse in both timelines while active. Pointer
    // Capture additionally lets a held cruise look-drag keep receiving movement
    // when the cursor is unlocked (after Esc), even if it leaves the canvas.
    const releasePointer = () => {
      if (activePointerId === null) return;
      const id = activePointerId;
      activePointerId = null;
      try {
        if (dom.hasPointerCapture(id)) dom.releasePointerCapture(id);
      } catch {}
    };

    const syncLookHover = (x, y) => {
      const under = document.elementFromPoint(x, y);
      document.body.classList.toggle('look-ui-hover', under !== dom);
    };

    // End a look drag and drop its target early: used when a camera lock takes
    // over mid-drag and when Shift switches timelines while the button is held.
    const cancelLookDrag = () => {
      const dirty =
        dragging ||
        this.director.targetLookYawOffset !== 0 ||
        this.director.targetLookPitchOffset !== 0;
      if (!dirty) return;
      dragging = false;
      releasePointer();
      if (isCruise()) this.director.resetLookAround();
      syncLookHover(hoverX, hoverY);
    };
    this._cancelLookDrag = cancelLookDrag;

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === dom;
      this._mouseLockPending = false;
      if (locked) {
        // The startup auto-capture is one-shot; after this, Esc followed by a
        // click on the stage / mode entry is the only way to recapture.
        this._disarmAutoMouseCapture();
        document.body.classList.remove('look-ui-hover');
        // Both timelines show a hint on every capture and on every release,
        // not just the first capture. Recapturing after Esc re-explains the
        // active mode's controls.
        this._showStatus(
          this.director.mode === 'cruise'
            ? '鼠标已捕获 · 按住左键拖动环视 · 按 Esc 释放'
            : '鼠标已捕获 · 移动鼠标控制方向 · 按 Esc 释放'
        );
      } else if (wasPointerLocked) {
        // Esc ended the capture: drop a look drag that was still held so it
        // cannot rotate the camera after the cursor is free again.
        cancelLookDrag();
        this._showStatus('鼠标已释放 · 点击画面重新捕获');
      }
      wasPointerLocked = locked;
    });
    document.addEventListener('pointerlockerror', () => {
      this._mouseLockPending = false;
      // Chrome can refuse the keyboard-initiated request (observed on a fresh
      // page before any mouse interaction with the tab), while the mode has
      // already switched. One click on the 3D stage captures the mouse; that
      // click is consumed by the capture and is not fired as a shell.
      if (!this._lookPointerFine) return;
      if (this._autoCapturePending) {
        // The automatic load-time request was refused (the common browser
        // behaviour). The page is still waiting for its first click or key.
        this._showStatus(
          this.director.mode === 'cruise'
            ? '点击页面任意处自动捕获鼠标 · 按住左键拖动环视'
            : '点击页面任意处自动捕获鼠标 · 移动鼠标控制方向'
        );
        return;
      }
      this._showStatus(
        this.director.mode === 'cruise'
          ? '点击画面捕获鼠标 · 按住左键拖动环视'
          : '点击画面捕获鼠标 · 移动鼠标控制方向'
      );
    });

    window.addEventListener('pointermove', (e) => {
      hoverX = e.clientX;
      hoverY = e.clientY;
      // Photo fireworks lock the camera orientation (drag look is suppressed
      // below), while the fixed centre reticle remains visible.
      if (isXiaoyaoLocked()) {
        // 逍遥 relative mouse look: movement changes the flight heading directly
        // and the heading holds when the mouse stops. The reticle stays centred.
        document.body.classList.remove('look-ui-hover');
        this.director.addFreeLookDelta(e.movementX || 0, e.movementY || 0);
        return;
      }
      if (dragging) {
        const locked = document.pointerLockElement === dom;
        // Under Pointer Lock the cursor stops at the screen centre, so absolute
        // client deltas are zero; use the relative movement the browser reports.
        // After Esc the old client-delta path keeps the drag usable without lock.
        const px = locked ? e.movementX || 0 : e.clientX - lastX;
        const py = locked ? e.movementY || 0 : e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        if (px === 0 && py === 0) return;
        dragMoved += Math.hypot(px, py);
        // The countdown & 2027 camera lock, like the photo sequence, owns the
        // frame: a drag there must not rotate the view.
        if (!lookActive) return;
        this.director.addLookAroundDelta(px / window.innerWidth, py / window.innerHeight);
        return;
      }
      // A locked cursor cannot hover HUD controls. Keep the fixed centre reticle
      // (and never apply the mouse-position steering below) while captured;
      // 逍遥's relative look was already handled above.
      if (document.pointerLockElement === dom) {
        document.body.classList.remove('look-ui-hover');
        return;
      }
      // While the cursor is over the stage the fixed centre reticle is the
      // pointer. Once it reaches a HUD control, hide that reticle and let the
      // control's own cursor appear so every button is clickable.
      document.body.classList.toggle('look-ui-hover', e.target !== dom);
      // 巡航: only a held-left-button drag may change the view. Moving the
      // mouse on its own deliberately does nothing. 逍遥 with a fine mouse
      // steers only while its Pointer Lock capture is active (above); with the
      // cursor released for the HUD, mouse motion does not steer. Coarse / touch
      // pointers keep the legacy pointer-position steering below.
      if (isCruise()) return;
      if (this._lookPointerFine && e.pointerType === 'mouse') return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -((e.clientY / window.innerHeight) * 2 - 1);
      this.director.setSteer(nx * 0.78, ny * 0.62);
    });

    dom.addEventListener('pointerdown', (e) => {
      // Capture the mouse first in both timelines. A click that re-acquires the
      // cursor only requests Pointer Lock and never fires; this is also allowed
      // during the photo segment, when firing itself yields.
      if (
        e.button === 0 &&
        this._lookPointerFine &&
        e.pointerType === 'mouse' &&
        document.pointerLockElement !== dom &&
        typeof dom.requestPointerLock === 'function'
      ) {
        // The cursor was released with Esc, or the page has not captured it yet;
        // this click only recaptures it.
        this._requestMouseLock();
        return;
      }
      // Photo fireworks lock both firing and the camera orientation; the
      // countdown/2027 camera lock likewise disables drag look via
      // look-suppressed below. The fixed centre reticle stays visible.
      if (e.button !== 0 || this.photoFireworks.isBlocking) return;
      pointerType = e.pointerType || '';
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      hoverX = e.clientX;
      hoverY = e.clientY;
      dragMoved = 0;
      lookActive = !(isCruise() && document.body.classList.contains('look-suppressed'));
      document.body.classList.remove('look-ui-hover');
      activePointerId = e.pointerId;
      try {
        dom.setPointerCapture(e.pointerId);
      } catch {}
    });

    const finishDrag = (e, allowFire) => {
      if (!dragging) return;
      dragging = false;
      const cruise = isCruise();
      if (cruise) this.director.resetLookAround();
      releasePointer();
      if (e) {
        hoverX = e.clientX;
        hoverY = e.clientY;
        syncLookHover(e.clientX, e.clientY);
      }
      if (!allowFire || this.photoFireworks.isBlocking) return;
      // Clean click launches a rising waterline firework. In 巡航 / 逍遥 with
      // the centred reticle (fine mouse) the aim is the centre of the frame;
      // touch keeps the actual click/tap position. The photo sequence blocks
      // firing above, while the countdown/2027 camera lock keeps the reticle
      // at the centre like the rest of cruise.
      if (dragMoved < 8) {
        const centerAim =
          (cruise || this.director.mode === 'xiaoyao') &&
          pointerType === 'mouse' &&
          this._lookPointerFine;
        let nx;
        let ny;
        if (centerAim) {
          nx = 0;
          ny = 0;
        } else {
          nx = (e.clientX / window.innerWidth) * 2 - 1;
          ny = -((e.clientY / window.innerHeight) * 2 - 1);
        }
        this._fireSingleShell(nx, ny);
      }
    };

    window.addEventListener('pointerup', (e) => finishDrag(e, true));
    window.addEventListener('pointercancel', (e) => finishDrag(e, false));
    window.addEventListener('blur', () => finishDrag(null, false));

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        // Space fires one random-style shell, like a single mouse click. Ignore
        // key repeat so holding it still fires only once, and swallow the
        // default so it cannot scroll or re-activate a focused HUD button.
        e.preventDefault();
        if (!e.repeat) this._fireSingleShell(0, 0);
      } else if (e.key === 'Shift' && !e.repeat) {
        this._toggleTimeline();
      } else if (['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        this.director.setKey(e.key, true);
      } else if ((e.key === 'g' || e.key === 'G') && !e.repeat) {
        this.el.btnCrossing2027.click();
      } else if (e.key === 'f' || e.key === 'F') {
        this.el.btnSalvo.click();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        this.director.setKey(e.key, false);
      }
    });

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this._curDpr = this._computeSafeDpr();
      this.renderer.setPixelRatio(this._curDpr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.pyro.onResize(this._curDpr);
      this.horizon.onResize(this._curDpr);
    });
  }

  // Photo fireworks ------------------------------------------------------------
  // Called by FPVDroneDirector the moment a photo rocket lifts off. Before the
  // first photo the previous fly-through crown is not cut out of the frame: its
  // embers, rays and smoke keep their motion and receive a long, tapered fade
  // (~1.05s) so the old firework finishes naturally beneath the new bloom.
  // Later photos clear nothing; their embers drift and fall on their own.
  // Inputs stay locked until the final photo's crisp layer has released.
  _onPhotoFireworkLaunch(index) {
    this.photoFireworks.noteLaunch(index);
    if (index % 5 === 0) {
      // Long, smooth hand-off instead of a fast clear: the old embers keep moving
      // while their remaining lifetimes are tapered over about a second, and old
      // crowns stop spawning fresh sparks. This removes the abrupt "freeze" that a
      // short 0.38s clamp produced right as the photo sequence began.
      this.pyro.beginPhotoSkyFade(1.05);
    }
  }

  // Called by the pyro rocket at arrival. The live camera is handed to the star
  // renderer as the world anchor; a digit-style ice/ray crown and boom mark the
  // burst while the star bloom gathers into the photo. The camera gets only a
  // light one-shot explosion jolt here; there is no persistent shake.
  _onPhotoFireworkBurst(index, target, facing) {
    this.camera.updateMatrixWorld(true);
    this.photoFireworks.startPhotoFirework(index, target, this.camera);
    this.pyro.spawnPhotoBurstCrown(target, facing, 1.0);

    const pan = THREE.MathUtils.clamp((target.x - this.camera.position.x) / 85, -0.85, 0.85);
    this.music.playFireworkBoom(1.52, pan, 'kamuroWillow');
    this.director.addExplosionShake(0.11);
    const round3 = (v) => Math.round(v * 1000) / 1000;
    const audioTime = this.music.getCurrentTime();
    this._photoBurstHistory.push({
      index,
      loopTime: round3(this.director.loopTime),
      audioTime: audioTime === null ? null : round3(audioTime),
      target: [round3(target.x), round3(target.y), round3(target.z)],
    });
    if (this._photoBurstHistory.length > 24) this._photoBurstHistory.shift();
  }

  // Called by FPVDroneDirector when a fly-through crown cue fires. Uses the
  // audio element's clock (not the visual frame count) to find a nearby strong
  // beat of the BGM. Returning `at` shifts the crown's detonation and matches
  // the camera pose / rocket flight to that beat.
  _resolveFlythroughBeat(cue, loopTime) {
    const audioNow = this.music.getCurrentTime();
    if (audioNow === null) return null;
    const leadSec = cue.at - loopTime;
    if (!(leadSec > 0)) return null;

    const snap = pickBeatForCue(audioNow, leadSec);
    if (!snap) return null;

    const at = loopTime + (snap.beatTime - audioNow);
    if (!(at > loopTime + 0.08)) return null;

    const round3 = (v) => Math.round(v * 1000) / 1000;
    this._beatSnapHistory.push({
      nominalAt: round3(cue.at),
      actualAt: round3(at),
      shift: round3(at - cue.at),
      accent: Math.round(snap.accent * 100) / 100,
      mode: snap.mode,
      audioAtLaunch: round3(audioNow),
      beatAudioTime: round3(snap.beatTime),
      loopTimeAtLaunch: round3(loopTime),
    });
    if (this._beatSnapHistory.length > 24) this._beatSnapHistory.shift();

    return { ...snap, at };
  }

  // Called once per lap, just before the 5→1 countdown, to choose a small shared
  // offset for the entire countdown + `2027` block. The target is the `2027`
  // formation (成字), not its launch: the selected shift makes that formation
  // land on a strong beat while every numeral stays exactly one second apart
  // and numeral 1 to the 2027 formation keeps its 1s gap. The four beams lift
  // off 0.72s before the formation.
  // The plan is prepared at ~52.5s, which leaves enough lead for a shift up to
  // 0.45s earlier; later shifts are capped at 0.65s so the finale still hands off
  // to the 62.5s loop return. A null return means the audio clock is unavailable,
  // in which case the director uses its first-lap beat-locked fallback shift.
  _resolveFinaleBeat(nominalBloom, loopTime) {
    const audioNow = this.music.getCurrentTime();
    if (audioNow === null) return null;
    const leadSec = nominalBloom - loopTime;
    if (!(leadSec > 0.5)) return null;

    const snap = pickBeatForCue(audioNow, leadSec, {
      windowEarlySec: 0.45,
      windowLateSec: 0.65,
      minAccent: 2.0,
    });
    const useBeat = !!snap && snap.mode === 'accent' && snap.delta >= -0.45 && snap.delta <= 0.65;
    const shift = useBeat ? snap.delta : 0;
    return {
      shift,
      source: useBeat ? 'accent' : 'nominal',
      accent: useBeat ? snap.accent : 0,
      beatAudioTime: useBeat ? snap.beatTime : null,
    };
  }

  _exposeDebug() {
    window.__FPV_PYRO__ = {
      salvo: () => this.el.btnSalvo.click(),
      crossing2027: () => this.el.btnCrossing2027.click(),
      setTimeline: (mode) => this._setTimeline(mode),
      toggleTimeline: () => this._toggleTimeline(),
      jump: async (t) => {
        await this.music.seek(t);
        // Clean hand-off for scripted seeks: drop the old star layer and any
        // in-flight pyro first, then advance the director (which may immediately
        // launch a photo rocket if the seek lands during its ascent).
        this.photoFireworks.reset();
        this.pyro.clear();
        this._photoBurstHistory.length = 0;
        this.director.jumpTo(t);
        this._forceReflect = true;
      },
      beatSnaps: () => this._beatSnapHistory.slice(),
      xiaoyaoBeat: () => ({
        beatStride: XIAOYAO_BEAT_STRIDE,
        launchLeadSec: XIAOYAO_BEAT_LAUNCH_LEAD,
        bgmDuration: BGM_DURATION,
        scheduledPerLoop: XIAOYAO_BEAT_LAUNCH_TIMES.length,
        launchTimes: XIAOYAO_BEAT_LAUNCH_TIMES.slice(),
        lastAudio: this._xyBeatLastAudio === null ? null : roundBeatSec(this._xyBeatLastAudio),
        history: this._xyBeatHistory.map((e) => ({ ...e })),
      }),
      manualShots: () => this._manualShotHistory.map((e) => ({ ...e })),
      flythroughBooms: () => this._flythroughBoomHistory.map((e) => ({
        audioTime: e.audioTime === null ? null : Math.round(e.audioTime * 1000) / 1000,
        loopTime: Math.round(e.loopTime * 1000) / 1000,
      })),
      finalePlan: () => this.director.lastFinalePlan,
      photoFireworks: () => this.photoFireworks.debugState(),
      photoBursts: () => this._photoBurstHistory.slice(),
      photoCues: () =>
        this.director.cues
          .filter((c) => c.photo !== undefined)
          .map((c) => ({
            photo: c.photo,
            at: Math.round(c.at * 1000) / 1000,
            launchT: Math.round(c.launchT * 1000) / 1000,
            flight: c.flight,
            dist: c.dist,
            lat: c.lat,
            up: c.up,
          })),
      musicTime: () => this.music.getCurrentTime(),
      camera: () => ({
        mode: this.director.mode,
        loopTime: Math.round(this.director.loopTime * 1000) / 1000,
        x: Math.round(this.camera.position.x * 100) / 100,
        y: Math.round(this.camera.position.y * 100) / 100,
        z: Math.round(this.camera.position.z * 100) / 100,
        qx: Math.round(this.camera.quaternion.x * 10000) / 10000,
        qy: Math.round(this.camera.quaternion.y * 10000) / 10000,
        qz: Math.round(this.camera.quaternion.z * 10000) / 10000,
        qw: Math.round(this.camera.quaternion.w * 10000) / 10000,
        yaw: Math.round(this.director.freeYaw * 10000) / 10000,
        pitch: Math.round(this.director.freePitch * 10000) / 10000,
        roll: Math.round(this.director.curRoll * 10000) / 10000,
        lookYaw: Math.round(this.director.lookYawOffset * 10000) / 10000,
        lookPitch: Math.round(this.director.lookPitchOffset * 10000) / 10000,
        freeSpeed: Math.round(this.director.freeSpeed * 100) / 100,
        targetYaw: Math.round(this.director.freeYawTarget * 10000) / 10000,
        targetPitch: Math.round(this.director.freePitchTarget * 10000) / 10000,
      }),
      stats: () => ({
        gpu: this._gpuName,
        tier: this._perfTier,
        fps: Math.round(1000 / Math.max(1, this._avgFrameMs)),
        avgFrameMs: Math.round(this._avgFrameMs * 10) / 10,
        dpr: Math.round(this._curDpr * 100) / 100,
        renderW: this.renderer.domElement.width,
        renderH: this.renderer.domElement.height,
        pointerLocked: document.pointerLockElement === this.renderer.domElement,
        sparks: this.pyro.activeSparks,
        rays: this.pyro.activeRays,
        rockets: this.pyro.rockets.length,
        reflectInterval: this._reflectInterval,
        timeline: this.director.mode,
        crossing2027Lap: this.director.isCrossing2027Lap(),
        crossing2027AutoPending: this.director.isCrossing2027AutoPending(),
        crossing2027Time: (() => {
          const t = this.director.getCrossing2027Time();
          return t === null ? null : Math.round(t * 100) / 100;
        })(),
        loopTime: Math.round(this.director.loopTime * 100) / 100,
        moduleOverlay: this.director.isModuleOverlayActive(),
        explosionShake: Math.round(this.director.explosionShake * 1000) / 1000,
        photoFireworksActive: this.photoFireworks.isActive,
        photoFireworksBlocking: this.photoFireworks.isBlocking,
        photoRockets: this.pyro.rockets.filter((rk) => rk.skipBurst).length,
        photoEmbers: this.pyro.lastPhotoEmberCount || 0,
        musicPlaying: this.music.isPlaying && !this.music.audioEl.paused,
        audioContext: this.music.ctx ? this.music.ctx.state : 'none',
        musicTime: this.music.getCurrentTime(),
      }),
    };
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const realDelta = this._clock.getDelta();
    const rawDt = Math.min(0.05, realDelta);
    const rocketDt = Math.min(0.25, realDelta);
    this.elapsed += rawDt;

    // Universal Auto-FPS Quality Governor (keeps Chrome, Edge, Safari, iGPUs, 2K/4K & phones buttery smooth!):
    // Silent 3-Tier Auto-FPS Governor (zero user settings! Full MAX cinema beauty on fast GPUs,
    // automatically rescues integrated GPUs / 2.5K-4K Chrome / older phones without cutting a single firework!)
    if (!document.hidden && realDelta > 0.002 && realDelta < 0.15) {
      this._avgFrameMs = this._avgFrameMs * 0.92 + (realDelta * 1000) * 0.08;
      if (this._avgFrameMs > 29) {
        this._lowFpsSec += realDelta;
        this._highFpsSec = 0;
        if (this._perfTier === 1 && this._lowFpsSec > 1.8) {
          this._applyPerfTier(2);
          this._lowFpsSec = 0;
        } else if (this._perfTier === 2 && this._avgFrameMs > 44 && this._lowFpsSec > 2.0) {
          this._applyPerfTier(3);
          this._lowFpsSec = 0;
        }
      } else if (this._avgFrameMs < 19) {
        this._highFpsSec += realDelta;
        this._lowFpsSec = 0;
        if (this._perfTier > 1 && this._highFpsSec > 4.0) {
          this._applyPerfTier(this._perfTier - 1);
          this._highFpsSec = 0;
        }
      } else {
        this._lowFpsSec = Math.max(0, this._lowFpsSec - realDelta * 0.5);
      }
    }
    // Keep reflection camera tightly locked to FPV rolls (ZERO 4-5 frame stale double-edge ghosting!).
    // dGPU updates every frame (`1`); iGPU / mobile caps at `2` frames max (never 4-5 during flight!).
    if (this.isMobile) {
      this._reflectInterval = this._perfTier === 3 ? 3 : 2;
    } else if (!this._isIntegratedGpu && this._perfTier === 1) {
      this._reflectInterval = 1;
    } else {
      this._reflectInterval = 2;
    }

    const isXiaoyao = this.director.mode === 'xiaoyao';
    const loopBeforeUpdate = this.director.loopTime;
    this.director.update(this.elapsed, rawDt, 1.0, false);
    // Round 2 opens with the same immediate volley as round 1. The returning
    // camera has already eased into the opening view, so these new bursts simply
    // join the previous finale's falling embers instead of cutting to a reset.
    if (
      !isXiaoyao &&
      this.director.manual2027Timer <= 0 &&
      loopBeforeUpdate > 60 &&
      this.director.loopTime < 5
    ) {
      this.director.seedOpeningVolley();
    }

    // The 34.74-38.10s vocal section keeps its camera float, shallow depth of
    // field and warm pulse, but the fireworks stay on the normal 1x particle
    // clock. Slowing the whole particle simulation to 0.22x here left the third
    // fly-through crown hanging and expanding in slow motion right up to the
    // first photo launch, which read as a stutter in the hand-off. All modes now
    // run the particle clock at 1x: there is no manual slow-motion control.
    const isSlowMoLook = this.director.inVocalSlowMo;
    document.body.classList.toggle('slowmo-glow', isSlowMoLook);
    this.pyro.bokehBoost = isSlowMoLook ? 1.0 : 0.0;

    this._updateXiaoyaoBeatFireworks();
    this.pyro.update(this.elapsed, rawDt, rocketDt);
    this.horizon.update(this.elapsed, rawDt, this.camera.position);
    this.photoFireworks.update(this.camera, isXiaoyao);

    // Photo fireworks own all manual fire inputs from the first rocket's launch
    // until the final image dissolves. Shift timeline switching and the cruise
    // look drag stay usable, with the same centre reticle as the rest of cruise.
    const photoBlocking = this.photoFireworks.isBlocking;
    document.body.classList.toggle('photo-fireworks-mode', photoBlocking);
    // Centre reticle: fine pointers use Pointer Lock in both timelines while a
    // timeline is active. While captured the OS cursor is hidden and the fixed
    // centre reticle is shown; Esc releases the capture and restores the normal
    // mouse cursor while hiding the reticle in both timelines. Clicking the
    // stage recaptures. In 逍遥 relative mouse movement steers the flight while
    // captured. In 巡航 the hold+left-drag look still works while locked; after
    // Esc the cursor is a normal pointer. A locked cursor cannot hover HUD
    // controls; no mouse-following crosshair is ever used.
    const pointerLocked = document.pointerLockElement === this.renderer.domElement;
    const lookCruise =
      this.director.mode === 'cruise' && this._lookPointerFine && pointerLocked;
    const lookXiaoyao =
      this.director.mode === 'xiaoyao' &&
      this._lookPointerFine &&
      pointerLocked;
    document.body.classList.toggle('look-cruise', lookCruise);
    document.body.classList.toggle('look-xiaoyao', lookXiaoyao);
    // While captured, the centre reticle stays visible through every cruise
    // phase (including the photo sequence) and during the countdown/2027 camera
    // lock. Both the photo sequence and the camera lock make drag look yield to
    // the authored framing.
    const wasLookSuppressed = document.body.classList.contains('look-suppressed');
    const cameraLocked =
      this.director.mode === 'cruise' && this.director.lookBlend < 0.25;
    const lookSuppressed = photoBlocking || cameraLocked;
    document.body.classList.toggle('look-suppressed', lookSuppressed);
    // If a look drag is still held when the photo sequence or the countdown/2027
    // camera lock takes over, end that drag and drop the look target so it
    // cannot resume or leak into the author's locked framing. Only cancel on
    // the transition: a fresh click begun while the camera is locked must
    // survive to pointerup so it can still fire one shell from the fixed centre
    // reticle (lookActive is already false for it). The reticle itself stays
    // visible through both locks.
    if (lookSuppressed && !wasLookSuppressed && this._cancelLookDrag) {
      this._cancelLookDrag();
    }

    // Calm, razor-sharp non-glaring bloom during Acts 1-4 flight (`~0.34-0.48`, threshold `0.62`),
    // then smoothly swells into lush, radiant molten-gold bloom across the `59.0s-65.0s` `2027` + waterfall finale!
    // Only cruise laps carrying the embedded 跨越2027 module (the single first-lap
    // automatic run or a manual replay) get this treatment; other laps keep the
    // normal flight bloom through the final stretch.
    const tLoop = this.director.loopTime;
    const crossing2027Lap = this.director.isCrossing2027Lap();
    const isFinaleBloom = crossing2027Lap && tLoop >= FINALE_START + 0.71;
    // Ease glow smoothly down during the late finale fadeout so dying golden embers stay silky round!
    const lateFadeStart = FINALE_START + 4.21;
    const lateFade = crossing2027Lap && tLoop > lateFadeStart ? Math.max(0, 1 - (tLoop - lateFadeStart) / 1.45) : 1.0;
    const climaxBoost =
      crossing2027Lap && tLoop >= FINALE_START + 2.71 && tLoop <= FINALE_START + 5.51
        ? 0.14 + 0.14 * lateFade
        : isFinaleBloom
          ? 0.18
          : 0.0;
    const slowMoWarmth = isSlowMoLook ? 0.06 : 0.0;
    const targetBloom = (isFinaleBloom ? 0.42 : 0.34) + climaxBoost + slowMoWarmth;
    // Never drop threshold below 0.58 (prevents UnrealBloomPass finite-kernel square halos on pinpoint sparks!)
    const targetThreshold = isFinaleBloom ? 0.58 : 0.64;
    this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, targetBloom, Math.min(1, rawDt * 10));
    this.bloomPass.threshold = THREE.MathUtils.lerp(this.bloomPass.threshold, targetThreshold, Math.min(1, rawDt * 8));
    // Smoothly ramp firework shader glow ONLY during the 59.0s-65.0s finale (easing gently on late fadeout)
    const targetGlowMul = isFinaleBloom ? 1.08 + 0.34 * lateFade : 1.0;
    if (this.pyro.ribbonMat && this.pyro.ribbonMat.uniforms.uGlowMul) {
      const gCur = this.pyro.ribbonMat.uniforms.uGlowMul.value;
      const gNext = THREE.MathUtils.lerp(gCur, targetGlowMul, Math.min(1, rawDt * 6));
      this.pyro.ribbonMat.uniforms.uGlowMul.value = gNext;
      this.pyro.sparkMat.uniforms.uGlowMul.value = gNext;
    }

    const tStr = this.director.loopTime.toFixed(1).padStart(4, '0');
    if (this.el.telemetry) {
      const modeLabel = isXiaoyao ? ' · 逍遥' : '';
      this.el.telemetry.textContent = `${tStr}s${modeLabel}`;
    }

    // The live flight stage always renders. The star layer is a separate,
    // screen-blended overlay anchored in the same 3D camera, so the sea, bridge
    // and horizon stay visible beneath and around the photo fireworks.
    const reflStep = this._reflectInterval;
    this.horizon.renderReflection(this.renderer, this.camera, !!this._forceReflect, [this.pyro.smokeGroup], reflStep);
    this._forceReflect = false;
    this.composer.render();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new FPVFireworksApp();
});
