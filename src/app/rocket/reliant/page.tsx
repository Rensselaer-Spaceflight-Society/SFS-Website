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
import RxpiSpecTable from "../../components/RxpiSpecTable";
import RxpiVideo from "../../components/RxpiVideo";
import RxpiGallery from "../../components/RxpiGallery";
import RxpiDocument from "../../components/RxpiDocument";
import RxpiFooter from "../../components/RxpiFooter";

const heroReadouts = [
  { value: "300", unit: "psi", label: "Design chamber pressure" },
  { value: "10", label: "Sensors" },
  { value: "500+", unit: "ft", label: "Operator standoff" },
];

const testLog = [
  { date: "Jan 2025", event: "Design Report First Drafted", result: "Complete" },
  { date: "2025", event: "Engine and Test Stand Built", result: "Complete" },
  { date: "Fall 2025", event: "Cold-Flow Campaign", result: "Complete" },
  { date: "Spring 2026", event: "First Hot-Fire Attempt, Field Site", result: "Attempted" },
  { date: "Nov 2026", event: "Cold-Flow Check Before the Next Hot Fire", result: "Complete" },
  { date: "Early 2027", event: "Second Hot-Fire Attempt", result: "Planned" },
];

// The cold-flow video lives in public/rocket/reliant/ (or set embedUrl to a YouTube or Google Drive embed link
// instead); set both to null to hide its section.
const coldFlowVideo = {
  title: "RPU-1 Reliant Cold-Flow Test 3",
  meta: "Fall 2025",
  src: "/rocket/reliant/rpu1_cold_flow_test3.mp4" as string | null,
  embedUrl: null as string | null,
  poster: "/rocket/reliant/rpu1_cold_flow_test3_poster.jpg",
};

const hotFirePhotos = [
  {
    src: "/rocket/reliant/reliant_hotfire_team.jpg",
    alt: "Thirteen RXPI members standing in a grass field behind the Reliant test stand, a gas cylinder and a white tank frame",
    meta: "Field site, spring 2026",
    caption: "The team at the field site with the Reliant test stand.",
  },
  {
    src: "/rocket/reliant/reliant_hotfire_crew.jpg",
    alt: "Three RXPI members at the Reliant test stand in the field, with the SendCutSend logo on its blast shield",
    meta: "Field site, spring 2026",
    caption: "RXPI members at the stand on test day.",
    position: "center 4%",
  },
  {
    src: "/rocket/reliant/reliant_hotfire_1.jpg",
    alt: "RPU-1 Reliant strapped down on its test stand in a grass field",
    meta: "Field site, spring 2026",
    caption: "Reliant strapped down on its test stand, with the nitrous oxide and nitrogen bottles behind the blast shield.",
  },
  {
    src: "/rocket/reliant/reliant_hotfire_2.jpg",
    alt: "Three RXPI members in face shields and goggles preparing the Reliant test stand in a field",
    meta: "Field site, spring 2026",
    caption: "RXPI members in face shields and goggles set up the stand before the hot-fire attempt.",
  },
];

const reliantSpecs = [
  { label: "Propellants", value: "Liquid kerosene / self-pressurizing nitrous oxide" },
  { label: "Design chamber pressure", value: "300 psi", alt: "20.7 bar" },
  { label: "Nozzle", value: "Graphite heat-sink nozzle, RTV silicone insulation" },
  { label: "Injector", value: "Unlike impinging doublet" },
  { label: "Oxidizer valve", value: "Servo-actuated ball valve" },
  { label: "Shutdown", value: "Nitrogen purge of both propellant lines" },
  { label: "Instrumentation", value: "Load cell, 4 thermocouples, 5 pressure transducers" },
  { label: "Control", value: "Custom engine-computer PCB, RS485 link to a Qt/C++ ground station" },
];

const designPhotos = [
  {
    src: "/rocket/manifold.png",
    alt: "Engineering drawing of the RPU-1 manifold",
    meta: "Drawing",
    caption: "RPU-1 manifold, aluminum 6061",
    fit: "contain" as const,
  },
  {
    src: "/rocket/rocket_pcb.webp",
    alt: "Render of the RPU-1 engine-computer printed circuit board",
    meta: "Electronics",
    caption: "Engine-computer PCB, designed in KiCad",
  },
];

// Result colors only reinforce the word next to them
const resultClass = (result: string) =>
  result === "Complete" ? "text-rxpi-green" : result === "Planned" ? "text-rxpi-muted" : "text-rxpi-ink";

// Altair's cooling channels plot from top to bottom as the Up next band holds, a red plotter line leading the way.
function AltairDrawing() {
  const clipPath = useSceneValue([-0.1, 0.45], ["inset(0% 0% 100% 0%)", "inset(0% 0% 0% 0%)"]);
  const lineTop = useSceneValue([-0.1, 0.45], ["0%", "100%"]);
  const lineOpacity = useSceneValue([-0.15, -0.1, 0.4, 0.45], [0, 1, 1, 0], 0);

  return (
    <div className="relative aspect-[1316/860] w-full">
      <motion.div style={{ clipPath }} className="absolute inset-0">
        <Image
          src="/rocket/aquila/altair_cooling_channels_lines.png"
          alt="Line drawing of the RPU-2 Altair thrust chamber and its helical cooling channels"
          fill
          sizes="28rem"
          className="object-contain invert"
        />
      </motion.div>
      <motion.span style={{ top: lineTop, opacity: lineOpacity }} className="absolute inset-x-0 h-px bg-rxpi-red" aria-hidden />
    </div>
  );
}

export default function Reliant() {
  const hasVideo = Boolean(coldFlowVideo.src || coldFlowVideo.embedUrl);

  return (
    <div className="relative min-w-full">
      <RxpiSubnav />

      <main id="main">
        <RxpiHero
          length={0.7}
          title="RPU-1 Reliant"
          description="Rensselaer Propulsion Unit One (RPU-1) is RPI's first liquid bipropellant rocket engine, a kerosene and nitrous oxide technology demonstrator designed by undergraduates."
          image={{
            src: "/rocket/reliant/reliant_hotfire_2.jpg",
            alt: "Three RXPI members preparing the Reliant test stand in a field",
            position: "50% 60%",
          }}
          footer={
            <div className="rx-container">
              <RxpiReadouts items={heroReadouts} tone="dark" />
            </div>
          }
        >
          <RxpiButton href="#history" tone="dark" block>
            Read the test history
          </RxpiButton>
          <RxpiButton href="#design-report" variant="secondary" tone="dark" block>
            Design report
          </RxpiButton>
        </RxpiHero>

        <RxpiScene id="history" length={0.8} until={0.36} transition="slate" label="Test History" className="bg-rxpi-paper">
          {/* The log sits beside the summary on larger screens so all of it fits the pinned stage */}
          <div className="rx-container grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-16">
            <RxpiSectionHeader
              sceneAt={-0.5}
              label="Updated December 2026"
              title="Reliant Test History"
              description="We drafted the Reliant design report in January 2025, then built the engine and its test stand. After the cold-flow campaign in fall 2025 we took Reliant to a field site for its first hot-fire attempt in spring 2026. On November 13 we ran another cold flow to check the system before the next hot-fire attempt, planned for early 2027."
            />

            <table className="w-full border-collapse text-left">
              <caption className="sr-only">RPU-1 Reliant test history</caption>
              <thead>
                <RxpiSceneItem as="tr" at={-0.25} from="fade" className="border-y border-rxpi-ink text-sm text-rxpi-muted">
                  <th scope="col" className="w-[26%] py-3 pr-4 font-medium sm:w-32">Date</th>
                  <th scope="col" className="py-3 pr-4 font-medium">Event</th>
                  <th scope="col" className="w-24 py-3 text-right font-medium sm:w-28">Result</th>
                </RxpiSceneItem>
              </thead>
              <tbody>
                {/* Each entry is logged in turn, then its result is stamped */}
                {testLog.map((row, i) => (
                  <RxpiSceneItem as="tr" key={row.event} at={-0.12 + i * 0.07} from="left" className="border-b border-rxpi-line">
                    <td className="py-3.5 pr-4 align-top text-sm tabular-nums text-rxpi-muted compact:py-2.5">{row.date}</td>
                    <td className="py-3.5 pr-4 align-top font-medium text-rxpi-ink compact:py-2.5">{row.event}</td>
                    <td className="py-3.5 text-right align-top compact:py-2.5">
                      <RxpiSceneItem as="span" at={-0.06 + i * 0.07} from="fade" className={`text-sm font-semibold ${resultClass(row.result)}`}>
                        {row.result}
                      </RxpiSceneItem>
                    </td>
                  </RxpiSceneItem>
                ))}
              </tbody>
            </table>
          </div>
        </RxpiScene>

        {hasVideo && (
          <RxpiScene id="cold-flow" length={0.6} until={0.1} transition="slate" label="Cold Flow" className="bg-rxpi-night text-rxpi-night-fg">
            <div className="rx-container grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,5fr)] lg:items-center lg:gap-12">
              <div>
                <RxpiSectionHeader
                  tone="dark"
                  sceneAt={-0.5}
                  title="Cold-Flow Testing"
                  description="In a cold flow we run fluid through the feed system and injector without ignition to check valve sequencing and flow rate. We finished the campaign in fall 2025 and ran another cold flow in November 2026, ahead of the next hot fire."
                />
                <RxpiSceneItem as="figure" at={0.02} from="wipe" className="mt-8 hidden w-full max-w-[22rem] lg:block compact:mt-5 compact:max-w-[16rem]">
                  <Image
                    src="/rocket/reliant/reliant_pre_cold_flow_2026-10.jpg"
                    alt="Front panel of the Reliant test stand: the RPU-1 Reliant nameplate with RPI, Spaceflight Society, RXPI and Ansys stickers around a bolted access plate"
                    width={1600}
                    height={1200}
                    sizes="22rem"
                    className="h-auto w-full border border-rxpi-night-line"
                  />
                  <figcaption className="mt-2 text-sm text-rxpi-night-muted">The Reliant stand in October 2026.</figcaption>
                </RxpiSceneItem>
              </div>
              <RxpiSceneItem at={-0.2} from="wipe">
                <RxpiVideo
                  title={coldFlowVideo.title}
                  meta={coldFlowVideo.meta}
                  src={coldFlowVideo.src}
                  embedUrl={coldFlowVideo.embedUrl}
                  poster={coldFlowVideo.poster}
                />
              </RxpiSceneItem>
            </div>
          </RxpiScene>
        )}

        <RxpiScene id="hot-fire" length={0.6} until={0.1} transition="slate" label="Hot Fire" className="bg-rxpi-night text-rxpi-night-fg">
          <div className="rx-container">
            <RxpiSectionHeader
              tone="dark"
              sceneAt={-0.5}
              title="Hot-Fire Attempt, Spring 2026"
              description="The next attempt is planned for early 2027, with a generator at the test site so we can fire in almost any weather."
            />
            {/* The four photos rise in one after another as the stage arrives and holds */}
            <div className="mt-10 compact:mt-6">
              <RxpiGallery photos={hotFirePhotos} columns={4} tone="dark" sceneAt={-0.14} />
            </div>
          </div>
        </RxpiScene>

        {/* The engine design: the specification sheet fills in row by row beside the summary */}
        <RxpiScene id="design" length={0.7} until={0.3} transition="slate" label="Engine Design" className="bg-rxpi-paper">
          <div className="rx-container grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-16">
            <RxpiSectionHeader
              sceneAt={-0.5}
              title="Reliant Engine Design"
              description="Reliant burns kerosene and self-pressurizing nitrous oxide at a 300 psi chamber pressure, with no active cooling. Its graphite nozzle, wrapped in RTV silicone insulation, absorbs the heat of a short burn, and our thermal model predicts a peak nozzle wall temperature of 969 K after 5 s."
            />
            <RxpiSpecTable title="Reliant Specifications" specs={reliantSpecs} sceneAt={-0.3} />
          </div>
        </RxpiScene>

        <RxpiScene length={0.5} until={0.05} className="bg-rxpi-paper">
          <div className="rx-container">
            {/* Sized so the two photos and their captions fit the pinned stage */}
            <div className="mx-auto max-w-[min(64rem,calc((100svh-18rem)*8/3))]">
              <RxpiSceneItem at={-0.6} from="fade">
                <h2 className="text-rx-h3 font-semibold tracking-[-0.01em] text-rxpi-ink">Design and Analysis</h2>
              </RxpiSceneItem>
              <div className="mt-6 compact:mt-4">
                <RxpiGallery photos={designPhotos} columns={2} sceneAt={-0.45} />
              </div>
            </div>
          </div>
        </RxpiScene>

        <RxpiScene id="design-report" length={0.5} until={0.05} transition="slate" label="Documentation" className="border-t border-rxpi-line bg-rxpi-sunken">
          <div className="rx-container">
            <RxpiSectionHeader sceneAt={-0.5} title="RPU-1 Design Report" />
            {/* The cover and text arrive with the card; the links land once the stage holds */}
            <div className="mt-10">
              <RxpiDocument
                title="RPU-1 Reliant Design Report"
                meta="2025. PDF, 2.2&nbsp;MB"
                description="Propellants, chamber and injector design, thermal analysis, test stand design, systems and control, and failure operations."
                src="/rocket/RELIANT_DESIGNREPORT_2025.pdf"
                cover="/rocket/covers/reliant_design_report.png"
                sceneAt={-0.2}
              />
            </div>
          </div>
        </RxpiScene>

        <RxpiScene length={0.6} until={0.5} className="border-t border-rxpi-line bg-rxpi-paper">
          <div className="rx-container grid items-center gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-16">
            <div>
              <RxpiSceneItem at={-0.5} from="left">
                <p className="text-sm font-medium text-rxpi-muted sm:text-[15px]">Up Next</p>
              </RxpiSceneItem>
              <RxpiSceneItem at={-0.4}>
                <h2 className="mt-3 text-rx-h2 font-semibold tracking-[-0.02em] text-rxpi-ink">Project Aquila</h2>
              </RxpiSceneItem>
              <RxpiSceneItem at={-0.3}>
                <p className="mt-5 max-w-[36rem] text-pretty text-rx-lead text-rxpi-muted">
                  Our current program is the RPU-2 Altair engine and the FV01 Albatross flight vehicle. Both passed their Critical
                  Design Review in November 2026 and are in manufacturing now.
                </p>
              </RxpiSceneItem>
              <RxpiSceneItem at={-0.2} className="mt-8 flex flex-col gap-3 min-[420px]:flex-row min-[420px]:flex-wrap">
                <RxpiButton href="/rocket/aquila" block>
                  See Project Aquila
                </RxpiButton>
                <RxpiButton href="/rocket/sponsors" variant="secondary" block>
                  Sponsor RXPI
                </RxpiButton>
              </RxpiSceneItem>
            </div>
            <RxpiSceneItem as="figure" at={-0.35} from="fade" className="mx-auto w-full max-w-[28rem] lg:mr-0">
              <AltairDrawing />
              <figcaption className="mt-3 text-sm text-rxpi-muted">Altair&apos;s cooling channels, from its design report.</figcaption>
            </RxpiSceneItem>
          </div>
        </RxpiScene>
      </main>

      <RxpiFooter />
    </div>
  );
}
