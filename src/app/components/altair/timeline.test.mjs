// Run with: node --test src/app/components/altair/timeline.test.mjs
// Node strips the types from timeline.ts itself, so the test needs no build step. Being .mjs keeps it out of tsc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frameAt, cutPlaneY, lengthPlaneZ, LAST_BEAT, LINK_AT } from './timeline.ts';

// Fields that run from 0 to 1. crossCut does too, but it is null while the cross cut is off.
const UNIT_FIELDS = ['lines', 'sweep', 'explode', 'labels', 'lengthCut', 'sectionLabel', 'channel', 'stations', 'phantomFade', 'captionOpacity'];

// The whole scene, -1 to 1, in steps of 0.001
const STEPS = Array.from({ length: 2001 }, (_, i) => -1 + i / 1000);

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// Nothing of the engine is drawn while the cross cut sits past the nozzle exit
const engineGone = (frame) => frame.crossCut !== null && cutPlaneY(frame.crossCut) < EXIT_Y;

// Measured from the built model (GLB y, mm): the top of the N2O fitting and the nozzle exit, and the span of the
// channel path the viewer samples
const MODEL_TOP_Y = 284.33;
const EXIT_Y = -117.86;
const CHANNEL_PATH_Y = [-110, 205];
// The model's furthest reach toward the camera side (+z in the viewer's world frame, mm)
const MODEL_NEAR_Z = 73.33;
// The assembled model's span along the viewer's x axis and its furthest reach from the axis (mm)
const MODEL_X = [-284.33, 117.86];
const MODEL_RADIUS = 83.3;

test('lines draw in during entry', () => {
  assert.equal(frameAt(-1).lines, 0);
  assert.equal(frameAt(0).lines, 1);
});

test('sweep runs 0 to 0.15', () => {
  assert.equal(frameAt(0).sweep, 0);
  assert.equal(frameAt(0.15).sweep, 1);
});

test('explode and re-seat twice as fast', () => {
  assert.equal(frameAt(0.15).explode, 0);
  assert.equal(frameAt(0.32).explode, 1);
  assert.equal(frameAt(0.42).explode, 0);
});

test('lengthwise cut', () => {
  assert.equal(frameAt(0.42).lengthCut, 0);
  assert.equal(frameAt(0.55).lengthCut, 1);
  assert.equal(frameAt(1).lengthCut, 1);
});

test('lengthwise cut starts just outside the model, so it is cutting before "Section A-A" is fully in', () => {
  assert.ok(lengthPlaneZ(0) > MODEL_NEAR_Z && lengthPlaneZ(0) < MODEL_NEAR_Z + 5, `cut starts at z ${lengthPlaneZ(0)}`);
  assert.equal(lengthPlaneZ(1), 0);
  const p = 0.48;
  assert.equal(frameAt(p).sectionLabel, 1);
  assert.ok(lengthPlaneZ(frameAt(p).lengthCut) < MODEL_NEAR_Z - 20, `the cut is only at z ${lengthPlaneZ(frameAt(p).lengthCut)} at ${p}`);
});

test('cross cut travels', () => {
  assert.equal(frameAt(0.5).crossCut, null);
  assert.equal(frameAt(0.62).crossCut, 0);
  assert.equal(frameAt(0.85).crossCut, 1);
  assert.equal(frameAt(1).crossCut, null);
});

test('captions', () => {
  assert.equal(frameAt(0.1).caption, 'cdr');
  assert.equal(frameAt(0.7).caption, 'channels');
  assert.equal(frameAt(0.5).caption, null);
});

test('clamped outside -1..1', () => {
  assert.deepEqual(frameAt(-5), frameAt(-1));
  assert.deepEqual(frameAt(5), frameAt(1));
});

test('no jumps', () => {
  for (let i = 1; i < STEPS.length; i++) {
    const p = STEPS[i];
    const a = frameAt(STEPS[i - 1]);
    const b = frameAt(p);
    for (const field of UNIT_FIELDS) {
      // The lengthwise cut closes in quickly, but only while there is nothing on screen for it to cut
      if (field === 'lengthCut' && engineGone(a) && engineGone(b)) continue;
      const change = Math.abs(b[field] - a[field]);
      assert.ok(change < 0.05, `${field} changes by ${change} at ${p}`);
    }
    if (a.crossCut !== null && b.crossCut !== null) {
      const change = Math.abs(b.crossCut - a.crossCut);
      assert.ok(change < 0.05, `crossCut changes by ${change} at ${p}`);
    }
    const moved = distance(a.camera.position, b.camera.position);
    assert.ok(moved < 15, `camera position moves ${moved} mm at ${p}`);
    const turned = distance(a.camera.target, b.camera.target);
    assert.ok(turned < 15, `camera target moves ${turned} mm at ${p}`);
  }
});

test('frameAt is a pure function of progress', () => {
  const first = frameAt(0.9);
  frameAt(0.1);
  assert.deepEqual(frameAt(0.9), first);
});

test('labels, stations and captions are fully in across their windows', () => {
  for (const p of [0.2, 0.36]) assert.equal(frameAt(p).labels, 1);
  // "Section A-A" goes at 0.55, as the lengthwise cut starts to close, rather than holding to 0.6
  for (const p of [0.48, 0.55]) assert.equal(frameAt(p).sectionLabel, 1);
  for (const p of [0.62, 0.85]) assert.equal(frameAt(p).stations, 1);
  for (const p of [0.05, 0.3]) {
    assert.equal(frameAt(p).caption, 'cdr');
    assert.equal(frameAt(p).captionOpacity, 1);
  }
  for (const p of [0.62, 0.85]) {
    assert.equal(frameAt(p).caption, 'channels');
    assert.equal(frameAt(p).captionOpacity, 1);
  }
});

test('channel shows only while the cut is inside the channel path', () => {
  assert.equal(frameAt(0.75).channel, 1);
  for (const p of STEPS) {
    const frame = frameAt(p);
    if (frame.channel === 0) continue;
    assert.notEqual(frame.crossCut, null, `channel is ${frame.channel} with no cross cut at ${p}`);
    const y = cutPlaneY(frame.crossCut);
    assert.ok(y >= CHANNEL_PATH_Y[0] && y <= CHANNEL_PATH_Y[1], `channel is ${frame.channel} with the cut at y ${y} at ${p}`);
  }
});

test('cross cut starts above the model and ends past the nozzle exit', () => {
  assert.ok(cutPlaneY(0) > MODEL_TOP_Y, `cut starts at y ${cutPlaneY(0)}, inside the model`);
  assert.ok(cutPlaneY(1) < EXIT_Y, `cut ends at y ${cutPlaneY(1)}, inside the model`);
});

test('cross cut switches on and off only where it cuts nothing', () => {
  for (let i = 1; i < STEPS.length; i++) {
    const a = frameAt(STEPS[i - 1]).crossCut;
    const b = frameAt(STEPS[i]).crossCut;
    if ((a === null) === (b === null)) continue;
    assert.equal(a ?? b, 0, `cross cut switches at ${a ?? b} at ${STEPS[i]}`);
  }
});

test('half-section builds back from the nozzle', () => {
  // The lengthwise cut closes in while the cross cut has taken the whole engine away
  for (const p of [0.85, 0.86, 0.87]) assert.equal(frameAt(p).crossCut, 1);
  assert.equal(frameAt(0.85).lengthCut, 0);
  assert.equal(frameAt(0.87).lengthCut, 1);
  for (const p of STEPS.filter((step) => step >= 0.85 && step <= 0.87)) assert.ok(engineGone(frameAt(p)), `the engine shows at ${p}`);
  // Then the cut runs back up, so the engine returns already cut in half
  assert.ok(frameAt(0.895).crossCut > 0 && frameAt(0.895).crossCut < 1);
  assert.equal(frameAt(0.895).lengthCut, 1);
  assert.equal(frameAt(LAST_BEAT).crossCut, 0);
  assert.equal(frameAt(LAST_BEAT + 0.01).crossCut, null);
});

test('the engine is gone from the stage only briefly', () => {
  const empty = STEPS.filter((p) => engineGone(frameAt(p)));
  assert.ok(empty.length * 0.001 < 0.035, `the stage is empty for ${empty.length * 0.001} of progress`);
});

test('the last beat lands on the half-section and holds it to the end', () => {
  const end = frameAt(1);
  assert.equal(end.sectionLabel, 1);
  assert.equal(end.lengthCut, 1);
  for (let p = LAST_BEAT; p <= 1; p += 0.01) {
    const frame = frameAt(p);
    for (const field of UNIT_FIELDS) assert.equal(frame[field], end[field], `${field} still moving at ${p}`);
    assert.deepEqual(frame.camera, end.camera, `camera still moving at ${p}`);
  }
});

test('a link to the scene lands on the whole engine in metal, before anything moves', () => {
  const frame = frameAt(LINK_AT);
  assert.equal(frame.lines, 1);
  assert.equal(frame.sweep, 1);
  assert.equal(frame.explode, 0);
  assert.equal(frame.lengthCut, 0);
  assert.equal(frame.crossCut, null);
  assert.equal(frame.caption, 'cdr');
  assert.equal(frame.captionOpacity, 1);
});

test('the cross cut is seen from the side it has taken away, so the camera looks at the cut face', () => {
  for (const p of STEPS.filter((step) => step >= 0.62 && step <= 0.85)) {
    const frame = frameAt(p);
    const cutX = -cutPlaneY(frame.crossCut);
    assert.ok(frame.camera.position[0] < cutX, `camera at x ${frame.camera.position[0]} with the cut at x ${cutX} at ${p}`);
  }
});

test('the camera never enters the engine', () => {
  for (const p of STEPS) {
    const [x, y, z] = frameAt(p).camera.position;
    const alongside = x > MODEL_X[0] - 20 && x < MODEL_X[1] + 20;
    assert.ok(!alongside || Math.hypot(y, z) > MODEL_RADIUS + 20, `camera at ${[x, y, z]} at ${p}`);
  }
});

test('the end of the cut and the rebuild are one move, with no stop between', () => {
  for (const p of STEPS.filter((step) => step >= 0.7 && step <= 0.9)) {
    const moved = distance(frameAt(p).camera.position, frameAt(p + 0.001).camera.position);
    assert.ok(moved > 1, `camera moves only ${moved} mm at ${p}`);
  }
});

test('the parts stay assembled whenever the cross cut is on', () => {
  // The viewer measures each part's span along the axis once, assembled, and culls the metal and the phantom drawing
  // by it while the cross cut is on. A part moved by explode then would be culled in the wrong place.
  for (const p of STEPS) {
    const frame = frameAt(p);
    if (frame.crossCut !== null) assert.equal(frame.explode, 0, `explode is ${frame.explode} at ${p}`);
  }
});

test('the phantom drawing fades back only while the camera is drawn in on the ring', () => {
  for (const p of STEPS) {
    const frame = frameAt(p);
    // Never before the camera draws in, and gone again before the cut leaves the nozzle, so the half-section
    // rebuilds inside a full-strength drawing
    if (p <= 0.64 || p >= 0.84) assert.equal(frame.phantomFade, 0, `phantomFade is ${frame.phantomFade} at ${p}`);
    if (frame.crossCut === null || engineGone(frame)) assert.equal(frame.phantomFade, 0, `phantomFade is ${frame.phantomFade} with no engine cut at ${p}`);
    // Fully in while the channel label is, so the lines behind the ring stay back from it
    if (p >= 0.73 && p <= 0.785) assert.equal(frame.phantomFade, 1, `phantomFade is ${frame.phantomFade} at ${p}`);
  }
});

test('NaN counts as off screen', () => {
  assert.deepEqual(frameAt(Number.NaN), frameAt(-1));
});

test('fields in range', () => {
  for (const p of STEPS) {
    const frame = frameAt(p);
    for (const field of UNIT_FIELDS) {
      assert.ok(frame[field] >= 0 && frame[field] <= 1, `${field} is ${frame[field]} at ${p}`);
    }
    if (frame.crossCut !== null) {
      assert.ok(frame.crossCut >= 0 && frame.crossCut <= 1, `crossCut is ${frame.crossCut} at ${p}`);
    }
  }
});
