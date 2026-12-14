'use client';

import React from 'react';
import RxpiSceneItem from './RxpiSceneItem';

type Props = {
  // A short line above the title, only when it adds something the title doesn't say
  label?: string;
  title: string;
  description?: React.ReactNode;
  tone?: 'light' | 'dark';
  as?: 'h1' | 'h2';
  // Inside a scroll scene: progress at which the label, title and description fall into place, one after another
  sceneAt?: number;
};

export default function RxpiSectionHeader({ label, title, description, tone = 'light', as: Heading = 'h2', sceneAt }: Props) {
  const dark = tone === 'dark';
  const step = (index: number, node: React.ReactNode) =>
    sceneAt === undefined ? node : <RxpiSceneItem at={sceneAt + index * 0.08}>{node}</RxpiSceneItem>;

  return (
    <div>
      {label &&
        step(
          0,
          <p className={`text-sm font-medium sm:text-[15px] ${dark ? 'text-rxpi-night-muted' : 'text-rxpi-muted'}`}>{label}</p>
        )}
      {step(
        1,
        <Heading
          className={`${label ? 'mt-3' : ''} max-w-[23ch] text-balance text-rx-h2 font-semibold tracking-[-0.02em] ${
            dark ? 'text-rxpi-night-fg' : 'text-rxpi-ink'
          }`}
        >
          {title}
        </Heading>
      )}
      {description &&
        step(
          2,
          <p className={`mt-5 max-w-[42rem] text-pretty text-rx-lead ${dark ? 'text-rxpi-night-muted' : 'text-rxpi-muted'}`}>{description}</p>
        )}
    </div>
  );
}
