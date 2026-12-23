import React from 'react';
import {AbsoluteFill, Easing, useCurrentFrame, useVideoConfig} from 'remotion';
import {FitText} from '../brand/Fit';
import {cardColor, effectAt, MediaTile} from '../brand/Media';
import {exitAt, lerp, ramp, slap} from '../brand/motion';
import {Card, Highlight, Sticker} from '../brand/primitives';
import {Sfx} from '../brand/Sfx';
import {display, useTheme} from '../brand/theme';
import {countLabel} from '../episode/timeline';
import type {Episode, Mode} from '../episode/types';

// What each game is called on screen: a line over the title, and a chip with
// the rule.
export const MODE_TITLE: Record<Mode, (ep: Episode) => {kicker: string; rule: string}> = {
  classic: (ep) => ({kicker: `name all ${ep.questions.length}`, rule: '4 levels, 4 speeds'}),
  speed: (ep) => ({kicker: 'speed round', rule: `${ep.levels[0].seconds} seconds each`}),
  blur: () => ({kicker: 'out of focus', rule: 'double points if you get it early'}),
  zoom: () => ({kicker: 'zoomed in', rule: 'double points if you get it early'}),
  'real-or-fake': () => ({kicker: 'real or fake?', rule: 'right name, or a lie?'}),
  'higher-lower': () => ({kicker: 'higher or lower', rule: 'the one with more Wikipedia views'}),
  choices: () => ({kicker: 'a, b, c or d', rule: 'four choices, one answer'}),
};

// Two and a half to four seconds: the title, the rule and three of the items,
// in the game's disguise. Short on purpose, since many viewers leave in the
// first 30 seconds.
export const Intro: React.FC<{ep: Episode}> = ({ep}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames: dur} = useVideoConfig();
  const t = useTheme();
  const out = exitAt(f, dur, 10);
  const {kicker, rule} = MODE_TITLE[ep.mode ?? 'classic'](ep);
  const items = ep.teaser.map((i) => ep.questions[i]).filter(Boolean).slice(0, 3);
  const spots = [
    {x: 1180, y: 170, size: 340, rot: 7},
    {x: 1480, y: 420, size: 340, rot: -6},
    {x: 1130, y: 590, size: 320, rot: -4},
  ];
  const stage = t.layout === 'stage';
  return (
    <AbsoluteFill style={{color: t.text, opacity: 1 - out, transform: t.id === 'sticker' || t.id === 'retro' ? `translateY(${-out * 900}px)` : undefined}}>
      <div style={{position: 'absolute', left: 110, top: 210, opacity: slap(f, 0, fps).opacity}}>
        <Sticker color={t.accent} ink={t.accentInk} size={58} rotate={-3} scale={slap(f, 0, fps).scale}>
          {kicker}
        </Sticker>
      </div>
      <div style={{position: 'absolute', left: 110, top: 345, width: 960, opacity: ramp(f, 4, 9), transform: `scale(${lerp(1.12, 1, ramp(f, 4, 14))})`, transformOrigin: 'left center'}}>
        <FitText max={230} w={960} h={430} lines={3}>
          {ep.mode === 'higher-lower' ? 'pick the' : ep.title.lead} <Highlight p={ramp(f, 12, 22)}>{ep.title.highlight}</Highlight>
        </FitText>
      </div>
      <div style={{position: 'absolute', left: 114, top: 810, width: 980, opacity: ramp(f, 16, 22), fontFamily: t.body, fontWeight: 700, fontSize: 46}}>
        {countLabel(ep)}
        <div style={{fontWeight: 500, opacity: 0.8, fontSize: 40, marginTop: 4}}>{rule}</div>
      </div>
      {items.map((q, i) => {
        const p = spots[i];
        const s = ramp(f, 8 + i * 4, 22 + i * 4, Easing.bezier(0.2, 1.3, 0.4, 1));
        return (
          <Card key={q.id} w={p.size} h={p.size} color={cardColor(q.media, t)} style={{left: p.x, top: p.y, opacity: Math.min(1, s * 2), transform: stage ? `translateY(${(1 - s) * 60}px)` : `translateX(${(1 - s) * 800}px) rotate(${(p.rot + (1 - s) * 24) * t.tilt}deg)`}}>
            <div style={{width: '100%', height: '100%', display: 'grid', placeItems: 'center', ...effectAt(ep.mode, q.media, 'easy', 0.35, p.size)}}>
              <MediaTile media={q.media} size={p.size * (q.media.kind === 'logo' ? 0.6 : 0.9)} />
            </div>
            {ep.mode !== 'blur' && ep.mode !== 'zoom' && i === 1 && (
              <div style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: t.accent2, ...display(t, p.size * 0.7), color: t.id === 'neon' ? '#0B0620' : t.id === 'retro' ? t.ink : '#FFFFFF', textShadow: 'none'}}>?</div>
            )}
          </Card>
        );
      })}
      <Sfx at={0} name="pop" volume={0.28} />
      <Sfx at={5} name="pop" volume={0.22} />
      <Sfx at={10} name="whoosh" volume={0.18} />
      <Sfx at={dur - 10} name="whoosh" volume={0.2} />
    </AbsoluteFill>
  );
};
