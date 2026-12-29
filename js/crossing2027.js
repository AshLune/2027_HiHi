// 跨越2027 — a self-contained pyrotechnic time module, NOT a timeline.
//
// Module local time 0 is the instant the countdown rocket "5" lifts off. The
// module owns only the 5 → 4 → 3 → 2 → 1 numerals and `2027` (four light beams
// → bold 2027 → golden Shaku-dama → closing punch). It is embedded at the end
// of 巡航's first lap only; the bottom-right trigger replays it at that same
// embedded position. Nothing here is a separate selectable timeline.
//
// The times below are nominal 65s cruise-loop seconds before the shared audio
// shift. That plan moves the whole module (including local 0) by -0.45 to
// +0.65s so the 2027 bloom lands on the BGM's climax drop (with a fallback to
// launch-on-strong-beat); the 65s lap boundary never moves.

export const CROSSING_2027_NAME = '跨越2027';

// Nominal landing of module local 0 in the 65s cruise loop. Numeral 5 detonates
// at 54.00s after a 0.68s ascent, so its rocket leaves the water at 54.00 - 0.68.
export const CROSSING_2027_START = 53.32;

// Module-local 6.40s is the moment the bold 2027 display fully forms — the
// "bloom" that the audio resolver locks to the music's climax. It corresponds
// to nominal cruise 59.72s before the shared shift.
export const CROSSING_2027_BLOOM_LOCAL = 6.4;
export const CROSSING_2027_BLOOM_AT = CROSSING_2027_START + CROSSING_2027_BLOOM_LOCAL;

// Cruise camera hand-over pre-roll: the embedding starts easing toward the
// module framing at 52.50s, 0.82s before module local 0. This is camera work
// belonging to the cruise embedding; the module's own clock still starts at 0
// when numeral 5 lifts off.
export const CROSSING_2027_LEAD_IN = 52.5;

// The module ends with the 65s cruise lap. Its last firework cue closes at
// module-relative 7.353s; the rest is the 2027 afterglow and the normal cruise
// return. Nominal duration from local 0 to the lap boundary is 11.68s.
export const CROSSING_2027_END = 65.0;
export const CROSSING_2027_DURATION = CROSSING_2027_END - CROSSING_2027_START;

const round3 = (v) => Math.round(v * 1000) / 1000;

// Authored in MODULE time: 0 = numeral 5 lift-off. `launchIn` is the local
// lift-off and `atIn` is the local detonation. The 1s cadence and the 1s gap
// between numeral 1's detonation and the 2027 lift-off are preserved exactly.
const LOCAL_CUES = [
  { launchIn: 0.0, atIn: 0.68, flight: 0.68, countdownDigit: 5, heavy: true, punch: 0.55 },
  { launchIn: 1.0, atIn: 1.68, flight: 0.68, countdownDigit: 4, heavy: true, punch: 0.55 },
  { launchIn: 2.0, atIn: 2.68, flight: 0.68, countdownDigit: 3, heavy: true, punch: 0.55 },
  { launchIn: 3.0, atIn: 3.68, flight: 0.68, countdownDigit: 2, heavy: true, punch: 0.55 },
  { launchIn: 4.0, atIn: 4.68, flight: 0.68, countdownDigit: 1, heavy: true, punch: 0.55 },
  // Four light beams lift off at local 5.68s, exactly 1.00s after numeral 1's
  // local detonation, and form the bold `2027` at local 6.40s (the bloom).
  { launchIn: 5.68, atIn: CROSSING_2027_BLOOM_LOCAL, flight: 0.72, launch4Beams2027: true },
  { launchIn: 6.44, atIn: 6.44, flight: 0, punchOnly2027: true, heavy: true, punch: 1.15 },
  // Closing Shaku-dama: its rocket launches at local 6.223s and detonates at
  // local 6.943s, behind the 2027 display (0.543s after the bloom). The final
  // punch sits 0.953s after the bloom: when the bloom is locked to the climax
  // drop at 60.18s, the Shaku-dama blooms just before the 60.79s full-band peak
  // and this punch lands on the following strong beat at ~61.14s.
  { launchIn: 6.223, atIn: 6.943, flight: 0.72, finaleShaku: true, dist: 184, lat: 0, up: 6, scale: 1.48 },
  { launchIn: 7.353, atIn: 7.353, flight: 0, punchOnly2027: true, heavy: true, punch: 1.15 },
];

// Integrate the module-local cues into the 65s loop. `at` / `launchT` are the
// nominal (pre-beat-shift) loop times consumed by FPVDroneDirector;
// `moduleAt` / `moduleLaunch` preserve the module-local clock for diagnostics
// and for any host that wants to embed the block at a different offset.
export const CROSSING_2027_CUES = LOCAL_CUES.map((c) => ({
  ...c,
  module: CROSSING_2027_NAME,
  at: round3(CROSSING_2027_START + c.atIn),
  launchT: round3(CROSSING_2027_START + c.launchIn),
  moduleAt: round3(c.atIn),
  moduleLaunch: round3(c.launchIn),
}));
