// 跨越2027 — a self-contained pyrotechnic time module, NOT a timeline.
//
// Module local time 0 is the instant the countdown rocket "5" lifts off. The
// module owns only the 5 → 4 → 3 → 2 → 1 numerals and `2027` (four light beams
// → bold 2027 → golden Shaku-dama → closing punch). 巡航 embeds it at the end of
// its first lap; the bottom-right trigger / G replays it at that same embedded
// position. 逍遥 can also invoke this module independently without switching
// timelines, and returns to free flight when the module ends. Nothing here is a
// separate selectable timeline.
//
// The times below are nominal 65s cruise-loop seconds before the shared BGM beat
// shift. The beat plan moves the whole module (including local 0) by -0.45 to
// +0.65s so the bold `2027` formation lands on a strong beat; the 65s lap
// boundary never moves.

export const CROSSING_2027_NAME = '跨越2027';

// Nominal landing of module local 0 in the 65s cruise loop. Numeral 5 detonates
// at 54.00s after a 0.68s ascent, so its rocket leaves the water at 54.00 - 0.68.
export const CROSSING_2027_START = 53.32;

// The 2027 four-beam ascent starts at local 4.96s (0.28s after numeral 1 forms),
// flies for 0.72s, and forms the bold display at local 5.68s — exactly 1.00s
// after numeral 1 forms and nominal cruise 59.00s. The beat plan targets this
// formation, so the first lap's 2027 成字 lands on the 58.957s strong beat.
export const CROSSING_2027_LAUNCH_LOCAL = 4.96;
export const CROSSING_2027_BLOOM_LOCAL = 5.68;
export const CROSSING_2027_LAUNCH_AT = CROSSING_2027_START + CROSSING_2027_LAUNCH_LOCAL;
export const CROSSING_2027_BLOOM_AT = CROSSING_2027_START + CROSSING_2027_BLOOM_LOCAL;

// Cruise camera hand-over pre-roll: the embedding starts easing toward the
// module framing at 52.50s, 0.82s before module local 0. This is camera work
// belonging to the cruise embedding; the module's own clock still starts at 0
// when numeral 5 lifts off.
export const CROSSING_2027_LEAD_IN = 52.5;

// The module ends with the 65s cruise lap. Its last firework cue closes at
// module-relative 7.501s; the rest is the 2027 afterglow and the normal cruise
// return. Nominal duration from local 0 to the lap boundary is 11.68s.
export const CROSSING_2027_END = 65.0;
export const CROSSING_2027_DURATION = CROSSING_2027_END - CROSSING_2027_START;

const round3 = (v) => Math.round(v * 1000) / 1000;

// Authored in MODULE time: 0 = numeral 5 lift-off. `launchIn` is the local
// lift-off and `atIn` is the local detonation. The 1s countdown cadence and the
// 1s gap between numeral 1's formation and the 2027 formation are preserved
// exactly; the 2027 beams lift off 0.28s after numeral 1 forms and fly 0.72s.
const LOCAL_CUES = [
  { launchIn: 0.0, atIn: 0.68, flight: 0.68, countdownDigit: 5, heavy: true, punch: 0.55 },
  { launchIn: 1.0, atIn: 1.68, flight: 0.68, countdownDigit: 4, heavy: true, punch: 0.55 },
  { launchIn: 2.0, atIn: 2.68, flight: 0.68, countdownDigit: 3, heavy: true, punch: 0.55 },
  { launchIn: 3.0, atIn: 3.68, flight: 0.68, countdownDigit: 2, heavy: true, punch: 0.55 },
  { launchIn: 4.0, atIn: 4.68, flight: 0.68, countdownDigit: 1, heavy: true, punch: 0.55 },
  // Four light beams lift off at local 4.96s (0.28s after numeral 1 forms) and
  // form the bold `2027` at local 5.68s — exactly 1.00s after numeral 1 forms.
  // The first punch lands 0.04s after the formation.
  { launchIn: CROSSING_2027_LAUNCH_LOCAL, atIn: CROSSING_2027_BLOOM_LOCAL, flight: 0.72, launch4Beams2027: true },
  { launchIn: 5.72, atIn: 5.72, flight: 0, punchOnly2027: true, heavy: true, punch: 1.15 },
  // Closing Shaku-dama: its rocket launches at local 6.223s and detonates at
  // local 6.943s, behind the 2027 display; the final punch closes the module.
  { launchIn: 6.223, atIn: 6.943, flight: 0.72, finaleShaku: true, dist: 184, lat: 0, up: 6, scale: 1.48 },
  { launchIn: 7.501, atIn: 7.501, flight: 0, punchOnly2027: true, heavy: true, punch: 1.15 },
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
