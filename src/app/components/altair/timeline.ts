// The Section A-A sequence as data: what the Altair viewer shows at each point of the Engine scene's progress
// (-1 to 0 while the scene scrolls into view, then 0 to 1 while it is pinned). frameAt holds no state, so a
// reader who lands mid-scene by a link, Back or a reload gets the same frame as one who scrolled there.
// No imports, so Node can strip the types and run the tests as they are.

export type Vec3 = [number, number, number];
export type CameraPose = { position: Vec3; target: Vec3; fov: number };
export type CaptionId = 'cdr' | 'channels';

// Each field runs from 0 to 1 unless noted.
// lines: the ink line drawing. sweep: the light band, from the injector end (0) to the nozzle exit (1), with
// metal behind it. explode: the share of each part's explode offset. labels, sectionLabel, channel, stations
// and captionOpacity: how far each has faded in. lengthCut: the lengthwise plane, from outside the model (0)
// to the axis, which removes the near (+z) half (1). crossCut: the transverse plane, from above the injector
// end (0) to past the nozzle exit (1), taking away everything on the injector side of it (see cutPlaneY), or
// null while it is off. phantomFade: how far the phantom drawing of what the cross cut has taken away fades with
// distance from the cut.
export type AltairFrame = {
  lines: number;
  sweep: number;
  explode: number;
  labels: number;
  lengthCut: number;
  crossCut: number | null;
  sectionLabel: number;
  channel: number;
  stations: number;
  phantomFade: number;
  caption: CaptionId | null;
  captionOpacity: number;
  camera: CameraPose;
};

// [progress, value]. Between two keys the value eases from one to the other; before the first and after the
// last it holds.
type Key<T> = [number, T];

// Where the cross cut sits along the engine axis (GLB y, mm): 0 is just above the top of the N2O fitting
// (y 284.33) and 1 is just past the nozzle exit (y -117.86)
export const CUT_FROM_Y = 286;
export const CUT_TO_Y = -120;
export const cutPlaneY = (crossCut: number) => CUT_FROM_Y + (CUT_TO_Y - CUT_FROM_Y) * crossCut;

// Where the lengthwise cut sits, as distance from the axis toward the camera side (world z, mm): 0 is just
// outside the model (whose near side reaches z 73.33) and 1 is the axis
export const LENGTH_CUT_FROM_Z = 76;
export const lengthPlaneZ = (lengthCut: number) => LENGTH_CUT_FROM_Z * (1 - lengthCut);

// Where a link to the scene lands: the whole engine in metal with the CDR caption, before anything moves
export const LINK_AT = 0.15;
// Where the last beat lands. The half-section holds from here to the end of the pinned stretch.
export const LAST_BEAT = 0.92;

// Camera poses, in the viewer's world frame in mm: the engine lies along the x axis with the injector end on
// the left and the nozzle exit at x = 117.86, and +y is up. These are a first pass, tuned in the browser.

// Three-quarter view from above and in front, turned a little toward the injector end, framing the whole
// engine (x from about -300 to 130)
const ASSEMBLED: CameraPose = { position: [-328, 197, 520], target: [-85, -12, 0], fov: 28 };
// Side view, pulled back to take in the parts strung out toward the injector end (x from about -580 to 130)
const EXPLODED: CameraPose = { position: [-225, 127, 719], target: [-225, 0, 0], fov: 28 };
// Side view from the cut side (+z), square onto the half-section, for the final hold
const HALF_SECTION: CameraPose = { position: [-85, 41, 468], target: [-85, 0, 0], fov: 28 };

// The beats. Labels, captions and the stations fade over 0.04 just outside their windows, so each is fully in
// across the whole of its beat. The outlined channel is the one exception, below.

// The line drawing comes in while the red slate clears
const LINES: Key<number>[] = [[-0.5, 0], [0, 1]];
// The light sweep turns the lines to metal, injector end first
const SWEEP: Key<number>[] = [[0, 0], [0.15, 1]];
// The parts come apart along the axis, hold, then re-seat about twice as fast
const EXPLODE: Key<number>[] = [[0.15, 0], [0.32, 1], [0.36, 1], [0.42, 0]];
const LABELS: Key<number>[] = [[0.16, 0], [0.2, 1], [0.36, 1], [0.4, 0]];
// Cut in half, then closed again while the camera comes round to face the cross cut. It cuts again in the moment
// the cross cut has taken the whole engine away (the phantom drawing of it is never cut lengthwise), so nothing
// shows it moving, and the engine comes back already in half-section.
const LENGTH_CUT: Key<number>[] = [[0.42, 0], [0.55, 1], [0.62, 0], [0.85, 0], [0.87, 1]];
// "Section A-A" names the lengthwise cut. It goes as the cut starts to close, and comes back for the final hold.
const SECTION_LABEL: Key<number>[] = [[0.44, 0], [0.48, 1], [0.55, 1], [0.59, 0], [0.88, 0], [LAST_BEAT, 1]];
// The cross cut slices down through the N2O fitting, the closeout and the manifold, then the chamber, to past
// the nozzle exit. It holds there while the lengthwise cut closes in, then runs back up to the top, so the
// half-section builds back from the nozzle. It is only on between those ends; at 0 it sits above the model,
// so switching it on or off changes nothing on screen.
const CROSS_CUT_ON: [number, number] = [0.55, LAST_BEAT];
const CUT_TRAVEL: Key<number>[] = [[0.62, 0], [0.85, 1]];
const CROSS_CUT: Key<number>[] = [...CUT_TRAVEL, [0.87, 1], [LAST_BEAT, 0]];
// The outlined channel walks around the ring as the cut travels. The viewer can only place it while the cut is
// inside the channel path (GLB y 205 down to -110). With the cut running from CUT_FROM_Y to CUT_TO_Y under the
// easing above, it reaches the path at about 0.686 and leaves it at about 0.828, and the fades sit inside that.
// Re-derive these keys if the path, the cut's ends or CROSS_CUT change; the tests check them.
const CHANNEL: Key<number>[] = [[0.69, 0], [0.73, 1], [0.785, 1], [0.825, 0]];
// The stations are all but gone by the time the cut starts back up, so the marker is never seen travelling backward
const STATIONS: Key<number>[] = [[0.58, 0], [0.62, 1], [0.85, 1], [0.88, 0]];
// While the camera is drawn in on the ring, the far end of the phantom drawing fades back, so it doesn't crowd the
// cut face, the channel label or the caption. It comes back as the camera pulls away, so the whole engine is a
// drawing again when the cut leaves the nozzle and the half-section builds back inside it.
const PHANTOM_FADE: Key<number>[] = [[0.64, 0], [0.69, 1], [0.79, 1], [0.84, 0]];
// A caption is named from its first key to its last, and its opacity follows the keys
const CAPTIONS: { id: CaptionId; keys: Key<number>[] }[] = [
  { id: 'cdr', keys: [[0.01, 0], [0.05, 1], [0.3, 1], [0.34, 0]] },
  { id: 'channels', keys: [[0.58, 0], [0.62, 1], [0.85, 1], [0.88, 0]] },
];

// The travelling camera, by the cut's world x. It looks back toward the injector end, a little from above
// (ELEVATION) and out in front, turned this far off the engine axis (AZIMUTH, degrees): three-quarter onto the
// cut face as the cut goes in, coming round toward the side as it goes, so it ends near the half-section's view.
const AZIMUTH: Key<number>[] = [[-286, 36], [-130, 42], [-10, 50], [118, 64]];
const ELEVATION = 12;
// How far it stands off (mm): back far enough to take in the whole engine, with the caption band below it clear,
// while the cut is in the injector head and again as it leaves the nozzle, and drawn in over the chamber and the
// throat, where the cooling channels show
const STAND_OFF: Key<number>[] = [[-286, 680], [-200, 650], [-130, 450], [-60, 440], [-10, 420], [60, 480], [118, 620]];
const NEAR = 420;
const FAR = 620;
// The middle of the engine along x
const MID_X = -85;
// How high it aims (mm above the axis), by the cut's world x. Drawn in over the chamber and the throat it aims a
// little above the axis, which sets the engine a little low on the stage, so the bell, standing taller than the
// ring in front of it, stays clear of the top edge. Standing back it aims well below, which sets the engine high,
// so the manifold and its bolt heads stay clear of the caption band at the bottom of the stage.
const AIM_Y: Key<number>[] = [[-286, -22], [-200, -22], [-130, 4], [-10, 4], [118, 0]];

// Rides along with the cross cut on its way down the engine, with the phantom drawing of what the cut has taken
// away to the left and the metal still to be cut to the right. Standing back, it aims between the cut and the middle
// of the engine, so the whole engine stays on the stage; drawn in, it aims at the cut. The camera is always on the
// side the cut has taken away, so it never passes through the model.
function alongCut(p: number): CameraPose {
  const x = -cutPlaneY(value(CUT_TRAVEL, p));
  const distance = value(STAND_OFF, x);
  const follow = clamp01((FAR - distance) / (FAR - NEAR));
  const aim = MID_X + follow * (x - MID_X);
  const azimuth = (value(AZIMUTH, x) * Math.PI) / 180;
  const elevation = (ELEVATION * Math.PI) / 180;
  const out: Vec3 = [-Math.cos(elevation) * Math.cos(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.sin(azimuth)];
  // Aimed a little right of the engine, so it sits clear of the station scale at the right edge
  const shift = 0.07 * distance;
  return {
    position: [aim + out[0] * distance, out[1] * distance, out[2] * distance],
    target: [aim + Math.sin(azimuth) * shift, value(AIM_Y, x), Math.cos(azimuth) * shift],
    fov: 21,
  };
}

// From 0.8 the camera eases from riding with the cut to the half-section view while the cut is still running out
// through the nozzle, so the end of the cut, the moment the whole engine is phantom lines and the rebuild are one
// move with no stop in it.
const CAMERA: Key<CameraPose | typeof alongCut>[] = [
  [0.15, ASSEMBLED],
  [0.32, EXPLODED],
  [0.36, EXPLODED],
  [0.42, ASSEMBLED],
  [0.55, ASSEMBLED],
  [0.62, alongCut],
  [0.8, alongCut],
  [LAST_BEAT, HALF_SECTION],
];

const clamp01 = (value: number) => Math.min(Math.max(value, 0), 1);
const ease = (value: number) => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

// The keys either side of p, and how far p has eased from the first to the second
function between<T>(keys: Key<T>[], p: number): [T, T, number] {
  if (p <= keys[0][0]) return [keys[0][1], keys[0][1], 0];
  for (let i = 1; i < keys.length; i++) {
    const [to, next] = keys[i];
    if (p < to) {
      const [from, previous] = keys[i - 1];
      return [previous, next, ease((p - from) / (to - from))];
    }
  }
  const last = keys[keys.length - 1][1];
  return [last, last, 1];
}

function value(keys: Key<number>[], p: number) {
  const [a, b, t] = between(keys, p);
  return a + (b - a) * t;
}

const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Position and target move in straight lines, so a pose change never swings the camera through the model.
// The pose is always a fresh copy, so the viewer can't change the constants above.
function cameraAt(p: number): CameraPose {
  const [keyA, keyB, t] = between(CAMERA, p);
  const a = typeof keyA === 'function' ? keyA(p) : keyA;
  const b = typeof keyB === 'function' ? keyB(p) : keyB;
  return { position: lerp3(a.position, b.position, t), target: lerp3(a.target, b.target, t), fov: a.fov + (b.fov - a.fov) * t };
}

export function frameAt(progress: number): AltairFrame {
  // Before -1 the scene is still off screen, and after 1 it holds the last frame. NaN (a spring that hasn't
  // measured yet) counts as off screen, not as the end.
  const p = Number.isNaN(progress) ? -1 : Math.min(Math.max(progress, -1), 1);
  const caption = CAPTIONS.find(({ keys }) => p >= keys[0][0] && p <= keys[keys.length - 1][0]);
  return {
    lines: value(LINES, p),
    sweep: value(SWEEP, p),
    explode: value(EXPLODE, p),
    labels: value(LABELS, p),
    lengthCut: value(LENGTH_CUT, p),
    crossCut: p >= CROSS_CUT_ON[0] && p <= CROSS_CUT_ON[1] ? value(CROSS_CUT, p) : null,
    sectionLabel: value(SECTION_LABEL, p),
    channel: value(CHANNEL, p),
    stations: value(STATIONS, p),
    phantomFade: value(PHANTOM_FADE, p),
    caption: caption ? caption.id : null,
    captionOpacity: caption ? value(caption.keys, p) : 0,
    camera: cameraAt(p),
  };
}
