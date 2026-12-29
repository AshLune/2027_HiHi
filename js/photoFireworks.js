// PHOTO FIREWORKS — five real fireworks that climb out of the bay, bloom into
// sparks and resolve into the supplied photos as thousands of coloured star pixels.
//
// Each rocket is launched by FPVDroneDirector + PhotorealPyroEngine. When it reaches
// its sky target, main.js calls startPhotoFirework(); this module renders the photo
// in a camera-synchronised billboard at that world anchor. The live 3D scene stays
// visible underneath: the canvas draws on black and is screen-blended over the
// stage, so the sea, bridge and flight camera remain in view around the photo.
//
// The burst -> bloom -> hold -> release rhythm follows the 2027 / countdown spark
// numerals: an ice-white core flash and cool radial ray crown, then every star
// leaves the burst core and flies straight to its sampled pixel in one slow,
// eased pass with small per-star timing differences, so the picture develops like
// a real shell instead of snapping into place. There is no overshoot, swirl or
// snap-back; the picture locks once it is formed and holds. Stars are allocated
// by a foreground/backdrop flood fill plus importance sampling, graded cold, and
// backed by a low-resolution haze built from the same foreground stars. At
// release every star is handed over to PhotorealPyroEngine as an ordinary spark
// with a full firework-ember lifetime, so the photo loosens slowly and lingers
// in the sky with the same drag/gravity/ember physics as the rest of the show.
// There is no opaque album layer, caption, frame or separate sky.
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
const GLOW_LONG_SIDE = 224;
const GLOW_OPACITY = 0.82;
const GLOW_GAIN = 3.4;
// Star budget split: most stars are an even low-discrepancy fill of the foreground,
// then an extra edge/detail pass is laid over it, plus a few percent cold dust on the
// pale backdrop. This avoids the random clumps and see-through holes that purely
// importance-weighted rejection sampling produces inside coloured areas.
const DETAIL_SHARE = 0.25;
const DUST_SHARE = 0.035;
const R2_GOLDEN = 1.32471795724474602596;
const R2_A1 = 1 / R2_GOLDEN;
const R2_A2 = 1 / (R2_GOLDEN * R2_GOLDEN);
const TAU = Math.PI * 2;

// Timing is measured from the actual burst at the rocket's sky target. The crown
// flashes first, then the stars fly out in one slow monotonic pass: the core opens
// first, the body fills in, and the outer stars settle last (all formed by ~1.02s,
// slower stars by ~1.26s). Photos 1–4 hold the locked picture until 1.42s, then
// begin a 0.32s release into long-lived drifting embers. The next photo rocket
// lifts off at that release and climbs for 0.36s, bursting 0.04s after the previous
// crisp layer is completely gone, so no rocket trail ever crosses a held picture.
// The last photo starts releasing on the 47.323s strong beat (45.736 + 1.587) and
// its crisp layer is gone 0.32s later at 47.643s, unchanged, 0.14s before the
// fourth crown's nominal launch at 47.78s. Its embers then linger for 2–4s like
// the afterglow of every other shell.
const BURST_SEC = 0.22; // debug phase label; the shader starts flying at age zero
const FORM_SEC = 1.0;
const HOLD_END = 1.42;
const FADE_SEC = 0.32;
const LAST_FADE_START = 1.587;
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

  float photoSmoother(float x) {
    float t = clamp(x, 0.0, 1.0);
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
  }

  vec2 photoSparkLocal(out float gatherOut, out float bloomOut) {
    // ONE-SHOT BLOOM: every star leaves the burst core and travels monotonically to
    // its final pixel. The main body takes ~1s with a soft deceleration; a small
    // per-star spread in delay and duration makes the core open first, the body fill
    // in, and the outer pixels settle last, so the picture develops like a shell
    // instead of snapping into place at 0.25s. The path never passes the target,
    // never rotates and never comes back; once landed it locks.
    float span = max(0.001, uFormSec) * mix(0.84, 1.16, aSeed.y);
    float delay = uFormSec * 0.10 * aSeed.z;
    float flight = clamp((uAge - delay) / span, 0.0, 1.0);
    float ease = 1.0 - pow(1.0 - flight, 2.6);
    bloomOut = 1.0 - ease;
    gatherOut = photoSmoother(clamp(flight / 0.92, 0.0, 1.0));
    // The hold is locked at the final layout. At release the crisp layer fades in place
    // while the pyro engine takes every star over as a real drifting, falling ember, so
    // the photo dissipates with exactly the same spark physics as the other fireworks.
    return mix(aStart, aTarget, ease);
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

// Flood-fill backdrop identification. Pale, low-chroma pixels that are connected to
// the picture's border are the photo's backdrop; pale regions enclosed by the subject
// (cream bellies, light clothes) stay foreground. This keeps a yellow character's
// pale belly as bright warm-white stars instead of dissolving it into the blue dust
// and merging it with the white background.
// A second pass catches large, nearly neutral pale pockets that are enclosed by the
// subject or ground shadow (e.g. the white gap between legs or the studio floor under
// the feet). Small neutral pockets such as teeth or belly glints are left as foreground
// by the size and saturation thresholds.
function buildBackdropMask(lum, sat, w, h) {
  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const consider = (i) => {
    if (!mask[i] && lum[i] > 0.5 && sat[i] < 0.14) {
      mask[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    consider(x);
    consider((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    consider(y * w);
    consider(y * w + w - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) consider(i - 1);
    if (x < w - 1) consider(i + 1);
    if (y > 0) consider(i - w);
    if (y < h - 1) consider(i + w);
  }

  const visited = new Uint8Array(w * h);
  const comp = [];
  const minPocket = Math.max(48, Math.round(w * h * 0.01));
  for (let start = 0; start < w * h; start++) {
    if (mask[start] || visited[start] || lum[start] <= 0.5 || sat[start] >= 0.14) continue;
    let qh = 0;
    let qt = 0;
    queue[qt++] = start;
    visited[start] = 1;
    comp.length = 0;
    let satSum = 0;
    while (qh < qt) {
      const i = queue[qh++];
      comp.push(i);
      satSum += sat[i];
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && !mask[i - 1] && !visited[i - 1] && lum[i - 1] > 0.5 && sat[i - 1] < 0.14) {
        visited[i - 1] = 1;
        queue[qt++] = i - 1;
      }
      if (x < w - 1 && !mask[i + 1] && !visited[i + 1] && lum[i + 1] > 0.5 && sat[i + 1] < 0.14) {
        visited[i + 1] = 1;
        queue[qt++] = i + 1;
      }
      if (y > 0 && !mask[i - w] && !visited[i - w] && lum[i - w] > 0.5 && sat[i - w] < 0.14) {
        visited[i - w] = 1;
        queue[qt++] = i - w;
      }
      if (y < h - 1 && !mask[i + w] && !visited[i + w] && lum[i + w] > 0.5 && sat[i + w] < 0.14) {
        visited[i + w] = 1;
        queue[qt++] = i + w;
      }
    }
    if (comp.length >= minPocket && satSum / comp.length < 0.09) {
      for (let c = 0; c < comp.length; c++) mask[comp[c]] = 1;
    }
  }
  return mask;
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
    this._releaseFired = false;
    this._releasePositions = null;
    this._onRelease = null;
    this._releaseForward = new THREE.Vector3();
    this._releaseCenter = new THREE.Vector3();
    this._startWall = 0;
    this._blockingDeadline = 0;
    this._usingCustom = false;
    this._loadSeq = 0;
    this._resizeTimer = 0;
    this._photos = [];
    this._targets = [];
    this._glowTextures = [];
    this._glowDummy = null;
    this._glowUniforms = null;
    this._glowMesh = null;
    this._layout = null;
    this._viewport = null;

    this._refFov = 78;
    this._refHalfHeight = 1;
    this._refHeight = 1;

    // Sparser than the old album: individual star pixels have room to breathe.
    // Sampling is content-aware (see _samplePhoto), so most particles gather on the
    // coloured subject and detailed edges while the pale backdrop only gets dust.
    this._particleCount = this.isMobile ? 9000 : 16000;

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
      // Last launch: crisp fade-out ends ~2.27s later; keep a generous margin.
      this._blockingDeadline = performance.now() + 3600;
    }
    if (this.activePhoto < 0) this._phase = 'ascent';
  }

  // main.js installs a handler that hands the released stars to the pyro engine as
  // ordinary sparks, so the photo dissolves with the same wind/gravity/ember physics
  // as every other firework in the show.
  setReleaseHandler(fn) {
    this._onRelease = typeof fn === 'function' ? fn : null;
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
    const glow = this._glowUniforms;
    if (glow) {
      glow.uGlowMap.value = targetDef.glowMap || this._glowDummy;
      glow.uRectW.value = targetDef.rect.widthUnits;
      glow.uRectH.value = targetDef.rect.heightUnits;
    }

    this._prepareBurst(slot);

    const timing = this._timingFor(slot);
    this._activeFadeStart = timing.fadeStart;
    this._activeFadeSec = timing.fadeSec;
    this.activePhoto = slot;
    this._lastShownPhoto = slot;
    this._startWall = performance.now() * 0.001;
    this._activeAge = 0;
    this._releaseFired = false;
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
    // Release once, on the first frame at/after hold end. Fire before the
    // "already finished" early-out so a dropped frame can never skip the embers.
    if (age >= fadeStart && !this._releaseFired) {
      this._releaseFired = true;
      this._computeFraming(camera);
      this._emitRelease(camera);
    }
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
    this._releaseFired = false;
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
      sampling: active
        ? {
            detail: this._photos[this.activePhoto]?.detailCount ?? 0,
            fill: this._photos[this.activePhoto]?.fillCount ?? 0,
            dust: this._photos[this.activePhoto]?.dust ?? 0,
            candidates: this._photos[this.activePhoto]?.candidates ?? 0,
          }
        : null,
      released: this._releaseFired,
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
          float bloom;
          vec2 localPos = photoSparkLocal(gather, bloom);
          gl_Position = photoSparkClip(localPos);

          float calmTwinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          float flareTwinkle = 0.72 + 0.28 * sin(uAge * 25.0 + aSeed.y * 42.0);
          vTwinkle = mix(flareTwinkle, calmTwinkle, smoothstep(0.35, 0.95, gather));
          vColor = mix(aBurstColor, aPhotoColor, gather) * (1.0 + 0.10 * bloom) * uGain;
          vSparkFade = 1.0 - smoothstep(0.0, 0.92, uFade);

          float hero = step(0.990, aSeed.x);
          vHero = hero;
          float size = uPointSize * mix(0.86, 1.14, aSeed.x)
            * (1.0 + 0.22 * bloom) * (1.0 + 0.45 * hero);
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
          float core = 1.0 - smoothstep(0.10, 0.44, d);
          float halo = exp(-d * d * 18.0) * 0.22;
          float alpha = clamp(core + halo, 0.0, 1.0);
          alpha *= 1.0 - smoothstep(0.46, 0.50, d);
          alpha *= vSparkFade;

          vec3 color = mix(vColor, vec3(0.94, 0.975, 1.0), core * 0.10);
          color = clamp(color * (0.94 + 0.16 * core) * vTwinkle, 0.0, 1.0);
          if (vHero > 0.5) {
            vec2 qa = abs(q);
            float h1 = (1.0 - smoothstep(0.0, 0.40, qa.y)) * (1.0 - smoothstep(0.0, 0.038, qa.x));
            float h2 = (1.0 - smoothstep(0.0, 0.40, qa.x)) * (1.0 - smoothstep(0.0, 0.038, qa.y));
            float spike = (h1 + h2) * (0.55 + 0.45 * vTwinkle) * vSparkFade;
            color = mix(color, vec3(0.94, 0.975, 1.0), min(1.0, spike * 0.78));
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
        uAuraScale: { value: 1.8 },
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
          float bloom;
          vec2 localPos = photoSparkLocal(gather, bloom);
          gl_Position = photoSparkClip(localPos);

          float calmTwinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          float flareTwinkle = 0.72 + 0.28 * sin(uAge * 25.0 + aSeed.y * 42.0);
          vTwinkle = mix(flareTwinkle, calmTwinkle, smoothstep(0.35, 0.95, gather));
          vColor = mix(aBurstColor, aPhotoColor, gather)
            * (1.0 + 0.08 * bloom) * mix(0.55, 1.0, gather) * uGain;
          vSparkFade = 1.0 - smoothstep(0.0, 0.92, uFade);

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
          gl_FragColor = vec4(color, glow * 0.34 * vSparkFade);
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

    // Soft coherent haze built from the same foreground star colours. It sits behind
    // the crisp points and additive-blends a low, smooth glow so faces and bodies hold
    // together while every bright detail is still carried by individual stars.
    this._glowDummy = new THREE.DataTexture(
      new Uint8Array([0, 0, 0, 255]),
      1,
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this._glowDummy.needsUpdate = true;
    const glowUniforms = {
      ...uniformBase,
      uGlowMap: { value: this._glowDummy },
      uRectW: { value: 1 },
      uRectH: { value: 1 },
      uGlowOpacity: { value: GLOW_OPACITY },
    };
    this._glowUniforms = glowUniforms;
    this._glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: glowUniforms,
      vertexShader: /* glsl */ `
        uniform vec3 uCenter;
        uniform vec3 uRight;
        uniform vec3 uUp;
        uniform float uHalfHeight;
        uniform vec2 uNdcAnchor;
        uniform vec2 uNdcTarget;
        uniform float uNdcFit;
        uniform float uRectW;
        uniform float uRectH;
        varying vec2 vUv;

        void main() {
          vec2 local = vec2((uv.x - 0.5) * uRectW, (uv.y - 0.5) * uRectH);
          vec3 world = uCenter
            + uRight * (local.x * uHalfHeight)
            + uUp * (local.y * uHalfHeight);
          vec4 clip = projectionMatrix * viewMatrix * vec4(world, 1.0);
          float w = max(clip.w, 0.0001);
          vec2 ndc = clip.xy / w;
          ndc = uNdcTarget + (ndc - uNdcAnchor) * uNdcFit;
          gl_Position = vec4(ndc * w, clip.z, clip.w);
          vUv = vec2(uv.x, 1.0 - uv.y);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uGlowMap;
        uniform float uGlowOpacity;
        uniform float uGain;
        uniform float uAge;
        uniform float uFade;
        uniform float uFormSec;
        varying vec2 vUv;

        void main() {
          vec4 g = texture2D(uGlowMap, vUv);
          float form = clamp(uAge / max(0.001, uFormSec), 0.0, 1.0);
          // Delay the stationary haze until the stars have almost reached their pixels.
          // Revealing it early reads as a ghost silhouette/outline behind the incoming
          // star field; now the crisp image appears first and its glow blooms in after.
          float reveal = smoothstep(0.80, 1.12, form);
          float releaseFade = 1.0 - smoothstep(0.0, 0.72, uFade);
          vec3 c = g.rgb * (uGlowOpacity * reveal * releaseFade * uGain);
          float alpha = max(c.r, max(c.g, c.b));
          gl_FragColor = vec4(c, alpha);
        }
      `,
    });
    const glowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this._glowMat);
    glowMesh.frustumCulled = false;
    glowMesh.renderOrder = 0;
    this._glowMesh = glowMesh;
    this.scene.add(glowMesh);
  }

  _render(camera) {
    if (!this.renderer) return;
    camera.updateMatrixWorld(true);
    this.renderer.render(this.scene, camera);
  }

  // Hand the locked photo's stars over to the pyro engine at the release instant.
  // Positions are mapped through the same screen-space framing guard as the rendered
  // layer, so the embers start exactly where each visible star is, then take over with
  // ordinary firework spark physics (drag, gravity, flicker, ember colour decay).
  _emitRelease(camera) {
    if (!this._onRelease) return;
    const target = this._targets[this.activePhoto];
    if (!target) return;
    camera.updateMatrixWorld(true);
    const u = this._photoUniforms;
    const N = this._particleCount;
    const center = u.uCenter.value;
    const right = u.uRight.value;
    const up = u.uUp.value;
    const halfHeight = u.uHalfHeight.value;
    const anchor = u.uNdcAnchor.value;
    const ndcTarget = u.uNdcTarget.value;
    const fit = u.uNdcFit.value;
    if (!this._releasePositions || this._releasePositions.length !== N * 3) {
      this._releasePositions = new Float32Array(N * 3);
    }
    const positions = this._releasePositions;
    const v = this._frameVec;
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    for (let k = 0; k < N; k++) {
      const lx = target.positions[k * 2];
      const ly = target.positions[k * 2 + 1];
      const ox = (right.x * lx + up.x * ly) * halfHeight;
      const oy = (right.y * lx + up.y * ly) * halfHeight;
      const oz = (right.z * lx + up.z * ly) * halfHeight;
      v.set(center.x + ox, center.y + oy, center.z + oz).project(camera);
      const nx = ndcTarget.x + (v.x - anchor.x) * fit;
      const ny = ndcTarget.y + (v.y - anchor.y) * fit;
      const nz = v.z;
      v.set(nx, ny, nz).unproject(camera);
      positions[k * 3] = v.x;
      positions[k * 3 + 1] = v.y;
      positions[k * 3 + 2] = v.z;
      sumX += v.x;
      sumY += v.y;
      sumZ += v.z;
    }
    this._releaseCenter.set(sumX / N, sumY / N, sumZ / N);
    this._releaseForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    try {
      this._onRelease({
        count: N,
        positions,
        colors: target.colors,
        center: this._releaseCenter,
        right,
        up,
        forward: this._releaseForward,
        camera,
      });
    } catch (err) {
      console.warn('[photo-fireworks] ember hand-off failed', err);
    }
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
        pointSize: Math.min(4.8, Math.max(2.6, spacing * 1.28)),
        rect,
        glowMap: this._glowTextures[i] || this._glowDummy,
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
    if (this._glowUniforms) {
      this._glowUniforms.uGlowMap.value = target.glowMap || this._glowDummy;
      this._glowUniforms.uRectW.value = target.rect.widthUnits;
      this._glowUniforms.uRectH.value = target.rect.heightUnits;
    }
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
    for (const tex of this._glowTextures) tex.dispose?.();
    this._glowTextures = photos.map((photo) => {
      const tex = new THREE.DataTexture(
        photo.glowData,
        photo.glowW,
        photo.glowH,
        THREE.RGBAFormat,
        THREE.UnsignedByteType
      );
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      return tex;
    });
    this._photos = photos;
    this.ready = true;
    if (this._viewport) this._rebuildLayout();
    if (this.isActive) this._refreshActiveTargets();
  }

  _edgeFade(u, v, keep = 0) {
    const d = Math.min(u, 1 - u, v, 1 - v);
    const subjectFade = 0.50 + 0.50 * smooth01(d / 0.04);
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

    // ----- Foreground / backdrop + importance map -----
    // The backdrop is found by a flood fill from the border, so the subject's own pale
    // areas are not mistaken for white background. Stars are then allocated by content
    // importance: edges, faces and dark details get the highest weight, broad coloured
    // fills keep a solid base, and the backdrop gets only a tiny cool-dust floor.
    const count = sw * sh;
    const lum = new Float32Array(count);
    const sat = new Float32Array(count);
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

    const backdrop = buildBackdropMask(lum, sat, sw, sh);
    // Transparent pixels and trimmed strips are never sampled; keep them out of the
    // foreground so the fill / detail passes only land on real image content.
    for (let i = 0; i < count; i++) {
      if (alpha[i] < 0.5) backdrop[i] = 1;
    }
    let fgPixels = 0;
    let bgPixels = 0;
    for (let i = 0; i < count; i++) {
      if (alpha[i] < 0.5) continue;
      if (backdrop[i]) bgPixels++;
      else fgPixels++;
    }
    // A nearly all-white picture has no meaningful foreground to segment; fall back to
    // treating the whole (valid) image as foreground rather than producing no stars.
    if (fgPixels < Math.max(1, Math.round(count * 0.0005))) {
      for (let i = 0; i < count; i++) {
        if (alpha[i] >= 0.5) backdrop[i] = 0;
      }
      fgPixels += bgPixels;
      bgPixels = 0;
    }
    // A small-radius luminance average for local-contrast (unsharp) enhancement.
    // The cartoon photos are smooth yellow-on-yellow; boosting local folds and
    // creases makes hands, brows and mouths readable once they become star points.
    const localLuma = boxBlur(
      lum,
      sw,
      sh,
      Math.max(2, Math.round(Math.max(sw, sh) / 140))
    );
    // Adaptive unsharp strength: smooth, low-contrast close-ups (where hands and
    // expressions are defined only by soft shading) get a stronger contrast lift than
    // already high-contrast photos, so every source keeps readable modelling.
    let detailSum = 0;
    let fgDetailCount = 0;
    for (let i = 0; i < count; i++) {
      if (backdrop[i] || alpha[i] < 0.5) continue;
      detailSum += Math.abs(lum[i] - localLuma[i]);
      fgDetailCount++;
    }
    const meanDetail = fgDetailCount > 0 ? detailSum / fgDetailCount : 0.012;
    const detailGain = THREE.MathUtils.clamp(
      1.15 * (0.02 / Math.max(0.006, meanDetail)),
      1.15,
      1.9
    );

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
        // Backdrop: only a faint dust floor; the blur below lets a soft halo hug the
        // silhouette. Foreground: solid base + edge/shadow emphasis.
        rawWeight[i] = backdrop[i]
          ? 0.015
          : 0.14 + sat[i] * 0.30 + lum[i] * 0.20 + edge * 3.1 + shadow * 0.85;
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
    const detailAccept = new Float32Array(count);
    const dustAccept = new Float32Array(count);
    let maxDetail = 0.0001;
    let maxDust = 0.0001;
    for (let i = 0; i < count; i++) {
      if (alpha[i] < 0.5) continue;
      if (backdrop[i]) {
        // Backdrop dust: a faint floor plus a narrow halo lifted by the blurred
        // foreground, so far corners stay dark while the silhouette gets soft dust.
        const w = rawWeight[i] + blurred[i] * 0.11;
        dustAccept[i] = w;
        if (w > maxDust) maxDust = w;
      } else {
        detailAccept[i] = rawWeight[i];
        if (rawWeight[i] > maxDetail) maxDetail = rawWeight[i];
      }
    }
    for (let i = 0; i < count; i++) {
      detailAccept[i] = clamp01(detailAccept[i] / maxDetail);
      dustAccept[i] = clamp01(dustAccept[i] / maxDust);
    }

    // ----- Layered low-discrepancy star sampling -----
    // One R2 candidate stream is consumed across three budgets:
    //   1) detail: foreground candidates accepted by edge/shadow importance, tracing
    //      eyes, mouths, hands and the silhouette;
    //   2) fill: every foreground candidate is accepted, giving an even, blue-noise-like
    //      carpet across the subject so coloured areas no longer show through as holes;
    //   3) dust: backdrop candidates biased toward the halo hugging the subject.
    const N = this._particleCount;
    const detailCount = Math.round(N * DETAIL_SHARE);
    const dustCount = bgPixels >= count * 0.02 ? Math.round(N * DUST_SHARE) : 0;
    const fillCount = N - detailCount - dustCount;
    const colors = new Float32Array(N * 3);
    const us = new Float32Array(N);
    const vs = new Float32Array(N);
    const bgness = new Float32Array(N);
    const rng = mulberry32((0x2027c0de ^ (slot * 0x9e3779b1)) >>> 0);
    const seqBase = slot * 8191;
    const maxCandidates = N * 14;
    let accepted = 0;
    let candidate = 0;
    let detailLeft = detailCount;
    let fillLeft = fillCount;
    let dustLeft = dustCount;
    let phase = detailLeft > 0 ? 'detail' : fillLeft > 0 ? 'fill' : 'dust';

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

      const b00 = backdrop[y0 * sw + x0];
      const b10 = backdrop[y0 * sw + x1];
      const b01 = backdrop[y1 * sw + x0];
      const b11 = backdrop[y1 * sw + x1];
      const bgF = b00 * w00 + b10 * w10 + b01 * w01 + b11 * w11;

      if (!force) {
        if (phase === 'detail') {
          if (bgF >= 0.5) continue;
          const p =
            detailAccept[y0 * sw + x0] * w00 +
            detailAccept[y0 * sw + x1] * w10 +
            detailAccept[y1 * sw + x0] * w01 +
            detailAccept[y1 * sw + x1] * w11;
          if (rng() >= p) continue;
        } else if (phase === 'fill') {
          // Deterministic acceptance: the R2 stream is already evenly spread, so taking
          // every foreground candidate gives even coverage with no random clumping.
          if (bgF >= 0.5) continue;
        } else {
          if (bgF < 0.5) continue;
          const p =
            dustAccept[y0 * sw + x0] * w00 +
            dustAccept[y0 * sw + x1] * w10 +
            dustAccept[y1 * sw + x0] * w01 +
            dustAccept[y1 * sw + x1] * w11;
          if (rng() >= p) continue;
        }
      }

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
      // Local-contrast boost (multiplicative, hue-preserving).
      const local = localLuma[y0 * sw + x0] * w00 + localLuma[y0 * sw + x1] * w10
        + localLuma[y1 * sw + x0] * w01 + localLuma[y1 * sw + x1] * w11;
      const detail = THREE.MathUtils.clamp(
        1 + detailGain * (luma - local) / Math.max(0.22, luma),
        0.68,
        1.75
      );
      r = clamp01(r * detail);
      g = clamp01(g * detail);
      b = clamp01(b * detail);

      const k = accepted++;
      colors[k * 3] = r;
      colors[k * 3 + 1] = g;
      colors[k * 3 + 2] = b;
      us[k] = u;
      vs[k] = v;
      bgness[k] = bgF;

      if (phase === 'detail') {
        detailLeft--;
        if (detailLeft <= 0) phase = fillLeft > 0 ? 'fill' : dustLeft > 0 ? 'dust' : 'done';
      } else if (phase === 'fill') {
        fillLeft--;
        if (fillLeft <= 0) phase = dustLeft > 0 ? 'dust' : 'done';
      } else if (phase === 'dust') {
        dustLeft--;
        if (dustLeft <= 0) phase = 'done';
      }
    }

    // ----- Cool grade -----
    // Backdrop pixels fall into cold blue star dust; foreground pixels keep most of
    // their own colour, including pale cream bellies, while a cool white balance
    // gently chills the whole picture.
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
      const bg = bgness[k];
      // Only the pale backdrop becomes cold dust. A bright belly inside the silhouette
      // keeps ~78% of its light so it reads as part of the subject.
      const dustMask = whiteMask * (0.22 + 0.78 * bg);
      const dim = 1 - highlightDim * dustMask;
      const cool = dustMask * highlightCool;
      r = (r * (1 - cool) + 0.47 * luma * cool) * dim;
      g = (g * (1 - cool) + 0.68 * luma * cool) * dim;
      b = (b * (1 - cool) + 1.0 * luma * cool) * dim;

      const subject = smooth01((s - 0.26) / 0.44);
      const coolAmt = bg + (1 - bg) * (0.30 + 0.50 * (1 - subject));
      r = clamp01(r * (1 - 0.07 * coolAmt));
      g = clamp01(g * (1 - 0.015 * coolAmt));
      b = clamp01(b * (1 + 0.10 * coolAmt) + 0.012 * coolAmt);

      // Moonlit wash: keep the photo's identity but pull warm colours toward icy
      // champagne, so the subject sits in the same cold light as the night scene.
      const wash = (1 - bg) * (0.28 + 0.18 * (1 - subject));
      if (wash > 0.001) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = r * (1 - wash) + 0.80 * l * wash;
        g = g * (1 - wash) + 0.91 * l * wash;
        b = b * (1 - wash) + 1.02 * l * wash;
      }

      // Pure black features (pupils, open mouths) would otherwise read as empty holes
      // in a screen-blended night scene. A restrained deep-indigo floor keeps eyes
      // and expressions visible as dark stars rather than deleting them.
      const gradedLuma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const dark = 1 - smooth01(gradedLuma / 0.22);
      // Icy starlight for dark facial features: pupils, mouths and creases become cool
      // blue-white constellations instead of black holes against the night sky.
      r += dark * 0.22;
      g += dark * 0.33;
      b += dark * 0.56;

      // Feather only the pale backdrop; foreground features stay strong all the way to
      // the frame edge, so a face touching the border is not erased.
      const edge = this._edgeFade(us[k], vs[k], 1 - bg);
      colors[k * 3] = clamp01(r * edge);
      colors[k * 3 + 1] = clamp01(g * edge);
      colors[k * 3 + 2] = clamp01(b * edge);
      if (bg > 0.5) dust++;
    }

    // ----- Coherent starlight haze -----
    // The crisp points give the photo its star-pixel texture, but a sparse field of
    // points alone is hard to read. The same foreground stars are accumulated into a
    // small, soft light map (a "nebula" made only from the star colours, not the
    // original image) so the figure has a continuous luminous body underneath while
    // the backdrop stays dark and dusty.
    let gw;
    let gh;
    if (aspect >= 1) {
      gw = GLOW_LONG_SIDE;
      gh = Math.max(16, Math.round(GLOW_LONG_SIDE / aspect));
    } else {
      gh = GLOW_LONG_SIDE;
      gw = Math.max(16, Math.round(GLOW_LONG_SIDE * aspect));
    }
    const glow = new Float32Array(gw * gh * 3);
    const sigma = 1.25;
    const kr = 2;
    const kernel = new Float32Array((kr * 2 + 1) * (kr * 2 + 1));
    for (let ky = -kr; ky <= kr; ky++) {
      for (let kx = -kr; kx <= kr; kx++) {
        const w = Math.exp(-(kx * kx + ky * ky) / (2 * sigma * sigma));
        kernel[(ky + kr) * (kr * 2 + 1) + (kx + kr)] = w;
      }
    }
    const kernelNorm = 1 / ((kr * 2 + 1) * (kr * 2 + 1));
    for (let k = 0; k < N; k++) {
      const fg = 1 - bgness[k];
      if (fg <= 0.02) continue;
      const c0 = colors[k * 3];
      const c1 = colors[k * 3 + 1];
      const c2 = colors[k * 3 + 2];
      const gx = us[k] * (gw - 1);
      const gy = vs[k] * (gh - 1);
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      for (let ky = -kr; ky <= kr; ky++) {
        const yy = y0 + ky;
        if (yy < 0 || yy >= gh) continue;
        const kw = (ky + kr) * (kr * 2 + 1);
        for (let kx = -kr; kx <= kr; kx++) {
          const xx = x0 + kx;
          if (xx < 0 || xx >= gw) continue;
          const w = kernel[kw + kx + kr] * fg * kernelNorm;
          const o = (yy * gw + xx) * 3;
          glow[o] += c0 * w;
          glow[o + 1] += c1 * w;
          glow[o + 2] += c2 * w;
        }
      }
    }
    const glowData = new Uint8Array(gw * gh * 4);
    for (let i = 0; i < gw * gh; i++) {
      const r = glow[i * 3];
      const g = glow[i * 3 + 1];
      const b = glow[i * 3 + 2];
      const mx = Math.max(r, g, b);
      // Preserve hue: map the cell's peak channel through a soft shoulder.
      const scaled = mx > 0.0001 ? (1 - Math.exp(-GLOW_GAIN * mx)) / mx : 0;
      glowData[i * 4] = Math.round(clamp01(r * scaled) * 255);
      glowData[i * 4 + 1] = Math.round(clamp01(g * scaled) * 255);
      glowData[i * 4 + 2] = Math.round(clamp01(b * scaled) * 255);
      glowData[i * 4 + 3] = 255;
    }

    return {
      colors,
      aspect,
      us,
      vs,
      dust,
      detailCount,
      fillCount,
      candidates: candidate,
      glowData,
      glowW: gw,
      glowH: gh,
    };
  }
}
