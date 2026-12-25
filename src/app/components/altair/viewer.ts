import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CUT_FROM_Y, cutPlaneY, frameAt, lengthPlaneZ } from './timeline';
import type { AltairFrame } from './timeline';

// The live Altair section on /rocket/aquila. This module pulls in three.js, so the page only loads it (as its own
// chunk) when the Engine scene comes near. It draws one frame of the timeline whenever the scene's progress moves,
// and never runs an idle render loop.

export type LabelId = 'fitting' | 'closeout' | 'pintle' | 'manifold' | 'fasteners' | 'chamber';
export type Anchor = { x: number; y: number; visible: boolean };
export type AltairViewer = {
  setProgress(p: number): void;
  resize(width: number, height: number, dpr: number): void;
  anchors(): { labels: Record<LabelId, Anchor>; section: Anchor; channel: Anchor; cutCenter: Anchor; cutY: number | null };
  dispose(): void;
};

// Brand colours. The _OUT values are output (sRGB) values, written straight to the screen by the shaders, so tone
// mapping never shifts them.
const PAPER = 0xfaf9f7;
const PAPER_OUT = new THREE.Vector3(250 / 255, 249 / 255, 247 / 255);
const INK = 0x16130f;
const INK_OUT = new THREE.Vector3(22 / 255, 19 / 255, 15 / 255);
const RED = 0xd6001c;
const RED_OUT = new THREE.Vector3(214 / 255, 0, 28 / 255);
// Section hatching: a dark red line laid thin over the red, so the lines read as drawn lines and the face still
// reads as red
const HATCH_OUT = new THREE.Vector3(0.3, 0.02, 0.05);
// The hatch of the plain red cut faces drawn when the browser gives no stencil buffer (see createAltairViewer)
const FALLBACK_HATCH_OUT = new THREE.Vector3(0.56, 0.0, 0.07);
// The inside of a cooling channel seen through a cut face: a deep warm grey, dark enough to read as an opening
// and light enough that the ink contour round the channel still shows against it
const VOID_OUT = new THREE.Vector3(62 / 255, 57 / 255, 51 / 255);

// Finishes by the material names the asset pipeline writes, following the design report's exploded view. Colours
// are base colours in sRGB; grain is how strongly the as-printed surface texture shows (machined parts have none).
type Finish = { color: number; metalness: number; roughness: number; grain: number };
const FINISHES: Record<string, Finish> = {
  printed_alsi10mg: { color: 0xbfbfbd, metalness: 1, roughness: 0.37, grain: 1 },
  anodized_black: { color: 0x26262b, metalness: 0, roughness: 0.3, grain: 0 },
  copper_t2: { color: 0xe0956b, metalness: 1, roughness: 0.27, grain: 0 },
  black_oxide: { color: 0x48484d, metalness: 1, roughness: 0.36, grain: 0 },
  steel: { color: 0xcfcfcc, metalness: 1, roughness: 0.2, grain: 0 },
  rubber: { color: 0x151515, metalness: 0, roughness: 0.7, grain: 0 },
};
const FALLBACK_FINISH = FINISHES.printed_alsi10mg;
// The material whose cut wall holds the cooling channels
const CHANNEL_MATERIAL = 'printed_alsi10mg';

// Section hatching by part, after ISO 128-50: one hatch per part in every view, and parts that touch differ in
// direction or spacing. Angle in degrees from the cut plane's own horizontal, spacing in mm on the part. Each part
// (or set of parts that never touch each other) has its own bit of the stencil buffer, and the eight entries take
// all eight bits, so a new part has to share an entry with parts it never touches. A part is matched by its
// parent's name in the GLB (all 28 current mesh parents match one); a new part the asset pipeline adds must be
// matched here, or it is drawn cut with no cut face. Fasteners are cut across but not along their length (see the
// section meshes below).
const SECTIONS: { match: RegExp; angle: number; spacing: number; fastener?: boolean }[] = [
  { match: /^chamber/, angle: 45, spacing: 2 },
  { match: /^manifold/, angle: 135, spacing: 2 },
  { match: /^closeout$/, angle: 135, spacing: 1.4 },
  { match: /^pintle/, angle: 45, spacing: 1.4 },
  { match: /^n2o_fitting/, angle: 45, spacing: 1.4 },
  { match: /^oring/, angle: 0, spacing: 0 },
  { match: /screw/, angle: 45, spacing: 1, fastener: true },
  { match: /^flange_nut/, angle: 135, spacing: 1, fastener: true },
];
// The spacing the hatching is stepped by (see CAP_FRAGMENT): the chamber's and the manifold's
const HATCH_REF = 2;

// The node each label points at. The flange fasteners point at whichever screw sits lowest on screen.
const LABEL_NODES: Record<Exclude<LabelId, 'fasteners'>, string> = {
  fitting: 'n2o_fitting',
  closeout: 'closeout',
  pintle: 'pintle',
  manifold: 'manifold',
  chamber: 'chamber',
};
const FLANGE_SCREWS = Array.from({ length: 8 }, (_, i) => `flange_screw_${i}`);

// Where the light sweep and the line drawing start and end along world X, past the ends of the assembled engine
const SWEEP_FROM = -300;
const SWEEP_TO = 135;
// The timeline's camera poses are framed for a stage this wide for its height. A wider stage just shows more paper
// at the sides; a narrower one (a tablet held upright) widens the view so the whole engine still fits across.
const DESIGN_ASPECT = 2.2;
// A stage narrower than this is a phone's. Its drawing buffer stops at PHONE_RATIO device pixels per CSS pixel rather
// than 2 (a phone's screen has 3), which draws about three quarters of the pixels, so the walkthrough keeps up with a
// flick of the thumb and goes easier on the battery.
const PHONE_WIDTH = 768;
const PHONE_RATIO = 1.75;
// Outline width in CSS pixels, a little heavier than the 1 pixel edge lines, as a drawing's contours are
const OUTLINE_PX = 1.4;
// The contour round each cut face and the section hatching, in CSS pixels: a drawing's thick and thin lines.
// The HATCH_REF hatching never packs tighter than HATCH_GAP_PX; past that it drops every other line.
const CUT_EDGE_PX = 1.25;
const HATCH_LINE_PX = 0.8;
const HATCH_GAP_PX = 4;
// The cut contour is found on the CPU: each cut part's faces are sorted into slabs this thick (mm) along each cut
// plane's normal, so a cut only looks at the few hundred faces near it
const SLAB_MM = 2;
// The sorting runs in idle moments, this many vertices or faces at a time (well under a millisecond on a laptop),
// in moments with more than PREP_SLICE_MS left, and for no more than PREP_BUDGET_MS in any one moment. Each step of
// the warm-up is longer than any idle moment the browser hands out while the page runs a frame loop (the site's
// smooth scrolling runs one all the time), so it waits instead for the page to rest (REST_MS).
const SLICE = 8192;
const PREP_SLICE_MS = 3;
const PREP_BUDGET_MS = 20;
// Where on the scroll the cuts are warmed up, once, before they are first seen (see prepare): the lengthwise cut
// on the axis with the cross cut at its start, the busiest section of all (it runs through all 90 channels, top
// and bottom), so the buffers are sized for it, and the cross cut drawn in on the ring with the phantom drawing
// behind it
const SECTION_WARM_P = [0.55, 0.72];
// How far each edge line is pulled toward the camera, in device pixels' worth of depth at its distance: enough
// to win against the face it lies on, even one seen nearly edge-on, and about a millimetre on a typical screen,
// so an edge hidden behind anything thicker stays hidden
const LINE_PULL_PX = 2;
// A point on the chamber wall where the lengthwise cut shows, for the "Section A-A" label (world frame)
const SECTION_POINT = new THREE.Vector3(-110, 56, 0);

// A part with more faces than this (the chamber) is drawn in runs while the cross cut is on: the metal draws only
// the faces reaching the nozzle side of the cut, and the phantom drawing only those reaching the injector side,
// rather than each drawing the whole part for its clipping plane to throw half away (see FaceRuns)
const SPLIT_FACES = 50000;

// The cooling channels. There are CHANNEL_COUNT of them, the same helix turned evenly round the axis, and the asset
// pipeline traces one (channelPath). The outlined one is CHANNEL_TURN degrees on from the traced one, a whole
// number of channels. The outlined channel walks round the ring as the cut travels; this turn has it at the top of
// the ring, as the travelling camera sees it, while its label is fully in, so the page's leader and "Cooling
// channel" label run out over the paper above the ring rather than over the metal still to be cut.
const CHANNEL_COUNT = 90;
const CHANNEL_TURN = 288;
// The circle round the outlined channel: its radius as a share of the spacing between channels, never less than
// CHANNEL_HALF (where the channels pack closest, at the throat, a circle round one channel has to touch its
// neighbours), and its ink line and the paper rim just outside it, in CSS pixels. The rim lies only under and
// outside the line, so nothing paints over the channel inside the circle.
const CHANNEL_MARK = 0.55;
const MARK_LINE_PX = 1.25;
const MARK_HALO_PX = 1.5;
// The channel's centreline radius, sampled this many times along the channel path for the shaders, and how far
// either side of it (mm) a cut face counts as channel. The channels reach about 0.8 mm either side of the
// centreline and the solid wall about 2 mm, so this sits between the two. Seen through a cut, the channel's walls
// fall off into the void colour over about VOID_DEPTH mm.
const CHANNEL_SAMPLES = 64;
const CHANNEL_HALF = 1.2;
const VOID_DEPTH = 0.5;

// What the cross cut takes away stays on the page as a light hidden-line drawing in phantom lines, so the reader
// always sees the whole engine and where in it the cut is. It is drawn first, in a pass of its own on this layer,
// and the metal is drawn over it.
const PHANTOM_LAYER = 1;
const PHANTOM_INK = 0xa9a6a1;
// While the camera is drawn in on the ring (the timeline's phantomFade), the phantom lines fade back with distance
// from the cut over about PHANTOM_FADE_MM, down to PHANTOM_FLOOR of their strength
const PHANTOM_FADE_MM = 150;
const PHANTOM_FLOOR = 0.3;

// Where the key light comes from (world frame): high, in front and from the injector end, so the manifold and the
// top of the half-section's wall throw their shadows across the chamber and down into its bore
const KEY_DIR = new THREE.Vector3(-0.42, 0.68, 0.6).normalize();
// The key's shadow map is drawn again once a shadow has moved this far (mm) since it was last drawn, and once more
// when the scroll comes to rest, so the map is exact wherever the scene stops
const SHADOW_STEP_MM = 2;
// How long after the last frame (ms) the scroll counts as resting
const REST_MS = 150;
// How far the key's shadow also darkens the reflected studio: the key soft box is most of the light a part sees,
// so a part in the key's shadow sees less of the studio too
const ENV_SHADOW = 0.3;
// The share of that the walls facing into the bore keep (see litSurface)
const ENV_SHADOW_INSIDE = 0.4;
// The brightest the lit parts get, in linear output after tone mapping: just under the paper, so a highlight
// never melts into the page around it. Exposure makes up the difference in the mid tones, so the two move
// together: toneMappingExposure is always 1 / HIGHLIGHT_CEILING. Lit output must stay under 248 (the paper is 247
// to 250), so raise neither without checking the brightest highlight in the frames.
const HIGHLIGHT_CEILING = 0.88;
// How much of the studio a wall facing into the bore still sees where its reflection lands on the far wall rather
// than out through an opening (see litSurface)
const CAVITY = 0.55;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const OFF = 1e6;

type ChannelSample = [number, number, number];

// The product studio the engine is lit in, drawn as a sphere of light around the engine for PMREMGenerator to
// bake into the environment map. Directions are measured around the engine axis (world x): e runs from +z, the
// side the camera mostly looks from (0), up over the top (90) to behind the engine (180), or down under it (-90).
// The lights are bands of constant e, long strips parallel to the axis, so the chamber and the bell carry
// highlight streaks along their length from any bearing, and the bore seen down its axis shows them as streaks
// running into the throat.
const STUDIO_VERTEX = `varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const STUDIO_FRAGMENT = `varying vec3 vDirection;
uniform vec3 uKey;
float band(float e, float center, float halfWidth, float soft) {
  return 1.0 - smoothstep(halfWidth - soft, halfWidth + soft, abs(e - center));
}
void main() {
  vec3 d = normalize(vDirection);
  // The two ends of the axis, where every band meets, have no angle of their own
  float e = degrees(atan(d.y, abs(d.z) < 1e-4 ? 1e-4 : d.z));
  // Dark everywhere behind the engine, so its silhouette picks up a dark edge against the paper; a little
  // lighter in front
  float light = mix(0.012, 0.04, smoothstep(-0.4, 0.3, d.z));
  // A white sweep under the engine, from just below the camera to a little behind the engine: it lifts the
  // undersides, the upper wall of the bore and faces turned square to the lens, and stops short of what the
  // bottom edge reflects
  light += 0.7 * smoothstep(-122.0, -100.0, e) * (1.0 - smoothstep(-8.0, 2.0, e));
  // Strip lights: the main streak high in front and a softer one low in front
  light += 5.5 * band(e, 46.0, 4.0, 2.5);
  light += 1.6 * band(e, -32.0, 4.0, 3.0);
  // A kicker high behind: a soft bright zone just inside each top edge, which stays dark itself
  light += 1.2 * band(e, 158.0, 9.0, 5.0) + 1.5 * band(e, 150.0, 1.5, 1.0);
  // Soft overhead fill, so the tops of the parts never go black
  light += 0.35 * band(e, 92.0, 26.0, 10.0);
  // The key soft box, in the key light's direction
  light += 1.5 * smoothstep(0.9, 0.96, dot(d, uKey));
  // A soft box low beyond the injector end, which only the faces turned toward the injector end see: it is what
  // the manifold's face mirrors when the camera looks down the axis at it, so the anodizing shows a sheen there
  light += 1.2 * smoothstep(0.8, 0.95, dot(d, normalize(vec3(-0.9, -0.3, -0.3))));
  gl_FragColor = vec4(vec3(light), 1.0);
}`;

function createStudio() {
  const geometry = new THREE.SphereGeometry(40, 96, 48);
  const material = new THREE.ShaderMaterial({
    vertexShader: STUDIO_VERTEX,
    fragmentShader: STUDIO_FRAGMENT,
    uniforms: { uKey: { value: KEY_DIR } },
    side: THREE.BackSide,
    depthWrite: false,
  });
  const studio = new THREE.Scene();
  studio.add(new THREE.Mesh(geometry, material));
  return {
    studio,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

// The cooling channels seen through a cut. The cuts are world planes (xyz normal, w constant) that keep the side
// where dot(normal, p) + constant >= 0. altairEntry finds where the view ray to p came in through them: the last
// cut plane it crosses on its way from the camera, as a share of the way from the camera to p (0 if it crosses
// none). Where that point lies within the channels' band of the wall, the plane there runs through a channel (the
// solid wall is covered by its cut face), so what shows is the channel's own wall, which darkens with depth into
// the void colour. The band's radius along the axis (GLB y is -x in the world frame) comes from the table
// uChannelR, spread evenly over uChannelSpan.xy.
const CHANNEL_HEAD = `uniform float uChannelR[${CHANNEL_SAMPLES}];
uniform vec3 uChannelSpan;
uniform vec3 uVoid;
float altairEntry(vec3 p) {
  float t = 0.0;
  for (int i = 0; i < 2; i++) {
    float c = dot(uCuts[i].xyz, cameraPosition) + uCuts[i].w;
    float d = dot(uCuts[i].xyz, p) + uCuts[i].w;
    if (c < 0.0 && d >= 0.0) t = max(t, c / (c - d));
  }
  return t;
}`;
const CHANNEL_TAIL = `float altairT = altairEntry(vAltairWorld);
if (altairT > 0.0) {
  vec3 altairX = mix(cameraPosition, vAltairWorld, altairT);
  float altairF = (-altairX.x - uChannelSpan.x) / (uChannelSpan.y - uChannelSpan.x) * ${CHANNEL_SAMPLES - 1}.0;
  if (altairF >= 0.0 && altairF <= ${CHANNEL_SAMPLES - 1}.0) {
    int altairI = int(min(floor(altairF), ${CHANNEL_SAMPLES - 2}.0));
    float altairR = mix(uChannelR[altairI], uChannelR[altairI + 1], altairF - float(altairI));
    if (abs(length(altairX.yz) - altairR) < uChannelSpan.z) {
      gl_FragColor.rgb = mix(uVoid, gl_FragColor.rgb, exp(-distance(vAltairWorld, altairX) / ${VOID_DEPTH.toFixed(2)}));
    }
  }
}
`;

// Adds the shared sweep test to a material's shaders. Metal shows behind the band of light (world x left of
// uSweepX); ahead of it the surface is painted as paper, which still hides the lines behind it, so the drawing
// before the sweep is a true hidden-line drawing. A cap is the plain red back-face cut face used only when the
// browser gives no stencil buffer.
function patchSurface(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, options: { cap?: boolean; grain?: number; channels?: boolean }) {
  const { cap = false, grain = 0, channels = false } = options;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uGrain: { value: grain } });
    // vAltairGrain is the point in the part's own frame, in mm but turned as in the world. Parts only slide in the
    // exploded view, so the grain stays put on the metal and never swims.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAltairWorld;\nvarying vec3 vAltairGrain;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvAltairWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvAltairGrain = mat3(modelMatrix) * transformed;',
      );
    const head = cap
      ? 'varying vec3 vAltairWorld;\nuniform float uSweepX;\nuniform vec3 uPaper;\nuniform float uHatch;\nuniform vec3 uHatchInk;'
      : 'varying vec3 vAltairWorld;\nuniform float uSweepX;\nuniform float uBand;\nuniform vec3 uPaper;\nuniform vec4 uCuts[2];';
    const tail = cap
      ? // Cut faces: brand red with a fine 45 degree hatch, sized in device pixels
        'if (mod(gl_FragCoord.x + gl_FragCoord.y, 7.0 * uHatch) < 1.15 * uHatch) gl_FragColor.rgb = uHatchInk;\n' +
        'if (vAltairWorld.x > uSweepX) gl_FragColor = vec4(uPaper, 1.0);'
      : // The band's glow lifts the metal toward white but stops short of the paper, as the highlights do
        `${channels ? CHANNEL_TAIL : ''}float altairBehind = uSweepX - vAltairWorld.x;\n` +
        'if (altairBehind < 0.0) { gl_FragColor = vec4(uPaper, 1.0); }\n' +
        'else { gl_FragColor.rgb = min(gl_FragColor.rgb + uBand * 0.5 * exp(-altairBehind / 16.0), max(gl_FragColor.rgb, vec3(246.0 / 255.0))); }';
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${head}${channels ? `\n${CHANNEL_HEAD}` : ''}`);
    if (!cap) {
      // Everything ahead of the sweep is paper, so it skips the lit shading altogether. The margin keeps every
      // pixel block the band's edge runs through on the full path, where the shading takes its screen derivatives.
      shader.fragmentShader = litSurface(shader.fragmentShader).replace(
        '#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (vAltairWorld.x > uSweepX + 4.0) { gl_FragColor = vec4(uPaper, 1.0); return; }',
      );
    }
    shader.fragmentShader = shader.fragmentShader.replace(/}\s*$/, `${tail}\n}`);
  };
  material.customProgramCacheKey = () => (cap ? 'altair-cap' : channels ? 'altair-surface-channels' : 'altair-surface');
}

// The grain's random values, one at each whole point of a GRAIN_CELLS cube that repeats through space. The finest
// grain (1.4 cells a mm) repeats every 46 mm, and its partner and the broad grain far less often, so at the
// grain's faint strength the repeat never shows.
const GRAIN_CELLS = 64;
function createGrainLattice() {
  const values = new Uint8Array(GRAIN_CELLS ** 3);
  for (let i = 0; i < values.length; i++) {
    // An integer hash of the index, so the grain is the same on every load
    let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    values[i] = h >>> 24;
  }
  const lattice = new THREE.Data3DTexture(values, GRAIN_CELLS, GRAIN_CELLS, GRAIN_CELLS);
  lattice.format = THREE.RedFormat;
  lattice.minFilter = THREE.LinearFilter;
  lattice.magFilter = THREE.LinearFilter;
  lattice.wrapS = THREE.RepeatWrapping;
  lattice.wrapT = THREE.RepeatWrapping;
  lattice.wrapR = THREE.RepeatWrapping;
  lattice.needsUpdate = true;
  return lattice;
}

// The lit parts' finish. An as-printed surface (uGrain 1) is mottled at two scales, a millimetre or so and a few
// millimetres, in both its roughness and its brightness, as a powder-bed part is before any machining, kept faint
// so it reads as a surface and not as noise. The key light's shadow also takes away part of the reflected studio
// (ENV_SHADOW), which gives the joints between parts their depth: reflections alone carry no shadow. And a wall
// facing into the bore sees mostly the far wall, not the studio (CAVITY), unless its reflection leaves through an
// opening: a cut or the nozzle exit.
function litSurface(fragment: string) {
  // Value noise: a random value at each whole point of space, eased between them. The values come from the
  // lattice texture (see createGrainLattice), whose filtering does the blend in one fetch where hashing the eight
  // corners took two dozen hashes. Easing the point within its cell first gives the smooth blend of the noise.
  const noise = `varying vec3 vAltairGrain;
uniform float uGrain;
uniform highp sampler3D uGrainLattice;
uniform float uCeiling;
uniform float uExitX;
uniform float uCavity;
float altairNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  return texture(uGrainLattice, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${GRAIN_CELLS}.0).r;
}`;
  // Each grain octave fades out as its cells shrink toward a pixel, so it never sparkles or crawls on screen
  const grain = `#include <color_fragment>
float altairFine = 0.0;
float altairBroad = 0.0;
if (uGrain > 0.0) {
  vec3 altairCell = vAltairGrain * 1.4;
  altairFine = (altairNoise(altairCell) - 0.5) * (1.0 - smoothstep(0.3, 0.7, length(fwidth(altairCell))));
  altairCell = vAltairGrain * 0.6 + 3.1;
  altairFine += 0.7 * (altairNoise(altairCell) - 0.5) * (1.0 - smoothstep(0.3, 0.7, length(fwidth(altairCell))));
  altairBroad = altairNoise(vAltairGrain * 0.045 + 11.0) - 0.5;
}
diffuseColor.rgb *= 1.0 + uGrain * (0.04 * altairFine + 0.02 * altairBroad);`;
  const roughness = `#include <roughnessmap_fragment>
roughnessFactor = clamp(roughnessFactor + uGrain * (0.03 * altairFine + 0.015 * altairBroad), 0.05, 1.0);`;
  // The cavity test follows the reflection to where it meets the wall again, taking the wall round this point as
  // the cone it is locally: radius rho here, widening along the axis at k = dr/dx, which the normal gives (an
  // inside wall that widens toward the exit leans its normal that way). Solving |P.yz + t R.yz| = rho + k t R.x
  // for t > 0 gives the point Q where it lands. A reflection that outruns the cone, or lands past the lengthwise
  // cut (uCuts[0] keeps z below its w), the cross cut (uCuts[1] keeps x above -w) or the nozzle exit, leaves the
  // engine and sees the studio; one that lands on kept metal sees the far wall. A rough reflection spreads, the
  // more the further it travels, so it leaves through an opening gradually: the test is softened over a share of
  // the radius plus a share of the distance travelled on the rougher finishes. That also keeps it smooth over the
  // mesh's facets, whose normals swing a long reflection's landing point a long way.
  const shade = `#include <lights_fragment_maps>
{
  vec3 altairN = inverseTransformDirection(normal, viewMatrix);
  float altairRho = max(length(vAltairWorld.yz), 1e-3);
  float altairInward = -dot(altairN.yz, vAltairWorld.yz / altairRho);
  float altairInside = smoothstep(0.2, 0.6, altairInward);
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  DirectionalLightShadow altairKey = directionalLightShadows[0];
  float altairShade = receiveShadow
    ? getShadow(directionalShadowMap[0], altairKey.shadowMapSize, altairKey.shadowIntensity, altairKey.shadowBias,
      altairKey.shadowRadius, vDirectionalShadowCoord[0])
    : 1.0;
  // Only where the part faces the key: a face turned away is in its own shade, which the reflections already
  // account for, and the map is least exact there. Inside the bore the cavity term below already takes most of
  // the studio away, so the shadow there only softly deepens it, rather than cutting a hard block out of the
  // floor's highlight.
  float altairFacing = smoothstep(0.05, 0.35, dot(geometryNormal, directionalLights[0].direction));
  float altairOcclusion = mix(1.0, altairShade, ${ENV_SHADOW.toFixed(2)} * altairFacing * mix(1.0, ${ENV_SHADOW_INSIDE.toFixed(2)}, altairInside));
  radiance *= altairOcclusion;
  iblIrradiance *= altairOcclusion;
#endif
  vec3 altairR = reflect(normalize(vAltairWorld - cameraPosition), altairN);
  float altairK = altairInward > 0.05 ? altairN.x / altairInward : 0.0;
  float altairA = dot(altairR.yz, altairR.yz) - altairK * altairK * altairR.x * altairR.x;
  float altairB = dot(vAltairWorld.yz, altairR.yz) - altairRho * altairK * altairR.x;
  float altairT = altairA > 1e-4 ? -2.0 * altairB / altairA : -1.0;
  vec3 altairQ = vAltairWorld + altairT * altairR;
  float altairSoft = 0.35 * altairRho + 0.8 * max(altairT, 0.0) * roughnessFactor;
  float altairOpen = altairT <= 0.0
    ? 1.0
    : max(
      max(smoothstep(-altairSoft, altairSoft, altairQ.z - uCuts[0].w), smoothstep(-altairSoft, altairSoft, -uCuts[1].w - altairQ.x)),
      smoothstep(-altairSoft, altairSoft, altairQ.x - uExitX)
    );
  float altairCavity = mix(mix(1.0, uCavity, altairInside), 1.0, altairOpen);
  radiance *= altairCavity;
  iblIrradiance *= mix(1.0, altairCavity, 0.5);
}`;
  return fragment
    .replace('#include <common>', `#include <common>\n${noise}`)
    .replace('#include <color_fragment>', grain)
    .replace('#include <roughnessmap_fragment>', roughness)
    .replace('#include <lights_fragment_maps>', shade)
    .replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\ngl_FragColor.rgb *= uCeiling;');
}

// The ink shows between the pen (uRevealX, moving right as the drawing appears) and the light sweep behind it.
// Lines are the CAD's own edges, pulled toward the camera (LINE_PULL_PX) so each wins against the face it lies
// on. Sliding a point along its line of sight leaves it at the same place on screen. A smooth surface has no edge
// where it turns away from view, so each part also draws its back faces in ink, pushed out a fixed number of
// pixels: the paper-painted front faces cover all of it but the rim, which is the part's outline. The phantom
// drawing uses the same lines and outlines, without the pen and the sweep: its clipping plane alone decides what
// it shows.
function patchInk(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, outline: boolean, phantom = false) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const project = outline
      ? 'vec4 altairNormal = projectionMatrix * vec4(normalMatrix * normal, 0.0);\n' +
        'vec2 altairOut = normalize(altairNormal.xy * uResolution + 1e-6);\n' +
        'gl_Position.xy += altairOut * uOutline * 2.0 / uResolution * gl_Position.w;'
      : // One device pixel spans 2 * depth / (projectionMatrix[1][1] * uResolution.y) at a given depth
        `gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - ${(2 * LINE_PULL_PX).toFixed(1)} / (projectionMatrix[1][1] * uResolution.y)), 1.0);`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAltairWorld;\nuniform vec2 uResolution;\nuniform float uOutline;')
      .replace('#include <project_vertex>', `#include <project_vertex>\nvAltairWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\n${project}`);
    if (!phantom) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAltairWorld;\nuniform float uSweepX;\nuniform float uRevealX;')
        .replace(/}\s*$/, 'if (vAltairWorld.x > uRevealX || vAltairWorld.x < uSweepX - 3.0) discard;\n}');
    } else {
      // Fades toward the paper with distance back from the cut (uPhantomFade: the cut's x, the distance, and how
      // far the fade is in), but never all the way, so a faded line still reads as a line and never as a smudge
      // a level or two off the paper
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAltairWorld;\nuniform vec3 uPaper;\nuniform vec3 uPhantomFade;')
        .replace(
          /}\s*$/,
          `float altairFade = max(exp(-max(uPhantomFade.x - vAltairWorld.x, 0.0) / uPhantomFade.y), ${PHANTOM_FLOOR.toFixed(2)});\n` +
            'gl_FragColor.rgb = mix(uPaper, gl_FragColor.rgb, mix(1.0, altairFade, uPhantomFade.z));\n}',
        );
    }
  };
  material.customProgramCacheKey = () => `${outline ? 'altair-outline' : 'altair-lines'}${phantom ? '-phantom' : ''}`;
}

// The phantom drawing's faces: paper, so they hide the lines behind them as the opening drawing's faces do
function patchPaper(material: THREE.Material, uniforms: Record<string, THREE.IUniform>) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uPaper;')
      .replace(/}\s*$/, 'gl_FragColor = vec4(uPaper, 1.0);\n}');
  };
  material.customProgramCacheKey = () => 'altair-paper';
}

// A cut face, drawn on a rectangle lying in the cut plane itself, so it sits at the true depth of the cut and its
// hatching is fixed to the part, not to the screen. The stencil says where the plane runs through solid metal.
// Hatch lines are measured in device pixels across the line on screen, so they stay crisp and even at any angle.
// Where the HATCH_REF hatching would pack closer than uMinGap, every part drops every other line (and the next,
// and so on) together, fading them out, so the hatching neither crowds nor swims as the camera closes in or pulls
// away, and the parts keep their spacings relative to each other.
const CAP_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const CAP_FRAGMENT = `
uniform vec3 uRed;
uniform vec3 uHatchInk;
uniform vec3 uPaper;
uniform float uSweepX;
uniform vec3 uAxisU;
uniform vec3 uAxisV;
uniform vec2 uAcross;
uniform float uSpacing;
uniform float uLine;
uniform float uMinGap;
varying vec3 vWorld;
float hatchLines(float s, float period, float offset, float perPx) {
  float d = abs(fract((s - offset) / period + 0.5) - 0.5) * period;
  return clamp(uLine * 0.5 + 0.5 - d / perPx, 0.0, 1.0);
}
void main() {
  vec2 q = vec2(dot(vWorld, uAxisU), dot(vWorld, uAxisV));
  float mmPerPx = max(length(dFdx(q)), length(dFdy(q)));
  float s = dot(q, uAcross) / max(uSpacing, 1e-3);
  float perPx = max(length(vec2(dFdx(s), dFdy(s))), 1e-5);
  float level = log2(uMinGap * mmPerPx / HATCH_REF);
  float k = max(ceil(level), 0.0);
  float period = exp2(k);
  float ink = hatchLines(s, period, 0.0, perPx);
  if (k > 0.0) ink = max(ink, clamp(k - level, 0.0, 1.0) * hatchLines(s, period, period * 0.5, perPx));
  if (uSpacing <= 0.0) ink = 0.0;
  vec3 color = mix(uRed, uHatchInk, ink);
  if (vWorld.x > uSweepX) color = uPaper;
  gl_FragColor = vec4(color, 1.0);
}`;

// The circle round the outlined channel, drawn over the render in device pixels with its edge smoothed over a
// pixel: an ink line on a slightly wider paper rim, so it reads over the red cut face and the metal alike without
// covering the channels beside it
const MARK_VERTEX = 'void main() {\ngl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}';
const MARK_FRAGMENT = `uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCircle;
uniform float uStroke;
void main() {
  float d = abs(distance(gl_FragCoord.xy, uCircle.xy) - uCircle.z) - uStroke * 0.5;
  float a = clamp(0.5 - d, 0.0, 1.0) * uOpacity;
  if (a <= 0.0) discard;
  gl_FragColor = vec4(uColor, a);
}`;

// A cut part's shape for the CPU, which finds the exact line of each cut: its vertices in the part's own frame,
// read in place from the model's position array (interleaved or not), so coordinate c of vertex i is
// array[offset + stride * i + c] * scale, and its faces
type PartShape = {
  array: ArrayLike<number>;
  stride: number;
  offset: number;
  scale: number;
  count: number;
  index: ArrayLike<number> | null;
  faceCount: number;
};
// A part's faces sorted into slabs along one cut plane's normal. proj is each vertex's distance along the normal
// in world mm, less the part's own offset (which changes as it explodes); slab i holds faces[start[i]] up to
// faces[start[i + 1]], every face reaching into it.
type Slabs = { proj: Float32Array; from: number; start: Uint32Array; faces: Uint32Array; runs?: FaceRuns };
// A large part's faces put in order twice over, as index arrays: by the slab each starts in (low) and by the slab
// each ends in (high), so a pass can draw just the faces reaching to one side of the plane as one run.
// lowStart[i] counts the faces that start before slab i, and highStart[i] those that end before it.
type FaceRuns = { low: Uint32Array; lowStart: Uint32Array; high: Uint32Array; highStart: Uint32Array };
// What the next step of the idle prep waits for: an idle slice, or the page at rest (see runPrep)
type PrepWait = 'slice' | 'rest';

// Points the shape at the position attribute's array, with the scale that turns the integers a quantized model
// stores back into the values the GPU reads (the GPU also clamps a signed type's lowest integer to -1, a step of
// one part in 32767 that no section can show)
function readShape(geometry: THREE.BufferGeometry): PartShape {
  const position = geometry.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  const interleaved = (position as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute === true;
  const array = interleaved ? (position as THREE.InterleavedBufferAttribute).data.array : position.array;
  const scale = !position.normalized
    ? 1
    : array instanceof Int8Array
      ? 1 / 127
      : array instanceof Uint8Array
        ? 1 / 255
        : array instanceof Int16Array
          ? 1 / 32767
          : array instanceof Uint16Array
            ? 1 / 65535
            : 1;
  const index = geometry.index ? geometry.index.array : null;
  return {
    array,
    stride: interleaved ? (position as THREE.InterleavedBufferAttribute).data.stride : position.itemSize,
    offset: interleaved ? (position as THREE.InterleavedBufferAttribute).offset : 0,
    scale,
    count: position.count,
    index,
    faceCount: (index ? index.length : position.count) / 3,
  };
}

// Sorts a part's faces into slabs, and with withRuns puts them in order as runs too. A generator, so the idle prep
// can run it SLICE vertices or faces at a time (it yields between slices); a cut that needs it at once runs it
// straight through (see slabsOf).
function* buildSlabs(shape: PartShape, matrix: THREE.Matrix4, normal: THREE.Vector3, withRuns: boolean): Generator<void, Slabs, void> {
  const { array, stride, offset, count, index, faceCount } = shape;
  // The world normal in the part's own frame (scale included), so a vertex's distance along it is one dot product.
  // Parts only ever slide, so this holds for good.
  const local = normal.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(matrix).transpose()).multiplyScalar(shape.scale);
  const { x: nx, y: ny, z: nz } = local;
  const proj = new Float32Array(count);
  let from = Infinity;
  let to = -Infinity;
  for (let begin = 0; begin < count; begin += SLICE) {
    const end = Math.min(begin + SLICE, count);
    for (let i = begin, k = offset + stride * begin; i < end; i++, k += stride) {
      const d = nx * array[k] + ny * array[k + 1] + nz * array[k + 2];
      proj[i] = d;
      if (d < from) from = d;
      if (d > to) to = d;
    }
    yield;
  }
  const slabCount = Math.floor((to - from) / SLAB_MM) + 1;
  const first = new Int32Array(faceCount);
  const last = new Int32Array(faceCount);
  const start = new Uint32Array(slabCount + 1);
  for (let begin = 0; begin < faceCount; begin += SLICE) {
    const end = Math.min(begin + SLICE, faceCount);
    for (let face = begin; face < end; face++) {
      const a = proj[index ? index[3 * face] : 3 * face];
      const b = proj[index ? index[3 * face + 1] : 3 * face + 1];
      const c = proj[index ? index[3 * face + 2] : 3 * face + 2];
      first[face] = Math.floor((Math.min(a, b, c) - from) / SLAB_MM);
      last[face] = Math.floor((Math.max(a, b, c) - from) / SLAB_MM);
      for (let slab = first[face]; slab <= last[face]; slab++) start[slab + 1]++;
    }
    yield;
  }
  for (let slab = 0; slab < slabCount; slab++) start[slab + 1] += start[slab];
  const faces = new Uint32Array(start[slabCount]);
  const fill = start.slice(0, slabCount);
  for (let begin = 0; begin < faceCount; begin += SLICE) {
    const end = Math.min(begin + SLICE, faceCount);
    for (let face = begin; face < end; face++) {
      for (let slab = first[face]; slab <= last[face]; slab++) faces[fill[slab]++] = face;
    }
    yield;
  }
  if (!withRuns || !index) return { proj, from, start, faces };
  // The runs: a count of the faces starting and ending in each slab, then each face's corners copied to its place
  const lowStart = new Uint32Array(slabCount + 1);
  const highStart = new Uint32Array(slabCount + 1);
  for (let face = 0; face < faceCount; face++) {
    lowStart[first[face] + 1]++;
    highStart[last[face] + 1]++;
  }
  for (let slab = 0; slab < slabCount; slab++) {
    lowStart[slab + 1] += lowStart[slab];
    highStart[slab + 1] += highStart[slab];
  }
  const low = new Uint32Array(3 * faceCount);
  const high = new Uint32Array(3 * faceCount);
  const atLow = lowStart.slice(0, slabCount);
  const atHigh = highStart.slice(0, slabCount);
  for (let begin = 0; begin < faceCount; begin += SLICE) {
    const end = Math.min(begin + SLICE, faceCount);
    for (let face = begin; face < end; face++) {
      const l = 3 * atLow[first[face]]++;
      const h = 3 * atHigh[last[face]]++;
      for (let c = 0; c < 3; c++) {
        low[l + c] = index[3 * face + c];
        high[h + c] = index[3 * face + c];
      }
    }
    yield;
  }
  return { proj, from, start, faces, runs: { low, lowStart, high, highStart } };
}

// Appends the segments where a cut plane crosses a part's faces (world frame, xyz xyz) to out from offset n, and
// returns the new length, or -1 if out is full. Each face the plane crosses gives one segment; together they close
// round every cut face and every void in it.
function sectionSegments(shape: PartShape, slabs: Slabs, matrix: THREE.Matrix4, plane: THREE.Plane, out: Float32Array, n: number) {
  const e = matrix.elements;
  // The plane in the part's frame: proj equals level on it
  const level = -(plane.normal.x * e[12] + plane.normal.y * e[13] + plane.normal.z * e[14] + plane.constant);
  const slab = Math.floor((level - slabs.from) / SLAB_MM);
  if (slab < 0 || slab >= slabs.start.length - 1) return n;
  const { proj, start, faces } = slabs;
  const { array, stride, offset, scale, index } = shape;
  // The point where the plane crosses the edge between vertices u and v, written out in the world frame. It is
  // always worked from the vertex below the plane, so the two faces either side of an edge put the same point down
  // to the last bit, and the fill's fan has no hairline gap there to leave a speck of red on the paper.
  const cross = (u: number, v: number, du: number, dv: number) => {
    if (du >= 0) {
      const w = u;
      u = v;
      v = w;
      const dw = du;
      du = dv;
      dv = dw;
    }
    const t = du / (du - dv);
    const a = offset + stride * u;
    const b = offset + stride * v;
    const x = (array[a] + (array[b] - array[a]) * t) * scale;
    const y = (array[a + 1] + (array[b + 1] - array[a + 1]) * t) * scale;
    const z = (array[a + 2] + (array[b + 2] - array[a + 2]) * t) * scale;
    out[n++] = e[0] * x + e[4] * y + e[8] * z + e[12];
    out[n++] = e[1] * x + e[5] * y + e[9] * z + e[13];
    out[n++] = e[2] * x + e[6] * y + e[10] * z + e[14];
  };
  for (let j = start[slab]; j < start[slab + 1]; j++) {
    const f = 3 * faces[j];
    const a = index ? index[f] : f;
    const b = index ? index[f + 1] : f + 1;
    const c = index ? index[f + 2] : f + 2;
    const da = proj[a] - level;
    const db = proj[b] - level;
    const dc = proj[c] - level;
    const sa = da >= 0;
    const sb = db >= 0;
    const sc = dc >= 0;
    if (sa === sb && sb === sc) continue;
    if (n + 6 > out.length) return -1;
    // Both crossed edges run from the vertex alone on its side of the plane to the other two
    if (sb === sc) {
      cross(a, b, da, db);
      cross(a, c, da, dc);
    } else if (sa === sc) {
      cross(b, a, db, da);
      cross(b, c, db, dc);
    } else {
      cross(c, a, dc, da);
      cross(c, b, dc, db);
    }
  }
  return n;
}

// Writes the segment at k of a section into out at n, trimmed to the side of the plane it keeps (where the plane's
// distance is not negative), and returns where the next goes: n again if none of the segment is kept. Where an end
// was trimmed, the offset in out of the point put in its place goes into crossings.
function trimSegment(segments: Float32Array, k: number, plane: THREE.Plane, out: Float32Array, n: number, crossings?: number[]) {
  const { x: nx, y: ny, z: nz } = plane.normal;
  let ax = segments[k];
  let ay = segments[k + 1];
  let az = segments[k + 2];
  let bx = segments[k + 3];
  let by = segments[k + 4];
  let bz = segments[k + 5];
  const da = nx * ax + ny * ay + nz * az + plane.constant;
  const db = nx * bx + ny * by + nz * bz + plane.constant;
  if (da < 0 && db < 0) return n;
  if (da < 0) {
    const t = da / (da - db);
    ax += (bx - ax) * t;
    ay += (by - ay) * t;
    az += (bz - az) * t;
    crossings?.push(n);
  } else if (db < 0) {
    const t = db / (db - da);
    bx += (ax - bx) * t;
    by += (ay - by) * t;
    bz += (az - bz) * t;
    crossings?.push(n + 3);
  }
  out[n] = ax;
  out[n + 1] = ay;
  out[n + 2] = az;
  out[n + 3] = bx;
  out[n + 4] = by;
  out[n + 5] = bz;
  return n + 6;
}

// Hands the main thread back to the browser between the steps of loading, so none of them is one long task
const yieldToMain = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// The GPU's name, where the browser gives one: Firefox gives it as the renderer, Chrome through the debug extension
function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext) {
  const name = String(gl.getParameter(gl.RENDERER));
  if (!/webkit/i.test(name)) return name;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : name;
}

export async function createAltairViewer(canvas: HTMLCanvasElement, modelUrl: string, onContextLost: () => void): Promise<AltairViewer> {
  // The stencil buffer holds, for each part, whether the cut plane runs through solid metal there
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: true });
  // The studio is baked into half-float targets and the key's soft shadow drawn into one, and a browser can only
  // draw into those with one of these. Without them every metal finish would come out near black, so the page
  // shows its stills instead, as it does when the model fails to load.
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
    renderer.dispose();
    throw new Error('The Altair viewer needs a browser that can draw into half-float targets');
  }
  renderer.setClearColor(PAPER, 1);
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral keeps the metals' colour and the contrast between the studio's lights and its dark surround, where
  // AgX greys both out; it only rolls off the brightest highlights. Exposure and HIGHLIGHT_CEILING move together.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1 / HIGHLIGHT_CEILING;
  // A browser may decline the stencil buffer. Then the in-plane cut faces can't be drawn (each would fill its whole
  // rectangle), and each part's inside faces, seen through the cut, stand in for its cut face in plain red instead.
  const stenciled = renderer.getContext().getContextAttributes()?.stencil === true;
  // An integrated Intel GPU has a fraction of a discrete one's fill rate, and the cut beats are the heaviest frames
  // the page draws. There the drawing buffer stops at 1.5 device pixels per CSS pixel rather than 2 (see resize),
  // which draws a little over half the pixels. Intel's Arc cards are discrete, and keep the full ratio.
  const gpu = gpuName(renderer.getContext());
  const maxRatio = /intel/i.test(gpu) && !/\barc\b/i.test(gpu) ? 1.5 : 2;
  // One shadow map, for the key light. Variance shadows blur cheaply into the wide, soft edges a soft box throws.
  // It is only drawn again when a shadow has moved (see shadowMoved), so the light sweep and the final hold cost no
  // more than they did.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const lost = (event: Event) => {
    event.preventDefault();
    onContextLost();
  };
  canvas.addEventListener('webglcontextlost', lost);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { studio, dispose: disposeStudio } = createStudio();
  const environment = pmrem.fromScene(studio, 0.02);
  disposeStudio();
  scene.environment = environment.texture;
  scene.environmentIntensity = 1;
  const key = new THREE.DirectionalLight(0xffffff, 0.8);
  key.castShadow = true;
  // The shadow is soft, so a 512 map blurred over 5 texels draws it as a 1024 map did over 10, at a quarter of the
  // cost of drawing and blurring the map
  key.shadow.mapSize.set(512, 512);
  // Bias in shadow-map depth, and the normal offset in mm, tuned against acne on the dense CAD meshes. The blur
  // radius is in map texels.
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.5;
  key.shadow.radius = 5;
  key.shadow.blurSamples = 12;
  // Lit in the phantom pass too, so the lights the shaders were built for are the same in both passes
  key.layers.enable(PHANTOM_LAYER);
  scene.add(key, key.target);

  const camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  let gltf: GLTF;
  try {
    gltf = await loader.loadAsync(modelUrl);
  } catch (error) {
    canvas.removeEventListener('webglcontextlost', lost);
    environment.dispose();
    pmrem.dispose();
    renderer.dispose();
    throw error;
  }
  await yieldToMain();

  // The GLB keeps the engine axis on +Y. Turning it a quarter turn lays it along world -X, injector end on the
  // left and the nozzle on the right, as in the design report's figures.
  const root = new THREE.Group();
  root.rotation.z = Math.PI / 2;
  root.add(gltf.scene);
  scene.add(root);
  root.updateMatrixWorld(true);

  // The lengthwise cut keeps z below its constant; the cross cut keeps x above minus its constant. A plane at OFF
  // keeps everything. Whole fasteners take the cross cut alone, with a plane that is always OFF in place of the
  // lengthwise one (the same number of planes, so the same shaders). The phantom drawing keeps the other side of
  // the cross cut: everything the cut has taken away.
  const planes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), OFF), new THREE.Plane(new THREE.Vector3(1, 0, 0), OFF)];
  const crossOnly = [planes[0].clone(), planes[1]];
  const phantomPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), -OFF)];
  const grainLattice = createGrainLattice();
  const uniforms: Record<string, THREE.IUniform> = {
    uSweepX: { value: SWEEP_FROM },
    uRevealX: { value: SWEEP_FROM },
    uBand: { value: 0 },
    uPaper: { value: PAPER_OUT },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uOutline: { value: OUTLINE_PX },
    uHatch: { value: 1 },
    uHatchInk: { value: FALLBACK_HATCH_OUT },
    uGrainLattice: { value: grainLattice },
    uCeiling: { value: HIGHLIGHT_CEILING },
    uCavity: { value: CAVITY },
    // The nozzle exit's world x, measured from the parts below
    uExitX: { value: OFF },
    uCuts: { value: planes.map((plane) => new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)) },
    uChannelR: { value: new Float32Array(CHANNEL_SAMPLES) },
    // Far from any surface until the channel path is read
    uChannelSpan: { value: new THREE.Vector3(0, 1, -1) },
    uVoid: { value: VOID_OUT },
    uPhantomFade: { value: new THREE.Vector3(OFF, PHANTOM_FADE_MM, 0) },
  };

  const owned: { dispose(): void }[] = [grainLattice];
  const surfaceMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const surfaceFor = (name: string, whole: boolean) => {
    let material = surfaceMaterials.get(`${name}${whole}`);
    if (!material) {
      const { grain, ...finish } = FINISHES[name] ?? FALLBACK_FINISH;
      // clipShadows: whatever a cut takes away casts no shadow either
      material = new THREE.MeshStandardMaterial({ ...finish, clippingPlanes: whole ? crossOnly : planes, clipShadows: true });
      patchSurface(material, uniforms, { grain, channels: name === CHANNEL_MATERIAL });
      surfaceMaterials.set(`${name}${whole}`, material);
      owned.push(material);
    }
    return material;
  };
  // Only without a stencil buffer: red back faces pushed back in depth, so the inside faces never show through
  // where they meet the outside at an edge
  const fallbackCaps = [planes, crossOnly].map((clippingPlanes) => {
    const material = new THREE.MeshBasicMaterial({
      color: RED,
      side: THREE.BackSide,
      toneMapped: false,
      clippingPlanes,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 4,
    });
    patchSurface(material, uniforms, { cap: true });
    owned.push(material);
    return material;
  });
  const lineMaterial = new THREE.LineBasicMaterial({ color: INK, toneMapped: false, clippingPlanes: planes });
  patchInk(lineMaterial, uniforms, false);
  const outlineMaterial = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide, toneMapped: false, clippingPlanes: planes });
  patchInk(outlineMaterial, uniforms, true);
  const phantomPaper = new THREE.MeshBasicMaterial({ toneMapped: false, clippingPlanes: phantomPlanes });
  patchPaper(phantomPaper, uniforms);
  const phantomLines = new THREE.LineBasicMaterial({ color: PHANTOM_INK, toneMapped: false, clippingPlanes: phantomPlanes });
  patchInk(phantomLines, uniforms, false, true);
  const phantomOutline = new THREE.MeshBasicMaterial({ color: PHANTOM_INK, side: THREE.BackSide, toneMapped: false, clippingPlanes: phantomPlanes });
  patchInk(phantomOutline, uniforms, true, true);
  owned.push(lineMaterial, outlineMaterial, phantomPaper, phantomLines, phantomOutline);
  let phantomOn = false;
  // The opening drawing's lines and outlines. Once the sweep has passed the nozzle exit their shaders discard every
  // fragment, so they come off the stage then rather than costing a pass over every vertex each frame.
  const ink: THREE.Object3D[] = [];
  let inkOn = true;
  // Where each part lies along x when assembled. A part the cross cut has wholly taken away has no metal to draw,
  // and one it has not reached has no phantom lines to draw, so each comes off that pass.
  const spans: { min: number; max: number; solid: THREE.Object3D[]; phantom: THREE.Object3D[] }[] = [];
  const spanOf = (box: THREE.Box3, solid: THREE.Object3D[], phantom: THREE.Object3D[]) => {
    spans.push({ min: box.min.x, max: box.max.x, solid, phantom });
  };
  // The assembled engine's bounds, from its parts
  const assembled = new THREE.Box3();

  // Swap in our materials. Each solid gets a back-face copy that draws its outline, and a phantom copy: paper faces
  // and a light outline round them. As in a drawing, a screw or nut whose axis the final lengthwise cut keeps is
  // drawn whole, never cut along its length (the closeout screws, whose axes lie in the plane, are the ones it
  // shows). The others are cut away with the half they sit in.
  type SectionMesh = {
    mesh: THREE.Mesh;
    group: number;
    whole: boolean;
    box: THREE.Box3;
    shape: PartShape | null;
    // Each plane's slabs once sorted, and the sorting while it is under way
    slabs: (Slabs | null)[];
    jobs: (Generator<void, Slabs, void> | null)[];
    // The part's phantom copies
    phantom: THREE.Mesh[];
  };
  const sectionMeshes: SectionMesh[] = [];
  const meshes: THREE.Mesh[] = [];
  const lines: THREE.LineSegments[] = [];
  gltf.scene.traverse((object) => {
    if ((object as THREE.LineSegments).isLineSegments || (object as THREE.Line).isLine) lines.push(object as THREE.LineSegments);
    else if ((object as THREE.Mesh).isMesh) meshes.push(object as THREE.Mesh);
  });
  for (const mesh of meshes) {
    mesh.geometry.computeBoundingBox();
    const partName = mesh.parent?.name ?? mesh.name;
    const group = SECTIONS.findIndex(({ match }) => match.test(partName));
    const box = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
    assembled.union(box);
    const whole = group >= 0 && SECTIONS[group].fastener === true && (box.min.z + box.max.z) / 2 <= lengthPlaneZ(1) + 0.5;
    const source = mesh.material as THREE.Material;
    mesh.material = surfaceFor(source.name, whole);
    source.dispose();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const solid: THREE.Object3D[] = [mesh];
    if (!stenciled) {
      const cap = new THREE.Mesh(mesh.geometry, fallbackCaps[whole ? 1 : 0]);
      cap.name = `${mesh.name}_cap`;
      mesh.add(cap);
      solid.push(cap);
    }
    const outline = new THREE.Mesh(mesh.geometry, outlineMaterial);
    outline.name = `${mesh.name}_outline`;
    mesh.add(outline);
    ink.push(outline);
    const fill = new THREE.Mesh(mesh.geometry, phantomPaper);
    fill.name = `${mesh.name}_phantom`;
    const rim = new THREE.Mesh(mesh.geometry, phantomOutline);
    rim.name = `${mesh.name}_phantom_outline`;
    for (const copy of [fill, rim]) {
      copy.layers.set(PHANTOM_LAYER);
      mesh.add(copy);
    }
    spanOf(box, solid, [fill, rim]);
    owned.push(mesh.geometry);
    if (group >= 0 && stenciled) {
      sectionMeshes.push({ mesh, group, whole, box, shape: null, slabs: [null, null], jobs: [null, null], phantom: [fill, rim] });
    }
  }
  uniforms.uExitX.value = assembled.max.x;
  // Grouped, so each group's share of a section is one run
  sectionMeshes.sort((a, b) => a.group - b.group);
  for (const line of lines) {
    (line.material as THREE.Material).dispose();
    line.material = lineMaterial;
    line.renderOrder = 1;
    ink.push(line);
    const phantom = new THREE.LineSegments(line.geometry, phantomLines);
    phantom.name = `${line.name}_phantom`;
    phantom.layers.set(PHANTOM_LAYER);
    phantom.renderOrder = 1;
    line.add(phantom);
    line.geometry.computeBoundingBox();
    spanOf(line.geometry.boundingBox!.clone().applyMatrix4(line.matrixWorld), [], [phantom]);
    owned.push(line.geometry);
  }
  await yieldToMain();

  // The cut faces: for each plane, one rectangle per part group, laid in the plane over that group's parts and
  // drawn only where the group's stencil bit is set. All share one shader; each has its own hatch. The plane's own
  // axes run along the engine (or across it, for the cross cut) and up, so 45 degrees reads as 45 on screen.
  const capGeometry = new THREE.PlaneGeometry(1, 1);
  owned.push(capGeometry);
  const PLANE_AXES = [
    { u: new THREE.Vector3(1, 0, 0), v: new THREE.Vector3(0, 1, 0) },
    { u: new THREE.Vector3(0, 0, 1), v: new THREE.Vector3(0, 1, 0) },
  ];
  const caps = planes.map((_, index) =>
    SECTIONS.map(({ angle, spacing }, bit) => {
      const across = THREE.MathUtils.degToRad(angle + 90);
      const material = new THREE.ShaderMaterial({
        vertexShader: CAP_VERTEX,
        fragmentShader: CAP_FRAGMENT,
        defines: { HATCH_REF: HATCH_REF.toFixed(1) },
        uniforms: {
          uRed: { value: RED_OUT },
          uHatchInk: { value: HATCH_OUT },
          uPaper: uniforms.uPaper,
          uSweepX: uniforms.uSweepX,
          uAxisU: { value: PLANE_AXES[index].u },
          uAxisV: { value: PLANE_AXES[index].v },
          uAcross: { value: new THREE.Vector2(Math.cos(across), Math.sin(across)) },
          uSpacing: { value: spacing },
          uLine: { value: HATCH_LINE_PX },
          uMinGap: { value: HATCH_GAP_PX },
        },
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilFunc: THREE.EqualStencilFunc,
        stencilRef: 1 << bit,
        stencilFuncMask: 1 << bit,
        stencilWriteMask: 0,
      });
      material.customProgramCacheKey = () => 'altair-cap-face';
      owned.push(material);
      const cap = new THREE.Mesh(capGeometry, material);
      cap.name = `cut_${index}_${bit}`;
      cap.renderOrder = 4;
      cap.frustumCulled = false;
      cap.visible = false;
      // The cross cut's rectangle stands across the engine axis, facing the injector end
      if (index === 1) cap.rotation.y = -Math.PI / 2;
      scene.add(cap);
      return cap;
    }),
  );
  const capMaterials = caps.flat().map((cap) => cap.material as THREE.ShaderMaterial);

  // The contour round every cut face, and round every void in one (the cooling channels among them): the exact
  // line where each cut part's faces cross the plane, drawn as ink a fixed width on screen and centred on the
  // border. Nothing can lie in front of a cut face's border (all of that is cut away), so it needs no depth test.
  // Each plane's section is kept until that plane or the parts move, so a plane holding still while the other
  // travels costs only a trim and a copy. The buffers are sized for the busiest cut (the lengthwise one runs
  // through 90 channels) once the model is in (see prepare), and grow if they must.
  const sections = planes.map(() => ({ key: '', fillKey: '', segments: new Float32Array(8192 * 6), length: 0, ends: new Int32Array(SECTIONS.length) }));
  let contourBuffer = new THREE.InstancedInterleavedBuffer(new Float32Array(16384 * 6), 6, 1);
  const contourGeometry = new LineSegmentsGeometry();
  const setContourBuffer = () => {
    contourBuffer.setUsage(THREE.DynamicDrawUsage);
    contourGeometry.setAttribute('instanceStart', new THREE.InterleavedBufferAttribute(contourBuffer, 3, 0));
    contourGeometry.setAttribute('instanceEnd', new THREE.InterleavedBufferAttribute(contourBuffer, 3, 3));
  };
  setContourBuffer();
  contourGeometry.instanceCount = 0;
  const contourMaterial = new LineMaterial({ color: INK, linewidth: CUT_EDGE_PX, depthTest: false, depthWrite: false, toneMapped: false });
  const contour = new LineSegments2(contourGeometry, contourMaterial);
  contour.name = 'cut_contour';
  contour.renderOrder = 5;
  contour.frustumCulled = false;
  contour.visible = false;
  scene.add(contour);
  owned.push(contourGeometry, contourMaterial);
  let contourKey = '';

  // Where each cut plane runs through metal, for each part group: a fan of triangles from the middle of the group's
  // section to every one of its segments, each flipping the group's stencil bit. A section is a set of closed
  // loops, so a point of the plane is covered an odd number of times exactly where it lies inside the part, however
  // the loops nest (the channels are holes in the chamber's wall). It costs a few thousand small triangles where
  // counting the faces of the parts themselves took hundreds of thousands, and left specks wherever their finest
  // facets met. Like the cut face, the fan is trimmed to the side of the other plane it keeps (see writeFill).
  const makeFillPositions = (floats: number) => {
    const position = new THREE.BufferAttribute(new Float32Array(floats), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    return position;
  };
  const fills = planes.map((_, i) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', makeFillPositions(8192 * 9));
    const materials = SECTIONS.map(
      (_, bit) =>
        new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide,
          stencilWrite: true,
          stencilFunc: THREE.AlwaysStencilFunc,
          stencilWriteMask: 1 << bit,
          stencilZPass: THREE.InvertStencilOp,
        }),
    );
    const fill = new THREE.Mesh(geometry, materials);
    fill.name = `cut_${i}_fill`;
    fill.renderOrder = 3;
    fill.frustumCulled = false;
    fill.visible = false;
    scene.add(fill);
    owned.push(geometry, ...materials);
    return fill;
  });
  // Room in a fill for a section of this many floats of segment: each six become nine of triangle, and a trimmed
  // section can add up to half as many again where it is closed (see writeFill)
  const sizeFill = (i: number, length: number) => {
    const { geometry } = fills[i];
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    if (length * 2.25 <= position.array.length) return position;
    geometry.dispose();
    const grown = makeFillPositions(9 * 2 ** Math.ceil(Math.log2(length / 4)));
    geometry.setAttribute('position', grown);
    return grown;
  };
  // The fan of plane i, trimmed to the side of the other plane it keeps. Each trimmed loop is closed again along the
  // line where the two planes meet: the crossings of that line, in order along it, pair up into the stretches of it
  // that lie inside the part, and each stretch adds one triangle to the fan. Every edge inside the fan is then shared
  // by two triangles to the last bit, so its count stays even wherever it should, right up to that line. (A clipping
  // plane tested each triangle's pixels along the line on its own, and where they overlapped, one now and then fell
  // either side and left a speck of red on the paper.)
  const crossings: number[] = [];
  const along = new THREE.Vector3();
  const writeFill = (i: number) => {
    const { segments, length, ends } = sections[i];
    const { geometry } = fills[i];
    const position = sizeFill(i, length);
    const out = position.array as Float32Array;
    const clip = planes[1 - i];
    along.crossVectors(planes[i].normal, clip.normal);
    const alongOf = (k: number) => along.x * out[k] + along.y * out[k + 1] + along.z * out[k + 2];
    const putMiddle = (k: number, x: number, y: number, z: number) => {
      out[k] = x;
      out[k + 1] = y;
      out[k + 2] = z;
    };
    geometry.clearGroups();
    let from = 0;
    let n = 0;
    ends.forEach((to, group) => {
      if (to > from) {
        let ox = 0;
        let oy = 0;
        let oz = 0;
        for (let k = from; k < to; k += 3) {
          ox += segments[k];
          oy += segments[k + 1];
          oz += segments[k + 2];
        }
        const points = (to - from) / 3;
        ox /= points;
        oy /= points;
        oz /= points;
        const start = n;
        crossings.length = 0;
        for (let k = from; k < to; k += 6) {
          const kept = trimSegment(segments, k, clip, out, n + 3, crossings);
          if (kept === n + 3) continue;
          putMiddle(n, ox, oy, oz);
          n = kept;
        }
        crossings.sort((a, b) => alongOf(a) - alongOf(b));
        for (let c = 0; c + 1 < crossings.length; c += 2) {
          putMiddle(n, ox, oy, oz);
          out.copyWithin(n + 3, crossings[c], crossings[c] + 3);
          out.copyWithin(n + 6, crossings[c + 1], crossings[c + 1] + 3);
          n += 9;
        }
        if (n > start) geometry.addGroup(start / 3, (n - start) / 3, group);
      }
      from = to;
    });
    position.clearUpdateRanges();
    position.addUpdateRange(0, n);
    position.needsUpdate = true;
  };
  // Room in the contour for this many floats of segment
  const sizeContour = (total: number) => {
    if (total <= contourBuffer.array.length) return;
    contourGeometry.dispose();
    contourBuffer = new THREE.InstancedInterleavedBuffer(new Float32Array(6 * 2 ** Math.ceil(Math.log2(total / 6))), 6, 1);
    setContourBuffer();
  };

  // Each cut part's slabs are sorted once, off the load path: a slice at a time in idle moments after the first
  // frame (see prepare), or at once if a cut needs them first, as when a visitor lands straight on it
  const shapes = new Map<THREE.BufferGeometry, PartShape>();
  const shapeOf = (section: SectionMesh) => {
    if (!section.shape) {
      let shape = shapes.get(section.mesh.geometry);
      if (!shape) {
        shape = readShape(section.mesh.geometry);
        shapes.set(section.mesh.geometry, shape);
      }
      section.shape = shape;
    }
    return section.shape;
  };
  // The parts drawn in runs (SPLIT_FACES). Each gets two copies of its geometry, sharing its vertices: the metal's,
  // in the high order, and the phantom drawing's, in the low order. Each frame sets which run of each is drawn.
  const splits: { section: SectionMesh; slabs: Slabs; runs: FaceRuns; solid: THREE.BufferGeometry; phantom: THREE.BufferGeometry }[] = [];
  const splitPart = (section: SectionMesh, slabs: Slabs, runs: FaceRuns) => {
    const source = section.mesh.geometry;
    const copy = (order: Uint32Array) => {
      const geometry = new THREE.BufferGeometry();
      for (const name of Object.keys(source.attributes)) geometry.setAttribute(name, source.attributes[name]);
      geometry.setIndex(new THREE.BufferAttribute(order, 1));
      geometry.boundingBox = source.boundingBox;
      owned.push(geometry);
      return geometry;
    };
    const solid = copy(runs.high);
    const phantom = copy(runs.low);
    section.mesh.geometry = solid;
    for (const mesh of section.phantom) mesh.geometry = phantom;
    splits.push({ section, slabs, runs, solid, phantom });
  };
  // Moves the sorting of a part's slabs for plane i on by one slice (or, with all, to the end), and returns the
  // slabs once they are sorted. The cross cut's slabs of a large part come with its runs (see prepare).
  const sortSlabs = (section: SectionMesh, i: number, all: boolean) => {
    let job = section.jobs[i];
    if (!section.slabs[i] && !job) {
      const shape = shapeOf(section);
      section.mesh.updateWorldMatrix(true, false);
      job = section.jobs[i] = buildSlabs(shape, section.mesh.matrixWorld, planes[i].normal, i === 1 && shape.faceCount > SPLIT_FACES);
    }
    while (job) {
      const step = job.next();
      if (step.done) {
        section.slabs[i] = step.value;
        section.jobs[i] = job = null;
      } else if (!all) break;
    }
    return section.slabs[i];
  };
  const slabsOf = (section: SectionMesh, i: number) => sortSlabs(section, i, true)!;
  // Writes plane i's section into its segment buffer, growing it if it must, and returns its length in floats
  const sectionOf = (i: number, plane: THREE.Plane, cut: (s: number) => boolean) => {
    const section = sections[i];
    const fill = () => {
      let n = 0;
      let s = 0;
      section.ends.forEach((_, group) => {
        for (; s < sectionMeshes.length && sectionMeshes[s].group === group && n >= 0; s++) {
          const entry = sectionMeshes[s];
          if (cut(s)) n = sectionSegments(shapeOf(entry), slabsOf(entry, i), entry.mesh.matrixWorld, plane, section.segments, n);
        }
        section.ends[group] = n;
      });
      return n;
    };
    let n = fill();
    // Out of room: grow and start again
    while (n < 0) {
      section.segments = new Float32Array(section.segments.length * 2);
      n = fill();
    }
    return n;
  };

  // Each part's assembled position and how far it travels along the axis in the exploded view
  const parts: { node: THREE.Object3D; base: number; explode: number }[] = [];
  gltf.scene.traverse((object) => {
    const explode = object.userData?.explode;
    if (typeof explode === 'number') parts.push({ node: object, base: object.position.y, explode });
  });

  const channelPath: ChannelSample[] = Array.isArray(gltf.scene.userData?.channelPath) ? gltf.scene.userData.channelPath : [];
  channelPath.sort((a, b) => a[0] - b[0]);
  // The channel centreline radius along the axis, at even steps, for the surface shader's channel voids
  if (channelPath.length >= 2) {
    const first = channelPath[0][0];
    const last = channelPath[channelPath.length - 1][0];
    const table = uniforms.uChannelR.value as Float32Array;
    let i = 1;
    for (let k = 0; k < CHANNEL_SAMPLES; k++) {
      const y = lerp(first, last, k / (CHANNEL_SAMPLES - 1));
      while (i < channelPath.length - 1 && channelPath[i][0] < y) i++;
      const [y0, r0] = channelPath[i - 1];
      const [y1, r1] = channelPath[i];
      table[k] = y1 === y0 ? r0 : lerp(r0, r1, (y - y0) / (y1 - y0));
    }
    (uniforms.uChannelSpan.value as THREE.Vector3).set(first, last, CHANNEL_HALF);
  }

  // The circle round the outlined channel, drawn over the render with a camera that maps one unit to one device
  // pixel: the paper rim first, then the ink line on it
  const marks = new THREE.Scene();
  const markCamera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  const markQuad = new THREE.PlaneGeometry(1, 1);
  owned.push(markQuad);
  const mark = (color: THREE.Vector3) => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: color },
        uOpacity: { value: 1 },
        uCircle: { value: new THREE.Vector3() },
        uStroke: { value: 1 },
      },
      vertexShader: MARK_VERTEX,
      fragmentShader: MARK_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(markQuad, material);
    mesh.frustumCulled = false;
    // Drawn in the order they are made
    mesh.renderOrder = marks.children.length;
    marks.add(mesh);
    owned.push(material);
    return mesh;
  };
  const channelHalo = mark(PAPER_OUT);
  const channelLine = mark(INK_OUT);
  // Places a mark's quad over its circle (device pixels) and sets the circle
  const placeCircle = (target: THREE.Mesh, x: number, y: number, r: number, stroke: number, opacity: number) => {
    const material = target.material as THREE.ShaderMaterial;
    const reach = r + stroke + 2;
    target.position.set(x, y, 0);
    target.scale.set(reach * 2, reach * 2, 1);
    material.uniforms.uCircle.value.set(x, y, r);
    material.uniforms.uStroke.value = stroke;
    material.uniforms.uOpacity.value = opacity;
  };
  // The outlined channel's circle this frame (device pixels), or null
  let channelMark: { x: number; y: number; r: number } | null = null;

  // Label anchors are measured from each node's geometry, so they follow the parts as they explode
  const boxCenter = (node: THREE.Object3D) => {
    const box = new THREE.Box3().setFromObject(node);
    return box.getCenter(new THREE.Vector3());
  };
  const byName = (name: string) => gltf.scene.getObjectByName(name) ?? null;

  let width = 1;
  let height = 1;
  let ratio = 1;
  let progress = Number.NaN;
  let frame: AltairFrame = frameAt(-1);
  let cutY: number | null = null;
  let channelAt: THREE.Vector3 | null = null;
  let disposed = false;

  const channelSample = (y: number): ChannelSample | null => {
    if (channelPath.length < 2 || y < channelPath[0][0] || y > channelPath[channelPath.length - 1][0]) return null;
    let i = 1;
    while (i < channelPath.length - 1 && channelPath[i][0] < y) i++;
    const [y0, r0, t0] = channelPath[i - 1];
    const [y1, r1, t1] = channelPath[i];
    const t = y1 === y0 ? 0 : (y - y0) / (y1 - y0);
    // Unwrap the angle so the ring doesn't spin the long way round between two samples
    let dt = t1 - t0;
    if (dt > 180) dt -= 360;
    if (dt < -180) dt += 360;
    return [y, lerp(r0, r1, t), t0 + dt * t];
  };

  // The key's shadow camera is fitted once, round the engine both assembled and fully exploded, so its texels
  // never shift as the parts slide or the cuts move (which would make the shadow edges crawl), and the map is only
  // drawn again when something that moves a shadow has changed. The fit also measures the furthest any part
  // travels, fully exploded, which is how far a shadow moves with the explode.
  let explodeReach = 0;
  const fitShadow = () => {
    const bounds = assembled.clone();
    const seated = parts.map((part) => part.node.getWorldPosition(new THREE.Vector3()));
    for (const part of parts) part.node.position.y = part.base + part.explode;
    root.updateMatrixWorld(true);
    for (const mesh of meshes) bounds.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld));
    parts.forEach((part, i) => {
      explodeReach = Math.max(explodeReach, part.node.getWorldPosition(new THREE.Vector3()).distanceTo(seated[i]));
    });
    for (const part of parts) part.node.position.y = part.base;
    root.updateMatrixWorld(true);
    bounds.getCenter(key.target.position);
    key.position.copy(key.target.position).addScaledVector(KEY_DIR, 1000);
    key.updateMatrixWorld();
    key.target.updateMatrixWorld();
    const shadowCamera = key.shadow.camera;
    shadowCamera.position.copy(key.position);
    shadowCamera.lookAt(key.target.position);
    shadowCamera.updateMatrixWorld();
    const lightSpace = new THREE.Box3();
    const corner = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z);
      lightSpace.expandByPoint(corner.applyMatrix4(shadowCamera.matrixWorldInverse));
    }
    // The light looks down its -z axis, so the nearest point has the largest z
    shadowCamera.left = lightSpace.min.x - 2;
    shadowCamera.right = lightSpace.max.x + 2;
    shadowCamera.bottom = lightSpace.min.y - 2;
    shadowCamera.top = lightSpace.max.y + 2;
    shadowCamera.near = -lightSpace.max.z - 2;
    shadowCamera.far = -lightSpace.min.z + 2;
    shadowCamera.updateProjectionMatrix();
  };
  fitShadow();
  // Where a frame puts what moves a shadow, in mm: how far the parts have travelled, and the two cut planes (a cut
  // that is off sits where it cuts nothing). The camera, the line drawing and the light sweep move no shadow, and
  // neither does a resize.
  const shadowState = (state: AltairFrame) => [
    state.explode * explodeReach,
    lengthPlaneZ(state.lengthCut),
    state.crossCut === null ? CUT_FROM_Y : cutPlaneY(state.crossCut),
  ];
  // What the shadow map was last drawn for, and the redraw waiting for the scroll to rest
  let drawnFor: number[] | null = null;
  let settle: ReturnType<typeof setTimeout> | undefined;

  // Lays out the cut faces for the current planes and camera. Only the parts a facing plane runs through count the
  // section and draw a contour, so a frame with no cut costs nothing extra. Each cut face's rectangle covers just
  // the parts it cuts, trimmed by the other plane where both cuts are open. A plane whose cut face looks away from
  // the camera draws nothing: from its kept side the metal itself hides the cut.
  const groupBoxes = SECTIONS.map(() => new THREE.Box3());
  const layoutCuts = (explode: number) => {
    if (!stenciled) return;
    scene.updateMatrixWorld();
    const active = planes.map((plane) => plane.constant !== OFF);
    const facing = planes.map((plane, i) => active[i] && plane.distanceToPoint(camera.position) < 0);

    for (const section of sectionMeshes) section.box.copy(section.mesh.geometry.boundingBox!).applyMatrix4(section.mesh.matrixWorld);
    const cuts = sectionMeshes.map((section) => planes.map((plane, i) => facing[i] && !(i === 0 && section.whole) && section.box.intersectsPlane(plane)));

    // The contour only changes when a plane or the parts move, not with the camera
    const cutKey = `${planes[0].constant},${planes[1].constant},${facing},${explode}`;
    if (cutKey !== contourKey) {
      contourKey = cutKey;
      sections.forEach((section, i) => {
        const sectionKey = facing[i] ? `${planes[i].constant},${explode}` : '';
        if (sectionKey !== section.key) {
          section.key = sectionKey;
          section.length = sectionOf(i, planes[i], (s) => cuts[s][i]);
        }
        // The fan is trimmed by the other plane, so it is written again when either moves
        const fillKey = `${sectionKey};${planes[1 - i].constant}`;
        if (fillKey === section.fillKey) return;
        section.fillKey = fillKey;
        writeFill(i);
      });

      // Both sections into the one line buffer, each trimmed to the side of the other plane it keeps
      sizeContour(sections[0].length + sections[1].length);
      const out = contourBuffer.array as Float32Array;
      let n = 0;
      sections.forEach(({ segments, length }, i) => {
        for (let k = 0; k < length; k += 6) n = trimSegment(segments, k, planes[1 - i], out, n);
      });
      contourGeometry.instanceCount = n / 6;
      contourBuffer.clearUpdateRanges();
      contourBuffer.addUpdateRange(0, n);
      contourBuffer.needsUpdate = true;
    }
    contour.visible = contourGeometry.instanceCount > 0;
    fills.forEach((fill, i) => {
      fill.visible = sections[i].length > 0;
    });

    for (let i = 0; i < planes.length; i++) {
      for (const box of groupBoxes) box.makeEmpty();
      sectionMeshes.forEach((section, s) => {
        if (cuts[s][i]) groupBoxes[section.group].union(section.box);
      });
      caps[i].forEach((cap, group) => {
        const box = groupBoxes[group];
        cap.visible = !box.isEmpty();
        if (!cap.visible) return;
        box.expandByScalar(1);
        if (i === 0) {
          // Trimmed to the nozzle side of the cross cut
          if (active[1]) box.min.x = Math.max(box.min.x, -planes[1].constant);
          cap.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, planes[0].constant);
          cap.scale.set(box.max.x - box.min.x, box.max.y - box.min.y, 1);
        } else {
          // Trimmed to the far side of the lengthwise cut
          if (active[0]) box.max.z = Math.min(box.max.z, planes[0].constant);
          cap.position.set(-planes[1].constant, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
          cap.scale.set(box.max.z - box.min.z, box.max.y - box.min.y, 1);
        }
        cap.visible = cap.scale.x > 0 && cap.scale.y > 0;
      });
    }
  };

  const apply = (next: AltairFrame) => {
    frame = next;
    // Draw-in and sweep run left to right along the engine
    uniforms.uRevealX.value = lerp(SWEEP_FROM, SWEEP_TO, next.lines);
    uniforms.uSweepX.value = next.sweep <= 0 ? SWEEP_FROM - 50 : lerp(SWEEP_FROM, SWEEP_TO, next.sweep);
    uniforms.uBand.value = next.sweep > 0 && next.sweep < 1 ? 1 : 0;
    // Layers rather than visible, which would take the phantom copies (their children) off with them
    if (inkOn !== next.sweep < 1) {
      inkOn = next.sweep < 1;
      for (const object of ink) {
        if (inkOn) object.layers.set(0);
        else object.layers.disableAll();
      }
    }

    for (const part of parts) part.node.position.y = part.base + part.explode * next.explode;

    planes[0].constant = next.lengthCut > 0 ? lengthPlaneZ(next.lengthCut) : OFF;
    if (next.crossCut === null) {
      planes[1].constant = OFF;
      cutY = null;
    } else {
      cutY = cutPlaneY(next.crossCut);
      // World x of the cut is -cutY; keep everything on the nozzle side of it, and draw the rest in phantom
      planes[1].constant = cutY;
      phantomPlanes[0].constant = -cutY;
    }
    const cuts = uniforms.uCuts.value as THREE.Vector4[];
    planes.forEach((plane, i) => cuts[i].set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant));
    phantomOn = next.crossCut !== null && next.crossCut > 0;
    (uniforms.uPhantomFade.value as THREE.Vector3).set(cutY === null ? OFF : -cutY, PHANTOM_FADE_MM, next.phantomFade);
    // The parts sit where the spans were measured only while assembled (the timeline keeps them so while the cross
    // cut is on)
    const cutX = cutY === null || next.explode > 0 ? null : -cutY;
    for (const span of spans) {
      const solid = cutX === null || span.max > cutX;
      const phantom = cutX !== null && span.min < cutX;
      for (const object of span.solid) {
        if (solid) object.layers.set(0);
        else object.layers.disableAll();
      }
      for (const object of span.phantom) {
        if (phantom) object.layers.set(PHANTOM_LAYER);
        else object.layers.disableAll();
      }
    }

    channelAt = null;
    const sample = cutY !== null && next.channel > 0 ? channelSample(cutY) : null;
    if (sample) {
      const [y, r, theta] = sample;
      const rad = THREE.MathUtils.degToRad(theta + CHANNEL_TURN);
      // GLB (r cos, y, -r sin) turned a quarter about Z
      channelAt = new THREE.Vector3(-y, r * Math.cos(rad), -r * Math.sin(rad));
    }

    camera.position.set(...next.camera.position);
    const aspect = width / height;
    const half = THREE.MathUtils.degToRad(next.camera.fov) / 2;
    camera.fov = aspect >= DESIGN_ASPECT ? next.camera.fov : THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(half) * DESIGN_ASPECT) / aspect));
    camera.lookAt(...next.camera.target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // The outlined channel's circle, in device pixels from the bottom left as gl_FragCoord counts them, sized to the
    // spacing between channels at the cut's scale on screen
    channelMark = null;
    if (channelAt && sample) {
      const view = channelAt.clone().applyMatrix4(camera.matrixWorldInverse);
      const ndc = channelAt.clone().project(camera);
      if (view.z < 0 && ndc.z > -1 && ndc.z < 1) {
        const pxPerMm = (camera.projectionMatrix.elements[5] * height * ratio) / 2 / -view.z;
        channelMark = {
          x: ((ndc.x + 1) / 2) * width * ratio,
          y: ((ndc.y + 1) / 2) * height * ratio,
          r: Math.max(CHANNEL_MARK * ((2 * Math.PI * sample[1]) / CHANNEL_COUNT), CHANNEL_HALF) * pxPerMm,
        };
      }
    }

    layoutCuts(next.explode);

    // A split part's runs: the metal draws the faces that end at or past the cut's slab, and the phantom drawing
    // those that start at or before it (the clipping planes then trim both exactly). The cross cut's plane faces
    // along x, so a slab is 2 mm of the part's own x, which sits at the part's x offset in the world.
    for (const { section, slabs, runs, solid, phantom } of splits) {
      if (cutX === null) {
        solid.setDrawRange(0, Infinity);
        continue;
      }
      const slabCount = slabs.start.length - 1;
      const slab = Math.floor((cutX - section.mesh.matrixWorld.elements[12] - slabs.from) / SLAB_MM);
      const from = runs.highStart[Math.min(Math.max(slab, 0), slabCount)];
      solid.setDrawRange(3 * from, 3 * (runs.highStart[slabCount] - from));
      phantom.setDrawRange(0, 3 * runs.lowStart[Math.min(Math.max(slab + 1, 0), slabCount)]);
    }
  };

  // While the cross cut is on, the phantom drawing goes down first; the metal then draws over it with fresh depth,
  // so the drawing shows only where there is paper around the metal. The shadow map, when it is due, is only ever
  // drawn with the metal's pass, whose layer holds what casts it. The outlined channel's circle goes on last, over
  // everything.
  const render = (shadow = false) => {
    if (disposed) return;
    renderer.shadowMap.needsUpdate = false;
    if (phantomOn) {
      camera.layers.set(PHANTOM_LAYER);
      renderer.render(scene, camera);
      camera.layers.set(0);
      renderer.autoClear = false;
      renderer.clearDepth();
    }
    renderer.shadowMap.needsUpdate = shadow;
    renderer.render(scene, camera);
    if (channelMark && frame.channel > 0) {
      const { x, y, r } = channelMark;
      placeCircle(channelHalo, x, y, r + (MARK_HALO_PX * ratio) / 2, (MARK_LINE_PX + MARK_HALO_PX) * ratio, frame.channel);
      placeCircle(channelLine, x, y, r, MARK_LINE_PX * ratio, frame.channel);
      renderer.autoClear = false;
      renderer.render(marks, markCamera);
    }
    renderer.autoClear = true;
  };

  // Whether the frame just set up should draw the shadow map again: once a shadow has moved SHADOW_STEP_MM since
  // the map was last drawn. Short of that, it is drawn again once the scroll has rested for REST_MS.
  const shadowMoved = () => {
    clearTimeout(settle);
    const state = shadowState(frame);
    const moved = drawnFor ? Math.max(...state.map((value, i) => Math.abs(value - drawnFor![i]))) : Infinity;
    if (moved >= SHADOW_STEP_MM) {
      drawnFor = state;
      return true;
    }
    if (moved > 0) {
      settle = setTimeout(() => {
        if (disposed) return;
        drawnFor = shadowState(frame);
        apply(frame);
        render(true);
      }, REST_MS);
    }
    return false;
  };

  const project = (point: THREE.Vector3 | null, shown: boolean): Anchor => {
    if (!point || !shown) return { x: 0, y: 0, visible: false };
    const ndc = point.clone().project(camera);
    return {
      x: ((ndc.x + 1) / 2) * width,
      y: ((1 - ndc.y) / 2) * height,
      visible: ndc.z > -1 && ndc.z < 1,
    };
  };

  // Off the load path, once the first frame is up: sort each cut part's faces into slabs for both planes, a slice at
  // a time, so they are ready well before the lengthwise cut at 0.42. Then draw each cut once (SECTION_WARM_P) into
  // a single pixel, so its buffers are sized and go up to the GPU here, with its bindings, rather than on the first
  // scroll into it. The frame that is showing is drawn again in the same task, so the browser never shows the
  // warm-up, and the shadow map is left as it was. The large parts start drawing in runs with the first warm-up, so
  // their new index arrays go up with it. Each step yields what the next one waits for: an idle slice, or a rest.
  function* prepare(): Generator<PrepWait, void, void> {
    for (const section of sectionMeshes) {
      for (const i of [0, 1]) {
        while (!sortSlabs(section, i, false)) yield 'slice';
      }
    }
    for (const p of SECTION_WARM_P) {
      yield 'rest';
      if (p === SECTION_WARM_P[0]) {
        for (const section of sectionMeshes) {
          const slabs = section.slabs[1];
          if (slabs?.runs) splitPart(section, slabs, slabs.runs);
        }
      }
      const showing = frame;
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      apply(frameAt(p));
      render();
      renderer.setScissorTest(false);
      apply(showing);
      render();
    }
  }
  // The prep runs a step at a time in the browser's idle moments, a slice only while the moment has more than
  // PREP_SLICE_MS left, a warm-up step only once the page has rested for REST_MS: no frame drawn here and no scroll
  // anywhere on the page, so a visitor scrolling past the scene never meets one. Where the browser can't say when it
  // is idle (Safari), a moment counts as idle once the page has rested.
  type Deadline = { timeRemaining(): number };
  let prep: Generator<PrepWait, void, void> | null = null;
  let prepStarted = false;
  let wait: PrepWait = 'slice';
  let lastMove = 0;
  const moved = () => {
    lastMove = performance.now();
  };
  window.addEventListener('scroll', moved, { passive: true });
  const idle = (job: (deadline: Deadline) => void) => {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(job);
      return;
    }
    setTimeout(() => {
      const start = performance.now();
      const rested = start - lastMove >= REST_MS;
      job({ timeRemaining: () => (rested ? Math.max(0, start + 50 - performance.now()) : 0) });
    }, 50);
  };
  const runPrep = (deadline: Deadline) => {
    if (disposed || !prep) return;
    const stop = performance.now() + PREP_BUDGET_MS;
    while (
      deadline.timeRemaining() > PREP_SLICE_MS &&
      performance.now() < stop &&
      (wait === 'slice' || performance.now() - lastMove >= REST_MS)
    ) {
      const step = prep.next();
      if (step.done) {
        prep = null;
        return;
      }
      wait = step.value;
    }
    idle(runPrep);
  };

  // Build every shader now, in parallel where the browser can, rather than one at a time in the middle of the
  // scroll. Then draw one frame with the shadow map due, in a task of its own, so the shadow's own shaders (which
  // only the shadow pass builds) are ready too. Give up waiting after a few seconds: anything not ready then builds
  // when first drawn.
  await Promise.race([
    Promise.all([renderer.compileAsync(scene, camera), renderer.compileAsync(marks, markCamera)]),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  await yieldToMain();
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
  renderer.clear();
  // The engine as it loads is assembled and uncut, as the scene is until 0.15
  drawnFor = shadowState(frame);

  return {
    setProgress(p: number) {
      // frameAt holds the same frame before -1 and after 1, so there is nothing new to draw out there
      const next = Number.isNaN(p) ? -1 : Math.min(Math.max(p, -1), 1);
      if (disposed || next === progress) return;
      progress = next;
      moved();
      apply(frameAt(next));
      render(shadowMoved());
      if (stenciled && !prepStarted) {
        prepStarted = true;
        prep = prepare();
        idle(runPrep);
      }
    },
    resize(nextWidth: number, nextHeight: number, dpr: number) {
      if (disposed) return;
      width = Math.max(1, nextWidth);
      height = Math.max(1, nextHeight);
      // Cap the drawing buffer at about 4.2 million pixels so 4K screens don't pay for every device pixel
      ratio = Math.min(dpr, maxRatio, width < PHONE_WIDTH ? PHONE_RATIO : 2, Math.sqrt(4_200_000 / (width * height)));
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      uniforms.uHatch.value = ratio;
      uniforms.uOutline.value = OUTLINE_PX * ratio;
      for (const material of capMaterials) {
        material.uniforms.uLine.value = HATCH_LINE_PX * ratio;
        material.uniforms.uMinGap.value = HATCH_GAP_PX * ratio;
      }
      const deviceWidth = Math.round(width * ratio);
      const deviceHeight = Math.round(height * ratio);
      (uniforms.uResolution.value as THREE.Vector2).set(deviceWidth, deviceHeight);
      markCamera.right = deviceWidth;
      markCamera.top = deviceHeight;
      markCamera.updateProjectionMatrix();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      if (!Number.isNaN(progress)) {
        apply(frame);
        render(shadowMoved());
      }
    },
    anchors() {
      scene.updateMatrixWorld();
      const shown = frame.labels > 0;
      const labels = {} as Record<LabelId, Anchor>;
      for (const id of Object.keys(LABEL_NODES) as Exclude<LabelId, 'fasteners'>[]) {
        const node = byName(LABEL_NODES[id]);
        labels[id] = project(node ? boxCenter(node) : null, shown);
      }
      // The lowest flange screw on screen carries the fastener label, which sits below the engine
      let lowest: Anchor = { x: 0, y: 0, visible: false };
      for (const name of FLANGE_SCREWS) {
        const node = byName(name);
        if (!node) continue;
        const anchor = project(boxCenter(node), shown);
        if (anchor.visible && (!lowest.visible || anchor.y > lowest.y)) lowest = anchor;
      }
      labels.fasteners = lowest;
      return {
        labels,
        section: project(SECTION_POINT, frame.sectionLabel > 0),
        channel: project(channelAt, frame.channel > 0),
        // The middle of the cut face, which the channel label points away from
        cutCenter: project(cutY === null ? null : new THREE.Vector3(-cutY, 0, 0), true),
        cutY,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(settle);
      window.removeEventListener('scroll', moved);
      canvas.removeEventListener('webglcontextlost', lost);
      for (const item of owned) item.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
      // Hand the GPU context back now, rather than whenever the browser gets round to it (unless it is already gone)
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
    },
  };
}
