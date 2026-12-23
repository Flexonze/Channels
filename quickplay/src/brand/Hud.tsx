import React from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import type {Episode, Level} from '../episode/types';
import {lerp, pulse, ramp} from './motion';
import {Sticker} from './primitives';
import {display, useTheme} from './theme';

// The strip along the top of the long video: the level, how far through the
// quiz you are, and the perfect score so far, so a viewer can check theirs.
// It stays put while questions fly past under it.
export const Hud: React.FC<{ep: Episode; n: number; level: Level; firstOfLevel: boolean; before: number; worth: number; rv: number}> = ({ep, n, level, firstOfLevel, before, worth, rv}) => {
  const f = useCurrentFrame();
  const {fps, durationInFrames: dur} = useVideoConfig();
  const t = useTheme();
  const total = ep.questions.length;
  const lvl = t.levels[level.key];
  const score = Math.round(lerp(before, before + worth, ramp(f, rv + 8, rv + 8 + fps * 0.4)));
  // The bar moves on when the answer lands.
  const at = n - 1 + ramp(f, rv, rv + 12);
  const x = 80;
  const w = 1920 - x * 2;
  const barX = 330;
  const barW = w - barX - 470;
  let from = 0;
  return (
    <div style={{position: 'absolute', left: x, top: 40, width: w, height: 76, color: t.text}}>
      <div style={{position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)'}}>
        <Sticker color={lvl.bg} ink={lvl.ink} rotate={-3} size={34} scale={firstOfLevel ? 1 + pulse(f, 0, 14) * 0.35 : 1}>
          {lvl.label}
        </Sticker>
      </div>
      <div style={{position: 'absolute', left: barX, top: 24, width: barW, height: 28, display: 'flex', gap: 8}}>
        {ep.levels.map((l) => {
          const start = from;
          from += l.count;
          const fill = Math.max(0, Math.min(1, (at - start) / l.count));
          return (
            <div
              key={l.key}
              style={{
                flex: l.count,
                height: '100%',
                background: t.timer.track,
                border: t.id === 'sticker' || t.id === 'retro' ? `4px solid ${t.line}` : t.id === 'neon' ? `2px solid ${t.levels[l.key].bg}` : 'none',
                borderRadius: t.id === 'photo' || t.id === 'minimal' ? 2 : 99,
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              <div style={{position: 'absolute', inset: 0, width: `${fill * 100}%`, background: t.id === 'minimal' ? t.text : t.id === 'sticker' && l.key === 'impossible' ? t.ink : t.levels[l.key].bg}} />
            </div>
          );
        })}
      </div>
      <div style={{position: 'absolute', right: 270, top: 0, height: 76, display: 'flex', alignItems: 'center', ...display(t, 40), textShadow: 'none', transform: `scale(${1 + pulse(f, 0, 10) * 0.12})`, whiteSpace: 'nowrap'}}>
        {n}
        <span style={{opacity: 0.5}}>/{total}</span>
      </div>
      <div style={{position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)'}}>
        <Sticker rotate={2} size={32} scale={1 + (f >= rv + 8 && f < dur ? pulse(f, rv + 8, 12) * 0.18 : 0)}>
          <span style={{opacity: 0.6}}>perfect</span> {score}
        </Sticker>
      </div>
    </div>
  );
};

// Shorts get one notch per question instead.
export const Notches: React.FC<{n: number; total: number; rv: number}> = ({n, total, rv}) => {
  const f = useCurrentFrame();
  const t = useTheme();
  return (
    <div style={{position: 'absolute', left: 80, top: 130, width: 920, height: 22, display: 'flex', gap: 10}}>
      {Array.from({length: total}, (_, i) => {
        const fill = i < n - 1 ? 1 : i === n - 1 ? ramp(f, rv, rv + 10) : 0;
        return (
          <div key={i} style={{flex: 1, background: t.timer.track, border: t.id === 'sticker' || t.id === 'retro' ? `4px solid ${t.line}` : t.id === 'neon' ? `2px solid ${t.line}` : 'none', borderRadius: t.id === 'photo' || t.id === 'minimal' ? 2 : 99, overflow: 'hidden', position: 'relative'}}>
            <div style={{position: 'absolute', inset: 0, width: `${fill * 100}%`, background: t.id === 'minimal' ? t.accent : t.good}} />
          </div>
        );
      })}
    </div>
  );
};
