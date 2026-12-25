'use client';

import React from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import RxpiButton from './RxpiButton';
import RxpiReveal from './RxpiReveal';

type Props = {
  title?: string;
  description?: string;
};

const supporterNames = ['Rensselaer School of Engineering', 'SEDS-USA', 'Ansys', 'SendCutSend'];

export default function RxpiSponsorCta({
  title = 'Sponsor RXPI in 2026–27',
  description = 'Every sponsor at $500 or more gets their name or logo on the test stand for our hot fires. At $1,000 and up, in cash or material, your name or logo also flies on Albatross. Over $5,000, we invite you to our design reviews too.',
}: Props) {
  return (
    <section className="bg-rxpi-red text-white">
      <RxpiReveal className="rx-container py-[clamp(3.5rem,7vw,6rem)]">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-end">
          <div>
            <h2 className="max-w-[20ch] text-balance text-rx-h2 font-semibold tracking-[-0.02em]">{title}</h2>
            <p className="mt-5 max-w-[42rem] text-pretty text-rx-lead text-white">{description}</p>
          </div>
          <div className="flex flex-col gap-3 min-[420px]:flex-row min-[420px]:flex-wrap lg:justify-end">
            <Link
              href="/rocket/sponsors#tiers"
              className="inline-flex min-h-11 items-center justify-center gap-2 bg-white px-5 py-2.5 text-sm font-medium text-rxpi-red transition-colors duration-150 hover:bg-rxpi-paper focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-rxpi-red"
            >
              See sponsorship tiers
            </Link>
            <RxpiButton href="/rocket/RXPI_Sponsorship_Package_2026-27.pdf" variant="secondary" tone="dark" icon={Download} download>
              Sponsorship package (PDF, 3.9&nbsp;MB)
            </RxpiButton>
          </div>
        </div>
        <p className="mt-10 border-t border-white/25 pt-5 text-sm text-white">
          Supported by {supporterNames.slice(0, -1).join(', ')} and {supporterNames[supporterNames.length - 1]}.
        </p>
      </RxpiReveal>
    </section>
  );
}
