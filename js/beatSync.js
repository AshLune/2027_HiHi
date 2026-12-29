// Audio-clock snapping for the four fly-through crown nodes and the
// countdown / `2027` finale. The four crowns and the finale's fallback mode
// snap a launch to a nearby strong beat; the preferred finale mode instead
// locks the 2027 bloom (成字) to the music's climax drop (see bgmClimax.js).
//
// The BGM stays a full 3:31 track and the 65s visual loop keeps running on its
// own clock. When a fly-through rocket is about to launch, main.js reads the
// audio element's currentTime and asks this helper for a strong beat near the
// nominal detonation time. The rocket is then given a slightly longer/shorter
// flight so its crown detonates on that musical beat.
//
// The beat grid + accents are baked into ./bgmBeats.js and the 2027-bloom
// climax anchors into ./bgmClimax.js from the current assets/bgm.m4a; re-run
// tools/analyze-bgm-beats.py and tools/analyze-bgm-climax.py if the music is
// replaced.

import { BGM_DURATION, BGM_BEAT_TIMES, BGM_BEAT_ACCENTS } from './bgmBeats.js';
import { BGM_CLIMAX_TIMES } from './bgmClimax.js';

// Tuning for "nearest strong beat":
// - a node may move up to 0.45s earlier or 0.70s later than its nominal time;
//   (the extra late margin keeps the 37.13s third-crown hit reachable when the
//   audio clock is a few frames behind the visual clock);
// - accents >= 2.5 count as a strong hit in the current map;
// - among strong hits, accent strength is traded against distance (5 points
//   per second) so an impressively strong hit never moves the node too far;
// - if no strong hit is inside the window, the nearest beat-position is used;
// - a selected beat must still be at least 0.12s in the future so the rocket
//   has time to lift off visibly.
export const BEAT_SNAP = Object.freeze({
  windowEarlySec: 0.45,
  windowLateSec: 0.70,
  minAccent: 2.5,
  accentWeight: 5.0,
  minLeadSec: 0.12,
});

function asFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// The finale's overall shift window is -0.45s..+0.65s (see fpvFlight.js and
// _resolveFinaleBeat), so the climax anchor must be reachable within the same
// bounds. When no climax is inside this window the caller falls back to the
// launch-on-strong-beat rule below.
export const CLIMAX_SNAP = Object.freeze({
  windowEarlySec: 0.45,
  windowLateSec: 0.65,
});

/**
 * Pick the musical climax hit that should own the 2027 bloom.
 *
 * @param {number} targetAudioSec Audio time at which `2027` would be fully
 *   formed with no shift (audio clock + nominal bloom lead).
 * @param {{windowEarlySec?:number, windowLateSec?:number}} [options]
 * @returns {{beatTime:number, delta:number, accent:number, mode:'climax'}|null}
 *   `beatTime` is an unwrapped audio-clock timestamp (it may point into the
 *   next music loop). Null means no climax anchor is inside the window, so the
 *   caller should use the launch-on-strong-beat fallback.
 */
export function pickClimaxForBloom(targetAudioSec, options = {}) {
  const target = asFiniteNumber(targetAudioSec);
  if (target === null) return null;

  const early = options.windowEarlySec ?? CLIMAX_SNAP.windowEarlySec;
  const late = options.windowLateSec ?? CLIMAX_SNAP.windowLateSec;

  let best = null;
  for (const base of BGM_CLIMAX_TIMES) {
    const kBase = Math.round((target - base) / BGM_DURATION);
    for (let k = kBase - 1; k <= kBase + 1; k++) {
      const beatTime = base + k * BGM_DURATION;
      const delta = beatTime - target;
      if (delta < -early || delta > late) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) {
        best = { beatTime, delta };
      }
    }
  }
  return best ? { ...best, accent: 0, mode: 'climax' } : null;
}

/**
 * Pick the beat that should own a fly-through detonation.
 *
 * @param {number} audioNowSec Audio element clock at the moment the cue fires.
 * @param {number} nominalLeadSec Nominal seconds from now until detonation
 *   (the cue's nominal `at` minus the current visual loop time).
 * @param {Partial<typeof BEAT_SNAP>} [options] Optional tuning overrides.
 * @returns {{beatTime:number, delta:number, accent:number, mode:'accent'|'nearest'}|null}
 *   `beatTime` is an unwrapped audio-clock timestamp; it may exceed BGM_DURATION
 *   near the end of the track (i.e. it points into the next music loop).
 *   `delta` is beatTime minus the nominal audio target. Null means no beat was
 *   close enough (for example in the silent tail of the BGM), so callers should
 *   leave the cue on its nominal timing.
 */
export function pickBeatForCue(audioNowSec, nominalLeadSec, options = {}) {
  const audioNow = asFiniteNumber(audioNowSec);
  const lead = asFiniteNumber(nominalLeadSec);
  if (audioNow === null || lead === null || lead <= 0) return null;

  const early = options.windowEarlySec ?? BEAT_SNAP.windowEarlySec;
  const late = options.windowLateSec ?? BEAT_SNAP.windowLateSec;
  const minAccent = options.minAccent ?? BEAT_SNAP.minAccent;
  const accentWeight = options.accentWeight ?? BEAT_SNAP.accentWeight;
  const minLead = options.minLeadSec ?? BEAT_SNAP.minLeadSec;
  const target = audioNow + lead;

  let strongest = null;
  let nearest = null;

  for (let i = 0; i < BGM_BEAT_TIMES.length; i++) {
    const base = BGM_BEAT_TIMES[i];
    const accent = BGM_BEAT_ACCENTS[i];
    // Check this beat's occurrences in the music loops just before/after target.
    const kBase = Math.round((target - base) / BGM_DURATION);
    for (let k = kBase - 1; k <= kBase + 1; k++) {
      const beatTime = base + k * BGM_DURATION;
      const delta = beatTime - target;
      if (delta < -early || delta > late) continue;
      if (beatTime < audioNow + minLead) continue;

      const candidate = { beatTime, delta, accent };
      if (!nearest || Math.abs(delta) < Math.abs(nearest.delta)) {
        nearest = candidate;
      }
      if (accent >= minAccent) {
        const score = accent - accentWeight * Math.abs(delta);
        if (!strongest || score > strongest.score) {
          strongest = { ...candidate, score };
        }
      }
    }
  }

  if (strongest) {
    return {
      beatTime: strongest.beatTime,
      delta: strongest.delta,
      accent: strongest.accent,
      mode: 'accent',
    };
  }
  if (nearest) {
    return {
      beatTime: nearest.beatTime,
      delta: nearest.delta,
      accent: nearest.accent,
      mode: 'nearest',
    };
  }
  return null;
}
