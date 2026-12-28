// PHOTO FIREWORKS — five real fireworks that climb out of the bay, bloom into
// sparks and resolve into the supplied photos as thousands of coloured star pixels.
//
// Each rocket is launched by FPVDroneDirector + PhotorealPyroEngine. When it reaches
// its sky target, main.js calls startPhotoFirework(); this module renders the photo
// in a camera-synchronised billboard at that world anchor. The live 3D scene stays
// visible underneath: the canvas draws on black and is screen-blended over the
// stage, so the sea, bridge and flight camera remain in view around the photo.
//
// The burst -> hold -> release rhythm follows the 2027 / countdown spark numerals:
// an ice-white core flash and cool radial ray crown, then every star leaves the
// burst core at once and flies straight to its sampled pixel in one ease-out pass.
// There is no overshoot, swirl or snap-back; the picture locks once it is formed,
// holds, and finally drifts away like dying embers. Crisp, sparse normal-blended
// star points plus a subtle cool aura keep the photo legible without turning into
// a white blob. There is no opaque album layer, caption, frame or separate sky.
//
// Photos are read entirely in the browser. Defaults live in ./assets/photos/test1..5;
// uploads are decoded and sampled locally, and only sampled colours are retained.

import * as THREE from 'three';

const DEFAULT_PHOTO_URLS = [
  './assets/photos/test1.png',
  './assets/photos/test2.png',
  './assets/photos/test3.png',
  './assets/photos/test4.png',
  './assets/photos/test5.png',
];

const SLOT_COUNT = 5;
const MAX_UPLOAD_SIDE = 1600;
const SAMPLE_SIDE = 640;
const R2_GOLDEN = 1.32471795724474602596;
const R2_A1 = 1 / R2_GOLDEN;
const R2_A2 = 1 / (R2_GOLDEN * R2_GOLDEN);
const TAU = Math.PI * 2;

// Timing is measured from the actual burst at the rocket's sky target. Every star
// flies out together and the photo locks in one monotonic pass by ~0.60s. Photos
// 1–4 begin releasing at 1.04s and are gone at 1.22s; the next photo rocket does not
// leave the water until a few frames after that, so no white rocket trail ever cuts
// through a held picture. The last photo begins its release on the 47.323s strong
// beat (45.837 + 1.486) and is gone 0.32s later, 0.14s before the fourth crown's
// nominal launch at 47.78s.
const BURST_SEC = 0.22; // debug phase label; the shader starts flying at age zero
const FORM_SEC = 0.60;
const HOLD_END = 1.04;
const FADE_SEC = 0.18;
const LAST_FADE_START = 1.486;
const LAST_FADE_SEC = 0.32;

// Cool burst colours at the moment of ignition. As the stars fly to their pixels
// each particle interpolates from one of these to its sampled (cool-graded) colour.
const BURST_PALETTE = [
  [0.90, 0.96, 1.0], // ice white
  [0.50, 0.76, 1.0], // polar blue
  [0.64, 0.62, 1.0], // periwinkle
  [0.90, 0.58, 0.80], // cool rose
  [0.42, 0.90, 0.84], // aqua mint
  [0.95, 0.84, 0.66], // rare champagne accent
];

// Shared by the crisp star points and their soft aura. Local positions are in
// "screen half-height at burst" units: x/y are laid out exactly like the old photo
// mosaic, then converted to world space on a camera-facing plane at the sky target.
const PHOTO_POSITION_GLSL = /* glsl */ `
  attribute vec2 aStart;
  attribute vec2 aTarget;
  attribute vec3 aBurstColor;
  attribute vec3 aPhotoColor;
  attribute vec3 aSeed;

  uniform float uAge;
  uniform float uFade;
  uniform float uTime;
  uniform float uFormSec;
  uniform vec3 uCenter;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uHalfHeight;
  uniform vec2 uNdcAnchor;
  uniform vec2 uNdcTarget;
  uniform float uNdcFit;

  float photoEaseOutCubic(float x) {
    float t = clamp(x, 0.0, 1.0);
    return 1.0 - pow(1.0 - t, 3.0);
  }

  float photoSmoother(float x) {
    float t = clamp(x, 0.0, 1.0);
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  }

  vec2 photoSparkLocal(out float gatherOut, out float releaseOut, out float bloomOut) {
    // ONE-SHOT FORMATION: all stars leave the burst core together and travel
    // monotonically to their final pixel with an ease-out curve. The path never
    // passes the target, never rotates and never comes back; once landed it locks.
    float flight = clamp(uAge / max(0.001, uFormSec), 0.0, 1.0);
    float ease = photoEaseOutCubic(flight);
    bloomOut = 1.0 - ease;
    gatherOut = photoSmoother(clamp(flight / 0.94, 0.0, 1.0));
    vec2 pos = mix(aStart, aTarget, ease);

    // Staggered release: sparks slide sideways, fall like embers and fade out.
    releaseOut = clamp(uFade * 1.38 - aSeed.z * 0.38, 0.0, 1.0);
    float rel2 = releaseOut * releaseOut;
    pos += vec2((aSeed.y - 0.5) * 0.30, -0.04 - 0.23 * aSeed.x) * rel2;
    pos.x += sin(aSeed.x * 21.0 + uFade * 5.0) * releaseOut * 0.03;
    return pos;
  }

  vec3 photoSparkWorld(vec2 localPos) {
    return uCenter + uRight * (localPos.x * uHalfHeight) + uUp * (localPos.y * uHalfHeight);
  }

  // Safety framing in screen space: the picture stays world-anchored while it fits,
  // and only softly shifts/shrinks near the viewport edge so a drifting camera can
  // never crop the photo. At rest the uniforms form an exact identity transform.
  vec4 photoSparkClip(vec2 localPos) {
    vec4 clip = projectionMatrix * viewMatrix * vec4(photoSparkWorld(localPos), 1.0);
    float w = max(clip.w, 0.0001);
    vec2 ndc = clip.xy / w;
    ndc = uNdcTarget + (ndc - uNdcAnchor) * uNdcFit;
    return vec4(ndc * w, clip.z, clip.w);
  }
`;

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function smooth01(v) {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Separable box blur used only to compute a smooth importance map for star sampling.
function boxBlur(src, w, h, radius) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const win = radius * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) {
      sum += src[row + Math.min(w - 1, Math.max(0, x))];
    }
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / win;
      const add = Math.min(w - 1, x + radius + 1);
      const sub = Math.max(0, x - radius);
      sum += src[row + add] - src[row + sub];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) {
      sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    }
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / win;
      const add = Math.min(h - 1, y + radius + 1);
      const sub = Math.max(0, y - radius);
      sum += tmp[add * w + x] - tmp[sub * w + x];
    }
  }
  return out;
}

function loadUrlImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.decode) {
        img.decode().then(() => resolve(img)).catch(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Unable to load photo: ${url}`));
    img.src = url;
  });
}

async function loadFileAsSource(file) {
  if (typeof createImageBitmap === 'function') {
    let bitmap = null;
    try {
      bitmap = await createImageBitmap(file);
      const maxSide = Math.max(bitmap.width, bitmap.height);
      const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(1, maxSide));
      if (scale < 0.999) {
        try {
          const resized = await createImageBitmap(bitmap, {
            resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
            resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
            resizeQuality: 'high',
          });
          if (resized) {
            bitmap.close?.();
            bitmap = resized;
          }
        } catch {
          // Keep the original bitmap if resizing options are unsupported.
        }
      }
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close?.(),
      };
    } catch {
      bitmap?.close?.();
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await loadUrlImage(url);
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function isImageFile(file) {
  return !!file && (String(file.type || '').startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name || ''));
}

export class PhotoFireworks {
  constructor({ isMobile = false } = {}) {
    this.isMobile = isMobile;
    this.container = document.getElementById('photo-fireworks');
    this.canvas = document.getElementById('photo-fireworks-canvas');

    this.enabled = false;
    this.ready = false;
    this.isActive = false;
    this.isBlocking = false;
    this.activePhoto = -1;
    this._lastShownPhoto = -1;
    this._visible = false;
    this._phase = 'idle';
    this._activeAge = 0;
    this._activeFadeStart = 0;
    this._activeFadeSec = 0;
    this._startWall = 0;
    this._blockingDeadline = 0;
    this._usingCustom = false;
    this._loadSeq = 0;
    this._resizeTimer = 0;
    this._photos = [];
    this._targets = [];
    this._layout = null;
    this._viewport = null;

    this._refFov = 78;
    this._refHalfHeight = 1;
    this._refHeight = 1;

    // Sparser than the old album: individual star pixels have room to breathe.
    // Sampling is content-aware (see _samplePhoto), so most particles gather on the
    // coloured subject and detailed edges while the pale backdrop only gets dust.
    this._particleCount = this.isMobile ? 7000 : 12000;

    this._seeds = new Float32Array(this._particleCount * 3);
    const seedRng = mulberry32(0x2027a1b2);
    for (let i = 0; i < this._seeds.length; i++) this._seeds[i] = seedRng();

    this._camPos = new THREE.Vector3();
    this._right = new THREE.Vector3(1, 0, 0);
    this._up = new THREE.Vector3(0, 1, 0);
    this._frameVec = new THREE.Vector3();
    this._activeHalfW = 0.5;
    this._activeHalfH = 0.5;

    this._initRenderer();
    if (this.enabled) {
      this._initScene();
      this._applyRendererSize();
      this._warmUp();
      this._bindResize();
      this._loadDefaults();
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  // Called when a photo rocket leaves the water. Input / gestures step aside from
  // this moment, before the burst, so the photo sequence owns the sky.
  noteLaunch(index) {
    this.isBlocking = true;
    const slot = this._slotFor(index);
    if (slot === 0) {
      // Safety net for the whole sequence if the final cue is ever skipped.
      this._blockingDeadline = performance.now() + 12000;
    } else if (slot === SLOT_COUNT - 1) {
      // Last launch: nominal fade-out ends ~2.59s later; keep a generous margin.
      this._blockingDeadline = performance.now() + 3600;
    }
    if (this.activePhoto < 0) this._phase = 'ascent';
  }

  // Called by FPVDroneDirector at the exact frame the rocket reaches its target.
  startPhotoFirework(index, target, camera) {
    if (!this.enabled || !this.ready || !target || !camera || this._targets.length === 0) {
      return false;
    }
    const slot = this._slotFor(index);
    const targetDef = this._targets[slot];
    if (!targetDef) return false;
    this._activeHalfW = targetDef.rect.widthUnits * 0.5;
    this._activeHalfH = targetDef.rect.heightUnits * 0.5;

    // At the burst instant the image plane is aligned with the real FPV camera
    // (including its roll). From then on it stays anchored in the sky, so camera
    // drift and roll move the photo with the scene instead of pasting it on screen.
    camera.updateMatrixWorld(true);
    this._camPos.setFromMatrixPosition(camera.matrixWorld);
    this._right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    this._up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    const dist = Math.max(1, this._camPos.distanceTo(target));
    const fovDeg = camera.fov || 78;
    const halfHeight = Math.max(0.01, dist * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5));
    this._refFov = fovDeg;
    this._refHalfHeight = halfHeight;
    this._refHeight = Math.max(1, window.innerHeight);

    const u = this._photoUniforms;
    u.uCenter.value.copy(target);
    u.uRight.value.copy(this._right);
    u.uUp.value.copy(this._up);
    u.uHalfHeight.value = halfHeight;
    u.uGain.value = 1.10;
    u.uNdcAnchor.value.set(0, 0);
    u.uNdcTarget.value.set(0, 0);
    u.uNdcFit.value = 1;

    this._prepareBurst(slot);

    const timing = this._timingFor(slot);
    this._activeFadeStart = timing.fadeStart;
    this._activeFadeSec = timing.fadeSec;
    this.activePhoto = slot;
    this._lastShownPhoto = slot;
    this._startWall = performance.now() * 0.001;
    this._activeAge = 0;
    this._phase = 'burst';
    this.isActive = true;
    this.isBlocking = true;
    if (slot === SLOT_COUNT - 1) {
      this._blockingDeadline = performance.now() + (timing.fadeStart + timing.fadeSec + 0.9) * 1000;
    }
    this._setVisible(true);
    return true;
  }

  // Advances the burst, renders the current photo and releases control once the
  // last image has completely dissolved.
  update(camera, isXiaoyao = false) {
    this._enforceBlockingDeadline();

    if (isXiaoyao) {
      if (this.isBlocking || this.isActive || this._visible) this.reset();
      return;
    }

    if (!this.enabled || !this.ready || !camera || this.activePhoto < 0) {
      if (this._visible || this.isActive) {
        this._setVisible(false);
        this.isActive = false;
      }
      if (this.activePhoto < 0) this._phase = this.isBlocking ? 'ascent' : 'idle';
      return;
    }

    const nowSec = performance.now() * 0.001;
    const age = Math.max(0, nowSec - this._startWall);
    const fadeStart = this._activeFadeStart;
    const fadeSec = this._activeFadeSec;
    if (age >= fadeStart + fadeSec) {
      this._finishActivePhoto();
      return;
    }

    this._activeAge = age;
    this._phase = this._phaseFor(age);
    this.isActive = true;
    if (!this._visible) this._setVisible(true);

    const u = this._photoUniforms;
    u.uAge.value = age;
    u.uFade.value = clamp01((age - fadeStart) / Math.max(0.0001, fadeSec));
    u.uTime.value = nowSec;

    // Match the apparent pixel size as the FPV camera drifts or its FOV eases.
    const dist = Math.max(0.001, camera.position.distanceTo(u.uCenter.value));
    const fovDeg = camera.fov || this._refFov;
    const currentHalfHeight = Math.max(0.001, dist * Math.tan(THREE.MathUtils.degToRad(fovDeg) * 0.5));
    const heightRatio = window.innerHeight / Math.max(1, this._refHeight);
    u.uPerspScale.value = THREE.MathUtils.clamp(
      (this._refHalfHeight / currentHalfHeight) * heightRatio,
      0.55,
      1.85
    );

    this._computeFraming(camera);
    this._render(camera);
  }

  reset() {
    this._setVisible(false);
    this.isActive = false;
    this.isBlocking = false;
    this.activePhoto = -1;
    this._startWall = 0;
    this._activeAge = 0;
    this._lastShownPhoto = -1;
    this._phase = 'idle';
    this._blockingDeadline = 0;
    document.body.classList.remove('photo-fireworks-mode');
  }

  async replacePhotos(files) {
    if (!this.enabled) return { ok: false, reason: 'unavailable' };
    const provided = Array.from(files || []);
    const picked = provided.filter(isImageFile).slice(0, SLOT_COUNT);
    if (picked.length === 0) return { ok: false, reason: 'empty' };

    const token = ++this._loadSeq;
    const sources = await Promise.all(
      picked.map(async (file) => {
        try {
          return await loadFileAsSource(file);
        } catch {
          return null;
        }
      })
    );
    if (token !== this._loadSeq) {
      sources.forEach((s) => s?.close?.());
      return { ok: false, reason: 'stale' };
    }
    const valid = sources.filter(Boolean);
    if (valid.length === 0) {
      return { ok: false, reason: 'read' };
    }

    this._applySources(valid);
    valid.forEach((s) => s.close?.());
    this._usingCustom = true;
    return {
      ok: true,
      imported: valid.length,
      provided: provided.length,
    };
  }

  debugState() {
    const active = this.activePhoto >= 0;
    const nowSec = performance.now() * 0.001;
    return {
      enabled: this.enabled,
      ready: this.ready,
      active: this.isActive,
      blocking: this.isBlocking,
      phase: this._phase,
      photo: active ? this.activePhoto + 1 : 0,
      lastPhoto: this._lastShownPhoto >= 0 ? this._lastShownPhoto + 1 : 0,
      total: this._photos.length,
      age: active ? round3(Math.max(0, nowSec - this._startWall)) : 0,
      fadeStart: active ? this._activeFadeStart : null,
      fadeSec: active ? this._activeFadeSec : null,
      particles: this._particleCount,
      dust: active ? this._photos[this.activePhoto]?.dust ?? 0 : 0,
      custom: this._usingCustom,
      layout: this._layout
        ? {
            width: this._layout.width,
            height: this._layout.height,
            aspect: round3(this._layout.aspect),
          }
        : null,
      timing: {
        burstSec: BURST_SEC,
        flightSec: FORM_SEC,
        formSec: FORM_SEC,
        holdEnd: HOLD_END,
        fadeSec: FADE_SEC,
        lastFadeStart: LAST_FADE_START,
        lastFadeSec: LAST_FADE_SEC,
      },
      framing: this._photoUniforms
        ? {
            anchorX: round3(this._photoUniforms.uNdcAnchor.value.x),
            anchorY: round3(this._photoUniforms.uNdcAnchor.value.y),
            targetX: round3(this._photoUniforms.uNdcTarget.value.x),
            targetY: round3(this._photoUniforms.uNdcTarget.value.y),
            fit: round3(this._photoUniforms.uNdcFit.value),
          }
        : null,
    };
  }

  // -------------------------------------------------------------------------
  // Renderer + scene
  // -------------------------------------------------------------------------

  _initRenderer() {
    if (!this.container || !this.canvas) return;
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        // Opaque black is intentional: the CSS layer screen-blends it over the live
        // stage, which behaves like additive starlight without alpha-edge fringes.
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.enabled = true;
    } catch (err) {
      this.renderer = null;
      this.enabled = false;
      console.warn('[photo-fireworks] WebGL star renderer unavailable:', err);
    }
  }

  _initScene() {
    this.scene = new THREE.Scene();

    const N = this._particleCount;
    const uniformBase = {
      uAge: { value: 0 },
      uFade: { value: 0 },
      uTime: { value: 0 },
      uFormSec: { value: FORM_SEC },
      uCenter: { value: new THREE.Vector3() },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uHalfHeight: { value: 1 },
      uNdcAnchor: { value: new THREE.Vector2(0, 0) },
      uNdcTarget: { value: new THREE.Vector2(0, 0) },
      uNdcFit: { value: 1 },
      uPerspScale: { value: 1 },
      uPointSize: { value: 4 },
      uPixelRatio: { value: 1 },
      uGain: { value: 1.06 },
    };
    this._photoUniforms = uniformBase;

    this._photoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      // Normal blending keeps each sampled colour distinct; the additive aura adds
      // the firework glow without stacking every pale pixel into a white block.
      blending: THREE.NormalBlending,
      uniforms: uniformBase,
      vertexShader: /* glsl */ `
        ${PHOTO_POSITION_GLSL}
        uniform float uPointSize;
        uniform float uPixelRatio;
        uniform float uPerspScale;
        uniform float uGain;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vHero;
        varying float vSparkFade;

        void main() {
          float gather;
          float release;
          float bloom;
          vec2 localPos = photoSparkLocal(gather, release, bloom);
          gl_Position = photoSparkClip(localPos);

          float calmTwinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          float flareTwinkle = 0.72 + 0.28 * sin(uAge * 25.0 + aSeed.y * 42.0);
          vTwinkle = mix(flareTwinkle, calmTwinkle, smoothstep(0.35, 0.95, gather));
          vColor = mix(aBurstColor, aPhotoColor, gather) * (1.0 + 0.10 * bloom) * uGain;
          vSparkFade = 1.0 - smoothstep(0.06, 0.94, release);

          float hero = step(0.982, aSeed.x);
          vHero = hero;
          float size = uPointSize * mix(0.78, 1.22, aSeed.x)
            * (1.0 + 0.22 * bloom) * (1.0 + 0.55 * hero);
          gl_PointSize = size * uPerspScale * uPixelRatio * uNdcFit;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vHero;
        varying float vSparkFade;

        void main() {
          if (vSparkFade <= 0.001) discard;
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float core = 1.0 - smoothstep(0.08, 0.36, d);
          float halo = exp(-d * d * 22.0) * 0.30;
          float alpha = clamp(core + halo, 0.0, 1.0);
          alpha *= 1.0 - smoothstep(0.42, 0.50, d);
          alpha *= vSparkFade;

          vec3 color = mix(vColor, vec3(0.94, 0.975, 1.0), core * 0.14);
          color = clamp(color * (0.94 + 0.16 * core) * vTwinkle, 0.0, 1.0);
          if (vHero > 0.5) {
            vec2 qa = abs(q);
            float h1 = (1.0 - smoothstep(0.0, 0.40, qa.y)) * (1.0 - smoothstep(0.0, 0.038, qa.x));
            float h2 = (1.0 - smoothstep(0.0, 0.40, qa.x)) * (1.0 - smoothstep(0.0, 0.038, qa.y));
            float spike = (h1 + h2) * (0.55 + 0.45 * vTwinkle) * vSparkFade;
            color = mix(color, vec3(0.94, 0.975, 1.0), min(1.0, spike * 0.80));
            alpha = max(alpha, spike * 0.90);
          }
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });

    // A subset of the same stars also acts as a soft luminous aura, so the photo
    // reads instantly while the crisp points preserve the pixel-level starlight.
    this._auraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...uniformBase,
        uAuraScale: { value: 1.9 },
      },
      vertexShader: /* glsl */ `
        ${PHOTO_POSITION_GLSL}
        uniform float uPointSize;
        uniform float uPixelRatio;
        uniform float uPerspScale;
        uniform float uGain;
        uniform float uAuraScale;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vSparkFade;

        void main() {
          if (aSeed.z < 0.70) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vColor = vec3(0.0);
            vTwinkle = 1.0;
            vSparkFade = 0.0;
            return;
          }
          float gather;
          float release;
          float bloom;
          vec2 localPos = photoSparkLocal(gather, release, bloom);
          gl_Position = photoSparkClip(localPos);

          float calmTwinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          float flareTwinkle = 0.72 + 0.28 * sin(uAge * 25.0 + aSeed.y * 42.0);
          vTwinkle = mix(flareTwinkle, calmTwinkle, smoothstep(0.35, 0.95, gather));
          vColor = mix(aBurstColor, aPhotoColor, gather)
            * (1.0 + 0.08 * bloom) * mix(0.55, 1.0, gather) * uGain;
          vSparkFade = 1.0 - smoothstep(0.06, 0.94, release);

          gl_PointSize = uPointSize * uAuraScale * mix(0.86, 1.16, aSeed.y)
            * (1.0 + 0.16 * bloom) * uPerspScale * uPixelRatio * uNdcFit;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vSparkFade;

        void main() {
          if (vSparkFade <= 0.001) discard;
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float glow = exp(-d * d * 8.0) * (1.0 - smoothstep(0.34, 0.50, d));
          float mx = max(vColor.r, max(vColor.g, vColor.b));
          float mn = min(vColor.r, min(vColor.g, vColor.b));
          float saturation = mx > 0.001 ? (mx - mn) / mx : 0.0;
          // Let photo colour carry the halo; pale highlights glow only softly.
          float presence = mix(0.06, 0.86, smoothstep(0.22, 0.66, saturation));
          vec3 color = vColor * vTwinkle * presence;
          gl_FragColor = vec4(color, glow * 0.42 * vSparkFade);
        }
      `,
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));

    const startPositions = new Float32Array(N * 2);
    const startRng = mulberry32(0x2027f0a1);
    for (let k = 0; k < N; k++) {
      const a = startRng() * TAU;
      const r = 0.012 * Math.sqrt(startRng());
      startPositions[k * 2] = Math.cos(a) * r;
      startPositions[k * 2 + 1] = Math.sin(a) * r;
    }

    this._attrStart = new THREE.BufferAttribute(startPositions, 2);
    this._attrTarget = new THREE.BufferAttribute(new Float32Array(N * 2), 2).setUsage(
      THREE.DynamicDrawUsage
    );
    this._attrBurstColor = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(
      THREE.DynamicDrawUsage
    );
    this._attrPhotoColor = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(
      THREE.DynamicDrawUsage
    );
    geo.setAttribute('aStart', this._attrStart);
    geo.setAttribute('aTarget', this._attrTarget);
    geo.setAttribute('aBurstColor', this._attrBurstColor);
    geo.setAttribute('aPhotoColor', this._attrPhotoColor);
    geo.setAttribute('aSeed', new THREE.BufferAttribute(this._seeds, 3));
    geo.setDrawRange(0, N);
    this._photoGeo = geo;

    const auraPoints = new THREE.Points(geo, this._auraMat);
    auraPoints.frustumCulled = false;
    auraPoints.renderOrder = 1;
    this._auraPoints = auraPoints;
    this.scene.add(auraPoints);

    const photoPoints = new THREE.Points(geo, this._photoMat);
    photoPoints.frustumCulled = false;
    photoPoints.renderOrder = 2;
    this._photoPoints = photoPoints;
    this.scene.add(photoPoints);
  }

  _render(camera) {
    if (!this.renderer) return;
    camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, camera);
  }

  // Screen-space safety net for the world-anchored photo. The picture normally keeps
  // its true world placement (identity transform); only when the drifting FPV camera
  // pushes it against a viewport edge do we gently shrink and nudge it back inside a
  // safe rectangle, with point sizes following the same scale. This keeps the whole
  // image on screen on tall phone viewports without gluing it to the screen.
  _computeFraming(camera) {
    const u = this._photoUniforms;
    if (!u || !camera) return;
    camera.updateMatrixWorld(true);

    const safeX = 0.90;
    const safeTop = this.isMobile ? 0.80 : 0.84;
    const safeBottom = -0.86;
    const hw = this._activeHalfW * u.uHalfHeight.value;
    const hh = this._activeHalfH * u.uHalfHeight.value;
    const center = u.uCenter.value;
    const right = u.uRight.value;
    const up = u.uUp.value;
    const v = this._frameVec;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1;
      const sy = i & 2 ? 1 : -1;
      v.copy(center)
        .addScaledVector(right, sx * hw)
        .addScaledVector(up, sy * hh)
        .project(camera);
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || Math.abs(v.x) > 8 || Math.abs(v.y) > 8) {
        // Degenerate pose (photo behind / on the camera plane): fall back to identity.
        u.uNdcAnchor.value.set(0, 0);
        u.uNdcTarget.value.set(0, 0);
        u.uNdcFit.value = 1;
        return;
      }
      if (v.x < minX) minX = v.x;
      if (v.x > maxX) maxX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }

    const width = Math.max(1e-4, maxX - minX);
    const height = Math.max(1e-4, maxY - minY);
    const fit = THREE.MathUtils.clamp(
      Math.min(1, (safeX * 2) / width, (safeTop - safeBottom) / height),
      0.32,
      1
    );
    const halfW = width * 0.5 * fit;
    const halfH = height * 0.5 * fit;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const tx = THREE.MathUtils.clamp(cx, -safeX + halfW, safeX - halfW);
    const ty = THREE.MathUtils.clamp(cy, safeBottom + halfH, safeTop - halfH);

    u.uNdcAnchor.value.set(cx, cy);
    u.uNdcTarget.value.set(tx, ty);
    u.uNdcFit.value = fit;
  }

  // Compile the star programs and allocate their GPU buffers during page start-up,
  // while the layer is still hidden, instead of hitching the first rocket's burst.
  _warmUp() {
    if (!this.renderer || !this._photoUniforms) return;
    try {
      const width = this._viewport?.width || window.innerWidth;
      const height = this._viewport?.height || window.innerHeight;
      const cam = new THREE.PerspectiveCamera(78, width / Math.max(1, height), 0.4, 3400);
      cam.position.set(0, 40, 0);
      cam.lookAt(0, 60, -120);
      cam.updateMatrixWorld(true);
      const u = this._photoUniforms;
      u.uAge.value = 0.04;
      u.uFade.value = 0;
      u.uTime.value = 0;
      u.uCenter.value.set(0, 60, -120);
      u.uRight.value.set(1, 0, 0);
      u.uUp.value.set(0, 1, 0);
      u.uHalfHeight.value = 95;
      u.uNdcAnchor.value.set(0, 0);
      u.uNdcTarget.value.set(0, 0);
      u.uNdcFit.value = 1;
      u.uPerspScale.value = 1;
      u.uPointSize.value = 4;
      u.uGain.value = 1.0;
      this.renderer.compile(this.scene, cam);
      this._render(cam);
      u.uAge.value = 0;
    } catch {
      // A warm-up failure must never prevent the show from starting.
    }
  }

  _setVisible(show) {
    const on = !!show;
    if (on === this._visible) return;
    this._visible = on;
    if (this.container) this.container.classList.toggle('is-visible', on);
  }

  _finishActivePhoto() {
    const wasLast = this.activePhoto === SLOT_COUNT - 1;
    this._setVisible(false);
    this.isActive = false;
    this.activePhoto = -1;
    this._activeAge = 0;
    this._phase = wasLast ? 'idle' : 'ascent';
    if (wasLast) {
      this.isBlocking = false;
      this._blockingDeadline = 0;
      document.body.classList.remove('photo-fireworks-mode');
    }
  }

  _enforceBlockingDeadline() {
    if (!this.isBlocking) {
      this._blockingDeadline = 0;
      return;
    }
    if (this._blockingDeadline > 0 && performance.now() > this._blockingDeadline) {
      this._setVisible(false);
      this.isActive = false;
      this.activePhoto = -1;
      this._activeAge = 0;
      this._phase = 'idle';
      this.isBlocking = false;
      this._blockingDeadline = 0;
      document.body.classList.remove('photo-fireworks-mode');
    }
  }

  _slotFor(index) {
    const i = Number.isFinite(index) ? Math.trunc(index) : 0;
    return ((i % SLOT_COUNT) + SLOT_COUNT) % SLOT_COUNT;
  }

  _timingFor(index) {
    if (index === SLOT_COUNT - 1) {
      return { fadeStart: LAST_FADE_START, fadeSec: LAST_FADE_SEC };
    }
    return { fadeStart: HOLD_END, fadeSec: FADE_SEC };
  }

  _phaseFor(age) {
    if (age < BURST_SEC) return 'burst';
    if (age < FORM_SEC) return 'gather';
    if (age < this._activeFadeStart) return 'hold';
    return 'release';
  }

  // -------------------------------------------------------------------------
  // Layout and photos
  // -------------------------------------------------------------------------

  _applyRendererSize() {
    if (!this.renderer) return;
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;
    const pr = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 1.75);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height, false);
    this._viewport = { width, height, aspect, pr };
    if (this._photoUniforms) this._photoUniforms.uPixelRatio.value = pr;
  }

  _bindResize() {
    window.addEventListener('resize', () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        this._applyRendererSize();
        if (this.ready) this._rebuildLayout();
      }, 80);
    });
  }

  _fitPhotoRect(aspect) {
    const { width, height } = this._viewport;
    // Deliberately smaller than the old full-screen album: the flight scene, bay and
    // horizon stay visible around the photo, making the image feel like a firework.
    // Phones get a little extra margin: the world-anchored photo grows as the drone
    // flies toward it, so the base footprint must leave room for that perspective
    // push without clipping the picture at the screen edge.
    const maxW = width * (this.isMobile ? 0.72 : 0.56);
    const maxH = height * (this.isMobile ? 0.42 : 0.62);
    let w = Math.min(maxW, maxH * aspect);
    let h = w / Math.max(aspect, 0.01);
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    const halfH = height / 2;
    return {
      widthPx: w,
      heightPx: h,
      widthUnits: w / halfH,
      heightUnits: h / halfH,
    };
  }

  _rebuildLayout() {
    if (!this.ready || this._photos.length === 0) return;
    const { width, height } = this._viewport;
    const N = this._particleCount;
    const targets = [];
    for (let i = 0; i < this._photos.length; i++) {
      const photo = this._photos[i];
      const rect = this._fitPhotoRect(photo.aspect);
      const positions = new Float32Array(N * 2);
      for (let k = 0; k < N; k++) {
        positions[k * 2] = (photo.us[k] - 0.5) * rect.widthUnits;
        positions[k * 2 + 1] = (0.5 - photo.vs[k]) * rect.heightUnits;
      }
      const spacing = Math.sqrt(Math.max(1, rect.widthPx * rect.heightPx) / N);
      targets.push({
        positions,
        colors: photo.colors,
        pointSize: Math.min(5.0, Math.max(2.6, spacing * 1.05)),
        rect,
      });
    }
    this._targets = targets;
    this._layout = { width, height, aspect: width / height };
  }

  // Copy one photo's sampled targets and a freshly generated cool burst palette
  // into the particle buffers. Called once per photo, at its burst instant.
  _prepareBurst(slot) {
    const target = this._targets[slot];
    const N = this._particleCount;
    const burst = this._attrBurstColor.array;
    const targetPos = this._attrTarget.array;
    const photoCol = this._attrPhotoColor.array;

    targetPos.set(target.positions);
    photoCol.set(target.colors);

    const rng = mulberry32((0x2027f100 + slot * 0x9e37) >>> 0);

    for (let k = 0; k < N; k++) {
      const pick = rng();
      let pal;
      if (pick < 0.18) pal = BURST_PALETTE[0];
      else if (pick < 0.40) pal = BURST_PALETTE[1];
      else if (pick < 0.56) pal = BURST_PALETTE[2];
      else if (pick < 0.70) pal = BURST_PALETTE[3];
      else if (pick < 0.86) pal = BURST_PALETTE[4];
      else pal = BURST_PALETTE[5];

      // Tint the cold sparks slightly with each particle's eventual photo colour so
      // the transition from firework colours into the image feels continuous.
      const tint = 0.10 + 0.10 * rng();
      const brightness = 0.84 + 0.12 * rng();
      const pr = clamp01(target.colors[k * 3] * 1.35);
      const pg = clamp01(target.colors[k * 3 + 1] * 1.35);
      const pb = clamp01(target.colors[k * 3 + 2] * 1.35);
      burst[k * 3] = clamp01(THREE.MathUtils.lerp(pal[0], pr, tint) * brightness);
      burst[k * 3 + 1] = clamp01(THREE.MathUtils.lerp(pal[1], pg, tint) * brightness);
      burst[k * 3 + 2] = clamp01(THREE.MathUtils.lerp(pal[2], pb, tint) * brightness);
    }

    this._attrTarget.needsUpdate = true;
    this._attrBurstColor.needsUpdate = true;
    this._attrPhotoColor.needsUpdate = true;

    const u = this._photoUniforms;
    u.uAge.value = 0;
    u.uFade.value = 0;
    u.uPointSize.value = target.pointSize;
    u.uPerspScale.value = 1;
  }

  // If the visitor swaps photos while a photo is already on screen, recompute that
  // slot's pixel targets/colours in place (keeping the current burst age).
  _refreshActiveTargets() {
    const slot = this.activePhoto;
    if (slot < 0 || !this._targets[slot] || !this._attrTarget) return;
    const target = this._targets[slot];
    this._attrTarget.array.set(target.positions);
    this._attrPhotoColor.array.set(target.colors);
    this._attrTarget.needsUpdate = true;
    this._attrPhotoColor.needsUpdate = true;
    this._photoUniforms.uPointSize.value = target.pointSize;
    this._activeHalfW = target.rect.widthUnits * 0.5;
    this._activeHalfH = target.rect.heightUnits * 0.5;
  }

  // -------------------------------------------------------------------------
  // Loading and sampling
  // -------------------------------------------------------------------------

  async _loadDefaults() {
    const token = ++this._loadSeq;
    const sources = await Promise.all(
      DEFAULT_PHOTO_URLS.map(async (url) => {
        try {
          const img = await loadUrlImage(url);
          return {
            source: img,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            close: () => {},
          };
        } catch {
          return null;
        }
      })
    );
    const valid = sources.filter(Boolean);
    if (valid.length === 0) {
      console.warn('[photo-fireworks] No default photos could be loaded.');
      return;
    }
    // If a user upload has already produced a newer set, leave it alone.
    if (token !== this._loadSeq && this._photos.length > 0) return;
    this._applySources(valid);
    valid.forEach((s) => s.close?.());
    this._usingCustom = false;
  }

  _applySources(sources) {
    const slots = Array.from({ length: SLOT_COUNT }, (_, i) => sources[i % sources.length]);
    const photos = slots.map((src, slot) => this._samplePhoto(src, slot));
    this._photos = photos;
    this.ready = true;
    if (this._viewport) this._rebuildLayout();
    if (this.isActive) this._refreshActiveTargets();
  }

  _edgeFade(u, v, keep = 0) {
    const d = Math.min(u, 1 - u, v, 1 - v);
    const subjectFade = 0.28 + 0.72 * smooth01(d / 0.07);
    const dustFade = 0.04 + 0.96 * smooth01(d / 0.16);
    return dustFade + (subjectFade - dustFade) * clamp01(keep);
  }

  _samplePhoto(src, slot = 0) {
    const source = src.source || src;
    const width = Math.max(1, src.width || src.naturalWidth || source.width || 1);
    const height = Math.max(1, src.height || src.naturalHeight || source.height || 1);
    const aspect = width / height;
    const scale = Math.min(1, SAMPLE_SIDE / Math.max(width, height));
    const sw = Math.max(2, Math.round(width * scale));
    const sh = Math.max(2, Math.round(height * scale));
    const maxX = sw - 1;
    const maxY = sh - 1;

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    // ----- Content-aware importance map -----
    // Coloured surfaces, detailed edges and dark features are what make a photo
    // readable. The weight is deliberately NOT saturated: an edge pixel is several
    // times more likely to receive a star than a flat interior pixel, so eyes, hands
    // and silhouettes get traced clearly while broad fills stay sparse. The pale
    // backdrop keeps only a tiny floor, most of it hugging the subject as soft dust.
    const count = sw * sh;
    const lum = new Float32Array(count);
    const sat = new Float32Array(count);
    const white = new Float32Array(count);
    const alpha = new Float32Array(count);
    let chromaSum = 0;
    for (let i = 0, j = 0; i < count; i++, j += 4) {
      const a = data[j + 3] / 255;
      const rr = (data[j] / 255) * a;
      const gg = (data[j + 1] / 255) * a;
      const bb = (data[j + 2] / 255) * a;
      const l = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb;
      const mx = Math.max(rr, gg, bb);
      const mn = Math.min(rr, gg, bb);
      const s = mx > 0.001 ? (mx - mn) / mx : 0;
      lum[i] = l;
      sat[i] = s;
      alpha[i] = a;
      white[i] = smooth01((l - 0.70) / 0.24) * (1 - smooth01((s - 0.06) / 0.22));
      chromaSum += mx - mn;
    }
    const hasColor = chromaSum / count > 0.085;

    // Trim solid-black / transparent strips hugging the source rectangle. A stray
    // dark border would otherwise create a huge artificial edge and light up as a
    // straight line of stars along the picture's edge.
    const colIsBlank = (x) => {
      let sum = 0;
      for (let y = 0; y < sh; y++) sum += alpha[y * sw + x] < 0.5 ? 0 : lum[y * sw + x];
      return sum / sh < 0.25;
    };
    const rowIsBlank = (y) => {
      let sum = 0;
      for (let x = 0; x < sw; x++) sum += alpha[y * sw + x] < 0.5 ? 0 : lum[y * sw + x];
      return sum / sw < 0.25;
    };
    let trimL = 0;
    while (trimL < 16 && trimL < sw * 0.08 && colIsBlank(trimL)) trimL++;
    let trimR = 0;
    while (trimR < 16 && trimR < sw * 0.08 && colIsBlank(sw - 1 - trimR)) trimR++;
    let trimT = 0;
    while (trimT < 16 && trimT < sh * 0.08 && rowIsBlank(trimT)) trimT++;
    let trimB = 0;
    while (trimB < 16 && trimB < sh * 0.08 && rowIsBlank(sh - 1 - trimB)) trimB++;
    if (trimL || trimR || trimT || trimB) {
      for (let y = 0; y < sh; y++) {
        for (let x = 0; x < sw; x++) {
          if (x < trimL || x >= sw - trimR || y < trimT || y >= sh - trimB) {
            alpha[y * sw + x] = 0;
          }
        }
      }
    }

    const rawWeight = new Float32Array(count);
    for (let y = 0; y < sh; y++) {
      const row = y * sw;
      const rowUp = Math.max(0, y - 1) * sw;
      const rowDown = Math.min(sh - 1, y + 1) * sw;
      for (let x = 0; x < sw; x++) {
        const i = row + x;
        if (
          alpha[i] < 0.5 ||
          x < trimL ||
          x >= sw - trimR ||
          y < trimT ||
          y >= sh - trimB
        ) {
          rawWeight[i] = 0;
          continue;
        }
        const xm = x > 0 ? x - 1 : x;
        const xp = x < sw - 1 ? x + 1 : x;
        const gx = Math.abs(lum[row + xp] - lum[row + xm]);
        const gy = Math.abs(lum[rowDown + x] - lum[rowUp + x]);
        // Never let the artificial luminance step at the very image border act as
        // detail (it would draw a straight row of stars along the frame).
        const border = x < 2 || x >= sw - 2 || y < 2 || y >= sh - 2;
        const edge = border ? 0 : clamp01((gx + gy) * 1.7);
        const shadow = smooth01((0.50 - lum[i]) / 0.38);
        let w = 0.05 + sat[i] * 0.52 + edge * 1.9 + shadow * 0.42;
        w *= 1 - white[i] * 0.92;
        rawWeight[i] = w;
      }
    }
    // Blurring lifts low-saturation interiors (cream bellies, pale clothes inside the
    // silhouette) from their coloured surroundings while leaving the far backdrop low.
    const blurred = boxBlur(
      rawWeight,
      sw,
      sh,
      Math.max(2, Math.round(Math.max(sw, sh) / 34))
    );
    const acceptance = new Float32Array(count);
    let maxAccept = 0.0001;
    for (let i = 0; i < count; i++) {
      const total = alpha[i] < 0.5 ? 0 : rawWeight[i] + blurred[i] * 0.42;
      acceptance[i] = total;
      if (total > maxAccept) maxAccept = total;
    }
    for (let i = 0; i < count; i++) acceptance[i] = clamp01(acceptance[i] / maxAccept);

    // ----- Low-discrepancy, importance-weighted star sampling -----
    // Candidates are evenly spread over the whole photo, then accepted in proportion
    // to the weight map. A small floor keeps a faint cool-dust halo in pale photos.
    const N = this._particleCount;
    const colors = new Float32Array(N * 3);
    const us = new Float32Array(N);
    const vs = new Float32Array(N);
    const rng = mulberry32((0x2027c0de ^ (slot * 0x9e3779b1)) >>> 0);
    const seqBase = slot * 8191;
    const maxCandidates = N * 30;
    let accepted = 0;
    let candidate = 0;

    while (accepted < N) {
      const seq = candidate + seqBase;
      const force = candidate >= maxCandidates;
      candidate++;
      const u = (0.5 + R2_A1 * seq) % 1;
      const v = (0.5 + R2_A2 * seq) % 1;
      const fx = u * maxX;
      const fy = v * maxY;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(maxX, x0 + 1);
      const y1 = Math.min(maxY, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      const a00 = acceptance[y0 * sw + x0];
      const a10 = acceptance[y0 * sw + x1];
      const a01 = acceptance[y1 * sw + x0];
      const a11 = acceptance[y1 * sw + x1];
      const accept = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      if (!force && rng() >= accept) continue;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const a =
        (data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11) /
        255;
      let r =
        (data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11) / 255;
      let g =
        (data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11) /
        255;
      let b =
        (data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11) /
        255;
      r *= a;
      g *= a;
      b *= a;
      // A little chroma lift keeps small coloured details from washing into the halo.
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const satLift = 1.14;
      r = clamp01(luma + (r - luma) * satLift);
      g = clamp01(luma + (g - luma) * satLift);
      b = clamp01(luma + (b - luma) * satLift);

      const k = accepted++;
      colors[k * 3] = r;
      colors[k * 3 + 1] = g;
      colors[k * 3 + 2] = b;
      us[k] = u;
      vs[k] = v;
    }

    // ----- Cool grade -----
    // Pale, low-chroma pixels fall into cold blue star dust; saturated subject pixels
    // keep most of their hue while a mild white-balance shift cools the whole photo.
    const highlightDim = hasColor ? 0.58 : 0.36;
    const highlightCool = hasColor ? 0.64 : 0.46;
    let dust = 0;
    for (let k = 0; k < N; k++) {
      let r = colors[k * 3];
      let g = colors[k * 3 + 1];
      let b = colors[k * 3 + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const s = mx > 0.001 ? (mx - mn) / mx : 0;
      const whiteMask = smooth01((luma - 0.70) / 0.26) * (1 - smooth01((s - 0.055) / 0.22));
      const dim = 1 - highlightDim * whiteMask;
      const cool = whiteMask * highlightCool;
      r = (r * (1 - cool) + 0.47 * luma * cool) * dim;
      g = (g * (1 - cool) + 0.68 * luma * cool) * dim;
      b = (b * (1 - cool) + 1.0 * luma * cool) * dim;

      const subject = smooth01((s - 0.26) / 0.44);
      const coolAmt = 1 - 0.45 * subject;
      r = clamp01(r * (1 - 0.07 * coolAmt));
      g = clamp01(g * (1 - 0.015 * coolAmt));
      b = clamp01(b * (1 + 0.10 * coolAmt) + 0.012 * coolAmt);

      // Pure black features (pupils, open mouths) would otherwise read as empty holes
      // in a screen-blended night scene. A restrained deep-indigo floor keeps eyes
      // and expressions visible as dark stars rather than deleting them.
      const gradedLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const dark = 1 - smooth01(gradedLuma / 0.24);
      r += dark * 0.10;
      g += dark * 0.16;
      b += dark * 0.30;

      // Feather only the pale backdrop; coloured and dark features stay full strength
      // all the way to the frame edge, so a face touching the border is not erased.
      const edge = this._edgeFade(us[k], vs[k], 1 - whiteMask);
      colors[k * 3] = clamp01(r * edge);
      colors[k * 3 + 1] = clamp01(g * edge);
      colors[k * 3 + 2] = clamp01(b * edge);
      if (whiteMask > 0.5) dust++;
    }

    return { colors, aspect, us, vs, dust };
  }
}
