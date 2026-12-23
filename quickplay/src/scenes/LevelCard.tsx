import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {exitAt, lerp, ramp, slap} from '../brand/motion';
import {Bg, Sticker} from '../brand/primitives';
import {Sfx, SfxName} from '../brand/Sfx';
import {display, useTheme} from '../brand/theme';
import {doubles, LEVEL_POINTS, longTimeline} from '../episode/timeline';
import type {Episode, Level} from '../episode/types';

// Full-screen level break in the level's color, with what each answer is now
// worth and the perfect score to beat. Each level has its own, higher sound.
export const LevelCard: React.FC<{ep: Episode; level: Level; index: number; from: number}> = ({ep, level, index, from}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames: dur, width: W, height: H} = useVideoConfig();
  const t = useTheme();
  const st = t.levels[level.key];
  const radius = ramp(f, 0, 12) * Math.hypot(W, H) * 0.6;
  const out = exitAt(f, dur, 10);
  const size = Math.min(340, (W - 200) / (st.label.length * 0.56));
  const a = slap(f, 4, fps);
  const b = slap(f, 7, fps);
  const c = slap(f, 14, fps);
  const ask = slap(f, 24, fps);
  const pts = LEVEL_POINTS[level.key];
  // The perfect score after everything before this card.
  const done = longTimeline(ep).segments.filter((s) => s.kind === 'question' && s.from < from);
  const last = done[done.length - 1];
  const score = last?.kind === 'question' ? last.before + last.worth : 0;
  const quiet = t.id === 'minimal' || t.id === 'photo';
  return (
    <AbsoluteFill style={{...(quiet ? {opacity: ramp(f, 0, 6) * (1 - out)} : {clipPath: `circle(${radius}px at 50% 52%)`, transform: `translateY(${-out * H}px)`})}}>
      <Bg color={st.bg} />
      <AbsoluteFill style={{display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, color: st.ink}}>
        <Sticker size={42} rotate={-3} scale={a.scale} opacity={a.opacity}>
          level {index + 1} of {ep.levels.length}
        </Sticker>
        <div style={{...display(t, size), lineHeight: 0.95, textShadow: 'none', color: st.ink, opacity: b.opacity, transform: `scale(${quiet ? 1 : b.scale}) rotate(${lerp(-6, 0, b.s) * t.tilt}deg)`}}>{st.label}</div>
        <div style={{fontFamily: t.body, fontWeight: 700, fontSize: 46, opacity: c.opacity, textAlign: 'center', lineHeight: 1.35}}>
          {pts} points each{doubles(ep.mode) ? `, ${pts * 2} if you're early` : ''} · {level.seconds} seconds
          <div style={{opacity: 0.75, fontWeight: 500, fontSize: 40}}>a perfect score so far is {score}. what's yours?</div>
        </div>
      </AbsoluteFill>
      {/* The one ask while people are still here: by the end 7 in 10 have
          left, and the channel needs subscribers more than anything. */}
      {index === 1 && (
        <div style={{position: 'absolute', left: 0, width: W, top: 96, display: 'flex', justifyContent: 'center', opacity: ask.opacity}}>
          <Sticker color={t.bad} ink={t.badInk} size={46} rotate={-2} scale={ask.scale}>
            a new quiz every day · subscribe
          </Sticker>
        </div>
      )}
      <Sfx at={0} name="whoosh" volume={0.2} />
      <Sfx at={4} name={`level-${index + 1}` as SfxName} volume={0.3} />
    </AbsoluteFill>
  );
};
