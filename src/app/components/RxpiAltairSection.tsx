'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { motion, useMotionValueEvent } from 'framer-motion';
import { Play } from 'lucide-react';
import { useScene, useSceneValue } from './RxpiScene';
import RxpiSceneItem from './RxpiSceneItem';
import { leaderKnees } from './altair/leaders';
import { frameAt } from './altair/timeline';
import type { CaptionId } from './altair/timeline';
import type { AltairViewer, LabelId } from './altair/viewer';

// The 3D model and the section stills sit in a folder git ignores until the team signs off on publishing them.
// The manifest says what is there; without it the section shows the exterior still and the report's figure.
const MANIFEST_URL = '/rocket/aquila/3d/manifest.json';

const ASSEMBLED = {
  src: '/rocket/aquila/altair_assembled.webp',
  width: 1600,
  height: 900,
  alt: 'RPU-2 Altair assembled: the printed AlSi10Mg thrust chamber, the manifold bolted to its flange, and the N2O inlet fitting on the pintle closeout',
  caption: 'Altair as frozen at CDR, rendered from the team’s CAD.',
};
const REPORT_FIGURE = {
  src: '/rocket/aquila/altair_exploded_labeled.jpg',
  width: 2400,
  height: 1081,
  alt: 'Exploded view of Altair, labeled: N2O inlet fitting, pintle closeout and pintle, flange locknuts and screws, the aluminum manifold and the printed AlSi10Mg thrust chamber',
  caption: 'Exploded view from the Altair design report, October 2026.',
};
// Sizes as the asset pipeline renders them
const SECTION_STILLS = {
  halfSection: {
    width: 1600,
    height: 900,
    alt: 'Altair cut in half lengthwise, the cut faces in red, showing the cooling channels as a row of slots inside the chamber and nozzle wall',
    caption: 'Section A-A: Altair cut in half lengthwise, showing the cooling channels inside the chamber wall.',
  },
  ring: {
    width: 1600,
    height: 1000,
    alt: 'Altair cut across the chamber, the cut face in red, showing a ring of 90 cooling channel ports inside the wall',
    caption: 'Ethanol runs through 90 helical channels in the chamber wall.',
  },
};

// Part labels for the exploded view, worded as in the design report. Top-row labels sit above the engine and
// bottom-row ones below it; McMaster numbers are the only text set in mono. A phone's top row can't hold four labels,
// so there the chamber's joins the bottom row (narrowRow).
const LABELS: { id: LabelId; name: string; part?: string; row: Row; narrowRow?: Row }[] = [
  { id: 'fitting', name: 'N2O inlet fitting', part: 'McMaster 50715K915', row: 'top' },
  { id: 'closeout', name: 'Pintle closeout', row: 'top' },
  { id: 'manifold', name: '6061-T6 manifold', row: 'top' },
  { id: 'chamber', name: 'Printed AlSi10Mg thrust chamber', row: 'top', narrowRow: 'bottom' },
  { id: 'pintle', name: 'T2 copper pintle', row: 'bottom' },
  { id: 'fasteners', name: 'Flange screws and locknuts', part: 'McMaster 92210A336, 93298A201', row: 'bottom' },
];
// Stages narrower than this (Tailwind's sm, so the classes below agree) take the phone layout
const NARROW = 640;
// A phone's stage is tall for the engine across it, so there the label rows close in to this far from the parts (px)
// rather than wait at the stage's edges
const NARROW_REACH = 56;

const CAPTIONS: Record<CaptionId, string> = {
  cdr: 'As frozen at CDR, November 2026. In manufacturing now.',
  channels: 'Ethanol runs through 90 helical channels in the chamber wall.',
};

// Stations along the engine axis (mm from the throat, toward the injector) for the cross-section's scale
const STATIONS = [
  { name: 'Injector end', y: 214.63 },
  { name: 'Chamber', y: 140 },
  { name: 'Throat', y: 0.5 },
  { name: 'Nozzle exit', y: -117.86 },
];
const STATION_TOP = STATIONS[0].y;
const STATION_SPAN = STATIONS[0].y - STATIONS[STATIONS.length - 1].y;
// How far along the scale a station sits, from the injector end (0) to the nozzle exit (1)
const stationShare = (y: number) => Math.min(Math.max((STATION_TOP - y) / STATION_SPAN, 0), 1);

// Lowercases a label's first word for use mid-sentence, leaving part names like N2O, 6061-T6 and T2 alone
const midSentence = (name: string) => (/^[A-Z][a-z]/.test(name) ? name[0].toLowerCase() + name.slice(1) : name);

const DESCRIPTION =
  'Animation, driven by scrolling: Altair is drawn in ink lines, then turns to metal. It comes apart into its parts: ' +
  LABELS.map((label) => midSentence(label.name)).join(', ') +
  '. It is then cut in half lengthwise, with the cut faces in red and the cooling channels inside the wall, and a cross-section travels from the injector end to the nozzle exit, showing the ring of 90 channels, while the part it has passed stays as a faint line drawing.';

// Room kept free above and below the engine for the label rows and the caption. A row too wide for the stage at
// the usual spacing (a narrow stage with large text) closes up, down to the smaller gap.
const LABEL_GAP = 16;
const MIN_LABEL_GAP = 4;
const EDGE = 12;
// The channel label's leader runs straight out from the middle of the cut face: from just outside the outlined
// channel to this far from it (px)
const CHANNEL_LEADER = [14, 64];

type Row = 'top' | 'bottom';
type Manifest = { model?: string; stills?: { halfSection?: string; ring?: string } };

type Box = { width: number; height: number };
type Sizes = { width: number; height: number; captionBand: number; labels: Partial<Record<LabelId, Box>>; channel: Box };
const NO_BOX: Box = { width: 0, height: 0 };
const box = (el: HTMLElement | null | undefined): Box => (el ? { width: el.offsetWidth, height: el.offsetHeight } : NO_BOX);

// Asked once per visit, as soon as this module loads
let manifestRequest: Promise<Manifest | null> | null = null;
const loadManifest = () =>
  (manifestRequest ??= fetch(MANIFEST_URL)
    .then((response) => (response.ok ? (response.json() as Promise<Manifest>) : null))
    .catch(() => null));

// Whether this browser can run the viewer: WebGL 2, with drawing into half-float targets (the viewer bakes its studio
// light into them). Asked once, on a throwaway canvas, before anything is downloaded for it.
let viewerSupported: boolean | null = null;
function canRunViewer() {
  if (viewerSupported === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      viewerSupported = !!gl && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
      // Hand the probe's context straight back
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      viewerSupported = false;
    }
  }
  return viewerSupported;
}

// null while the server renders and the page hydrates, before the browser has said
function useMediaQuery(query: string) {
  return useSyncExternalStore<boolean | null>(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => null
  );
}

// Screens the walkthrough runs on: any at least 440px tall, so phones held upright, and laptops at 125% display scaling
// or browser zoom. The page pins the Altair scene on these (its `screens`), and the pinnable variant in globals.css is
// the same query with motion allowed.
export const ALTAIR_SCREENS = '(min-height: 440px)';

// The live stage runs where the browser can draw it, data saving is off, the screen is tall enough, motion is allowed
// (or the reader asked to play it anyway) and the model is actually there. Everyone else gets the stills. Until the
// browser has answered all of that, the section is laid out for either, and CSS shows the stage on pinnable screens:
// the scene then measures its real layout from the first paint, so a reload or a link lands where it should.
type Show = 'stage' | 'stills' | 'either';

// Why the stills show in place of the walkthrough, said above them. Without the model there is no walkthrough to miss,
// so nothing is said.
type Why = 'unsupported' | 'lost' | 'data' | 'upright' | 'short' | 'reduced';
const WHY: Record<Why, string> = {
  unsupported: 'This browser can’t draw the 3D walkthrough, so these are still images.',
  lost: 'The 3D walkthrough stopped, so these are still images. Reload the page to try again.',
  data: 'Data saver is on, so these are still images in place of the 3D walkthrough.',
  upright: 'These are still images. Turn your phone upright to see the 3D walkthrough.',
  short: 'This window is too short for the 3D walkthrough, so these are still images. Make the window taller or zoom out to see it.',
  reduced: 'Your device is set to reduce motion, so these are still images. The 3D walkthrough takes the engine apart as you scroll.',
};

function useAltair3d() {
  const { playingAnyway, playAnyway } = useScene();
  const roomy = useMediaQuery(ALTAIR_SCREENS);
  const reduce = useMediaQuery('(prefers-reduced-motion: reduce)');
  const sideways = useMediaQuery('(pointer: coarse) and (orientation: landscape)');
  const [manifest, setManifest] = useState<Manifest | null | undefined>(undefined);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    let live = true;
    loadManifest().then((result) => live && setManifest(result));
    return () => {
      live = false;
    };
  }, []);

  let show: Show = 'either';
  let why: Why | null = null;
  if (manifest === null || (manifest && !manifest.model)) {
    show = 'stills';
  } else if (roomy !== null && reduce !== null) {
    const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const reason: Why | null = !canRunViewer()
      ? 'unsupported'
      : lost
        ? 'lost'
        : saveData
          ? 'data'
          : !roomy
            ? sideways
              ? 'upright'
              : 'short'
            : reduce && !playingAnyway
              ? 'reduced'
              : null;
    if (reason) {
      show = 'stills';
      // Said once the manifest confirms there is a model to miss
      if (manifest) why = reason;
    } else if (manifest) {
      show = 'stage';
    }
  }
  return { show, why, manifest: manifest ?? null, onLost: useCallback(() => setLost(true), []), playAnyway, playingAnyway };
}

// On pinnable screens the section is exactly as tall as the pinned stage allows, so the scene still fits and pins.
// The stage pads by 2rem, and the scene's fit check by 32px whatever the font size, so this keeps clear of the
// larger. In a short window (a laptop at 125% scaling, say) the heading and introduction stand beside the stage
// rather than above it, so the stage keeps the window's whole height.
const STAGE_FRAME =
  'flex h-[calc(100svh-var(--rx-subnav)-max(2rem,32px)-1px)] flex-col md:short:grid md:short:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]';
const EITHER_FRAME =
  'pinnable:flex pinnable:h-[calc(100svh-var(--rx-subnav)-max(2rem,32px)-1px)] pinnable:flex-col pinnable:md:short:grid pinnable:md:short:grid-cols-[minmax(0,5fr)_minmax(0,9fr)]';
// The header's share of that: centred beside the stage, one column, the introduction at body size
const BESIDE: Record<Show, { header: string; columns: string; lead: string }> = {
  stage: { header: 'md:short:self-center', columns: 'md:short:grid-cols-1', lead: 'md:short:text-rx-body' },
  either: { header: 'pinnable:md:short:self-center', columns: 'pinnable:md:short:grid-cols-1', lead: 'pinnable:md:short:text-rx-body' },
  stills: { header: '', columns: '', lead: '' },
};

// On a phone the walkthrough needs the whole frame below the heading, so its introduction sits over the top of the
// stage while the engine is drawn, and fades out (over this progress) before the part labels arrive there
const LEAD_FADE = [0.06, 0.14];
// Where the introduction shows in the header: everywhere with the stills, and off a phone with the stage
const HEADER_LEAD: Record<Show, string> = { stage: 'max-sm:hidden', either: 'max-sm:pinnable:hidden', stills: '' };

type Props = {
  title: string;
  lead: string;
};

// The Engine scene on /rocket/aquila. On a pinned screen the real Altair CAD runs live: drawn in lines, turned to
// metal, taken apart, cut in half, then sectioned along its length, all following the scroll. Elsewhere the same
// story is told with still figures.
export default function RxpiAltairSection({ title, lead }: Props) {
  const { show, why, manifest, onLost, playAnyway, playingAnyway } = useAltair3d();
  const shown = useRef(show);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const focused = useRef(false);

  // Dropping the stage for the stills (no model, or WebGL gave out) changes the section's height a lot, so have
  // the scene check again whether it can pin
  useEffect(() => {
    if (shown.current === show) return;
    shown.current = show;
    window.dispatchEvent(new Event('resize'));
  }, [show]);

  // "Play anyway" takes its own button away, so focus moves on to the walkthrough that replaced it
  useEffect(() => {
    if (show !== 'stage' || !playingAnyway || focused.current) return;
    focused.current = true;
    stageRef.current?.focus({ preventScroll: true });
  }, [show, playingAnyway]);

  const either = show === 'either';
  return (
    <div className={show === 'stage' ? STAGE_FRAME : either ? EITHER_FRAME : undefined}>
      <div className={`rx-container relative z-10 ${BESIDE[show].header}`}>
        <div className={`grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end ${BESIDE[show].columns}`}>
          <RxpiSceneItem at={-0.5}>
            <h2 className="text-balance text-rx-h2 font-semibold tracking-[-0.02em] text-rxpi-ink">{title}</h2>
          </RxpiSceneItem>
          <RxpiSceneItem at={-0.42} className={HEADER_LEAD[show]}>
            <p className={`max-w-[42rem] text-pretty text-rx-lead text-rxpi-muted ${BESIDE[show].lead}`}>{lead}</p>
          </RxpiSceneItem>
        </div>
      </div>
      {show !== 'stills' && (
        <AltairStage
          ref={stageRef}
          lead={lead}
          model={show === 'stage' ? (manifest?.model ?? null) : null}
          onLost={onLost}
          hidden={either ? 'hidden pinnable:block' : ''}
        />
      )}
      {show !== 'stage' && (
        <div className={`rx-container mt-8 grid gap-10 compact:mt-5 ${either ? 'pinnable:hidden' : ''}`}>
          {why && <AltairNote why={why} onPlay={playAnyway} />}
          <AltairFigure at={-0.3} {...ASSEMBLED} />
          <AltairFigure at={-0.2} {...REPORT_FIGURE} />
          {manifest?.stills?.halfSection && (
            <AltairFigure at={-0.1} src={manifest.stills.halfSection} {...SECTION_STILLS.halfSection} />
          )}
          {manifest?.stills?.ring && <AltairFigure at={0} src={manifest.stills.ring} {...SECTION_STILLS.ring} />}
        </div>
      )}
    </div>
  );
}

// Says why the stills stand in for the walkthrough. A reader who asked for reduced motion can still play it.
function AltairNote({ why, onPlay }: { why: Why; onPlay: () => void }) {
  return (
    <RxpiSceneItem at={-0.35} className="-mb-4 flex flex-wrap items-center gap-x-6 gap-y-3">
      <p className="max-w-[42rem] text-pretty text-sm text-rxpi-muted">{WHY[why]}</p>
      {why === 'reduced' && (
        <button
          type="button"
          onClick={onPlay}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 border border-rxpi-ink px-5 py-2.5 text-sm font-medium text-rxpi-ink transition-colors duration-150 hover:bg-rxpi-ink hover:text-rxpi-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-rxpi-red focus-visible:ring-offset-2 focus-visible:ring-offset-rxpi-paper"
        >
          Play anyway
          <Play className="h-4 w-4 flex-none" aria-hidden />
        </button>
      )}
    </RxpiSceneItem>
  );
}

function AltairFigure({ at, src, width, height, alt, caption }: { at: number; src: string; width: number; height: number; alt: string; caption: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <RxpiSceneItem as="figure" at={at} from="wipe">
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(min-width: 1440px) 1310px, 100vw"
        className="mx-auto h-auto w-full"
        // Never taller than the screen leaves room for
        style={{ maxWidth: `min(100%, calc((100svh - 19rem) * ${width / height}))` }}
        onError={() => setFailed(true)}
      />
      <figcaption className="mt-2 text-sm text-rxpi-muted">{caption}</figcaption>
    </RxpiSceneItem>
  );
}

// The live stage. Until there is a model to load it shows the rendered still. `hidden` holds the classes that
// keep it off screens that can't pin it while the page is still finding out which screen it is on.
function AltairStage({
  ref,
  lead,
  model,
  onLost,
  hidden,
}: {
  ref: React.Ref<HTMLDivElement>;
  lead: string;
  model: string | null;
  onLost: () => void;
  hidden: string;
}) {
  const { smooth } = useScene();
  const leadOpacity = useSceneValue(LEAD_FADE, [1, 0], 1);
  const areaRef = useRef<HTMLDivElement | null>(null);
  const holderRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<AltairViewer | null>(null);
  const labelRefs = useRef<Partial<Record<LabelId, HTMLDivElement | null>>>({});
  const leaderRefs = useRef<Partial<Record<LabelId, SVGPathElement | null>>>({});
  const dotRefs = useRef<Partial<Record<LabelId, SVGCircleElement | null>>>({});
  const captionRefs = useRef<Partial<Record<CaptionId, HTMLParagraphElement | null>>>({});
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const channelRef = useRef<HTMLParagraphElement | null>(null);
  const channelLeaderRef = useRef<SVGPathElement | null>(null);
  const stationsRef = useRef<HTMLDivElement | null>(null);
  const captionBandRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  // The stage and overlay sizes, measured when the stage resizes or the fonts arrive rather than on each scroll
  // step, so painting only ever writes to the page
  const sizes = useRef<Sizes>({ width: 0, height: 0, captionBand: 0, labels: {}, channel: NO_BOX });
  const painted = useRef<number | null>(null);
  // Whether the stage is on screen or about to be. Away from it nothing is drawn: the frame and any resize wait until
  // the reader comes back.
  const near = useRef(false);
  const resized = useRef(true);

  const measure = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    sizes.current = {
      width: area.clientWidth,
      height: area.clientHeight,
      captionBand: captionBandRef.current?.offsetHeight ?? 0,
      labels: Object.fromEntries(LABELS.map((label) => [label.id, box(labelRefs.current[label.id])])),
      channel: box(channelRef.current),
    };
  }, []);

  // Moves every overlay to match the frame the viewer just drew. Runs on each scroll step, so it writes styles
  // through refs instead of going through React. `force` repaints the same progress after a resize.
  const paint = useCallback((p: number, force = false) => {
    const viewer = viewerRef.current;
    if (!viewer || !near.current) return;
    // The frame holds still before -1 and after 1 (through the handover to the next scene), so nothing moves there
    const clamped = Number.isNaN(p) ? -1 : Math.min(Math.max(p, -1), 1);
    if (!force && clamped === painted.current) return;
    painted.current = clamped;
    viewer.setProgress(clamped);
    const frame = frameAt(clamped);
    const anchors = viewer.anchors();
    const { width, height, captionBand, labels, channel: channelBox } = sizes.current;
    const labelBox = (id: LabelId) => labels[id] ?? NO_BOX;
    const narrow = width < NARROW;
    const rowOf = (label: (typeof LABELS)[number]) => (narrow && label.narrowRow) || label.row;

    for (const row of ['top', 'bottom'] as const) {
      // Each label wants to sit centred over its part; push neighbours apart so none overlap, then pull the row
      // back inside the frame
      const items = LABELS.filter((label) => rowOf(label) === row)
        .map((label) => ({ label, el: labelRefs.current[label.id], anchor: anchors.labels[label.id], size: labelBox(label.id) }))
        .filter((item) => item.el && item.anchor.visible)
        .sort((a, b) => a.anchor.x - b.anchor.x);
      const room = width - 2 * EDGE - items.reduce((sum, item) => sum + item.size.width, 0);
      const gap = items.length > 1 ? Math.min(LABEL_GAP, Math.max(MIN_LABEL_GAP, room / (items.length - 1))) : 0;
      const lefts = items.map((item) => item.anchor.x - item.size.width / 2);
      for (let i = 0; i < items.length; i++) {
        lefts[i] = Math.max(lefts[i], i === 0 ? EDGE : lefts[i - 1] + items[i - 1].size.width + gap);
      }
      for (let i = items.length - 1; i >= 0; i--) {
        const limit = i === items.length - 1 ? width - EDGE : lefts[i + 1] - gap;
        lefts[i] = Math.min(lefts[i], limit - items[i].size.width);
      }
      // Should the row still not fit, the first label keeps its start on the stage and overlaps its neighbour
      if (items.length) lefts[0] = Math.max(lefts[0], EDGE);
      const reach = narrow ? NARROW_REACH : Infinity;
      const ys = items.map((item) => item.anchor.y);
      const rowHeight = Math.max(0, ...items.map((item) => item.size.height));
      const tops = items.map((item) =>
        row === 'top'
          ? Math.max(0, Math.min(...ys) - reach - rowHeight)
          : Math.min(height - captionBand - item.size.height, Math.max(...ys) + reach)
      );
      const leaders = items.map((item, i) => ({
        left: lefts[i],
        right: lefts[i] + item.size.width,
        start: row === 'top' ? tops[i] + item.size.height + 4 : tops[i] - 4,
        to: item.anchor.x,
      }));
      const knees = leaderKnees(leaders, row === 'top' ? 1 : -1);
      items.forEach((item, i) => {
        const el = item.el!;
        el.style.transform = `translate(${lefts[i]}px, ${tops[i]}px)`;
        el.style.opacity = String(frame.labels);
        const { left, right, start } = leaders[i];
        const centre = (left + right) / 2;
        leaderRefs.current[item.label.id]?.setAttribute(
          'd',
          `M${centre} ${start}V${knees[i]}H${item.anchor.x}V${item.anchor.y}`
        );
        dotRefs.current[item.label.id]?.setAttribute('cx', String(item.anchor.x));
        dotRefs.current[item.label.id]?.setAttribute('cy', String(item.anchor.y));
      });
      for (const label of LABELS.filter((entry) => rowOf(entry) === row)) {
        const shown = items.some((item) => item.label.id === label.id) && frame.labels > 0;
        const el = labelRefs.current[label.id];
        if (el && !shown) el.style.opacity = '0';
        leaderRefs.current[label.id]?.setAttribute('opacity', shown ? String(frame.labels) : '0');
        dotRefs.current[label.id]?.setAttribute('opacity', shown ? String(frame.labels) : '0');
      }
    }

    for (const id of Object.keys(CAPTIONS) as CaptionId[]) {
      const el = captionRefs.current[id];
      if (el) el.style.opacity = frame.caption === id ? String(frame.captionOpacity) : '0';
    }

    const section = sectionRef.current;
    if (section) {
      section.style.opacity = anchors.section.visible ? String(frame.sectionLabel) : '0';
      section.style.transform = `translate(${anchors.section.x}px, ${anchors.section.y}px)`;
    }

    // The channel label points away from the middle of the ring, so it never lies across the cut face
    const channel = channelRef.current;
    const channelLeader = channelLeaderRef.current;
    if (channel && channelLeader) {
      const { channel: at, cutCenter } = anchors;
      const shown = at.visible && cutCenter.visible && frame.channel > 0;
      const dx = at.x - cutCenter.x;
      const dy = at.y - cutCenter.y;
      const length = Math.hypot(dx, dy) || 1;
      const [near, far] = CHANNEL_LEADER.map((distance) => [at.x + (dx / length) * distance, at.y + (dy / length) * distance]);
      channelLeader.setAttribute('d', `M${near[0]} ${near[1]}L${far[0]} ${far[1]}`);
      channelLeader.setAttribute('opacity', shown ? String(frame.channel) : '0');
      // Kept on the stage, which a phone's narrow one would otherwise cut it off at the edge
      const left = Math.min(Math.max(dx < 0 ? far[0] - 6 - channelBox.width : far[0] + 6, EDGE), width - EDGE - channelBox.width);
      channel.style.transform = `translate(${left}px, ${far[1] - channelBox.height / 2}px)`;
      channel.style.opacity = shown ? String(frame.channel) : '0';
    }

    // The scale's markers place themselves from --cut
    const stations = stationsRef.current;
    if (stations) {
      stations.style.opacity = String(frame.stations);
      if (anchors.cutY !== null) stations.style.setProperty('--cut', String(stationShare(anchors.cutY)));
    }
  }, []);

  useMotionValueEvent(smooth, 'change', paint);

  useEffect(() => {
    const area = areaRef.current;
    const holder = holderRef.current;
    if (!area || !holder || !model) return;
    // A fresh canvas each time: a canvas whose context was handed back can't make another
    const canvas = document.createElement('canvas');
    canvas.className = 'absolute inset-0 h-full w-full';
    canvas.setAttribute('aria-hidden', 'true');
    holder.appendChild(canvas);
    let cancelled = false;

    const size = () => {
      measure();
      const viewer = viewerRef.current;
      if (!viewer) return;
      if (!near.current) {
        resized.current = false;
        return;
      }
      resized.current = true;
      viewer.resize(sizes.current.width, sizes.current.height, window.devicePixelRatio || 1);
      paint(smooth.get(), true);
    };

    // Moving the window to a screen of another pixel density changes no CSS size, so the resize observer can't see
    // it. Watch for the density to change from the current one, then watch from the new one.
    let density: MediaQueryList | null = null;
    const onDensity = () => {
      watchDensity();
      size();
    };
    const watchDensity = () => {
      density?.removeEventListener('change', onDensity);
      density = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      density.addEventListener('change', onDensity);
    };
    watchDensity();
    // The labels change size once the web fonts arrive
    document.fonts?.ready.then(() => !cancelled && size());

    const start = async () => {
      try {
        const { createAltairViewer } = await import('./altair/viewer');
        if (cancelled) return;
        const viewer = await createAltairViewer(canvas, model, onLost);
        if (cancelled) {
          viewer.dispose();
          return;
        }
        viewerRef.current = viewer;
        size();
        setReady(true);
      } catch {
        if (!cancelled) onLost();
      }
    };

    // Start loading about a screen before the scene arrives
    const intersection = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        intersection.disconnect();
        start();
      },
      { rootMargin: '100% 0px' }
    );
    intersection.observe(area);
    const resize = new ResizeObserver(size);
    resize.observe(area);
    // Drawing starts half a screen before the stage comes into view, so the first frame is ready when it arrives
    const nearby = new IntersectionObserver(
      (entries) => {
        near.current = entries[entries.length - 1].isIntersecting;
        if (!near.current) return;
        if (!resized.current) size();
        else paint(smooth.get());
      },
      { rootMargin: '50% 0px' }
    );
    nearby.observe(area);

    return () => {
      cancelled = true;
      intersection.disconnect();
      nearby.disconnect();
      resize.disconnect();
      density?.removeEventListener('change', onDensity);
      viewerRef.current?.dispose();
      viewerRef.current = null;
      canvas.remove();
    };
  }, [model, onLost, measure, paint, smooth]);

  return (
    <div ref={ref} tabIndex={-1} className={`relative mt-4 min-h-0 flex-1 outline-none compact:mt-2 md:short:mt-0 ${hidden}`}>
      {/* The phone's introduction, over the top of the stage (see LEAD_FADE) */}
      <motion.div style={{ opacity: leadOpacity }} className="pointer-events-none absolute inset-x-0 top-0 z-10 sm:hidden">
        <RxpiSceneItem at={-0.42} className="rx-container">
          <p className="text-pretty text-rx-body text-rxpi-muted [@media(max-height:640px)]:text-[0.9375rem]">{lead}</p>
        </RxpiSceneItem>
      </motion.div>
      <p className="sr-only">{DESCRIPTION}</p>
      <div ref={areaRef} className="absolute inset-0 overflow-hidden" aria-hidden>
        {/* Until the model is ready, the rendered still holds its place */}
        <Image
          src={ASSEMBLED.src}
          alt=""
          fill
          sizes="100vw"
          className={`object-contain transition-opacity duration-500 ${ready ? 'opacity-0' : 'opacity-100'}`}
        />
        {/* Beside the heading, the stage's left edge falls mid-page, so the drawing fades in there rather than stop dead */}
        <div
          ref={holderRef}
          className={`absolute inset-0 transition-opacity duration-500 md:short:[mask-image:linear-gradient(to_right,transparent,#000_2.5rem)] ${ready ? 'opacity-100' : 'opacity-0'}`}
        />

        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {LABELS.map((label) => (
            <g key={label.id}>
              <path
                ref={(el) => {
                  leaderRefs.current[label.id] = el;
                }}
                fill="none"
                stroke="#16130F"
                strokeWidth={1}
                opacity={0}
              />
              <circle
                ref={(el) => {
                  dotRefs.current[label.id] = el;
                }}
                r={3}
                fill="#D6001C"
                opacity={0}
              />
            </g>
          ))}
          <path ref={channelLeaderRef} fill="none" stroke="#16130F" strokeWidth={1} opacity={0} />
        </svg>

        {LABELS.map((label) => (
          <div
            key={label.id}
            ref={(el) => {
              labelRefs.current[label.id] = el;
            }}
            // On a phone a long name or part list wraps onto a second line rather than run into its neighbour
            className="pointer-events-none absolute left-0 top-0 whitespace-nowrap text-center opacity-0 max-sm:w-max max-sm:max-w-[7rem] max-sm:whitespace-normal max-sm:text-balance"
          >
            <p className="text-sm font-semibold text-rxpi-ink max-sm:text-[0.8125rem] max-sm:leading-tight">{label.name}</p>
            {label.part && <p className="font-plex-mono text-xs text-rxpi-muted max-sm:text-[0.6875rem] max-sm:leading-tight">{label.part}</p>}
          </div>
        ))}

        <p ref={channelRef} className="pointer-events-none absolute left-0 top-0 whitespace-nowrap bg-rxpi-paper px-1.5 text-sm font-semibold text-rxpi-ink opacity-0">
          Cooling channel
        </p>

        <div ref={sectionRef} className="pointer-events-none absolute left-0 top-0 opacity-0">
          <p className="-translate-x-1/2 -translate-y-[calc(100%+0.75rem)] whitespace-nowrap bg-rxpi-paper px-1.5 text-sm font-semibold text-rxpi-ink">
            Section A-A
          </p>
        </div>

        {/* The cross-section's place along the engine: a scale down the right edge, or along the top where the engine
            fills the stage's width (a phone, or a short window with the heading beside the stage). It lies across the
            stage the same way round, injector end on the left. */}
        <div ref={stationsRef} className="pointer-events-none absolute inset-0 opacity-0 [--cut:0]">
          <div className="absolute inset-y-[12%] right-[var(--rx-gutter)] w-36 max-sm:hidden md:short:hidden">
            <div className="absolute inset-y-0 right-0 w-px bg-rxpi-ink" />
            {STATIONS.map((station) => (
              <div
                key={station.name}
                className="absolute right-0 flex -translate-y-1/2 items-center gap-2"
                style={{ top: `${stationShare(station.y) * 100}%` }}
              >
                <span className="text-sm text-rxpi-muted">{station.name}</span>
                <span className="h-px w-3 bg-rxpi-ink" />
              </div>
            ))}
            <div className="absolute -right-2 top-[calc(var(--cut)*100%)] h-[3px] w-5 -translate-y-1/2 bg-rxpi-red" />
          </div>
          <div className="absolute inset-x-[var(--rx-gutter)] top-1 h-11 sm:hidden md:short:block">
            <div className="absolute inset-x-0 top-1/2 h-px bg-rxpi-ink" />
            {STATIONS.map((station, i) => {
              const share = stationShare(station.y);
              // Names take turns above and below the line so neighbours never meet; the end ones line up with the ends
              const align = share === 0 ? 'left-0' : share === 1 ? 'right-0' : 'left-0 -translate-x-1/2';
              return (
                <div key={station.name} className="absolute inset-y-0" style={{ left: `${share * 100}%` }}>
                  <span className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-rxpi-ink" />
                  <span className={`absolute whitespace-nowrap text-xs text-rxpi-muted ${align} ${i % 2 ? 'top-[calc(50%+0.375rem)]' : 'bottom-[calc(50%+0.375rem)]'}`}>
                    {station.name}
                  </span>
                </div>
              );
            })}
            <div className="absolute left-[calc(var(--cut)*100%)] top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 bg-rxpi-red" />
          </div>
        </div>

        {/* As tall as the longer caption, which wraps to a second line on a phone; the bottom label row sits above it */}
        <div ref={captionBandRef} className="absolute inset-x-0 bottom-0">
          <div className="rx-container grid min-h-12 items-end pb-1 pt-3">
            {(Object.keys(CAPTIONS) as CaptionId[]).map((id) => (
              <p
                key={id}
                ref={(el) => {
                  captionRefs.current[id] = el;
                }}
                className="text-rx-body text-rxpi-ink opacity-0 [grid-area:1/1]"
              >
                {/* Paper behind the words, where the cross-section's line drawing runs under the caption */}
                <span className="bg-rxpi-paper shadow-[0_0_0_0.375rem_var(--color-rxpi-paper)] [box-decoration-break:clone]">{CAPTIONS[id]}</span>
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
