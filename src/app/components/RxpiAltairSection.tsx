'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { useMotionValueEvent } from 'framer-motion';
import { useScene } from './RxpiScene';
import RxpiSceneItem from './RxpiSceneItem';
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
// bottom-row ones below it; McMaster numbers are the only text set in mono.
const LABELS: { id: LabelId; name: string; part?: string; row: 'top' | 'bottom' }[] = [
  { id: 'fitting', name: 'N2O inlet fitting', part: 'McMaster 50715K915', row: 'top' },
  { id: 'closeout', name: 'Pintle closeout', row: 'top' },
  { id: 'manifold', name: '6061-T6 manifold', row: 'top' },
  { id: 'chamber', name: 'Printed AlSi10Mg thrust chamber', row: 'top' },
  { id: 'pintle', name: 'T2 copper pintle', row: 'bottom' },
  { id: 'fasteners', name: 'Flange screws and locknuts', part: 'McMaster 92210A336, 93298A201', row: 'bottom' },
];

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

let webgl2: boolean | null = null;
function hasWebGL2() {
  if (webgl2 === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webgl2 = !!gl;
      // Hand the probe's context straight back
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webgl2 = false;
    }
  }
  return webgl2;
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

// Screens where the scene can pin (the size RxpiScene checks) with motion allowed. The pinnable variant in
// globals.css is the same query.
const PINNABLE = '(min-width: 768px) and (min-height: 541px) and (prefers-reduced-motion: no-preference)';

// The live stage runs only on pinnable screens with WebGL2, data saving off and the model actually there. Everyone
// else gets the stills. Until the browser has answered all of that, the section is laid out for either, and CSS
// shows the stage on pinnable screens: the scene then measures its real layout from the first paint, so a reload
// or a link lands where it should.
type Show = 'stage' | 'stills' | 'either';

function useAltair3d() {
  const pinnable = useMediaQuery(PINNABLE);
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
  if (pinnable === false || lost || manifest === null || (manifest && !manifest.model)) {
    show = 'stills';
  } else if (pinnable) {
    const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || !hasWebGL2()) show = 'stills';
    else if (manifest?.model) show = 'stage';
  }
  return { show, manifest: manifest ?? null, onLost: useCallback(() => setLost(true), []) };
}

// On pinnable screens the section is exactly as tall as the pinned stage allows, so the scene still fits and pins.
// The stage pads by 2rem, and the scene's fit check by 32px whatever the font size, so this keeps clear of the
// larger.
const STAGE_FRAME = 'flex h-[calc(100svh-var(--rx-subnav)-max(2rem,32px)-1px)] flex-col';
const EITHER_FRAME = 'pinnable:flex pinnable:h-[calc(100svh-var(--rx-subnav)-max(2rem,32px)-1px)] pinnable:flex-col';

type Props = {
  header: React.ReactNode;
};

// The Engine scene on /rocket/aquila. On a pinned screen the real Altair CAD runs live: drawn in lines, turned to
// metal, taken apart, cut in half, then sectioned along its length, all following the scroll. Elsewhere the same
// story is told with still figures.
export default function RxpiAltairSection({ header }: Props) {
  const { show, manifest, onLost } = useAltair3d();
  const shown = useRef(show);

  // Dropping the stage for the stills (no model, or WebGL gave out) changes the section's height a lot, so have
  // the scene check again whether it can pin
  useEffect(() => {
    if (shown.current === show) return;
    shown.current = show;
    window.dispatchEvent(new Event('resize'));
  }, [show]);

  const either = show === 'either';
  return (
    <div className={show === 'stage' ? STAGE_FRAME : either ? EITHER_FRAME : undefined}>
      <div className="rx-container relative z-10">{header}</div>
      {show !== 'stills' && (
        <AltairStage model={show === 'stage' ? (manifest?.model ?? null) : null} onLost={onLost} hidden={either ? 'hidden pinnable:block' : ''} />
      )}
      {show !== 'stage' && (
        <div className={`rx-container mt-8 grid gap-10 compact:mt-5 ${either ? 'pinnable:hidden' : ''}`}>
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
function AltairStage({ model, onLost, hidden }: { model: string | null; onLost: () => void; hidden: string }) {
  const { smooth } = useScene();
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
  const markerRef = useRef<HTMLDivElement | null>(null);
  const captionBandRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  // The stage and overlay sizes, measured when the stage resizes or the fonts arrive rather than on each scroll
  // step, so painting only ever writes to the page
  const sizes = useRef<Sizes>({ width: 0, height: 0, captionBand: 0, labels: {}, channel: NO_BOX });
  const painted = useRef<number | null>(null);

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
    if (!viewer) return;
    // The frame holds still before -1 and after 1 (through the handover to the next scene), so nothing moves there
    const clamped = Number.isNaN(p) ? -1 : Math.min(Math.max(p, -1), 1);
    if (!force && clamped === painted.current) return;
    painted.current = clamped;
    viewer.setProgress(clamped);
    const frame = frameAt(clamped);
    const anchors = viewer.anchors();
    const { width, height, captionBand, labels, channel: channelBox } = sizes.current;
    const labelBox = (id: LabelId) => labels[id] ?? NO_BOX;

    for (const row of ['top', 'bottom'] as const) {
      // Each label wants to sit centred over its part; push neighbours apart so none overlap, then pull the row
      // back inside the frame
      const items = LABELS.filter((label) => label.row === row)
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
      items.forEach((item, i) => {
        const el = item.el!;
        const top = row === 'top' ? 0 : height - captionBand - item.size.height;
        el.style.transform = `translate(${lefts[i]}px, ${top}px)`;
        el.style.opacity = String(frame.labels);
        const centre = lefts[i] + item.size.width / 2;
        const start = row === 'top' ? top + item.size.height + 4 : top - 4;
        const knee = row === 'top' ? start + 10 : start - 10;
        leaderRefs.current[item.label.id]?.setAttribute(
          'd',
          `M${centre} ${start}V${knee}H${item.anchor.x}V${item.anchor.y}`
        );
        dotRefs.current[item.label.id]?.setAttribute('cx', String(item.anchor.x));
        dotRefs.current[item.label.id]?.setAttribute('cy', String(item.anchor.y));
      });
      for (const label of LABELS.filter((entry) => entry.row === row)) {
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
      const left = dx < 0 ? far[0] - 6 - channelBox.width : far[0] + 6;
      channel.style.transform = `translate(${left}px, ${far[1] - channelBox.height / 2}px)`;
      channel.style.opacity = shown ? String(frame.channel) : '0';
    }

    const stations = stationsRef.current;
    if (stations) stations.style.opacity = String(frame.stations);
    const marker = markerRef.current;
    if (marker && anchors.cutY !== null) {
      const share = Math.min(Math.max((STATION_TOP - anchors.cutY) / STATION_SPAN, 0), 1);
      marker.style.top = `${share * 100}%`;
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

    return () => {
      cancelled = true;
      intersection.disconnect();
      resize.disconnect();
      density?.removeEventListener('change', onDensity);
      viewerRef.current?.dispose();
      viewerRef.current = null;
      canvas.remove();
    };
  }, [model, onLost, measure, paint, smooth]);

  return (
    <div className={`relative mt-4 min-h-0 flex-1 compact:mt-2 ${hidden}`}>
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
        <div ref={holderRef} className={`absolute inset-0 transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'}`} />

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
            className="pointer-events-none absolute left-0 top-0 whitespace-nowrap text-center opacity-0"
          >
            <p className="text-sm font-semibold text-rxpi-ink">{label.name}</p>
            {label.part && <p className="font-plex-mono text-xs text-rxpi-muted">{label.part}</p>}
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

        {/* The cross-section's place along the engine */}
        <div ref={stationsRef} className="pointer-events-none absolute inset-y-[12%] right-[var(--rx-gutter)] w-36 opacity-0">
          <div className="absolute inset-y-0 right-0 w-px bg-rxpi-ink" />
          {STATIONS.map((station) => (
            <div
              key={station.name}
              className="absolute right-0 flex -translate-y-1/2 items-center gap-2"
              style={{ top: `${((STATION_TOP - station.y) / STATION_SPAN) * 100}%` }}
            >
              <span className="text-sm text-rxpi-muted">{station.name}</span>
              <span className="h-px w-3 bg-rxpi-ink" />
            </div>
          ))}
          <div ref={markerRef} className="absolute -right-2 h-[3px] w-5 -translate-y-1/2 bg-rxpi-red" />
        </div>

        <div ref={captionBandRef} className="absolute inset-x-0 bottom-0">
          <div className="rx-container relative h-12">
            {(Object.keys(CAPTIONS) as CaptionId[]).map((id) => (
              <p
                key={id}
                ref={(el) => {
                  captionRefs.current[id] = el;
                }}
                className="absolute inset-x-[var(--rx-gutter)] bottom-1 text-rx-body text-rxpi-ink opacity-0"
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
