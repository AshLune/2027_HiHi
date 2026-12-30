import * as THREE from 'three';
import { WATER_Y } from './skyHorizon.js';
import {
  CROSSING_2027_BLOOM_AT,
  CROSSING_2027_CUES,
  CROSSING_2027_LAUNCH_AT,
  CROSSING_2027_LEAD_IN,
  CROSSING_2027_NAME,
  CROSSING_2027_START,
} from './crossing2027.js';

// CINEMA-DIRECTED MULTI-ANGLE FPV CRUISE — 65s TIMELINE (retimed from the original 30s show)
// The original hand-authored camera route and firework set are stretched/retimed across a 65s cruise:
//   1) `0.00s -> 8.27s`: Low-Water Skyward Launch Climb (贴水低空 -> 仰角拉升看焰尾冲天!)
//   2) `8.27s -> 17.03s`: Wide Sideways Harbor Crab-Orbit (侧飞横移环绕海湾与跨海大桥!)
//   3) `17.03s -> 26.28s`: Thrilling Dive-Swoop & Silky Shoulder Look-Back (俯冲掠过 + 丝滑回眸扫视!)
//   4) `26.28s -> 38.20s`: High Panoramic Harbor Overlook -> Weightless Vocal Float
//      (高空俯瞰全湾 -> 缓飘悬停; camera drift / bokeh / glow only, fireworks stay at 1x)
//   5) `38.20s -> 59.00s`: Starry Sky Cruise, opening with five photo fireworks
//      (~38.26 -> 47.64s; each shell blooms into a coloured-star photo), then the fourth
//      fly-through crown and a one-per-second 5 -> 4 -> 3 -> 2 -> 1 spark-numeral countdown
//      (nominal 54.00–59.00s)
//   6) `59.00s -> 65.00s`: Bold Heiti `2027` Climax framed by layered flanking & skyline fireworks
//      (celebratory & abundant, NEVER blocking `2027`!) fading gracefully into warm falling embers!
//      In the last ~2.5s the camera eases from the 2027 display back to the opening
//      pose, so wrapping to 0s continues the same move instead of hard-cutting.
//      Cruise laps that do NOT carry the 跨越2027 module (the second lap onward,
//      and the lap after a manual module replay) fill this slot with ordinary
//      replacement fireworks instead: restored ambient pairs at 52.14/54.45/55.62s,
//      a bridge trio at 57.38s, and four symmetric left/right/skyline finale waves
//      at 59.15/60.12/61.05/61.92s. Those laps have no 2027 glyph, countdown,
//      camera lock or finale bloom; their embers ease into the 62.5s return.
//
// Four fly-through crown fireworks have nominal anchors at 12.56s, 23.56s, 36.56s
// and 48.56s (shifted with the BGM's 0.44s lead-in trim). At runtime main.js
// snaps each one to a nearby strong beat of the current BGM via
// `setFlythroughBeatResolver` (see js/beatSync.js); their nominal times remain
// the launch anchors for the 65s timeline.
// The `2027` four-beam ascent launches at 58.28s nominal and the bold display
// forms at 59.00s nominal — the beat plan makes that formation land on the
// 58.957s strong beat. The countdown + `2027` block shares a per-lap beat offset
// (-0.45–+0.65s) chosen from the live audio clock; the 65s loop boundary and
// 62.5s return never move.
//
// EVERY mid-bay & far-horizon firework is placed directly relative to the camera pose at its cue time
// so across ALL camera angles (skyward, sideways crab, shoulder look-back, high overlook) every bloom sits
// 100% WHOLE, BALANCED, AND THOUGHTFULLY COMPOSED INSIDE THE VIEWPORT!

export const LOOP_DURATION = 65.0;
export const FINALE_START = 59.0;
// Vocal float window: drives the camera's slow FOV pull, shallow bokeh and warm
// golden pulse. It deliberately does NOT slow the firework particle clock: the
// 33.53s kamuro willow and 36.56s fly-through crown keep the normal 1x show clock
// so they expand and clear like every other shell before the photo sequence begins.
// There is no manual particle slow-motion control.
export const VOCAL_SLOWMO_START = 34.74;
export const VOCAL_SLOWMO_END = 38.1;
// The last stretch of the finale eases the camera from the 2027 display back to
// the opening pose, so the 65s loop wrap is a continuous move instead of a cut.
const LOOP_RETURN_START = FINALE_START + 3.5;
// The embedded 跨越2027 module is prepared just before the camera hand-over to
// its framing. That happens on the page's first cruise lap (or when the manual
// trigger arms a later lap); main.js reads the live audio clock and may shift
// the whole module (including module local 0) within the bounds below so the
// `2027` formation lands on a strong beat. Every numeral stays exactly one
// second apart. This is the camera/beat lead-in before module local 0, not a
// module firework.
const FINALE_PLAN_START = CROSSING_2027_LEAD_IN;
const FINALE_BEAT_MAX_SHIFT = 0.65;
const FINALE_BEAT_MAX_EARLY = 0.45;
// Post-trim first lap: the strong hit sits just before the 59.00s nominal 2027
// formation (the former 59.397s beat moved to ~58.957s after removing the BGM's
// 0.44s lead-in), so the beat-locked fallback shifts the block slightly earlier
// instead of later.
const FINALE_BEAT_FALLBACK_SHIFT = -0.043;
// Countdown camera hand-over: begin easing toward the `2027` framing just after
// the finale beat plan is prepared, and arrive with a short settle margin before
// numeral 5. Both ends are eased, so the cruise never snaps into the fixed view.
const COUNTDOWN_CAMERA_START = FINALE_PLAN_START + 0.05;
const COUNTDOWN_CAMERA_LOCK_LEAD = 0.25;

// 跨越2027 is a self-contained time module (see js/crossing2027.js), not a
// timeline. It is embedded at the end of the cruise lap and ends with the 65s
// lap. The module's own local 0 is the numeral 5 lift-off at CROSSING_2027_START;
// FINALE_PLAN_START above is the cruise camera lead-in before that zero.
// There is no separate module timeline/mode and no module loop to fade into.

// Original choreography timing (legacy seconds) mapped onto the new 65s timeline:
// pre-finale 0–24.25s -> 0–59.0s; finale 24.25–30.025s -> 59.0–65.0s.
const LEGACY_LOOP_DURATION = 30.025;
const LEGACY_FINALE_START = 24.25;
const LEGACY_FINALE_SPAN = LEGACY_LOOP_DURATION - LEGACY_FINALE_START;

function mapLegacyTimelineTime(tSec) {
  const t = ((tSec % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
  if (t < FINALE_START) return (t / FINALE_START) * LEGACY_FINALE_START;
  return LEGACY_FINALE_START + ((t - FINALE_START) / (LOOP_DURATION - FINALE_START)) * LEGACY_FINALE_SPAN;
}

const FPV_WAYPOINTS = [
  new THREE.Vector3(0, -18, 205),     // 0.00 Low dramatic skim right above the dark mirror bay water!
  new THREE.Vector3(82, 30, 128),     // 0.11 Sweeping climb banking around the harbor
  new THREE.Vector3(128, 24, 14),     // 0.22 Wide sideways crab-orbit across the bay & bridge
  new THREE.Vector3(76, -4, -108),    // 0.33 Exhilarating low dive past the golden crown!
  new THREE.Vector3(-26, 36, -156),   // 0.44 Climbing sweep with silky shoulder look-back!
  new THREE.Vector3(-118, 66, -86),   // 0.55 High panoramic bird's-eye overlook across the entire glowing harbor!
  new THREE.Vector3(-114, 46, 36),    // 0.68 Starry sky cruise / photo fireworks window
  new THREE.Vector3(-46, 34, 142),    // 0.80 Sweeping smoothly back toward open harbor & bridge
  new THREE.Vector3(0, 28, 186),      // 0.90 Poised level glide watching 4 beams -> GIANT BOLD HEITI `2027`!
];

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(x) {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Smooth bell envelope: 0 outside [a, d], ramps up a->b, holds 1 b->c, ramps down c->d
function bell(t, a, b, c, d) {
  return smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
}

// CAMERA-RELATIVE CHOREOGRAPHED TIMELINE CUES (`dist`, `lat`, `up` are in the camera view frame at cue time;
// nominal timings are fixed seconds in the 65s show. The four flyThroughCrown cues are re-timed to a nearby
// strong BGM beat at launch; all other cues keep their authored times. The five former ambient cues at
// 38.22–47.49s are replaced by photo fireworks: each cue launches a real rocket whose burst becomes the photo.)
// Guarantees 100% composed, un-clipped framing across EVERY camera angle change + rich finale celebration around `2027`!
const TIMELINE_CUES = [
  {at: 1.07,flight: 0.42,dist: 126,lat: -42,up: 12,type: 'chrysanthemum',pal: 'crimsonGold',scale: 1.3,startShift: -14,far: {dist: 280,lat: 70,up: 30,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.66}},
  {at: 2.31,flight: 0.56,allowLow: true,dist: 112,lat: -18,up: -30,type: 'peonyRing',pal: 'kamuroGold',scale: 1.24,startShift: -8},
  {at: 3.38,flight: 0.72,isDistant: true,dist: 290,lat: -72,up: 30,type: 'peonyRing',pal: 'kamuroGold',scale: 1.68},
  {at: 5.11,flight: 0.74,dist: 132,lat: 44,up: 10,type: 'strobeWillow',pal: 'kamuroGold',scale: 1.34,heavy: true,punch: 0.72,startShift: 16,twinType: 'chrysanthemum',twinPal: 'crimsonGold',twinLat: -44,far: {dist: 300,lat: 0,up: 38,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.72}},
  {at: 5.99,flight: 0.58,allowLow: true,dist: 108,lat: 18,up: -34,type: 'chrysanthemum',pal: 'crimsonGold',scale: 1.26,startShift: 8},
  {at: 8.66,flight: 0.72,isDistant: true,dist: 300,lat: -72,up: 30,type: 'chrysanthemum',pal: 'sapphireCyan',scale: 1.68},
  {at: 10.34,flight: 0.54,waterfrontWave: true,dist: 152,up: 8,scale: 1.28,heavy: true,punch: 0.94},
  {at: 11.63,flight: 0.6,allowLow: true,dist: 120,lat: -28,up: -36,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.32,startShift: -10},
  {at: 12.65,flight: 0.74,isDistant: true,dist: 305,lat: 76,up: 32,type: 'chrysanthemum',pal: 'sapphireCyan',scale: 1.7},
  {at: 12.56,flight: 0.78,dist: 88,lat: 0,up: 4,type: 'flyThroughCrown',pal: 'kamuroGold',scale: 1.48,heavy: true,punch: 0.96,startShift: 0,far: {dist: 290,lat: 78,up: 34,type: 'kamuroWillow',pal: 'amberCopper',scale: 1.68}},
  {at: 14.43,flight: 0.74,dist: 136,lat: -46,up: 12,type: 'spiralGalaxy',pal: 'sapphireCyan',scale: 1.32,heavy: true,punch: 0.78,startShift: -16,twinType: 'kamuroWillow',twinPal: 'amberCopper',twinLat: 46,far: {dist: 300,lat: 0,up: 36,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.7}},
  {at: 15.28,flight: 0.58,allowLow: true,dist: 116,lat: -52,up: -38,type: 'peonyRing',pal: 'sakuraRose',scale: 1.28,startShift: -12},
  {at: 16.13,flight: 0.74,dist: 134,lat: -56,up: 14,type: 'heartBurst',pal: 'sakuraRose',scale: 1.36,heavy: true,punch: 0.84,startShift: -16,twinType: 'peonyRing',twinPal: 'kamuroGold',twinLat: 34,far: {dist: 310,lat: -12,up: 36,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.7}},
  {at: 17.91,flight: 0.72,isDistant: true,dist: 295,lat: -72,up: 30,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.66},
  {at: 20.8,flight: 0.6,allowLow: true,dist: 124,lat: -24,up: -40,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.32,startShift: -8},
  {at: 21.95,flight: 0.74,isDistant: true,dist: 295,lat: -72,up: 32,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.68},
  {at: 23.67,flight: 0.74,dist: 136,lat: 44,up: 12,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.36,heavy: true,punch: 0.82,startShift: 14,twinType: 'kamuroWillow',twinPal: 'crimsonGold',twinLat: -44},
  {at: 23.56,flight: 0.78,dist: 90,lat: 0,up: 2,type: 'flyThroughCrown',pal: 'kamuroGold',scale: 1.48,heavy: true,punch: 1.06,startShift: 0,twinType: 'peonyRing',twinPal: 'sapphireCyan',twinLat: -48,thirdType: 'kamuroWillow',thirdPal: 'kamuroGold',thirdLat: 48,far: {dist: 310,lat: 72,up: 34,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.72}},
  {at: 25.42,flight: 0.78,dist: 134,lat: 0,up: 10,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.44,heavy: true,punch: 1.06,startShift: 0,twinType: 'heartBurst',twinPal: 'sakuraRose',twinLat: -50,thirdType: 'kamuroWillow',thirdPal: 'kamuroGold',thirdLat: 50,far: {dist: 315,lat: -74,up: 36,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.74}},
  {at: 27.13,flight: 0.64,allowLow: true,dist: 132,lat: -22,up: -54,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.46,startShift: -8},
  {at: 28.88,flight: 0.76,dist: 138,lat: 46,up: 6,type: 'peonyRing',pal: 'sapphireCyan',scale: 1.38,heavy: true,punch: 0.9,startShift: 14,twinType: 'strobeWillow',twinPal: 'kamuroGold',twinLat: -46,far: {dist: 305,lat: 0,up: 28,type: 'chrysanthemum',pal: 'sapphireCyan',scale: 1.72}},
  {at: 30.61,flight: 0.72,dist: 136,lat: -46,up: 6,type: 'kamuroWillow',pal: 'amberCopper',scale: 1.38,heavy: true,punch: 0.86,startShift: -14,twinType: 'heartBurst',twinPal: 'sakuraRose',twinLat: 46},
  {at: 32.07,flight: 0.64,allowLow: true,dist: 128,lat: 22,up: -50,type: 'peonyRing',pal: 'sapphireCyan',scale: 1.42,startShift: 8},
  {at: 33.53,flight: 0.74,dist: 94,lat: 0,up: 3,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.48,heavy: true,punch: 0.96,startShift: 0,twinType: 'heartBurst',twinPal: 'sakuraRose',twinLat: -46,far: {dist: 300,lat: 72,up: 30,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.7}},
  {at: 36.56,flight: 0.78,dist: 90,lat: 0,up: 3,type: 'flyThroughCrown',pal: 'crimsonGold',scale: 1.52,heavy: true,punch: 1.02,startShift: 0,twinType: 'peonyRing',twinPal: 'sapphireCyan',twinLat: 46,far: {dist: 305,lat: -70,up: 34,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.7}},
  // Photo fireworks — fixed cue anchors (38.616 / 40.396 / 42.176 / 43.956 / 45.736s).
  // Each rocket climbs 0.36s from the water and, on arrival, bursts into a photo made of
  // coloured star pixels. The photo holds until 1.42s, then dissolves over 0.32s into
  // long-lived drifting embers; the next rocket lifts off at that release and bursts
  // 0.04s after the previous crisp layer is gone, so no trail cuts through a held image.
  // The last three anchors sit slightly earlier than before (by ~0.1s) so the last
  // photo keeps its 47.323s strong-beat release and its crisp layer still ends at 47.643s.
  {at: 38.616,flight: 0.36,dist: 126,lat: 0,up: 15,photo: 0,startShift: -16,curveArcX: -12},
  {at: 40.396,flight: 0.36,dist: 128,lat: 0,up: 16,photo: 1,startShift: 14,curveArcX: 10},
  {at: 42.176,flight: 0.36,dist: 130,lat: 0,up: 15,photo: 2,startShift: -14,curveArcX: -10},
  {at: 43.956,flight: 0.36,dist: 128,lat: 0,up: 16,photo: 3,startShift: 16,curveArcX: 12},
  {at: 45.736,flight: 0.36,dist: 126,lat: 0,up: 17,photo: 4,startShift: 0,curveArcX: 0},
  {at: 48.56,flight: 0.78,dist: 90,lat: 0,up: 2,type: 'flyThroughCrown',pal: 'amberCopper',scale: 1.5,heavy: true,punch: 1.04,startShift: 0,twinType: 'heartBurst',twinPal: 'sakuraRose',twinLat: -46,far: {dist: 305,lat: 72,up: 32,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.7}},
  {at: 49.83,flight: 0.7,dist: 172,lat: 72,up: 18,type: 'chrysanthemum',pal: 'emeraldGold',scale: 1.52,startShift: 18,twinType: 'spiralGalaxy',twinPal: 'amethystGold',twinLat: -72},
  // The final 5→1 countdown + `2027` block is deliberately NOT in this list. It
  // lives in js/crossing2027.js as the self-contained 跨越2027 module (module
  // local 0 = numeral 5 lift-off) and is appended to this.cues in the
  // constructor. It only embeds at the end of the page's first 巡航 lap, or when
  // the bottom-right manual trigger replays it at that same embedded position.
];

// Module-free laps (the second and all later cruise laps, plus any lap after the
// one automatic module has been consumed) get ordinary fireworks in the slot
// where 跨越2027 would otherwise play. The first three restore the ambient cues
// removed from the 65s show when the countdown needed a clean sky
// (52.14 / 54.45 / 55.62s). The closing waves use the existing symmetric
// left-flank + mirror-flank + distant-skyline formation so the stretch still
// builds to a finale, without the 2027 glyph, countdown, camera lock or finale
// bloom. A fast bridge wave at 57.38s keeps the rhythm going between the
// restored pair shells and the finale. These cues are suppressed on any lap
// carrying the module (the first lap or a manual replay).
const MODULE_FREE_CUES = [
  {at: 52.14,flight: 0.72,dist: 168,lat: 70,up: 12,type: 'chrysanthemum',pal: 'crimsonGold',scale: 1.56,startShift: 18,twinType: 'spiralGalaxy',twinPal: 'amethystGold',twinLat: -68},
  {at: 54.45,flight: 0.70,dist: 174,lat: -76,up: 22,type: 'peonyRing',pal: 'sapphireCyan',scale: 1.54,startShift: -18,twinType: 'kamuroWillow',twinPal: 'kamuroGold',twinLat: 76},
  {at: 55.62,flight: 0.72,dist: 178,lat: -72,up: 16,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.6,startShift: -18,twinType: 'chrysanthemum',twinPal: 'titaniumWhite',twinLat: 72},
  {at: 57.38,flight: 0.74,dist: 160,lat: 66,up: 16,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.5,startShift: 16,heavy: true,punch: 0.88,twinType: 'peonyRing',twinPal: 'sakuraRose',twinLat: -66,far: {dist: 310,lat: 0,up: 34,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.72}},
  {at: 59.15,flight: 0.86,finaleFlank: true,heavy: true,punch: 0.98,dist: 240,lat: -94,mirrorLat: 94,up: 30,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.30,mirrorType: 'peonyRing',mirrorPal: 'titaniumWhite',centerFar: {dist: 305,lat: 0,up: -16,type: 'chrysanthemum',pal: 'crimsonGold',scale: 1.16}},
  {at: 60.12,flight: 0.84,finaleFlank: true,heavy: true,punch: 1.06,dist: 236,lat: -90,mirrorLat: 90,up: 32,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.32,mirrorType: 'chrysanthemum',mirrorPal: 'emeraldGold',centerFar: {dist: 305,lat: 0,up: -14,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.18}},
  {at: 61.05,flight: 0.82,finaleFlank: true,heavy: true,punch: 1.02,dist: 234,lat: -92,mirrorLat: 92,up: 30,type: 'heartBurst',pal: 'sakuraRose',scale: 1.26,mirrorType: 'peonyRing',mirrorPal: 'amethystGold',centerFar: {dist: 305,lat: 0,up: -15,type: 'chrysanthemum',pal: 'kamuroGold',scale: 1.16}},
  {at: 61.92,flight: 0.80,finaleFlank: true,heavy: true,punch: 1.08,dist: 240,lat: -94,mirrorLat: 94,up: 31,type: 'kamuroWillow',pal: 'kamuroGold',scale: 1.34,mirrorType: 'chrysanthemum',mirrorPal: 'crimsonGold',centerFar: {dist: 305,lat: 0,up: -16,type: 'chrysanthemum',pal: 'titaniumWhite',scale: 1.20}},
].map((c) => ({ ...c, moduleFreeOnly: true }));

const RANDOM_TYPES = ['chrysanthemum', 'kamuroWillow', 'strobeWillow', 'peonyRing', 'heartBurst', 'spiralGalaxy', 'flyThroughCrown'];
const RANDOM_PALS = ['kamuroGold', 'crimsonGold', 'titaniumWhite', 'sakuraRose', 'sapphireCyan', 'amethystGold', 'emeraldGold', 'amberCopper'];

// 逍遥 Pointer Lock mouse-look sensitivity (radians per CSS pixel). Build n
// lowered it from 0.0024 / 0.0020 to 0.0016 / 0.0013; build w lowers it again
// to 0.0013 / 0.0011. The relative mapping, cruise-style easing and FPV banking
// are unchanged.
const FREE_LOOK_YAW_PER_PX = 0.0013;
const FREE_LOOK_PITCH_PER_PX = 0.0011;
// Full-direction view in 逍遥: yaw is unbounded (360°) and pitch now reaches
// about ±89° instead of the old ±45° (0.78 rad). A small margin below ±90°
// keeps the YXZ Euler choice away from gimbal lock.
const FREE_PITCH_LIMIT = Math.PI / 2 - 0.02;

// Shared view-follow rates (1/s). Exponential smoothing keeps the rotation
// response equally silky at any frame rate. Pointer Lock look and the step
// WASD input use the same follow rate so mouse and keyboard turns ramp in and
// out consistently; the roll follows a little more softly, as before.
const VIEW_FOLLOW_RATE = 6.5;
const ROLL_FOLLOW_RATE = 6.0;

// 逍遥 free-flight envelope. The old limits (horizontal radius 540, height
// -55..220) pinned the camera after a few seconds of normal forward flight, so
// turning the view could no longer make the drone keep flying that way. Keep
// the camera comfortably inside the 1320-unit skyline ring / 2400-unit sky
// sphere and above the sea (-155), but give free flight enough room to follow
// the look direction.
const FREE_FLIGHT_RADIUS = 1100;
const FREE_FLIGHT_Y_MIN = -120;
const FREE_FLIGHT_Y_MAX = 900;

// 逍遥 forward speed (units/s). 46 is the original free-flight speed; W climbs
// smoothly to FREE_SPEED_MAX (80; lowered from 96 in build w) and S settles at
// the old brake floor (8). W/S are rate-based throttle inputs; releasing them
// holds the reached speed.
const FREE_SPEED_BASE = 46;
const FREE_SPEED_MIN = 8;
const FREE_SPEED_MAX = 80;
const FREE_SPEED_ACCEL = 30;

function isFinaleBeatGroupCue(c) {
  return !!(c.countdownDigit || c.launch4Beams2027 || c.punchOnly2027 || c.finaleShaku);
}

export class FPVDroneDirector {
  constructor(camera, pyro, onCueHit) {
    this.camera = camera;
    this.pyro = pyro;
    this.onCueHit = onCueHit || (() => {});
    this.spline = new THREE.CatmullRomCurve3(FPV_WAYPOINTS, true, 'centripetal', 0.45);

    this.mode = 'cruise';
    // 跨越2027 is a time module any host can call. When 逍遥 invokes it, the
    // module plays as an overlay owned by the director instead of switching the
    // timeline: this flag runs the module clock, cues and camera while `mode`
    // stays 'xiaoyao'. It ends automatically at the 65s wrap and hands the
    // camera back to free flight.
    this._moduleOverlay = false;
    // 跨越2027 embeds automatically exactly once per page load: at the end of
    // the first cruise lap. After that, only the manual button may arm it again
    // (for the current lap). Re-entering 巡航 must not re-arm the auto trigger.
    this._crossing2027AutoPending = true;
    this._crossing2027Enabled = true;
    this.loopTime = 0;
    this.prevLoopTime = 0;
    this.inVocalSlowMo = false;
    // 0..1 weight of manual look input after the countdown/2027 camera locks draw
    // in. main.js uses it to let drag look yield while the camera is held by the
    // finale (the fixed centre reticle stays visible); the flight path itself
    // never depends on mouse input.
    this.lookBlend = 1;

    this.curPos = this.spline.getPointAt(0);
    this.curLook = this.spline.getPointAt(0.05);
    this.curRoll = 0;
    this.curFov = 78;

    this.lookYawOffset = 0;
    this.targetLookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.targetLookPitchOffset = 0;

    this.freeYaw = 0;
    this.freePitch = 0.12;
    this.freeSpeed = FREE_SPEED_BASE;
    // Pointer Lock look (逍遥): accumulated mouse targets that the view eases
    // toward, and the previous yaw used to derive the banking roll. Targets are
    // (re)initialised in setMode so a mode switch never carries a stale heading.
    this.freeYawTarget = 0;
    this.freePitchTarget = 0.12;
    this._prevFreeYaw = 0;
    this.keys = { w: false, s: false, a: false, d: false };
    // Smoothed A/D yaw input (same follow rate as look). W/S are the forward
    // speed throttle instead of steering: holding W climbs toward
    // FREE_SPEED_MAX, holding S settles at FREE_SPEED_MIN, and releasing holds
    // the reached speed. Pitch stays on mouse / touch input.
    this.keyYawSmooth = 0;
    this.keyThrottleSmooth = 0;

    // Only actual firework detonations add to this; it drives a light one-shot
    // camera jolt and is always zero while merely flying.
    this.explosionShake = 0;

    this.steerX = 0;
    this.steerY = 0;
    this.targetSteerX = 0;
    this.targetSteerY = 0;

    this.cues = [...TIMELINE_CUES, ...CROSSING_2027_CUES, ...MODULE_FREE_CUES].map((c) => {
      const cue = {
        ...c,
        launchT: c.launchT !== undefined ? c.launchT : Math.max(0.0, c.at - (c.flight || 0)),
      };
      if (isFinaleBeatGroupCue(c)) {
        cue.finaleBeatGroup = true;
        cue.baseAt = cue.at;
        cue.baseLaunchT = cue.launchT;
      }
      return cue;
    });
    this.firedInCycle = new Set();
    this.finaleAnchor = null;
    this.finaleBasis = null; // Level right/up/fwd basis for the 2027 hold and symmetric module-free finale waves!
    this.manual2027Timer = 0;
    this.flythroughBeatResolver = null;
    this.finaleBeatResolver = null;
    // Photo fireworks: `onLaunch` lets the star renderer own input as soon as the
    // first photo rocket lifts off; `onBurst` hands over the world target at arrival.
    this.photoLaunchHandler = null;
    this.photoBurstHandler = null;
    this._finalePlanReady = false;
    this._finaleShift = 0;
    this.lastFinalePlan = null;
    this._countdownCenter = null;

    this._p = new THREE.Vector3();
    this._pNext = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._tanAhead = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._mat = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
  }

  // =========================================================================
  // DETERMINISTIC MULTI-ANGLE FPV CAMERA CHOREOGRAPHY AT ANY TIMESTAMP `tSec`
  // Used BOTH by the live camera AND by `_launchCue(at)` so EVERY firework
  // aligns dead-on with the drone's exact multi-angle perspective at detonation!
  // =========================================================================
  getChoreographedPoseAt(tSec) {
    const t = mapLegacyTimelineTime(tSec);
    const isFinale = t >= LEGACY_FINALE_START;
    const uFinaleBase = (LEGACY_FINALE_START / LEGACY_LOOP_DURATION) * 0.99;
    const u = isFinale ? uFinaleBase + ((t - LEGACY_FINALE_START) / LEGACY_FINALE_SPAN) * 0.004 : (t / LEGACY_LOOP_DURATION) * 0.99;
    const uLook = (u + 0.06) % 1;
    const uCurv = (u + 0.032) % 1;

    const pos = this.spline.getPointAt(u % 1);
    const pNext = this.spline.getPointAt(uLook);
    const tan = this.spline.getTangentAt(u % 1).normalize();
    const tanAhead = this.spline.getTangentAt(uCurv).normalize();

    const baseFwd = pNext.clone().sub(pos).normalize();
    const baseRight = new THREE.Vector3().crossVectors(baseFwd, this._up).normalize();
    const baseUp = new THREE.Vector3().crossVectors(baseRight, baseFwd).normalize();

    // Smooth 4-Act Multi-Angle FPV Camera Choreography (ZERO cuts, pure cinema flight!)
    // Act 1 (new 0.00-8.27s): Low-water skyward launch climb (+14° skyward pitch!)
    const act1 = bell(t, -0.5, 0.2, 2.2, 3.8);
    // Act 2 (new 8.27-17.03s): Wide sideways crab-orbit across the harbor & bridge (-26° sideways yaw!)
    const act2 = bell(t, 2.9, 4.1, 6.0, 7.2);
    // Act 3 (new 17.03-26.28s): Low dive + silky shoulder look-back sweep (+32° reverse glance!)
    const act3Dive = bell(t, 6.8, 7.7, 8.3, 9.2);
    const act3LookBack = bell(t, 8.1, 9.1, 10.1, 11.2);
    // Act 4 (new 26.28-38.20s): High bird's-eye harbor overlook (-13° downward panoramic tilt -> levels into slow drift; fireworks keep the 1x clock!)
    const act4Overlook = bell(t, 10.4, 11.5, 13.4, 14.5);

    const choreoYaw = isFinale
      ? 0
      : act1 * 0.10 + act2 * -0.45 + act3Dive * -0.14 + act3LookBack * 0.56 + act4Overlook * -0.18;
    const choreoPitch = isFinale
      ? 0
      : act1 * 0.24 + act2 * 0.04 + act3Dive * -0.08 + act3LookBack * 0.12 + act4Overlook * -0.22;

    // Apply choreographed yaw (around world Y) & pitch (around local right) to compute true camera gaze!
    const gazeFwd = baseFwd.clone().applyAxisAngle(this._up, choreoYaw);
    const gazeRight = new THREE.Vector3().crossVectors(gazeFwd, this._up).normalize();
    gazeFwd.applyAxisAngle(gazeRight, choreoPitch).normalize();
    const gazeUp = new THREE.Vector3().crossVectors(gazeRight, gazeFwd).normalize();

    // Expressive yet comfortable cinema FPV roll (max ±18°, shifts naturally with crab-orbit & look-back!)
    const crossY = tan.z * tanAhead.x - tan.x * tanAhead.z;
    const splineBank = THREE.MathUtils.clamp(crossY * 1.85, -0.24, 0.24);
    const choreoRoll = isFinale
      ? 0
      : THREE.MathUtils.clamp(
          splineBank + act2 * -0.10 + act3Dive * 0.12 + act3LookBack * -0.15 + Math.sin(u * Math.PI * 4) * 0.03,
          -0.31,
          0.31
        );

    const baseFov = isFinale
      ? 76
      : 78 + act1 * 3.0 + act3Dive * 4.5 - act4Overlook * 2.5 + Math.abs(choreoRoll) * 4.0;

    return { pos, gazeFwd, gazeRight, gazeUp, choreoRoll, baseFov, baseRight, baseUp };
  }

  setMode(newMode) {
    if (newMode === this.mode) return;
    this.mode = newMode;
    // Leaving the host timeline aborts any 逍遥-owned module overlay. 巡航
    // keeps its own embedded module through `_crossing2027Enabled` below.
    this._moduleOverlay = false;
    // Only the page's first cruise lap auto-carries the module; once the single
    // automatic opportunity is consumed, re-entering 巡航 stays module-free.
    this._crossing2027Enabled = newMode === 'cruise' && this._crossing2027AutoPending;
    this._resetFinaleBeatPlan();
    if (newMode === 'xiaoyao') {
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.freeYaw = euler.y;
      this.freePitch = THREE.MathUtils.clamp(euler.x, -FREE_PITCH_LIMIT, FREE_PITCH_LIMIT);
      this.freeYawTarget = this.freeYaw;
      this.freePitchTarget = this.freePitch;
      this._prevFreeYaw = this.freeYaw;
      this.keyYawSmooth = 0;
      this.keyThrottleSmooth = 0;
      this.freeSpeed = FREE_SPEED_BASE;
      this.curPos.copy(this.camera.position);
      this.finaleAnchor = null;
      this.finaleBasis = null;
      this.manual2027Timer = 0;
      this.explosionShake = 0;
    } else {
      // Mouse look in 巡航 is a pure, momentary look offset. Clear any steer or
      // look offsets picked up in 逍遥 so the choreographed camera arrives on
      // its authored path and orientation, not on a stale pointer position.
      this.steerX = 0;
      this.steerY = 0;
      this.targetSteerX = 0;
      this.targetSteerY = 0;
      this.lookYawOffset = 0;
      this.lookPitchOffset = 0;
      this.targetLookYawOffset = 0;
      this.targetLookPitchOffset = 0;
      this.lookBlend = 1;
    }
  }

  // 巡航 advances the 65s show clock and fires choreographed cues; 逍遥 hands
  // the camera to free flight. 跨越2027 is not a mode: it is a module embedded in
  // a cruise lap OR invoked independently inside 逍遥 through the overlay below.
  _isShowMode() {
    return this.mode === 'cruise' || this._moduleOverlay;
  }

  // True when the current cruise lap carries the embedded 跨越2027 module: the
  // page's first cruise lap (one automatic trigger) or a lap armed manually,
  // and also while 逍遥 plays the module as its own overlay.
  isCrossing2027Lap() {
    return this._moduleOverlay || (this.mode === 'cruise' && this._crossing2027Enabled);
  }

  // Manual trigger inside 巡航: let the current lap carry the module. main.js
  // clears the sky and jumps to the module's camera lead-in; the module then
  // plays at the end of that same lap. 逍遥 uses beginCrossing2027Overlay()
  // instead and never changes the timeline.
  armCrossing2027() {
    this._crossing2027Enabled = true;
  }

  // True while 逍遥 is playing 跨越2027 as an independent module overlay. The
  // timeline stays 'xiaoyao' during this whole call; main.js uses this to pause
  // 逍遥's automatic beat fireworks without touching the mode or mouse lock.
  isModuleOverlayActive() {
    return this._moduleOverlay;
  }

  // Called by main.js when 跨越2027 is triggered inside 逍遥. Only the module
  // clock/cues/camera are activated; `mode`, the timeline UI and the Pointer
  // Lock capture stay exactly as they are. The caller then clears the sky and
  // jumps to the module's lead-in. Returns false outside 逍遥 so 巡航 keeps its
  // existing lap-embedded path.
  beginCrossing2027Overlay() {
    if (this.mode !== 'xiaoyao') return false;
    this._moduleOverlay = true;
    this._crossing2027Enabled = true;
    this.manual2027Timer = 0;
    this.finaleAnchor = null;
    this.finaleBasis = null;
    this.steerX = 0;
    this.steerY = 0;
    this.targetSteerX = 0;
    this.targetSteerY = 0;
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.targetLookYawOffset = 0;
    this.targetLookPitchOffset = 0;
    this.lookBlend = 1;
    return true;
  }

  // End of a 逍遥-hosted module overlay: the clock wraps at 65s. Drop module
  // camera state and hand the module's final camera pose back to the free-flight
  // rig. `freeSpeed` is kept; the mouse heading targets are re-aligned to the
  // camera so accumulated pointer movement during the module cannot cause a
  // snap on the first free-flight frame.
  _finishCrossing2027Overlay() {
    this._moduleOverlay = false;
    this._crossing2027Enabled = false;
    this._resetFinaleBeatPlan();
    this.manual2027Timer = 0;
    this.finaleAnchor = null;
    this.finaleBasis = null;
    this.steerX = 0;
    this.steerY = 0;
    this.targetSteerX = 0;
    this.targetSteerY = 0;
    this.lookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.targetLookYawOffset = 0;
    this.targetLookPitchOffset = 0;
    this.lookBlend = 1;

    const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    this.freeYaw = euler.y;
    this.freePitch = THREE.MathUtils.clamp(euler.x, -FREE_PITCH_LIMIT, FREE_PITCH_LIMIT);
    this.freeYawTarget = this.freeYaw;
    this.freePitchTarget = this.freePitch;
    this._prevFreeYaw = this.freeYaw;
    this.curRoll = euler.z;
    this.curPos.copy(this.camera.position);
    this.curFov = this.camera.fov;
    this.keyYawSmooth = 0;
    this.keyThrottleSmooth = 0;
  }

  // True until the single automatic first-lap embedding has been consumed (or
  // pre-empted by a manual replay). Re-entering 巡航 never re-arms it.
  isCrossing2027AutoPending() {
    return this._crossing2027AutoPending;
  }

  // Module-local clock: 0 at the countdown "5" lift-off. Negative values are the
  // camera hand-over pre-roll before local 0. Null when this lap has no module
  // plan (after the single auto trigger, later laps, or 逍遥 without an active
  // module overlay).
  getCrossing2027Time() {
    if (!this.isCrossing2027Lap() || !this._finalePlanReady) return null;
    return this.loopTime - (CROSSING_2027_START + this._finaleShift);
  }

  seedOpeningVolley() {
    const pose0 = this.getChoreographedPoseAt(0.15);
    const pFar = pose0.pos.clone().addScaledVector(pose0.gazeFwd, 275).addScaledVector(pose0.gazeRight, 58).addScaledVector(pose0.gazeUp, 28);
    this.pyro.detonate(pFar, 'chrysanthemum', 1.70, 'crimsonGold', null, true);

    const pMid = pose0.pos.clone().addScaledVector(pose0.gazeFwd, 126).addScaledVector(pose0.gazeRight, 26).addScaledVector(pose0.gazeUp, 10);
    this.pyro.detonate(pMid, 'kamuroWillow', 1.38, 'kamuroGold');

    const poseRise = this.getChoreographedPoseAt(0.65);
    const pRise = poseRise.pos.clone().addScaledVector(poseRise.gazeFwd, 124).addScaledVector(poseRise.gazeRight, -28).addScaledVector(poseRise.gazeUp, 12);
    const s1 = pRise.clone();
    s1.y = WATER_Y + 4;
    this.pyro.launchRocket(pRise, { startPos: s1, type: 'peonyRing', palette: 'sapphireCyan', scale: 1.32, flightTime: 0.60 });
  }

  setSteer(nx, ny) {
    this.targetSteerX = THREE.MathUtils.clamp(nx, -1, 1);
    this.targetSteerY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  // 逍遥 Pointer Lock mouse look: relative mouse movement accumulates into the
  // desired flight heading (right / up on screen turns / pitches right / up).
  // The xiaoyao update eases the view toward this target at cruise drag-look's
  // 6.5/s follow rate and derives the banking roll from the resulting yaw rate,
  // so the FPV camera banks and cushions turns the way it did before Pointer
  // Lock. When the mouse stops the target stops changing and the heading holds.
  addFreeLookDelta(dx, dy) {
    this.freeYawTarget -= dx * FREE_LOOK_YAW_PER_PX;
    this.freePitchTarget = THREE.MathUtils.clamp(
      this.freePitchTarget - dy * FREE_LOOK_PITCH_PER_PX,
      -FREE_PITCH_LIMIT,
      FREE_PITCH_LIMIT,
    );
  }

  addLookAroundDelta(dx, dy) {
    this.targetLookYawOffset = THREE.MathUtils.clamp(this.targetLookYawOffset - dx * 2.6, -2.85, 2.85);
    this.targetLookPitchOffset = THREE.MathUtils.clamp(this.targetLookPitchOffset - dy * 1.4, -0.75, 0.85);
  }

  resetLookAround() {
    this.targetLookYawOffset = 0;
    this.targetLookPitchOffset = 0;
  }

  setKey(key, down) {
    const k = key.toLowerCase();
    if (k in this.keys) this.keys[k] = down;
  }

  // Camera-stable cue pulse: keep the HUD/timeline pulse callback, but do not
  // kick camera shake, FOV or roll. The FPV view must stay steady.
  triggerCueHit(strength = 1.0) {
    this.onCueHit(strength);
  }

  // Light one-shot camera jolt for an actual firework detonation. This is the
  // only camera shake that remains; wind, punch and FOV/roll kicks are disabled.
  addExplosionShake(strength = 0.15) {
    if (!(strength > 0)) return;
    this.explosionShake = Math.min(0.34, this.explosionShake + strength);
  }

  // Manual single shells (mouse click / Space) and the automatic beat loop use
  // this; every shot randomly picks a style from RANDOM_TYPES and a palette
  // from RANDOM_PALS.
  fireAhead(ndcX = 0, ndcY = 0, instant = false) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const target = ray.ray.origin.clone().addScaledVector(ray.ray.direction, 120 + Math.random() * 24);
    target.y = Math.max(target.y, -8);
    const type = RANDOM_TYPES[Math.floor(Math.random() * RANDOM_TYPES.length)];
    const pal = RANDOM_PALS[Math.floor(Math.random() * RANDOM_PALS.length)];
    if (instant) {
      this.pyro.detonate(target, type, 1.38, pal, this.camera.quaternion.clone());
      this.triggerCueHit(0.55);
    } else {
      const startPos = target.clone();
      startPos.y = WATER_Y + 4;
      startPos.x += (Math.random() - 0.5) * 16;
      startPos.z += (Math.random() - 0.5) * 16;
      this.pyro.launchRocket(target, {
        startPos,
        type,
        scale: 1.40,
        palette: pal,
        flightTime: 0.48,
        facingQuat: this.camera.quaternion.clone(),
        onDetonate: () => this.triggerCueHit(0.50),
      });
    }
    return { type, palette: pal };
  }

  fireWaterfrontWave() {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const center = this.camera.position.clone().addScaledVector(forward, 146);
    center.y = Math.max(center.y + 12, 18);
    this.pyro.launchWaterfrontWave(center, right, 1.28);
    this.triggerCueHit(0.75);
  }

  // BOLD HEITI `2027` CLIMAX:
  // Placed along clean level forward axis (~72% viewport width, ZERO clipping!), saving `finaleBasis`
  // so all 6 waves of finale celebratory fireworks symmetrically frame `2027` without blocking it!
  launch2027Climax(flightTime = 0.91, isManual = false) {
    const rawFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const horizFwd = new THREE.Vector3(rawFwd.x, 0, rawFwd.z);
    if (horizFwd.lengthSq() < 0.001) horizFwd.set(0, 0, -1);
    horizFwd.normalize();
    const horizRight = new THREE.Vector3().crossVectors(horizFwd, this._up).normalize();

    const dist = 118;
    const vFovRad = THREE.MathUtils.degToRad(76);
    const visH = 2 * dist * Math.tan(vFovRad * 0.5);
    const visW = visH * Math.max(0.42, this.camera.aspect);
    const scaleByW = (visW * 0.84) / 112.0;
    const scaleByH = (visH * 0.54) / 42.0;
    const adaptiveScale = THREE.MathUtils.clamp(Math.min(scaleByW, scaleByH), 0.50, 1.80);

    const origin = this.camera.position.clone();
    // Scheduled `2027` inherits the countdown's planned sky anchor so the
    // hand-over from the countdown framing to the finale causes no jump. Manual
    // triggers (button / 2 key) keep the original camera-forward placement.
    const plannedCenter = !isManual && this._finalePlanReady ? this._getCountdownCenter() : null;
    const center = plannedCenter
      ? plannedCenter.clone()
      : origin.clone().addScaledVector(horizFwd, dist);
    if (!plannedCenter) center.y = Math.max(origin.y + 10, 34);
    this.finaleAnchor = center.clone();
    this.finaleBasis = { origin, fwd: horizFwd.clone(), right: horizRight.clone(), up: this._up.clone() };
    if (isManual) this.manual2027Timer = 5.2;

    const levelLook = new THREE.Matrix4().lookAt(origin, center, this._up);
    const levelQuat = new THREE.Quaternion().setFromRotationMatrix(levelLook);
    this.pyro.launch2027FourBeams(center, levelQuat, adaptiveScale, flightTime);
  }

  // Optional audio-clock resolver for the four fly-through crown cues.
  // Signature: (cue, loopTimeAtLaunch) -> { at: actualVisualDetonationTime } | null.
  setFlythroughBeatResolver(resolver) {
    this.flythroughBeatResolver = typeof resolver === 'function' ? resolver : null;
  }

  setPhotoHandlers(onLaunch, onBurst) {
    this.photoLaunchHandler = typeof onLaunch === 'function' ? onLaunch : null;
    this.photoBurstHandler = typeof onBurst === 'function' ? onBurst : null;
  }

  // Optional audio-clock resolver for the countdown + `2027` block.
  // Signature: (nominalBloomLoopTime, loopTimeAtPlan) ->
  //   { shift, source, accent?, beatAudioTime? } | null
  // Returning null means "no audio clock yet"; the director then uses the
  // first-lap beat-locked fallback. Returning shift 0 keeps nominal timing.
  setFinaleBeatResolver(resolver) {
    this.finaleBeatResolver = typeof resolver === 'function' ? resolver : null;
  }

  _resetFinaleBeatPlan() {
    for (const c of this.cues) {
      if (!c.finaleBeatGroup) continue;
      c.at = c.baseAt;
      c.launchT = c.baseLaunchT;
    }
    this._finalePlanReady = false;
    this._finaleShift = 0;
    this._countdownCenter = null;
    this.lastFinalePlan = null;
  }

  _prepareFinaleBeatPlan() {
    if (this._finalePlanReady || !this.isCrossing2027Lap()) return;
    this._finalePlanReady = true;
    // The module is now actually starting (auto on the first lap, or manual).
    // Consume the single automatic opportunity so leaving mid-module can never
    // re-arm it on a later timeline re-entry.
    this._crossing2027AutoPending = false;

    // The resolver's nominal target is the 2027 formation (成字), not its
    // launch: the shift is applied to the whole module so the formation lands
    // on the selected strong beat while the 0.72s ascent stays ahead of it.
    const resolved = this.finaleBeatResolver
      ? this.finaleBeatResolver(CROSSING_2027_BLOOM_AT, this.loopTime)
      : null;
    const hasBeatShift = !!resolved && Number.isFinite(resolved.shift);
    const shift = hasBeatShift
      ? THREE.MathUtils.clamp(resolved.shift, -FINALE_BEAT_MAX_EARLY, FINALE_BEAT_MAX_SHIFT)
      : FINALE_BEAT_FALLBACK_SHIFT;

    for (const c of this.cues) {
      if (!c.finaleBeatGroup) continue;
      c.at = c.baseAt + shift;
      c.launchT = c.baseLaunchT + shift;
    }
    this._finaleShift = shift;
    this._countdownCenter = null;

    const round3 = (v) => Math.round(v * 1000) / 1000;
    const group = this.cues.filter((c) => c.finaleBeatGroup);
    this.lastFinalePlan = {
      module: CROSSING_2027_NAME,
      moduleStart: round3(CROSSING_2027_START + shift),
      moduleEnd: LOOP_DURATION,
      moduleDuration: round3(LOOP_DURATION - (CROSSING_2027_START + shift)),
      shift: round3(shift),
      source: hasBeatShift ? resolved.source || 'beat' : 'fallback',
      accent: hasBeatShift && Number.isFinite(resolved.accent) ? Math.round(resolved.accent * 100) / 100 : 0,
      beatAudioTime: hasBeatShift && Number.isFinite(resolved.beatAudioTime)
        ? round3(resolved.beatAudioTime)
        : null,
      loopTimeAtPlan: round3(this.loopTime),
      cues: group.map((c) => ({
        kind: c.countdownDigit
          ? `digit${c.countdownDigit}`
          : c.launch4Beams2027
            ? 'launch2027'
            : c.finaleShaku
              ? 'shaku'
              : 'punch',
        at: round3(c.at),
        launchT: round3(c.launchT),
      })),
    };
  }

  // All countdown numerals sit at the same sky position that the 2027 display
  // will occupy, so 5 → 4 → 3 → 2 → 1 builds toward the final sign in one place.
  _getCountdownCenter() {
    if (!this._countdownCenter) {
      // `2027` is anchored from its formation pose after the optional beat
      // shift, so sample the countdown center from that same moment.
      const pose = this.getChoreographedPoseAt(CROSSING_2027_BLOOM_AT + this._finaleShift);
      const fwd = new THREE.Vector3(pose.gazeFwd.x, 0, pose.gazeFwd.z);
      if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, -1);
      fwd.normalize();
      const center = pose.pos.clone().addScaledVector(fwd, 118);
      center.y = Math.max(pose.pos.y + 10, 34);
      this._countdownCenter = center;
    }
    return this._countdownCenter;
  }

  _launchCountdownDigit(c, flight, onDetonate = null) {
    const center = this._getCountdownCenter();
    const pose = this.getChoreographedPoseAt(c.at);
    const facing = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(pose.pos, center, this._up)
    );

    // Keep every numeral the same apparent size even as the camera approaches.
    const dist = pose.pos.distanceTo(center);
    const vFovRad = THREE.MathUtils.degToRad(76);
    const baseVisH = 2 * 118 * Math.tan(vFovRad * 0.5);
    const baseVisW = baseVisH * Math.max(0.42, this.camera.aspect);
    const baseScale = THREE.MathUtils.clamp(
      Math.min((baseVisH * 0.48) / 31, (baseVisW * 0.72) / 24),
      1.6,
      3.8
    );
    const scale = baseScale * (dist / 118);

    const startPos = center.clone();
    startPos.y = WATER_Y + 4;
    this.pyro.launchRocket(center, {
      startPos,
      type: 'countdownDigit',
      scale,
      palette: 'kamuroGold',
      flightTime: flight || 0.68,
      facingQuat: facing,
      countdownDigit: c.countdownDigit,
      // Reuse the `2027` white-beam ascent styling so the countdown rocket
      // and its numeral feel like the same firework family.
      isBeam2027: true,
      onDetonate,
    });
  }

  _launchCue(c, customFlight = null, customDetonationTime = null) {
    const flight = customFlight !== null ? customFlight : c.flight;

    // PHOTO FIREWORK: a real rocket climbs from the waterline to a sky target. At
    // arrival the rocket does not detonate a normal shell; the photo star renderer
    // takes over and bursts into the image. The target is derived from the exact
    // camera pose at the beat, like the countdown numerals.
    if (c.photo !== undefined) {
      const photoIndex = c.photo;
      const pose = this.getChoreographedPoseAt(customDetonationTime !== null ? customDetonationTime : c.at);
      const target = pose.pos
        .clone()
        .addScaledVector(pose.gazeFwd, c.dist || 126)
        .addScaledVector(pose.gazeRight, c.lat || 0)
        .addScaledVector(pose.gazeUp, c.up !== undefined ? c.up : 16);
      target.y = Math.max(target.y, 18);

      const startPos = target.clone();
      startPos.y = WATER_Y + 4;
      if (c.startShift) startPos.addScaledVector(pose.gazeRight, c.startShift);
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(pose.pos, target, this._up)
      );

      // The launch handler runs before the rocket is created so the sky cleanup can
      // fade any previous embers without touching this new rocket's tail.
      if (this.photoLaunchHandler) this.photoLaunchHandler(photoIndex, c.at);
      this.pyro.launchRocket(target, {
        startPos,
        type: 'chrysanthemum',
        scale: 1.0,
        palette: 'titaniumWhite',
        flightTime: flight || 0.36,
        facingQuat: facing,
        curveArcX: c.curveArcX !== undefined ? c.curveArcX : 0,
        // Share the countdown's white-beam ascent so photo shells read as the same
        // pyrotechnic family as the 5→1 numerals, but skip the ordinary burst.
        isBeam2027: true,
        skipBurst: true,
        onDetonate: () => {
          if (this.photoBurstHandler) this.photoBurstHandler(photoIndex, target, facing);
        },
      });
      return;
    }

    if (c.launch4Beams2027) {
      this.launch2027Climax(flight || 0.91, false);
      return;
    }
    if (c.punchOnly2027) {
      this.triggerCueHit(c.punch || 1.15);
      return;
    }

    const onPunchDetonate = c.heavy ? () => this.triggerCueHit(c.punch || 0.85) : null;

    if (c.countdownDigit) {
      this._launchCountdownDigit(c, flight, onPunchDetonate);
      return;
    }

    // JAPANESE SHAKU-DAMA (满屏尺玉二次点亮) blooming behind `2027` aligned squarely to the viewport!
    if (c.finaleShaku) {
      const b = this.finaleBasis || {
        origin: this.camera.position.clone(),
        fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        up: this._up.clone(),
      };
      const pos = b.origin
        .clone()
        .addScaledVector(b.fwd, c.dist || 184)
        .addScaledVector(b.right, c.lat || 0)
        .add(new THREE.Vector3(0, (c.up || 6) + 12, 0));
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(b.origin, b.origin.clone().addScaledVector(b.fwd, 235), this._up)
      );
      const startPos = pos.clone();
      startPos.y = WATER_Y + 4;
      this.pyro.launchRocket(pos, {
        startPos,
        type: 'shakuDama',
        scale: c.scale || 1.38,
        palette: 'kamuroGold',
        flightTime: flight || 0.72,
        facingQuat: facing,
        onDetonate: onPunchDetonate,
      });
      return;
    }

    // CELEBRATORY FINALE WAVES (Left Flank + Right Mirror Flank + Distant Skyline Center!)
    // Used around `2027` and, on module-free laps, as the replacement finale. Follow
    // the real portrait aspect so the pair still sits inside a phone's narrow frame.
    if (c.finaleFlank) {
      const b = this.finaleBasis || {
        origin: this.camera.position.clone(),
        fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        up: this._up.clone(),
      };
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(b.origin, b.origin.clone().addScaledVector(b.fwd, 180), this._up)
      );

      const spawnFlank = (dist, lat, up, type, pal, scale, fDelay = 0, isDist = false, cb = null) => {
        const pos = b.origin
          .clone()
          .addScaledVector(b.fwd, dist)
          .addScaledVector(b.right, lat)
          .add(new THREE.Vector3(0, up + 26, 0));
        pos.y = Math.max(pos.y, -28);
        const startPos = pos.clone();
        startPos.y = WATER_Y + 4;
        startPos.addScaledVector(b.right, lat * 0.14);
        this.pyro.launchRocket(pos, {
          startPos,
          type,
          scale,
          palette: pal,
          flightTime: Math.max(0.15, (flight || 0.72) + fDelay),
          isDistant: isDist,
          facingQuat: facing.clone(),
          curveArcX: lat * 0.08,
          onDetonate: cb,
        });
      };

      const aspectSpan = THREE.MathUtils.clamp(this.camera.aspect, 0.42, 1.45);
      const flankLat = (c.lat || -94) * aspectSpan;
      spawnFlank(c.dist || 240, flankLat, c.up || 30, c.type || 'chrysanthemum', c.pal || 'kamuroGold', c.scale || 1.28, 0, true, onPunchDetonate);
      if (c.mirrorLat !== undefined) {
        spawnFlank(c.dist || 240, c.mirrorLat * aspectSpan, (c.up || 30) + 2, c.mirrorType || c.type || 'chrysanthemum', c.mirrorPal || 'titaniumWhite', c.scale || 1.28, 0.04, true, null);
      }
      if (c.centerFar) {
        spawnFlank(
          c.centerFar.dist || 305,
          c.centerFar.lat || 0,
          c.centerFar.up !== undefined ? c.centerFar.up : -16,
          c.centerFar.type || 'chrysanthemum',
          c.centerFar.pal || 'kamuroGold',
          c.centerFar.scale || 1.15,
          0.06,
          true,
          null
        );
      }
      return;
    }

    // Place firework strictly inside the camera's CHOREOGRAPHED multi-angle frame AT `c.at`!
    const poseTime = customDetonationTime !== null ? customDetonationTime : c.at;
    const pose = this.getChoreographedPoseAt(poseTime);
    const facing = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(pose.pos, pose.pos.clone().addScaledVector(pose.gazeFwd, 120), this._up)
    );
    // The restored module-free pair shells use the original wide lateral offsets
    // on landscape screens. On a phone's narrow frame those offsets would land
    // outside the viewport, so pull only those replacement cues inward by aspect.
    const lateralScale =
      c.moduleFreeOnly && this.camera.aspect < 0.9
        ? THREE.MathUtils.clamp(this.camera.aspect / 1.1, 0.42, 1.0)
        : 1;

    if (c.isDistant) {
      const farPos = pose.pos
        .clone()
        .addScaledVector(pose.gazeFwd, c.dist || 295)
        .addScaledVector(pose.gazeRight, (c.lat || 0) * lateralScale)
        .addScaledVector(pose.gazeUp, c.up || 32);
      farPos.y = Math.max(farPos.y, 12);
      const farStart = farPos.clone();
      farStart.y = WATER_Y + 4;
      this.pyro.launchRocket(farPos, {
        startPos: farStart,
        type: c.type || 'chrysanthemum',
        scale: c.scale || 1.72,
        palette: c.pal || 'kamuroGold',
        flightTime: flight || 0.74,
        isDistant: true,
        facingQuat: facing,
      });
      return;
    }

    const pos = pose.pos
      .clone()
      .addScaledVector(pose.gazeFwd, c.dist || 128)
      .addScaledVector(pose.gazeRight, (c.lat || 0) * lateralScale)
      .addScaledVector(pose.gazeUp, c.up !== undefined ? c.up : 10);
    pos.y = c.allowLow ? Math.max(pos.y, WATER_Y + 42) : Math.max(pos.y, 6);

    if (c.waterfrontWave) {
      this.pyro.launchWaterfrontWave(pos, pose.gazeRight, c.scale || 1.28);
      if (onPunchDetonate) {
        const punchStart = pos.clone();
        punchStart.y = WATER_Y + 4;
        this.pyro.launchRocket(pos, {
          startPos: punchStart,
          visualOnly: true,
          flightTime: flight || 0.54,
          onDetonate: onPunchDetonate,
        });
      }
      return;
    }

    const startPos = pos.clone();
    startPos.y = WATER_Y + 4;
    if (c.startShift) startPos.addScaledVector(pose.gazeRight, c.startShift * lateralScale);

    this.pyro.launchRocket(pos, {
      startPos,
      type: c.type,
      scale: c.scale,
      palette: c.pal,
      flightTime: flight || 0.74,
      facingQuat: facing.clone(),
      curveArcX: (c.lat || 0) * lateralScale * 0.14,
      onDetonate: onPunchDetonate,
    });

    if (c.twinType) {
      const twinLat = (c.twinLat !== undefined ? c.twinLat : -(c.lat || 32)) * lateralScale;
      const twinPos = pose.pos
        .clone()
        .addScaledVector(pose.gazeFwd, (c.dist || 128) + 12)
        .addScaledVector(pose.gazeRight, twinLat)
        .addScaledVector(pose.gazeUp, (c.up || 10) + 4);
      twinPos.y = Math.max(twinPos.y, 8);
      const twinStart = twinPos.clone();
      twinStart.y = WATER_Y + 4;
      twinStart.addScaledVector(pose.gazeRight, (twinLat > 0 ? 12 : -12) * lateralScale);
      this.pyro.launchRocket(twinPos, {
        startPos: twinStart,
        type: c.twinType,
        scale: c.scale * 0.94,
        palette: c.twinPal || 'kamuroGold',
        flightTime: (flight || 0.74) + 0.03,
        facingQuat: facing.clone(),
        curveArcX: twinLat * 0.12,
      });
    }

    if (c.thirdType) {
      const thirdLat = (c.thirdLat !== undefined ? c.thirdLat : 36) * lateralScale;
      const thirdPos = pose.pos
        .clone()
        .addScaledVector(pose.gazeFwd, (c.dist || 128) + 16)
        .addScaledVector(pose.gazeRight, thirdLat)
        .addScaledVector(pose.gazeUp, (c.up || 10) + 5);
      thirdPos.y = Math.max(thirdPos.y, 8);
      const thirdStart = thirdPos.clone();
      thirdStart.y = WATER_Y + 4;
      thirdStart.addScaledVector(pose.gazeRight, (thirdLat > 0 ? 14 : -14) * lateralScale);
      this.pyro.launchRocket(thirdPos, {
        startPos: thirdStart,
        type: c.thirdType,
        scale: c.scale * 0.92,
        palette: c.thirdPal || 'sakuraRose',
        flightTime: (flight || 0.74) + 0.06,
        facingQuat: facing.clone(),
        curveArcX: thirdLat * 0.12,
      });
    }

    if (c.far) {
      const farPos = pose.pos
        .clone()
        .addScaledVector(pose.gazeFwd, c.far.dist || 295)
        .addScaledVector(pose.gazeRight, (c.far.lat || 60) * lateralScale)
        .addScaledVector(pose.gazeUp, c.far.up || 32);
      farPos.y = Math.max(farPos.y, 12);
      const farStart = farPos.clone();
      farStart.y = WATER_Y + 4;
      this.pyro.launchRocket(farPos, {
        startPos: farStart,
        type: c.far.type || 'chrysanthemum',
        scale: c.far.scale || 1.72,
        palette: c.far.pal || 'kamuroGold',
        flightTime: (flight || 0.74) + 0.04,
        isDistant: true,
        facingQuat: facing.clone(),
      });
    }
  }

  _launchCueWithBeatSync(c, fallbackFlight = null) {
    let snapped = null;
    if (c.type === 'flyThroughCrown' && this.flythroughBeatResolver) {
      snapped = this.flythroughBeatResolver(c, this.loopTime);
    }
    if (snapped && Number.isFinite(snapped.at)) {
      const flight = snapped.at - this.loopTime;
      // Keep a visible rocket ascent; this guard only rejects entries that became
      // stale because a low-FPS frame fired well past the nominal launch time.
      if (flight >= 0.08 && flight <= 2.6) {
        this._launchCue(c, flight, snapped.at);
        return;
      }
    }
    this._launchCue(c, fallbackFlight);
  }

  jumpTo(tSec) {
    this.loopTime = ((tSec % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
    this.prevLoopTime = this.loopTime;
    this.firedInCycle.clear();
    this.manual2027Timer = 0;
    this._resetFinaleBeatPlan();
    if (this.isCrossing2027Lap() && this.loopTime >= FINALE_PLAN_START) {
      this._prepareFinaleBeatPlan();
    }

    this.update(0, 0.016, 1.0, false, false, true, true);

    if (this._isShowMode()) {
      this.cues.forEach((c, idx) => {
        if (c.finaleBeatGroup && !this.isCrossing2027Lap()) return;
        if (c.moduleFreeOnly && this.isCrossing2027Lap()) return;
        if (c.at < this.loopTime - 0.08) {
          this.firedInCycle.add(idx);
        } else if (c.launchT <= this.loopTime && c.at > this.loopTime) {
          this.firedInCycle.add(idx);
          const rem = Math.max(0.10, c.at - this.loopTime);
          this._launchCueWithBeatSync(c, rem);
        }
      });
    }
  }

  update(elapsed, dt, speedMul = 1.0, snap = false, skipCues = false) {
    this.prevLoopTime = this.loopTime;

    if (!snap && this._isShowMode()) {
      this.loopTime += dt * speedMul;
      if (this.loopTime >= LOOP_DURATION) {
        this.loopTime -= LOOP_DURATION;
        this.firedInCycle.clear();
        this._resetFinaleBeatPlan();
        // The first lap's end is the one automatic 跨越2027 embedding; later
        // cruise laps keep the same 65s loop but never auto-play the module.
        this._crossing2027Enabled = false;
        this._crossing2027AutoPending = false;
        // 逍遥-hosted module overlay: the module END is the end of this wrap.
        // Hand the camera back to free flight before the camera branch below.
        if (this._moduleOverlay) this._finishCrossing2027Overlay();
      }
      if (this.isCrossing2027Lap() && !this._finalePlanReady && this.loopTime >= FINALE_PLAN_START) {
        this._prepareFinaleBeatPlan();
      }
    }

    if (this.manual2027Timer > 0) this.manual2027Timer = Math.max(0, this.manual2027Timer - dt);
    this.inVocalSlowMo = this.mode === 'cruise' && this.loopTime >= VOCAL_SLOWMO_START && this.loopTime < VOCAL_SLOWMO_END;
    this.explosionShake = Math.max(0, this.explosionShake - dt * 1.6);

    this.steerX = THREE.MathUtils.lerp(this.steerX, this.targetSteerX, Math.min(1, dt * 5.2));
    this.steerY = THREE.MathUtils.lerp(this.steerY, this.targetSteerY, Math.min(1, dt * 5.2));
    this.lookYawOffset = THREE.MathUtils.lerp(this.lookYawOffset, this.targetLookYawOffset, Math.min(1, dt * 6.5));
    this.lookPitchOffset = THREE.MathUtils.lerp(this.lookPitchOffset, this.targetLookPitchOffset, Math.min(1, dt * 6.5));

    // Camera stabilization: no procedural wind tremor, punch kicks or FOV/roll
    // impulses. The only remaining shake is the light one-shot jolt registered
    // at actual firework detonations (explosionShake).
    const loopReturnP =
      this._isShowMode() && !snap && this.manual2027Timer <= 0 && this.loopTime >= LOOP_RETURN_START
        ? smootherstep((this.loopTime - LOOP_RETURN_START) / (LOOP_DURATION - LOOP_RETURN_START))
        : 0;
    const shakeAmp = this.explosionShake;
    const sx = shakeAmp > 0.0005
      ? (Math.sin(elapsed * 43.0) + Math.cos(elapsed * 67.0) * 0.55 + Math.sin(elapsed * 19.0) * 0.35) * shakeAmp
      : 0;
    const sy = shakeAmp > 0.0005
      ? (Math.cos(elapsed * 49.0) + Math.sin(elapsed * 73.0) * 0.55 + Math.cos(elapsed * 23.0) * 0.35) * shakeAmp
      : 0;
    const shakeRoll = shakeAmp > 0.0005 ? Math.sin(elapsed * 37.0) * shakeAmp * 0.012 : 0;

    if (this.mode === 'xiaoyao' && !this._moduleOverlay) {
      const prevFreeYaw = this._prevFreeYaw;
      const keyYawTarget = (this.keys.a ? 1 : 0) - (this.keys.d ? 1 : 0);
      const throttleTarget = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
      // A/D yaw keys are filtered at the same follow rate as the mouse look so
      // keyboard turns ease in and out instead of changing angular velocity
      // abruptly. Steady-state turn rate is unchanged. W/S drive the forward
      // speed throttle below instead of pitch.
      const keyEase = 1 - Math.exp(-dt * VIEW_FOLLOW_RATE);
      this.keyYawSmooth += (keyYawTarget - this.keyYawSmooth) * keyEase;
      const yawInput = THREE.MathUtils.clamp(-this.steerX * 1.15 + this.keyYawSmooth * 0.9, -1.2, 1.2);
      const pitchInput = THREE.MathUtils.clamp(this.steerY * 0.95, -1.0, 1.0);

      // Rate-based steering: smoothed A/D input / touch pointer steering.
      const steerYaw = yawInput * 1.35 * dt;
      const steerPitch = pitchInput * 0.95 * dt;
      this.freeYaw += steerYaw;
      this.freePitch = THREE.MathUtils.clamp(
        this.freePitch + steerPitch,
        -FREE_PITCH_LIMIT,
        FREE_PITCH_LIMIT,
      );
      // Keep the eased Pointer Lock target in step with that steering; only
      // relative mouse movement changes the target separately (addFreeLookDelta).
      this.freeYawTarget += steerYaw;
      this.freePitchTarget = THREE.MathUtils.clamp(
        this.freePitchTarget + steerPitch,
        -FREE_PITCH_LIMIT,
        FREE_PITCH_LIMIT,
      );

      // Pointer Lock relative look: ease toward the accumulated mouse target at
      // the same 6.5/s follow rate cruise uses for its drag-look offset, so the
      // view turns with the cushioned FPV feel instead of snapping.
      const lookEase = 1 - Math.exp(-dt * VIEW_FOLLOW_RATE);
      this.freeYaw += (this.freeYawTarget - this.freeYaw) * lookEase;
      this.freePitch = THREE.MathUtils.clamp(
        this.freePitch + (this.freePitchTarget - this.freePitch) * lookEase,
        -FREE_PITCH_LIMIT,
        FREE_PITCH_LIMIT,
      );

      // Banking roll from the actual yaw rate. The original steer law was
      // roll = yawInput * 0.45 with yawRate = yawInput * 1.35, i.e.
      // roll = yawRate * 0.333; using the measured yaw rate keeps that exact
      // behaviour for keys / touch and extends the same bank to Pointer Lock.
      const yawRate = dt > 1e-6 ? (this.freeYaw - prevFreeYaw) / dt : 0;
      this._prevFreeYaw = this.freeYaw;

      // W/S forward-speed throttle. The speed integrates a smoothed +/-1 input
      // so press/release eases in; W stops at FREE_SPEED_MAX and S stops at
      // FREE_SPEED_MIN (the clamp makes both caps hold exactly). Releasing the
      // keys leaves the current speed unchanged.
      const throttleEase = 1 - Math.exp(-dt * VIEW_FOLLOW_RATE);
      this.keyThrottleSmooth += (throttleTarget - this.keyThrottleSmooth) * throttleEase;
      this.freeSpeed = THREE.MathUtils.clamp(
        this.freeSpeed + this.keyThrottleSmooth * FREE_SPEED_ACCEL * dt,
        FREE_SPEED_MIN,
        FREE_SPEED_MAX,
      );

      const targetRoll = THREE.MathUtils.clamp(yawRate * 0.3333, -0.55, 0.55) + shakeRoll;
      const rollEase = 1 - Math.exp(-dt * ROLL_FOLLOW_RATE);
      this.curRoll = THREE.MathUtils.lerp(this.curRoll, targetRoll, rollEase);

      const euler = new THREE.Euler(this.freePitch, this.freeYaw, this.curRoll, 'YXZ');
      this._q.setFromEuler(euler);
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this._q).normalize();

      this.curPos.addScaledVector(forward, this.freeSpeed * dt);
      this.curPos.y = THREE.MathUtils.clamp(this.curPos.y, FREE_FLIGHT_Y_MIN, FREE_FLIGHT_Y_MAX);
      const horizR = Math.hypot(this.curPos.x, this.curPos.z);
      if (horizR > FREE_FLIGHT_RADIUS) {
        this.curPos.x *= FREE_FLIGHT_RADIUS / horizR;
        this.curPos.z *= FREE_FLIGHT_RADIUS / horizR;
      }

      const desiredFov = 78;
      this.curFov = THREE.MathUtils.lerp(this.curFov, desiredFov, Math.min(1, dt * 8.0));

      this.camera.position.set(this.curPos.x + sx, this.curPos.y + sy, this.curPos.z);
      this.camera.quaternion.copy(this._q);
    } else {
      // The 2027 beams lift off before the nominal 59.0s formation, so start the
      // finale camera treatment at the actual 2027 launch time. This keeps the
      // anchor/basis from the launch alive through the earlier ascent and
      // formation; the gentle push-in itself still starts at the formation.
      const finaleLap = this.isCrossing2027Lap();
      const finaleGate = Math.min(FINALE_START, CROSSING_2027_LAUNCH_AT) + (this._finaleShift || 0);
      const isFinale = this.manual2027Timer > 0 || (finaleLap && this.loopTime >= finaleGate);
      if (!isFinale) {
        this.finaleAnchor = null;
        this.finaleBasis = null;
      }

      // Smoothly hand the camera over to the same fixed forward framing used by
      // `2027`: aim at the planned sky anchor, level the horizon and fade out
      // manual look/steer. It settles before numeral 5, then holds through the
      // countdown and hands over to the finale at the exact same anchor.
      const countdownCamEnd = 54.0 + this._finaleShift - COUNTDOWN_CAMERA_LOCK_LEAD;
      const countdownCameraActive =
        finaleLap &&
        this._finalePlanReady &&
        this.manual2027Timer <= 0 &&
        !this.finaleAnchor &&
        this.loopTime >= FINALE_PLAN_START;
      const countdownLockP =
        countdownCameraActive && this.loopTime >= COUNTDOWN_CAMERA_START
          ? smootherstep(
              THREE.MathUtils.clamp(
                (this.loopTime - COUNTDOWN_CAMERA_START) /
                  Math.max(0.25, countdownCamEnd - COUNTDOWN_CAMERA_START),
                0,
                1
              )
            )
          : 0;

      const pose = this.getChoreographedPoseAt(this.loopTime);

      let desiredPos;
      if (isFinale && this.finaleAnchor) {
        desiredPos = this.manual2027Timer > 0 ? this.curPos.clone() : pose.pos.clone();
        if (this.loopTime >= FINALE_START && this.finaleBasis) {
          // Gentle emotional slow push-in toward `2027` (never shrinks away on 2K/4K screens!)
          const dtFin = Math.max(0, this.loopTime - FINALE_START);
          desiredPos.addScaledVector(this.finaleBasis.fwd, dtFin * 1.6);
          desiredPos.addScaledVector(this.finaleBasis.right, Math.sin(dtFin * 0.52) * 6.5);
        }
      } else {
        desiredPos = pose.pos.clone().addScaledVector(pose.baseRight, this.steerX * 6.0);
        desiredPos.y += this.steerY * 3.5;
      }

      let desiredLook;
      if (isFinale && this.finaleAnchor) {
        desiredLook = this.finaleAnchor.clone().add(new THREE.Vector3(0, -14.0, 0));
      } else {
        desiredLook = desiredPos
          .clone()
          .addScaledVector(pose.gazeFwd, 120)
          .addScaledVector(pose.gazeRight, this.steerX * 9.0)
          .addScaledVector(pose.gazeUp, this.steerY * 6.5);
      }

      if (countdownLockP > 0) {
        desiredPos.lerp(pose.pos, countdownLockP);
        const countdownLook = this._getCountdownCenter().clone().add(new THREE.Vector3(0, -14.0, 0));
        desiredLook.lerp(countdownLook, countdownLockP);
      }

      const normalRoll = pose.choreoRoll - this.steerX * 0.12 + shakeRoll;
      const desiredRoll = isFinale ? shakeRoll : THREE.MathUtils.lerp(normalRoll, shakeRoll, countdownLockP);
      const slowFovPull = this.inVocalSlowMo ? -5.0 : 0;
      const desiredFov = pose.baseFov + slowFovPull;
      let finalRoll = desiredRoll;
      let finalFov = desiredFov;

      if (loopReturnP > 0) {
        // Blend the fixed 2027 framing into the next lap's 0s opening pose. The
        // module ends with the lap, so there is no separate module loop target;
        // easing is C2-continuous at both ends, so neither the swing out of 2027
        // nor the hand-off into the next lap starts with a jerk.
        const openPose = this.getChoreographedPoseAt(0);
        const openPos = openPose.pos.clone().addScaledVector(openPose.baseRight, this.steerX * 6.0);
        openPos.y += this.steerY * 3.5;
        const openLook = openPos
          .clone()
          .addScaledVector(openPose.gazeFwd, 120)
          .addScaledVector(openPose.gazeRight, this.steerX * 9.0)
          .addScaledVector(openPose.gazeUp, this.steerY * 6.5);
        const openRoll = openPose.choreoRoll - this.steerX * 0.12 + shakeRoll;
        const openFov = openPose.baseFov + slowFovPull;
        desiredPos.lerp(openPos, loopReturnP);
        desiredLook.lerp(openLook, loopReturnP);
        finalRoll = THREE.MathUtils.lerp(desiredRoll, openRoll, loopReturnP);
        finalFov = THREE.MathUtils.lerp(desiredFov, openFov, loopReturnP);
      }

      const k = snap ? 1 : Math.min(1, dt * 5.8);
      this.curPos.lerp(desiredPos, k);
      this.curLook.lerp(desiredLook, snap ? 1 : Math.min(1, dt * 6.5));
      this.curRoll = THREE.MathUtils.lerp(this.curRoll, finalRoll, snap ? 1 : Math.min(1, dt * 5.8));
      this.curFov = THREE.MathUtils.lerp(this.curFov, finalFov, snap ? 1 : Math.min(1, dt * 8.5));

      this.camera.position.set(this.curPos.x + sx, this.curPos.y + sy, this.curPos.z);
      this._mat.lookAt(this.camera.position, this.curLook, this._up);
      this._q.setFromRotationMatrix(this._mat);
      this.camera.quaternion.copy(this._q);

      const lookBlend = isFinale ? loopReturnP : 1 - countdownLockP;
      this.lookBlend = lookBlend;
      const applyLookYaw = this.lookYawOffset * lookBlend;
      const applyLookPitch = this.lookPitchOffset * lookBlend;
      if (Math.abs(applyLookYaw) > 0.002 || Math.abs(applyLookPitch) > 0.002) {
        this.camera.rotateY(applyLookYaw);
        this.camera.rotateX(applyLookPitch);
      }
      this.camera.rotateZ(this.curRoll);
    }

    if (Math.abs(this.camera.fov - this.curFov) > 0.04) {
      this.camera.fov = this.curFov;
      this.camera.updateProjectionMatrix();
    }

    if (skipCues || !this._isShowMode()) return;

    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i];
      if (c.finaleBeatGroup && !this.isCrossing2027Lap()) continue;
      if (c.moduleFreeOnly && this.isCrossing2027Lap()) continue;
      if (!this.firedInCycle.has(i) && this.loopTime >= c.launchT && (this.loopTime - c.launchT < 0.40 || this.prevLoopTime <= c.launchT)) {
        this.firedInCycle.add(i);
        this._launchCueWithBeatSync(c);
      }
    }
  }
}
