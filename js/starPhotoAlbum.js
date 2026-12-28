// STARLIGHT ALBUM — a rebuilt photo feature that rebuilds each photo out of thousands
// of differently-coloured star particles instead of showing a framed image.
//
// The chapter is deliberately firework-free: it owns a short window in the 5th act
// (around 38.06–47.72s), the show's ambient cues in that window are skipped, and the
// opaque album canvas hides the live stage until the fourth fly-through crown takes
// over. Photos crystallise on nearby BGM beats and dissolve together on a strong hit.
//
// Photos are read entirely in the browser: defaults come from ./assets/photos/test1..5,
// uploads become local ImageBitmaps and only their sampled colours are retained.

import * as THREE from 'three';
import { BGM_BEAT_TIMES, BGM_BEAT_ACCENTS } from './bgmBeats.js';

const DEFAULT_PHOTO_URLS = [
  './assets/photos/test1.png',
  './assets/photos/test2.png',
  './assets/photos/test3.png',
  './assets/photos/test4.png',
  './assets/photos/test5.png',
];

const SLOT_COUNT = 5;
const MORPH_SEC = 0.62;
const EXIT_MORPH_SEC = 0.4;
const FADE_IN_SEC = 0.36;
const FADE_OUT_SEC = 0.4;
const CHAPTER_START = 38.06;

// Five evenly spaced visual anchors. The actual reveal times are snapped onto the
// nearest entries of the pre-analysed BGM beat grid so they remain musically placed.
const REVEAL_TARGETS = [38.6, 40.4, 42.25, 44.07, 45.83];
const EXIT_TARGET = 47.32;
const QUIET_START = 38.2;

const MAX_UPLOAD_SIDE = 1600;
const SAMPLE_SIDE = 640;
const R2_GOLDEN = 1.32471795724474602596;
const R2_A1 = 1 / R2_GOLDEN;
const R2_A2 = 1 / (R2_GOLDEN * R2_GOLDEN);

function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

function smooth01(v) {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
}

function smoother01(v) {
  const x = clamp01(v);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function nearestBeat(target) {
  let best = BGM_BEAT_TIMES[0] ?? target;
  let bestDist = Infinity;
  for (const b of BGM_BEAT_TIMES) {
    const d = Math.abs(b - target);
    if (d < bestDist) {
      best = b;
      bestDist = d;
    }
  }
  return best;
}

function pickExitBeat(minTime, maxTime) {
  let best = null;
  let bestAccent = -Infinity;
  for (let i = 0; i < BGM_BEAT_TIMES.length; i++) {
    const b = BGM_BEAT_TIMES[i];
    if (b < minTime || b > maxTime) continue;
    const accent = BGM_BEAT_ACCENTS[i] ?? 0;
    if (accent > bestAccent) {
      best = b;
      bestAccent = accent;
    }
  }
  return best ?? nearestBeat(EXIT_TARGET);
}

const REVEAL_BEATS = REVEAL_TARGETS.map(nearestBeat);
const EXIT_BEAT = pickExitBeat((REVEAL_BEATS[REVEAL_BEATS.length - 1] ?? 45.83) + 1.25, 47.7);
const ALBUM_END = EXIT_BEAT + FADE_OUT_SEC;
const QUIET_END = EXIT_BEAT + 0.5;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

export class StarPhotoAlbum {
  constructor({ isMobile = false } = {}) {
    this.isMobile = isMobile;
    this.container = document.getElementById('star-album');
    this.canvas = document.getElementById('star-album-canvas');
    this.currentEl = document.getElementById('star-album-current');
    this.totalEl = document.getElementById('star-album-total');

    this.enabled = false;
    this.ready = false;
    this.isActive = false;
    this.coversStage = false;
    this._opacity = 0;
    this._lastIndex = -1;
    this._stateKey = '';
    this._layoutRev = 0;
    this._photoRev = 0;
    this._usingCustom = false;
    this._suppressedAt = new Set();
    this._loadSeq = 0;
    this._resizeTimer = 0;
    this._targets = [];
    this._photos = [];
    this._layout = null;

    this._particleCount = this.isMobile ? 13000 : 24000;
    this._bgStarCount = this.isMobile ? 150 : 240;
    this._slotOffsets = [0, 0.27, 0.53, 0.74, 0.91].map((f) =>
      Math.round(this._particleCount * f) % this._particleCount
    );

    this._r2u = new Float32Array(this._particleCount);
    this._r2v = new Float32Array(this._particleCount);
    for (let i = 0; i < this._particleCount; i++) {
      this._r2u[i] = (0.5 + R2_A1 * i) % 1;
      this._r2v[i] = (0.5 + R2_A2 * i) % 1;
    }

    this._seeds = new Float32Array(this._particleCount * 3);
    const seedRng = mulberry32(0x2027a1b2);
    for (let i = 0; i < this._seeds.length; i++) this._seeds[i] = seedRng();

    this._initRenderer();
    if (this.enabled) {
      this._initScene();
      this._applyRendererSize();
      this._bindResize();
      this._loadDefaults();
    }
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  // Cues whose detonation falls within the album window are skipped by the director.
  suppressesCue(cue) {
    const blocked = (
      this.ready &&
      !!cue &&
      Number.isFinite(cue.at) &&
      cue.at >= QUIET_START &&
      cue.at < QUIET_END
    );
    if (blocked) this._suppressedAt.add(round3(cue.at));
    return blocked;
  }

  reset() {
    this._hide();
    this._stateKey = '';
    this._lastIndex = -1;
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

  update(loopTime, elapsed, isXiaoyao = false) {
    if (!this.enabled || !this.ready || this._photos.length === 0) {
      this._hide();
      return;
    }
    if (isXiaoyao) {
      this._hide();
      return;
    }

    const state = this._timeState(loopTime);
    if (!state || state.opacity <= 0.0004) {
      this._hide();
      return;
    }

    if (!this._layout) this._rebuildLayout();

    const wasVisible = this.container.classList.contains('is-visible');
    if (!wasVisible) this.container.classList.add('is-visible');
    document.body.classList.add('star-album-mode');
    this.container.style.opacity = state.opacity.toFixed(4);

    this.isActive = true;
    this.coversStage = state.opacity >= 0.995;
    this._opacity = state.opacity;
    this._lastIndex = state.index;

    this._applyState(state);
    this._photoMat.uniforms.uMorph.value = state.morph;
    this._auraMat.uniforms.uMorph.value = state.morph;
    this._photoMat.uniforms.uTime.value = elapsed;
    this._auraMat.uniforms.uTime.value = elapsed;
    this._bgStarMat.uniforms.uTime.value = elapsed;
    this._bgQuadMat.uniforms.uTime.value = elapsed;
    this._photoMat.uniforms.uGain.value = state.gain;
    this._auraMat.uniforms.uGain.value = state.gain;
    this._render();
  }

  debugState() {
    return {
      enabled: this.enabled,
      ready: this.ready,
      active: this.isActive,
      coversStage: this.coversStage,
      opacity: round3(this._opacity),
      photo: this._lastIndex >= 0 ? this._lastIndex + 1 : 0,
      total: this._photos.length,
      revealBeats: REVEAL_BEATS.map(round3),
      exitBeat: round3(EXIT_BEAT),
      chapterStart: round3(CHAPTER_START),
      chapterEnd: round3(ALBUM_END),
      quietEnd: round3(QUIET_END),
      particles: this._particleCount,
      custom: this._usingCustom,
      suppressedCues: [...this._suppressedAt].sort((a, b) => a - b),
      layout: this._layout
        ? {
            width: this._layout.width,
            height: this._layout.height,
            centerY: this._layout.centerY,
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
        alpha: false,
        antialias: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setClearColor(0x02030a, 1);
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.enabled = true;
    } catch (err) {
      this.renderer = null;
      this.enabled = false;
      console.warn('[star-album] WebGL chapter unavailable:', err);
    }
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // Deep-space backdrop, drawn as an opaque full-screen quad.
    this._bgQuadMat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uAspect: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uAspect;
        uniform float uTime;
        varying vec2 vUv;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          p.x *= uAspect;
          float r = length(p * vec2(0.82, 0.92));

          vec3 col = vec3(0.0035, 0.0055, 0.0150);
          col += vec3(0.020, 0.034, 0.080) * exp(-r * r * 2.6);

          // Faint slow nebula ribbons, kept very dark so the star pixels stay legible.
          float band = exp(-pow((p.y - 0.20 * p.x + 0.10) / 0.48, 2.0));
          col += vec3(0.018, 0.030, 0.070) * band
            * (0.55 + 0.45 * sin(p.x * 2.3 + sin(p.y * 1.8) * 1.2 + uTime * 0.025));
          col += vec3(0.045, 0.022, 0.058)
            * exp(-pow((p.x + 0.62) / 0.62, 2.0) - pow((p.y + 0.30) / 0.58, 2.0));
          col += vec3(0.024, 0.020, 0.052)
            * exp(-pow((p.x - 0.72) / 0.55, 2.0) - pow((p.y - 0.42) / 0.50, 2.0));

          col *= smoothstep(1.75, 0.30, r);
          // Static dither keeps the very dark gradients from banding.
          col += (hash21(gl_FragCoord.xy) - 0.5) * 0.0026;
          gl_FragColor = vec4(max(col, 0.0), 1.0);
        }
      `,
    });
    const bgQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._bgQuadMat);
    bgQuad.frustumCulled = false;
    bgQuad.renderOrder = -10;
    this.scene.add(bgQuad);

    // Ambient starfield (not fireworks; no bursts, no moving trails).
    this._buildAmbientStars();

    // Shared uniforms: the crisp star pixels and their additive glow layer animate
    // from the exact same particle buffers.
    const photoUniforms = {
      uMorph: { value: 1 },
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uPointSize: { value: 4 },
      uPixelRatio: { value: 1 },
      uGain: { value: 1 },
    };
    this._photoUniforms = photoUniforms;

    // Photo mosaic material: one particle per star pixel.
    this._photoMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      // Normal blending preserves the sampled colours instead of stacking every
      // white halo into a grey block; the additive ambient stars keep the glow alive.
      blending: THREE.NormalBlending,
      uniforms: photoUniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aFrom;
        attribute vec2 aTo;
        attribute vec3 aFromColor;
        attribute vec3 aToColor;
        attribute vec3 aSeed;
        uniform float uMorph;
        uniform float uTime;
        uniform float uAspect;
        uniform float uPointSize;
        uniform float uPixelRatio;
        uniform float uGain;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vHero;

        void main() {
          float m = clamp(uMorph, 0.0, 1.0);
          vec2 pos = mix(aFrom, aTo, m);
          float arc = sin(m * 3.141592653589793);

          // Whirling stardust: the further into the transition, the stronger the orbit.
          float angle = arc * mix(-0.36, 0.36, aSeed.x);
          float ca = cos(angle);
          float sa = sin(angle);
          pos = mat2(ca, -sa, sa, ca) * pos;
          float len = length(pos) + 0.0001;
          pos += (pos / len) * arc * (0.012 + aSeed.y * 0.085);

          // During a held image, let each star breathe by a fraction of a pixel.
          float settle = 1.0 - arc;
          pos += vec2(sin(uTime * 0.53 + aSeed.y * 6.28318), cos(uTime * 0.47 + aSeed.z * 6.28318))
            * (0.0008 + 0.0012 * aSeed.x) * settle;

          gl_Position = vec4(pos.x / uAspect, pos.y, 0.0, 1.0);

          vColor = mix(aFromColor, aToColor, m);
          float twinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          vTwinkle = mix(1.0, twinkle, settle);
          vColor *= (1.0 + 0.22 * arc) * uGain;

          float hero = step(0.965, aSeed.x);
          vHero = hero;
          float size = uPointSize * mix(0.70, 1.30, aSeed.x)
            * (1.0 + 0.42 * arc) * (1.0 + 0.75 * hero);
          gl_PointSize = size * uPixelRatio;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vHero;

        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float core = 1.0 - smoothstep(0.08, 0.34, d);
          float halo = exp(-d * d * 18.0) * 0.42;
          float alpha = clamp(core + halo, 0.0, 1.0);
          alpha *= smoothstep(0.5, 0.4, d);
          vec3 color = mix(vColor, vec3(1.0, 0.985, 0.955), core * 0.18);
          color = clamp(color * (0.92 + 0.2 * core) * vTwinkle, 0.0, 1.0);
          if (vHero > 0.5) {
            vec2 qa = abs(q);
            float h1 = smoothstep(0.44, 0.0, qa.y) * smoothstep(0.045, 0.0, qa.x);
            float h2 = smoothstep(0.44, 0.0, qa.x) * smoothstep(0.045, 0.0, qa.y);
            float spike = (h1 + h2) * (0.55 + 0.45 * vTwinkle);
            color = mix(color, vec3(1.0, 0.975, 0.925), min(1.0, spike * 0.85));
            alpha = max(alpha, spike * 0.95);
          }
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });

    // A subset of the same stars also acts as a soft luminous aura, so the photo
    // reads instantly while the crisp points above keep the pixel-level starlight.
    this._auraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        ...photoUniforms,
        uAuraScale: { value: 2.2 },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aFrom;
        attribute vec2 aTo;
        attribute vec3 aFromColor;
        attribute vec3 aToColor;
        attribute vec3 aSeed;
        uniform float uMorph;
        uniform float uTime;
        uniform float uAspect;
        uniform float uPointSize;
        uniform float uPixelRatio;
        uniform float uGain;
        uniform float uAuraScale;
        varying vec3 vColor;
        varying float vTwinkle;

        void main() {
          float m = clamp(uMorph, 0.0, 1.0);
          vec2 pos = mix(aFrom, aTo, m);
          float arc = sin(m * 3.141592653589793);
          float angle = arc * mix(-0.36, 0.36, aSeed.x);
          float ca = cos(angle);
          float sa = sin(angle);
          pos = mat2(ca, -sa, sa, ca) * pos;
          float len = length(pos) + 0.0001;
          pos += (pos / len) * arc * (0.012 + aSeed.y * 0.085);
          float settle = 1.0 - arc;
          pos += vec2(sin(uTime * 0.53 + aSeed.y * 6.28318), cos(uTime * 0.47 + aSeed.z * 6.28318))
            * (0.0008 + 0.0012 * aSeed.x) * settle;

          float twinkle = 0.85 + 0.15 * sin(uTime * (0.65 + 1.4 * aSeed.z) + aSeed.y * 19.0);
          vTwinkle = mix(1.0, twinkle, settle);
          vColor = mix(aFromColor, aToColor, m) * (1.0 + 0.22 * arc) * uGain;

          if (aSeed.z < 0.7) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            return;
          }
          gl_Position = vec4(pos.x / uAspect, pos.y, 0.0, 1.0);
          gl_PointSize = uPointSize * uAuraScale * mix(0.86, 1.2, aSeed.y)
            * (1.0 + 0.3 * arc) * uPixelRatio;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vTwinkle;

        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float glow = exp(-d * d * 7.0) * (1.0 - smoothstep(0.34, 0.5, d));
          float mx = max(vColor.r, max(vColor.g, vColor.b));
          float mn = min(vColor.r, min(vColor.g, vColor.b));
          float saturation = mx > 0.001 ? (mx - mn) / mx : 0.0;
          // Let colour carry the halo; pale background dust glows only softly.
          float presence = mix(0.24, 1.0, smoothstep(0.06, 0.34, saturation));
          vec3 color = vColor * vTwinkle * presence;
          gl_FragColor = vec4(color, glow * 0.5);
        }
      `,
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this._particleCount * 3), 3));
    this._attrFrom = new THREE.BufferAttribute(new Float32Array(this._particleCount * 2), 2).setUsage(
      THREE.DynamicDrawUsage
    );
    this._attrTo = new THREE.BufferAttribute(new Float32Array(this._particleCount * 2), 2).setUsage(
      THREE.DynamicDrawUsage
    );
    this._attrFromColor = new THREE.BufferAttribute(
      new Float32Array(this._particleCount * 3),
      3
    ).setUsage(THREE.DynamicDrawUsage);
    this._attrToColor = new THREE.BufferAttribute(
      new Float32Array(this._particleCount * 3),
      3
    ).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFrom', this._attrFrom);
    geo.setAttribute('aTo', this._attrTo);
    geo.setAttribute('aFromColor', this._attrFromColor);
    geo.setAttribute('aToColor', this._attrToColor);
    geo.setAttribute('aSeed', new THREE.BufferAttribute(this._seeds, 3));
    this._photoGeo = geo;

    const photoPoints = new THREE.Points(geo, this._photoMat);
    photoPoints.frustumCulled = false;
    photoPoints.renderOrder = 2;
    this._photoPoints = photoPoints;
    this.scene.add(photoPoints);

    const auraPoints = new THREE.Points(geo, this._auraMat);
    auraPoints.frustumCulled = false;
    auraPoints.renderOrder = 1;
    this._auraPoints = auraPoints;
    this.scene.add(auraPoints);
  }

  _buildAmbientStars() {
    const count = this._bgStarCount;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const rng = mulberry32(0x2027f1e1d);
    const palette = [
      [0.72, 0.84, 1.0],
      [1.0, 0.90, 0.72],
      [0.78, 0.74, 1.0],
      [0.70, 0.95, 0.92],
    ];
    for (let i = 0; i < count; i++) {
      let nx;
      let ny;
      if (i % 5 === 0) {
        // A hint of a diagonal Milky Way band behind the photo field.
        nx = (rng() * 2 - 1) * 0.92;
        ny = Math.max(-1, Math.min(1, 0.26 * nx - 0.08 + (rng() - 0.5) * 0.48));
      } else {
        nx = rng() * 2 - 1;
        ny = rng() * 2 - 1;
      }
      positions[i * 3] = nx;
      positions[i * 3 + 1] = ny;
      positions[i * 3 + 2] = 0;
      const c = palette[i % palette.length];
      const brightness = 0.28 + rng() * 0.58;
      colors[i * 3] = c[0] * brightness;
      colors[i * 3 + 1] = c[1] * brightness;
      colors[i * 3 + 2] = c[2] * brightness;
      sizes[i] = 1.05 + Math.pow(rng(), 1.6) * 2.1;
      seeds[i] = rng();
    }

    this._bgStarMat = new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aSeed;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vTwinkle;

        void main() {
          gl_Position = vec4(position.xy, 0.0, 1.0);
          vColor = aColor;
          vTwinkle = 0.62 + 0.38 * sin(uTime * (0.35 + aSeed * 1.3) + aSeed * 18.0);
          gl_PointSize = aSize * uPixelRatio * (0.82 + 0.32 * aSeed);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q);
          float alpha = exp(-d * d * 30.0) * (0.45 + 0.55 * vTwinkle);
          alpha += smoothstep(0.22, 0.0, d) * 0.35;
          alpha *= smoothstep(0.5, 0.42, d);
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
    });

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    const points = new THREE.Points(geo, this._bgStarMat);
    points.frustumCulled = false;
    points.renderOrder = 0;
    this._bgStars = points;
    this.scene.add(points);
  }

  _render() {
    if (!this.renderer) return;
    this.renderer.render(this.scene, this.camera);
  }

  _hide() {
    this.isActive = false;
    this.coversStage = false;
    this._opacity = 0;
    this._lastIndex = -1;
    document.body.classList.remove('star-album-mode');
    if (this.container) {
      this.container.classList.remove('is-visible');
      this.container.style.opacity = '0';
    }
  }

  // -------------------------------------------------------------------------
  // Layout and photo pixels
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
    if (this._photoMat) {
      this._photoMat.uniforms.uAspect.value = aspect;
      this._photoMat.uniforms.uPixelRatio.value = pr;
      this._photoMat.uniforms.uPointSize.value = Math.max(3.2, Math.min(5.8, height / 138));
      this._auraMat.uniforms.uAspect.value = aspect;
      this._auraMat.uniforms.uPixelRatio.value = pr;
      this._auraMat.uniforms.uPointSize.value = Math.max(3.2, Math.min(5.8, height / 138));
    }
    if (this._bgStarMat) this._bgStarMat.uniforms.uPixelRatio.value = pr;
    if (this._bgQuadMat) this._bgQuadMat.uniforms.uAspect.value = aspect;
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
    const maxW = width * (this.isMobile ? 0.9 : 0.64);
    const maxH = height * (this.isMobile ? 0.6 : 0.74);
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
    const centerY = this.isMobile ? 0.025 : 0.03;
    const N = this._particleCount;
    const targets = [];
    for (let i = 0; i < this._photos.length; i++) {
      const photo = this._photos[i];
      const rect = this._fitPhotoRect(photo.aspect);
      const positions = new Float32Array(N * 2);
      const offset = this._slotOffsets[i] ?? 0;
      for (let k = 0; k < N; k++) {
        const j = (k + offset) % N;
        positions[k * 2] = (this._r2u[j] - 0.5) * rect.widthUnits;
        positions[k * 2 + 1] = centerY + (0.5 - this._r2v[j]) * rect.heightUnits;
      }
      const spacing = Math.sqrt(Math.max(1, rect.widthPx * rect.heightPx) / N);
      targets.push({
        positions,
        colors: photo.colors,
        pointSize: Math.min(6.4, Math.max(2.8, spacing * 1.62)),
        rect,
      });
    }
    this._targets = targets;
    this._layout = { width, height, centerY, aspect: width / height };

    // Entry cloud (star dust gathering from the whole sky) and exit cloud (stars
    // dispersing after the final photo). Both are built in the same aspect-correct
    // world units as the photo targets.
    const entryPos = new Float32Array(N * 2);
    const exitPos = new Float32Array(N * 2);
    const entryCol = new Float32Array(N * 3);
    const exitCol = new Float32Array(N * 3);
    const cloudPalette = [
      [0.70, 0.84, 1.0],
      [1.0, 0.86, 0.62],
      [0.84, 0.72, 1.0],
      [0.68, 0.92, 0.92],
    ];
    for (let k = 0; k < N; k++) {
      const s0 = this._seeds[k * 3];
      const s1 = this._seeds[k * 3 + 1];
      const s2 = this._seeds[k * 3 + 2];
      const rIn = 0.32 + Math.pow(s0, 0.62) * 1.55;
      const aIn = s1 * Math.PI * 2 + s0 * 0.9;
      entryPos[k * 2] = Math.cos(aIn) * rIn;
      entryPos[k * 2 + 1] = centerY + Math.sin(aIn) * rIn * 0.86;

      const rOut = 0.4 + Math.pow(s2, 0.55) * 1.92;
      const aOut = s0 * 6.283185307 + s2 * 1.5;
      exitPos[k * 2] = Math.cos(aOut) * rOut;
      exitPos[k * 2 + 1] = centerY + Math.sin(aOut) * rOut * 0.86;

      const cIn = cloudPalette[k % cloudPalette.length];
      const bIn = 0.28 + s2 * 0.5;
      entryCol[k * 3] = cIn[0] * bIn;
      entryCol[k * 3 + 1] = cIn[1] * bIn;
      entryCol[k * 3 + 2] = cIn[2] * bIn;

      const cOut = cloudPalette[(k + 1) % cloudPalette.length];
      const bOut = 0.2 + s1 * 0.42;
      exitCol[k * 3] = cOut[0] * bOut;
      exitCol[k * 3 + 1] = cOut[1] * bOut;
      exitCol[k * 3 + 2] = cOut[2] * bOut;
    }
    this._clouds = {
      entry: { positions: entryPos, colors: entryCol },
      exit: { positions: exitPos, colors: exitCol },
    };

    this._layoutRev++;
    this._stateKey = '';
  }

  _sourceForKey(key) {
    if (key === 'entryCloud') return this._clouds.entry;
    if (key === 'exitCloud') return this._clouds.exit;
    const t = this._targets[key];
    return t ? { positions: t.positions, colors: t.colors } : null;
  }

  _applyState(state) {
    const key = `${this._photoRev}:${this._layoutRev}:${state.fromKey}->${state.toKey}`;
    if (key !== this._stateKey) {
      const from = this._sourceForKey(state.fromKey);
      const to = this._sourceForKey(state.toKey);
      if (from && to) {
        this._attrFrom.array.set(from.positions);
        this._attrTo.array.set(to.positions);
        this._attrFromColor.array.set(from.colors);
        this._attrToColor.array.set(to.colors);
        this._attrFrom.needsUpdate = true;
        this._attrTo.needsUpdate = true;
        this._attrFromColor.needsUpdate = true;
        this._attrToColor.needsUpdate = true;
      }
      this._stateKey = key;
    }

    this._photoMat.uniforms.uPointSize.value = state.pointSize;
    this._photoMat.uniforms.uGain.value = state.gain;
    this._auraMat.uniforms.uPointSize.value = state.pointSize;
    this._auraMat.uniforms.uGain.value = state.gain;

    const shown = state.index + 1;
    if (this.currentEl && this.currentEl.textContent !== String(shown).padStart(2, '0')) {
      this.currentEl.textContent = String(shown).padStart(2, '0');
    }
    if (this.totalEl && this.totalEl.textContent !== String(SLOT_COUNT).padStart(2, '0')) {
      this.totalEl.textContent = String(SLOT_COUNT).padStart(2, '0');
    }
  }

  // Maps the show clock to a visual state. The image is fully formed exactly on each
  // reveal beat; its transition starts MORPH_SEC earlier while the previous image is
  // still crisp. The final image dissolves from EXIT_BEAT onwards.
  _timeState(t) {
    if (t < CHAPTER_START || t >= ALBUM_END) return null;
    const fadeIn = smooth01((t - CHAPTER_START) / FADE_IN_SEC);
    const fadeOut = 1 - smooth01((t - EXIT_BEAT) / FADE_OUT_SEC);
    const opacity = Math.min(fadeIn, fadeOut);
    if (opacity <= 0.0004) return null;

    if (t >= EXIT_BEAT) {
      const progress = clamp01((t - EXIT_BEAT) / EXIT_MORPH_SEC);
      return {
        opacity,
        index: SLOT_COUNT - 1,
        fromKey: SLOT_COUNT - 1,
        toKey: 'exitCloud',
        morph: smoother01(progress),
        pointSize: this._targets[SLOT_COUNT - 1]?.pointSize ?? 4,
        gain: 1,
      };
    }

    let index = 0;
    for (let i = 0; i < REVEAL_BEATS.length; i++) {
      if (t >= REVEAL_BEATS[i] - MORPH_SEC) index = i;
      else break;
    }
    const start = REVEAL_BEATS[index] - MORPH_SEC;
    const raw = clamp01((t - start) / MORPH_SEC);
    const formed = t >= REVEAL_BEATS[index];
    return {
      opacity,
      index,
      fromKey: index === 0 ? 'entryCloud' : index - 1,
      toKey: index,
      morph: formed ? 1 : smoother01(raw),
      pointSize: this._targets[index]?.pointSize ?? 4,
      gain: 1,
    };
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
      console.warn('[star-album] No default photos could be loaded.');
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
    const photos = slots.map((src, slot) => this._samplePhoto(src, this._slotOffsets[slot]));
    this._photos = photos;
    this._photoRev++;
    this.ready = true;
    this._stateKey = '';
    if (this.currentEl) this.currentEl.textContent = '01';
    if (this.totalEl) this.totalEl.textContent = String(SLOT_COUNT).padStart(2, '0');
    if (this._viewport) this._rebuildLayout();
  }

  _edgeFade(u, v) {
    const edge = Math.min(u, 1 - u, v, 1 - v);
    const e = smooth01(edge / 0.075);
    return 0.28 + 0.72 * e;
  }

  _samplePhoto(src, offset) {
    const source = src.source || src;
    const width = Math.max(1, src.width || src.naturalWidth || source.width || 1);
    const height = Math.max(1, src.height || src.naturalHeight || source.height || 1);
    const aspect = width / height;
    const scale = Math.min(1, SAMPLE_SIDE / Math.max(width, height));
    const sw = Math.max(2, Math.round(width * scale));
    const sh = Math.max(2, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, width, height, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    const N = this._particleCount;
    const colors = new Float32Array(N * 3);
    const maxX = sw - 1;
    const maxY = sh - 1;
    let chromaSum = 0;

    for (let k = 0; k < N; k++) {
      const j = (k + offset) % N;
      const u = this._r2u[j];
      const v = this._r2v[j];
      const fx = u * maxX;
      const fy = v * maxY;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(maxX, x0 + 1);
      const y1 = Math.min(maxY, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const w00 = (1 - tx) * (1 - ty);
      const w10 = tx * (1 - ty);
      const w01 = (1 - tx) * ty;
      const w11 = tx * ty;

      let r = (data[i00] * w00 + data[i10] * w10 + data[i01] * w01 + data[i11] * w11) / 255;
      let g = (data[i00 + 1] * w00 + data[i10 + 1] * w10 + data[i01 + 1] * w01 + data[i11 + 1] * w11) / 255;
      let b = (data[i00 + 2] * w00 + data[i10 + 2] * w10 + data[i01 + 2] * w01 + data[i11 + 2] * w11) / 255;
      const a = (data[i00 + 3] * w00 + data[i10 + 3] * w10 + data[i01 + 3] * w01 + data[i11 + 3] * w11) / 255;
      r *= a;
      g *= a;
      b *= a;

      // A little chroma lift keeps small coloured details from washing into the star halo.
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const sat = 1.1;
      r = clamp01(luma + (r - luma) * sat);
      g = clamp01(luma + (g - luma) * sat);
      b = clamp01(luma + (b - luma) * sat);

      chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
      colors[k * 3] = r;
      colors[k * 3 + 1] = g;
      colors[k * 3 + 2] = b;
    }

    // Paper-white backgrounds would otherwise become a loud dotted rectangle. On
    // colour photos, let low-saturation highlights recede into cool star dust so the
    // coloured subject reads clearly; monochrome photos only get a light treatment.
    const hasColor = chromaSum / N > 0.09;
    const highlightDim = hasColor ? 0.68 : 0.3;
    const highlightCool = hasColor ? 0.48 : 0.25;
    for (let k = 0; k < N; k++) {
      let r = colors[k * 3];
      let g = colors[k * 3 + 1];
      let b = colors[k * 3 + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      const s = mx > 0.001 ? (mx - mn) / mx : 0;
      const whiteMask =
        smooth01((luma - 0.7) / 0.26) * (1 - smooth01((s - 0.055) / 0.22));
      const dim = 1 - highlightDim * whiteMask;
      const cool = whiteMask * highlightCool;
      r = (r * (1 - cool) + 0.78 * luma * cool) * dim;
      g = (g * (1 - cool) + 0.88 * luma * cool) * dim;
      b = (b * (1 - cool) + 1.0 * luma * cool) * dim;

      const j = (k + offset) % N;
      const edge = this._edgeFade(this._r2u[j], this._r2v[j]);
      colors[k * 3] = clamp01(r * edge);
      colors[k * 3 + 1] = clamp01(g * edge);
      colors[k * 3 + 2] = clamp01(b * edge);
    }

    return { colors, aspect };
  }
}
