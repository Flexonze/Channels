import React from 'react';
import {clamp01} from './motion';
import {display, useTheme} from './theme';

// Draining bar with the seconds left in a badge. The fill turns to the urgent
// color in the last 30%, and the badge pulses each time the count changes.
// mark: a line on the bar (0 to 1, from the start) where double points end.
export const Timer: React.FC<{
  t: number;
  seconds: number;
  width: number;
  frame: number;
  pulse?: number;
  h?: number;
  mark?: number;
}> = ({t: at, seconds, width, frame, pulse = 0, h = 66, mark}) => {
  const t = useTheme();
  const rem = clamp01(1 - at);
  const urgent = rem <= 0.3;
  const left = rem <= 0 ? 0 : Math.ceil(rem * seconds - 1e-6);
  const [a, b] = urgent ? t.timer.urgent : t.timer.a;
  const thin = t.id === 'minimal';
  const bar = thin ? h * 0.22 : h;
  const badge = h * 1.7;
  const round = t.id === 'photo' ? 4 : 999;
  const border = thin || t.id === 'photo' ? 'none' : `${t.lineW}px solid ${t.line}`;
  return (
    <div style={{display: 'flex', alignItems: 'center', width}}>
      <div style={{flex: 1, height: bar, background: t.timer.track, border, borderRadius: round, boxShadow: thin || t.id === 'photo' ? 'none' : t.shadow(8), overflow: 'hidden', position: 'relative'}}>
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: `${rem * 100}%`,
            ...(a === b
              ? {background: a}
              : {
                  backgroundImage: `repeating-linear-gradient(-45deg, ${a} 0 22px, ${b} 22px 44px)`,
                  backgroundSize: '62.2px 62.2px',
                  backgroundPosition: `${frame * 2}px 0`,
                }),
            borderRight: border !== 'none' && rem > 0 && rem < 1 ? border : 'none',
          }}
        />
        {mark !== undefined && <div style={{position: 'absolute', left: `${(1 - mark) * 100}%`, top: 0, bottom: 0, width: 6, marginLeft: -3, background: t.ink, opacity: 0.85}} />}
      </div>
      <div
        style={{
          width: badge,
          height: badge,
          marginLeft: thin ? h * 0.35 : -h * 0.35,
          borderRadius: t.id === 'photo' ? 4 : 999,
          background: thin ? 'transparent' : urgent ? t.timer.urgent[0] : t.id === 'photo' ? t.accent : t.card,
          border,
          boxShadow: thin || t.id === 'photo' ? 'none' : t.shadow(8),
          display: 'grid',
          placeItems: 'center',
          ...display(t, h * 0.95),
          textShadow: 'none',
          lineHeight: 1,
          color: thin ? (urgent ? t.accent : t.text) : urgent ? t.badInk : t.id === 'photo' ? t.accentInk : t.cardInk,
          position: 'relative',
          transform: `scale(${1 + pulse * (urgent ? 0.28 : 0.14)}) rotate(${pulse * (urgent ? -8 : -4) * t.tilt}deg)`,
        }}
      >
        {left}
      </div>
    </div>
  );
};
