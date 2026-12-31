'use client'
import Image from "next/image";
import { motion } from "framer-motion";
import RxpiHero from "../../components/RxpiHero";
import RxpiSubnav from "../../components/RxpiSubnav";
import RxpiButton from "../../components/RxpiButton";
import RxpiScene, { useSceneValue } from "../../components/RxpiScene";
import RxpiSceneItem from "../../components/RxpiSceneItem";
import RxpiReadouts from "../../components/RxpiReadouts";
import RxpiSectionHeader from "../../components/RxpiSectionHeader";
import RxpiGateTimeline, { Gate } from "../../components/RxpiGateTimeline";
import RxpiSpecTable from "../../components/RxpiSpecTable";
import RxpiGallery from "../../components/RxpiGallery";
import RxpiDocument from "../../components/RxpiDocument";
import RxpiSponsorCta from "../../components/RxpiSponsorCta";
import RxpiAltairSection, { ALTAIR_SCREENS } from "../../components/RxpiAltairSection";
import { LAST_BEAT, LINK_AT } from "../../components/altair/timeline";
import RxpiFooter from "../../components/RxpiFooter";

// Figures come from the Altair design report (RXPI-DR-001, Rev A, October 2026) and the CDR deck (November 2026).
const heroReadouts = [
  { value: "1,500", unit: "lbf", label: "Altair thrust class" },
  { value: "395", unit: "psia", label: "Maximum chamber pressure" },
  { value: "60,000+", unit: "ft", label: "Target apogee above ground" },
  { prefix: "Mach", value: "2.2", label: "Expected top speed" },
];

// Update status and dates here as the program moves through its gates. Planned dates are CDR planning targets.
const gates: Gate[] = [
  { id: "SRR", name: "System Requirements Review", purpose: "Agreed on what Aquila has to do and what we would build to do it.", date: "Feb 2026", status: "complete", statusText: "Passed" },
  { id: "PDR", name: "Preliminary Design Review", purpose: "At 30% design, we showed the concept works.", date: "Apr 2026", status: "complete", statusText: "Passed" },
  { id: "CDR", name: "Critical Design Review", purpose: "Locked the design and gave us the go-ahead to start making parts.", date: "Nov 2026", status: "complete", statusText: "Passed" },
  { id: "BUILD", name: "Manufacturing", purpose: "Printing the chamber, machining the metal parts and laying up carbon fiber.", status: "current", statusText: "In work" },
  { id: "TRR", name: "Test Readiness Review", purpose: "The safety review we have to pass before any cold flow or hot fire.", date: "Target Jan 2027", status: "planned" },
  { id: "FRR", name: "Flight Readiness Review", purpose: "Last sign-off before launch.", date: "Target Apr 2027", status: "planned" },
  { id: "FLIGHT", name: "Albatross Launch, Mojave Desert", date: "Target Apr 2027", status: "planned", milestone: true },
];

const testCampaign = [
  { test: "Hydrostatic Proof Test", purpose: "Pressure vessels and feed lines held at 1.5× maximum expected operating pressure.", target: "Before cold flow" },
  { test: "Cold Flow", purpose: "Nitrogen and water through the feed system and injector to check valves, flow rates and instrumentation.", target: "Jan 2027" },
  { test: "Valve and Injector Characterization", purpose: "Servo-actuated ball valve sweeps to set the mixture ratio and characterize the pintle injector.", target: "With cold flow" },
  { test: "Igniter Testing", purpose: "Qualifying the cartridge igniter before the first engine start.", target: "Before hot fire" },
  { test: "Hot Fire", purpose: "Full-duration hot fire of Altair on the new SFTS thrust stand.", target: "Feb 2027" },
  { test: "Integrated Hot Fire", purpose: "Altair fired with the flight tanks and feed system.", target: "Mar 2027" },
  { test: "Flight", purpose: "Albatross launch at Friends of Amateur Rocketry (FAR) in the Mojave Desert, California.", target: "Apr 2027" },
];

const altairSpecs = [
  { label: "Thrust class", value: "1,500 lbf" },
  { label: "Maximum thrust", value: "8.09 kN", alt: "about 1,820 lbf" },
  { label: "Propellants", value: "Nitrous oxide / ethanol" },
  { label: "Maximum chamber pressure", value: "395 psia", alt: "27.2 bar" },
  { label: "Ideal specific impulse", value: "225 s" },
  { label: "Cooling", value: "90 helical regenerative channels, 10% fuel film" },
  { label: "Injector", value: "T2 copper pintle" },
  { label: "Combustion chamber", value: "DMLS-printed AlSi10Mg" },
  { label: "Ignition", value: "Estes C-6 cartridge, throat drilled out" },
  { label: "Engine mass", value: "2.39 kg" },
];

const altairNotes = [
  {
    title: "CATNAP",
    description: "The vehicle model we wrote ourselves. It solves tank boiling, multiphase flow in the feed lines, regenerative and film cooling, and combustion equilibrium together, so a change to one shows up in the rest.",
  },
  { title: "Change From RPU-1", description: "RPU-1 Reliant has no active cooling at all. Its graphite nozzle just soaks up heat, which only works because the burn is short. Altair is our first engine that cools itself." },
];

const manufacturing = [
  { part: "Combustion chamber", process: "Printed in AlSi10Mg by direct metal laser sintering, then machined flat at the flange." },
  { part: "Manifold and pintle closeout", process: "Machined from 6061-T6 aluminum." },
  { part: "Pintle", process: "Machined from T2 copper." },
  { part: "Bulkheads and retaining rings", process: "Milled, with SAE J1926 ports." },
  { part: "Longerons and ground-support brackets", process: "Bent sheet metal, cut by SendCutSend." },
  { part: "Body tubes", process: "Carbon fiber laid up over a fiberglass core." },
  { part: "Fins", process: "Carbon fiber over a G-10 core, cut and beveled, with a carbon overwrap on the leading edge." },
  { part: "SFTS thrust stand", process: "CNC-machined 7075-T6 engine mount on three 1,000 lb load cells." },
];

const albatrossGroups = [
  {
    side: "left",
    title: "Mission",
    rows: [
      { label: "Target apogee above ground", value: "60,000+ ft", alt: "18.3 km" },
      { label: "Expected top speed", value: "Mach 2.2" },
      { label: "Launch site", value: "FAR, Mojave Desert" },
    ],
  },
  {
    side: "left",
    title: "Recovery",
    rows: [
      { label: "Drogue", value: "6 ft, at apogee" },
      { label: "Main", value: "24 ft, at 500 ft AGL" },
    ],
  },
  {
    side: "right",
    title: "Vehicle",
    rows: [
      { label: "Diameter", value: "8 in", alt: "203 mm" },
      { label: "Gross liftoff mass", value: "286.8 lb", alt: "130.1 kg" },
      { label: "Total impulse", value: "112,000 N·s" },
    ],
  },
  {
    side: "right",
    title: "Propulsion",
    rows: [
      { label: "Engine", value: "RPU-2 Altair" },
      { label: "Propellants", value: "Nitrous oxide / ethanol" },
      { label: "Pressurization", value: "Nitrous vapor, both tanks" },
    ],
  },
];

// Groups fall in one after another, left side first
const groupAt = (title: string) => albatrossGroups.findIndex((g) => g.title === title) * 0.1;

// Parts and figures from Riley Dunn's subscale components list (Airframe & Recovery)
const subscaleSpecs = [
  { label: "Diameter", value: "3 in", alt: "76 mm" },
  { label: "Motor", value: "Aerotech J425, 38 mm solid" },
  { label: "Airframe", value: "Fiberglass lower body, 5:1 Von Kármán nose cone" },
  { label: "Fins", value: "G-10 fiberglass, water-jet cut" },
  { label: "Recovery", value: "Dual deploy: drogue, then main" },
  { label: "Altimeters", value: "Featherweight Blue Raven, Missile Works RRC3+ backup" },
  { label: "Tracking", value: "Featherweight Swift GPS" },
];

const cdrPhotos = [
  {
    src: "/rocket/aquila/cdr_propulsion.jpg",
    alt: "A member presents the Altair combustion chamber design at the Critical Design Review, with an exploded render on the screen",
    caption: "Propulsion: the Altair combustion chamber.",
  },
  {
    src: "/rocket/aquila/cdr_airframe.jpg",
    alt: "A member presents the Albatross airframe structure at the Critical Design Review",
    caption: "Airframe: the Albatross outer mold line.",
  },
  {
    src: "/rocket/aquila/cdr_ground_support.jpg",
    alt: "A member presents the SFTS thrust stand at the Critical Design Review",
    caption: "Ground support: the SFTS thrust stand.",
  },
];

// The documents live in public/rocket/aquila/; set a src to null to hide its card.
const designReport = {
  title: "Altair Design Report",
  meta: "RXPI-DR-001, Rev A, October 2026. PDF, 5.9 MB",
  description: "Why the Altair thrust chamber looks the way it does. Covers the cooling channels, manifold, pintle injector, stress analysis and exhaust plume.",
  src: "/rocket/aquila/rxpi_altair_design_report_2026-27.pdf" as string | null,
  cover: "/rocket/covers/altair_design_report.png",
};

const pdrPresentation = {
  title: "Preliminary Design Review Slides",
  meta: "April 2026. PDF, 4.9 MB",
  description: "Altair and Albatross at 30% design. Mostly trade studies and interface control documents, plus the preliminary drawing tree and a component failure-mode analysis.",
  src: "/rocket/aquila/aquila_pdr_presentation_2026-04-19.pdf" as string | null,
  cover: "/rocket/covers/aquila_pdr_presentation.png",
};

// Hero background: the Project Aquila mission patch, faint behind the engine drawing. It sits farther back than the
// drawing, so while the hero is pinned it drifts up less and fades back as the text lifts away.
function HeroBackdrop() {
  const y = useSceneValue([0, 1], ["0%", "-3%"], "0%");
  const scale = useSceneValue([0, 1], [1, 1.03], 1);
  const fade = useSceneValue([0, 0.5, 1], [1, 1, 0.4], 1);

  return (
    <div className="absolute inset-x-0 bottom-[clamp(6rem,14svh,8rem)] top-[var(--rx-bars)] flex items-center justify-center short:hidden" aria-hidden>
      <motion.div style={{ scale, y, opacity: fade }} className="relative aspect-[382/377] w-[min(78vw,56svh,40rem)]">
        <Image src="/rocket/aquila/aquila_patch.png" alt="" fill sizes="40rem" className="object-contain opacity-[0.1] md:opacity-[0.16]" />
      </motion.div>
    </div>
  );
}

// Hero media: Altair's 90 helical cooling channels, drawn in white. The camera pushes in slowly and the
// drawing rises a little over the pinned stretch, closer than the patch behind it. A dark wash under the
// drawing keeps the patch from showing between its lines.
function HeroEngine() {
  const scale = useSceneValue([0, 1], [1, 1.07], 1);
  const y = useSceneValue([0, 1], ["0%", "-5%"], "0%");

  return (
    <motion.div style={{ scale, y }} className="relative mx-auto aspect-[1316/860] w-full max-w-[min(46rem,calc(60svh*1316/860))] short:max-w-[18rem]">
      <div className="absolute -inset-[8%] bg-[radial-gradient(ellipse_closest-side,rgba(18,17,16,0.92)_55%,transparent)]" aria-hidden />
      <Image
        src="/rocket/aquila/altair_cooling_channels_lines.png"
        alt="Line drawing of the Altair thrust chamber, showing its helical cooling channels"
        fill
        priority
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="object-contain"
      />
    </motion.div>
  );
}

// Albatross rises into place from below as its scene arrives.
function AlbatrossRocket() {
  const y = useSceneValue([-1, 0.1], ["40%", "0%"]);

  return (
    <motion.div style={{ y }} className="h-full">
      <Image
        src="/rocket/aquila/albatross_vertical.png"
        alt="Side view of the Albatross rocket in its red, white and black livery"
        width={146}
        height={1864}
        className="mx-auto h-full w-auto"
      />
    </motion.div>
  );
}

// One Albatross spec group: the rule draws out from its red tick, then the heading and each row drop into place.
function AlbatrossGroup({ group, at }: { group: (typeof albatrossGroups)[number]; at: number }) {
  return (
    <div>
      <RxpiSceneItem at={at} from="grow" className="relative h-px origin-left bg-rxpi-night-fg/25">
        <span className="absolute left-0 top-0 h-px w-8 bg-rxpi-red" aria-hidden />
      </RxpiSceneItem>
      <RxpiSceneItem at={at + 0.02} from="fade">
        <h3 className="pt-3 text-sm font-semibold text-rxpi-night-fg sm:text-[15px]">{group.title}</h3>
      </RxpiSceneItem>
      <dl className="mt-4 space-y-4 compact:mt-3 compact:space-y-3">
        {group.rows.map((row, i) => (
          <div key={row.label}>
            <RxpiSceneItem as="dt" at={at + 0.03 + i * 0.035} from="fade" className="text-sm text-rxpi-night-muted">
              {row.label}
            </RxpiSceneItem>
            <RxpiSceneItem as="dd" at={at + 0.03 + i * 0.035} from="fall" className="mt-1 text-rx-h3 leading-tight text-rxpi-night-fg">
              {row.value}
              {row.alt && <span className="ml-2 text-[0.55em] tabular-nums text-rxpi-night-muted">{row.alt}</span>}
            </RxpiSceneItem>
          </div>
        ))}
      </dl>
    </div>
  );
}

export default function Aquila() {
  const leftGroups = albatrossGroups.filter((g) => g.side === "left");
  const rightGroups = albatrossGroups.filter((g) => g.side === "right");

  return (
    <div className="relative min-w-full">
      <RxpiSubnav />

      <main id="main">
        <RxpiHero
          layout="split"
          length={0.8}
          title="Project Aquila"
          description="RPU-2 Altair is a regeneratively cooled nitrous oxide and ethanol engine, and FV01 Albatross is the rocket it will push to a 60,000+ ft target apogee. Both passed their Critical Design Review in November 2026, and we have started building them."
          background={<HeroBackdrop />}
          media={<HeroEngine />}
          footer={
            <div className="rx-container">
              <RxpiReadouts items={heroReadouts} tone="dark" />
            </div>
          }
        >
          <RxpiButton href="#status" tone="dark" block>
            Program status
          </RxpiButton>
          <RxpiButton href="/rocket/sponsors" variant="secondary" tone="dark" block>
            Sponsor RXPI
          </RxpiButton>
        </RxpiHero>

        <RxpiScene id="status" length={0.8} until={0.45} transition="slate" label="Program Status" className="bg-rxpi-paper">
          <div className="rx-container">
            {/* Starts early so the band coming up under the hero shows its title as soon as it is on screen */}
            <RxpiSectionHeader
              sceneAt={-0.75}
              title="From Design Review to Flight"
              description="We passed SRR in February 2026, PDR in April, and the combined Critical Design and Manufacturing Readiness Review on November 6. Since CDR, changing either design takes an engineering change request signed off by the chief engineer and the program manager."
            />

            <div className="mt-12 sm:mt-14 compact:mt-6">
              <RxpiSceneItem at={-0.32} from="grow" className="h-px origin-left bg-rxpi-ink" />
              <div className="pt-8 compact:pt-5">
                <RxpiGateTimeline gates={gates} sceneRange={[-0.25, 0.45]} />
              </div>
            </div>
          </div>
        </RxpiScene>

        <RxpiScene length={0.7} until={0.3} className="bg-rxpi-paper">
          <div className="rx-container">
            <RxpiSceneItem at={-0.45} from="fade">
              <h2 className="text-rx-h3 font-semibold tracking-[-0.01em] text-rxpi-ink">Test Campaign</h2>
            </RxpiSceneItem>
            <table className="mt-5 w-full border-collapse text-left">
              <caption className="sr-only">Aquila tests and their target dates</caption>
              <thead className="max-sm:sr-only">
                <tr className="border-y border-rxpi-ink text-sm text-rxpi-muted">
                  <th scope="col" className="w-12 py-3 pr-4 font-medium">No.</th>
                  <th scope="col" className="w-[28%] py-3 pr-4 font-medium">Test</th>
                  <th scope="col" className="py-3 pr-4 font-medium">Purpose</th>
                  <th scope="col" className="w-[16%] py-3 font-medium">Target</th>
                </tr>
              </thead>
              <tbody className="border-t border-rxpi-ink sm:border-t-0">
                {/* Each test is logged in turn, first to flight */}
                {testCampaign.map((row, i) => (
                  <RxpiSceneItem
                    as="tr"
                    key={row.test}
                    at={-0.3 + i * 0.07}
                    from="left"
                    className="grid grid-cols-[2.5rem_1fr] border-b border-rxpi-line py-4 sm:table-row sm:py-0"
                  >
                    <td className="row-span-3 font-plex-mono text-sm tabular-nums text-rxpi-muted sm:py-3.5 sm:pr-4 sm:align-top compact:sm:py-2.5">{String(i + 1).padStart(2, "0")}</td>
                    <td className="font-medium text-rxpi-ink sm:py-3.5 sm:pr-4 sm:align-top compact:sm:py-2.5">{row.test}</td>
                    <td className="mt-1 text-pretty text-rx-body text-rxpi-muted sm:mt-0 sm:py-3.5 sm:pr-4 sm:align-top compact:sm:py-2.5 compact:text-[15px]">{row.purpose}</td>
                    <td className="mt-1 text-sm font-medium text-rxpi-ink sm:mt-0 sm:py-3.5 sm:align-top compact:sm:py-2.5">{row.target}</td>
                  </RxpiSceneItem>
                ))}
              </tbody>
            </table>
            <RxpiSceneItem at={0.22} from="fade">
              <p className="mt-4 text-sm text-rxpi-muted">
                These dates come from the schedule we presented at CDR. The supplier, test site and launch site dates aren&apos;t confirmed, so some of them may move.
              </p>
            </RxpiSceneItem>
          </div>
        </RxpiScene>

        {/* The page's one long scroll moment: the real Altair CAD drawn, turned to metal, taken apart and sectioned.
            Screens that can't pin it get the same story in still figures. */}
        <RxpiScene
          id="altair"
          length={2.4}
          until={LAST_BEAT}
          anchor={LINK_AT}
          transition="slate"
          label="Engine"
          screens={ALTAIR_SCREENS}
          className="bg-rxpi-paper"
        >
          <RxpiAltairSection
            title="RPU-2 Altair"
            lead="Before the ethanol reaches the copper pintle injector, it runs through 90 helical channels in the printed chamber wall. A film of fuel cools the inner wall too, and an additive in the ethanol deposits a thermal barrier coating during the burn."
          />
        </RxpiScene>

        <RxpiScene length={0.7} until={0.3} className="bg-rxpi-night text-rxpi-night-fg">
          <div className="rx-container grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-end lg:gap-10 xl:grid-cols-[minmax(0,11fr)_minmax(0,13fr)] xl:gap-14">
            <RxpiSpecTable title="Altair Specifications" specs={altairSpecs} tone="dark" sceneAt={-0.4} />

            <div>
              <div className="grid gap-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-end lg:gap-6">
                <RxpiSceneItem as="figure" at={-0.1} from="wipe">
                  <Image
                    src="/rocket/aquila/altair_plume_mach.jpg"
                    alt="Simulated Altair exhaust plume colored by Mach number, showing a train of shock diamonds"
                    width={2400}
                    height={688}
                    sizes="(min-width: 1024px) 30vw, (min-width: 768px) 60vw, 100vw"
                    className="h-auto w-full"
                  />
                  <figcaption className="mt-2 text-sm text-rxpi-night-muted">
                    Simulated exhaust plume at 0.80 bar ambient pressure, colored by Mach number. Solver written by Max Slavik.
                  </figcaption>
                </RxpiSceneItem>
                <RxpiSceneItem as="figure" at={0} from="wipe">
                  <Image
                    src="/rocket/aquila/altair_injector_lowlight.jpg"
                    alt="Altair's injector in low light, with the copper pintle lit from one side"
                    width={2000}
                    height={2000}
                    sizes="(min-width: 1024px) 20vw, (min-width: 768px) 40vw, 100vw"
                    className="h-auto w-full"
                  />
                  <figcaption className="mt-2 text-sm text-rxpi-night-muted">The copper pintle that injects Altair&apos;s propellants.</figcaption>
                </RxpiSceneItem>
              </div>
              <div className="mt-8 grid gap-px border-y border-rxpi-night-line bg-rxpi-night-line md:grid-cols-2 lg:grid-cols-1 compact:mt-5">
                {altairNotes.map((item, i) => (
                  <div key={item.title} className="bg-rxpi-night py-5 md:px-6 md:first:pl-0 lg:px-0 compact:py-3">
                    <RxpiSceneItem at={0.1 + i * 0.08} from="fall">
                      <h3 className="text-sm font-semibold text-rxpi-night-fg sm:text-[15px]">{item.title}</h3>
                      <p className="mt-2 text-pretty text-rx-body text-rxpi-night-muted">{item.description}</p>
                    </RxpiSceneItem>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </RxpiScene>

        <RxpiScene
          id="albatross"
          length={0.9}
          until={0.44}
          transition="slate"
          label="Flight Vehicle"
          className="bg-[#111010] text-rxpi-night-fg"
          decor={
            // The hatching sits on the stage so it holds still with the content
            <div className="absolute inset-0 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.03)_0_1px,transparent_1px_8px)]" aria-hidden />
          }
        >
          {/* Large screens: header and the left groups, the rocket, then the right groups, all on one sheet */}
          <div className="rx-container grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-6 sm:grid-cols-[3rem_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-[clamp(2rem,5vw,6rem)]">
            <div className="col-span-2 mb-14 lg:col-span-1 lg:col-start-1 lg:row-start-1 lg:mb-0">
              <RxpiSectionHeader
                tone="dark"
                sceneAt={-0.5}
                title="FV01 Albatross"
                description="Albatross is the first flight vehicle we have designed around a liquid engine. It's a single-stage, 8-inch rocket powered by Altair, and nitrous oxide vapor pressurizes both of its concentric propellant tanks."
              />
            </div>

            <div className="hidden gap-x-8 gap-y-12 pt-10 lg:col-start-1 lg:row-start-2 lg:grid lg:self-end xl:grid-cols-2">
              {leftGroups.map((group) => (
                <AlbatrossGroup key={group.title} group={group} at={groupAt(group.title)} />
              ))}
            </div>

            <div className="relative lg:col-start-2 lg:row-span-2 lg:row-start-1">
              <div className="sticky top-20 h-[min(70svh,34rem)] lg:static lg:h-[min(calc(100svh-9rem),56rem)]">
                <AlbatrossRocket />
              </div>
            </div>

            <div className="space-y-12 lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:flex lg:flex-col lg:justify-between lg:gap-6 lg:space-y-0">
              <div className="space-y-12 lg:hidden">
                {leftGroups.map((group) => (
                  <AlbatrossGroup key={group.title} group={group} at={groupAt(group.title)} />
                ))}
              </div>
              {rightGroups.map((group) => (
                <AlbatrossGroup key={group.title} group={group} at={groupAt(group.title)} />
              ))}
            </div>
          </div>
        </RxpiScene>

        <RxpiScene id="subscale" length={0.6} until={0.3} className="bg-rxpi-night-sunken text-rxpi-night-fg">
          <div className="rx-container grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-end lg:gap-16">
            <RxpiSectionHeader
              tone="dark"
              sceneAt={-0.5}
              label="In Build"
              title="Subscale Albatross"
              description="A 3-inch Albatross on a solid motor. It gives our dual-deploy recovery and avionics a first flight before the full-size vehicle depends on them."
            />
            <RxpiSpecTable title="Subscale Vehicle" specs={subscaleSpecs} tone="dark" sceneAt={-0.3} />
          </div>
        </RxpiScene>

        <RxpiScene id="manufacturing" length={0.8} until={0.4} transition="slate" label="Manufacturing" className="bg-rxpi-paper">
          <div className="rx-container">
            <RxpiSectionHeader
              sceneAt={-0.55}
              title="How We Are Building It"
              description="We started making parts after CDR."
            />
            <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:items-start lg:gap-16 compact:mt-6">
              <dl className="grid gap-x-10 border-t border-rxpi-ink sm:grid-cols-2">
                {manufacturing.map((item, i) => (
                  <RxpiSceneItem key={item.part} at={-0.3 + i * 0.05} from="fade" className="border-b border-rxpi-line py-3.5 compact:py-2.5">
                    <dt className="font-medium text-rxpi-ink">{item.part}</dt>
                    <dd className="mt-1 text-pretty text-sm leading-relaxed text-rxpi-muted">{item.process}</dd>
                  </RxpiSceneItem>
                ))}
              </dl>
              {/* Both figures share one width, sized so the pair fits the pinned stage */}
              <div className="mx-auto grid w-full gap-8 md:max-lg:grid-cols-2 md:max-lg:items-end lg:max-w-[min(100%,calc((100svh-22rem)*2/3))] lg:gap-4">
                <RxpiSceneItem as="figure" at={0.12} from="wipe">
                  <Image
                    src="/rocket/aquila/sfts_thrust_stand.jpg"
                    alt="Render of the SFTS thrust stand: a horizontal engine mount on a steel truss frame"
                    width={1167}
                    height={960}
                    sizes="(min-width: 1024px) 30vw, (min-width: 768px) 50vw, 100vw"
                    className="h-auto w-full"
                  />
                  <figcaption className="mt-2 text-sm text-rxpi-muted">The SFTS thrust stand for Altair&apos;s hot fires.</figcaption>
                </RxpiSceneItem>
                <RxpiSceneItem as="figure" at={0.2} from="wipe">
                  <Image
                    src="/rocket/aquila/altair_injector_front.jpg"
                    alt="Machined aluminum manifold with a scalloped bolt flange, and a copper pintle with four rows of small holes standing at its center"
                    width={2000}
                    height={1333}
                    sizes="(min-width: 1024px) 30vw, (min-width: 768px) 50vw, 100vw"
                    className="h-auto w-full"
                  />
                  <figcaption className="mt-2 text-sm text-rxpi-muted">Altair&apos;s injector: the copper pintle in its aluminum manifold.</figcaption>
                </RxpiSceneItem>
              </div>
            </div>
          </div>
        </RxpiScene>

        <RxpiScene id="cdr" length={0.6} until={0.2} transition="slate" label="Design Reviews" className="bg-rxpi-sunken">
          <div className="rx-container">
            <RxpiSectionHeader
              sceneAt={-0.55}
              label="November 6, 2026"
              title="Critical Design Review"
              description="Every subteam lead got up and walked the room through their part of Aquila and how they plan to build it."
            />
            <div className="mt-10 compact:mt-6">
              <RxpiGallery photos={cdrPhotos} columns={3} sceneAt={-0.25} />
            </div>
          </div>
        </RxpiScene>

        <RxpiScene id="documents" length={0.5} until={0.15} className="border-t border-rxpi-line bg-rxpi-sunken">
          <div className="rx-container">
            <RxpiSceneItem at={-0.5}>
              <h2 className="text-rx-h3 font-semibold tracking-[-0.01em] text-rxpi-ink">Reports and Slides</h2>
            </RxpiSceneItem>
            <div className="mt-6 grid gap-5 xl:grid-cols-2 snug:mt-4 snug:gap-4 compact:mt-3">
              {designReport.src && (
                <RxpiDocument
                  title={designReport.title}
                  meta={designReport.meta}
                  description={designReport.description}
                  src={designReport.src}
                  cover={designReport.cover}
                  sceneAt={-0.35}
                />
              )}
              {pdrPresentation.src && (
                <RxpiDocument
                  title={pdrPresentation.title}
                  meta={pdrPresentation.meta}
                  description={pdrPresentation.description}
                  src={pdrPresentation.src}
                  cover={pdrPresentation.cover}
                  coverShape="slide"
                  sceneAt={-0.2}
                />
              )}
            </div>
          </div>
        </RxpiScene>

        <RxpiSponsorCta />
      </main>

      <RxpiFooter />
    </div>
  );
}
