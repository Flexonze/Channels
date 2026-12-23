import React from 'react';
import {useCurrentFrame} from 'remotion';
import {phrases} from '../episode/captions';
import type {VoiceLine} from '../episode/types';
import type {Spot} from '../scenes/layouts';
import {useTheme} from './theme';

// What the host is saying, word for word, while it's said. The word being
// spoken is highlighted and the ones to come are dimmed.
export const Caption: React.FC<{line: VoiceLine; spot: Spot}> = ({line, spot}) => {
  const f = useCurrentFrame();
  const t = useTheme();
  // Letters take a little over half their size, so this many fill the box.
  const max = Math.floor((spot.w / (spot.size * (t.id === 'sticker' ? 0.56 : 0.54))) * spot.lines * (spot.lines > 1 ? 0.88 : 0.96));
  const p = phrases(line, max).find((x) => f >= x.from && f < x.to);
  if (!p) return null;
  const now = p.words.reduce((n, x, i) => (x.at <= f ? i : n), 0);
  const plain = t.id === 'photo' || t.id === 'minimal';
  const ink = spot.ink ?? (plain ? t.text : t.cardInk);
  return (
    <div style={{position: 'absolute', left: spot.x, top: spot.y, width: spot.w, height: spot.h, display: 'flex', alignItems: spot.align === 'center' ? 'center' : 'flex-start', justifyContent: spot.align === 'center' ? 'center' : 'flex-start'}}>
      <div
        style={{
          textAlign: spot.align,
          fontFamily: t.body,
          fontWeight: 700,
          fontSize: spot.size,
          lineHeight: 1.2,
          textWrap: 'balance', // no word alone on the last line
          color: ink,
          // On a level card, the card's own color, to clear its pattern.
          ...(spot.paper ? {background: spot.paper, borderRadius: 12, padding: '8px 24px'} : plain ? {} : {background: t.card, border: `${t.lineW}px solid ${t.line}`, borderRadius: Math.min(20, t.radius), padding: '8px 24px'}),
        }}
      >
        {p.words.map((x, i) => (
          <React.Fragment key={i}>
            <span
              style={{
                opacity: i <= now ? 1 : 0.5,
                borderRadius: 6,
                // Drawn around the word without taking room, so nothing shifts.
                ...(i === now ? {background: spot.ink ?? t.accent, boxShadow: `0 0 0 5px ${spot.ink ?? t.accent}`, color: spot.paper ?? t.accentInk} : {}),
              }}
            >
              {x.w}
            </span>{' '}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
