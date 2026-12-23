import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {exitAt, lerp, ramp, slap} from '../brand/motion';
import {Card, Highlight, Sticker} from '../brand/primitives';
import {Sfx} from '../brand/Sfx';
import {display, useTheme} from '../brand/theme';
import {perfectScore} from '../episode/timeline';
import type {Episode} from '../episode/types';

// Score bands out of the perfect score, then a prompt to comment a score.
export const Outro: React.FC<{ep: Episode}> = ({ep}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames: dur} = useVideoConfig();
  const t = useTheme();
  const out = exitAt(f, dur, 12);
  const max = perfectScore(ep);
  const cuts = [0.3, 0.6, 0.9, 1].map((x) => Math.round(max * x));
  const bands = [
    {range: `0-${cuts[0]}`, label: 'warming up', level: 'easy'},
    {range: `${cuts[0] + 1}-${cuts[1]}`, label: 'solid', level: 'medium'},
    {range: `${cuts[1] + 1}-${cuts[2]}`, label: 'expert', level: 'hard'},
    {range: `${cuts[2] + 1}-${cuts[3]}`, label: 'legend', level: 'impossible'},
  ] as const;
  const a = slap(f, 2, fps);
  const ask = slap(f, 80, fps);
  return (
    <AbsoluteFill style={{color: t.text, opacity: 1 - out}}>
      <div style={{position: 'absolute', left: 110, top: 200, ...display(t, 200), opacity: a.opacity, transform: `scale(${lerp(1.1, 1, a.s)})`, transformOrigin: 'left center'}}>
        how did
        <br />
        you <Highlight p={ramp(f, 10, 20)}>do?</Highlight>
      </div>
      <div style={{position: 'absolute', left: 114, top: 690, fontFamily: t.body, fontWeight: 700, fontSize: 46, opacity: ramp(f, 14, 22)}}>
        perfect score: {max} points
      </div>
      <div style={{position: 'absolute', left: 110, top: 800, opacity: ask.opacity}}>
        <Sticker color={t.accent} ink={t.accentInk} size={62} rotate={-2} scale={ask.scale}>
          comment your score
        </Sticker>
      </div>
      {bands.map((band, i) => {
        const s = slap(f, 24 + i * 11, fps);
        const st = t.levels[band.level];
        return (
          <Card key={band.range} w={700} h={150} d={10} color={st.bg} style={{left: 1110, top: 160 + i * 190, opacity: s.opacity, transform: `scale(${t.tilt ? s.scale : 1}) rotate(${(i % 2 ? 2 : -2) * t.tilt}deg)`, placeItems: 'center start', paddingLeft: 40}}>
            <div style={{display: 'flex', alignItems: 'baseline', gap: 26, color: st.ink, whiteSpace: 'nowrap'}}>
              <span style={{...display(t, 70), textShadow: 'none', minWidth: 250}}>{band.range}</span>
              <span style={{...display(t, 48), textShadow: 'none'}}>{band.label}</span>
            </div>
          </Card>
        );
      })}
      <Sfx at={2} name="pop" volume={0.28} />
      {bands.map((_, i) => (
        <Sfx key={i} at={24 + i * 11} name="pop" volume={0.22} />
      ))}
      <Sfx at={80} name="sting" volume={0.25} />
    </AbsoluteFill>
  );
};

// The last seconds of the long video. It's complete on its own: YouTube's end
// screen elements can only be added by hand in Studio, so nothing here leaves
// a hole for one. The right side stays plain, in case one is ever added.
export const Subscribe: React.FC<{ep: Episode}> = ({ep}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = useTheme();
  const b = slap(f, 12, fps);
  const c = slap(f, 24, fps);
  return (
    <AbsoluteFill style={{color: t.text, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 50, textAlign: 'center'}}>
      <div style={{...display(t, 180), opacity: ramp(f, 2, 8), transform: `translateY(${(1 - ramp(f, 2, 12)) * 40}px)`}}>
        a new quiz
        <br />
        <Highlight p={ramp(f, 12, 22)}>every day</Highlight>
      </div>
      <div style={{opacity: b.opacity}}>
        <Sticker color={t.bad} ink={t.badInk} size={80} rotate={-2} scale={b.scale * (1 + 0.03 * Math.sin(f / 6))}>
          subscribe
        </Sticker>
      </div>
      <div style={{opacity: c.opacity}}>
        <Sticker size={46} style={{textTransform: 'none'}}>
          {ep.handle}
        </Sticker>
      </div>
      <Sfx at={2} name="pop" volume={0.25} />
      <Sfx at={12} name="sting" volume={0.22} />
    </AbsoluteFill>
  );
};
