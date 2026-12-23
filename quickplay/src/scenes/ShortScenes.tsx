import React from 'react';
import {AbsoluteFill, useCurrentFrame, useVideoConfig} from 'remotion';
import {FitText} from '../brand/Fit';
import {Notches} from '../brand/Hud';
import {cardColor, MediaTile} from '../brand/Media';
import {clamp01, exitAt, pulse, ramp, slap} from '../brand/motion';
import {Card, Highlight} from '../brand/primitives';
import {Sfx} from '../brand/Sfx';
import {display, useTheme} from '../brand/theme';
import {Timer} from '../brand/Timer';
import {HINT_AT, maskOf} from '../episode/letters';
import type {Opening} from '../episode/shorts';
import {FPS, Segment} from '../episode/timeline';
import {LETTERS} from './layouts';
import {Rule, RULE, secondMarks} from './QuestionScene';

// ---------- missing letters ----------

// The name in tiles with most of its letters gone (src/episode/letters.ts).
// One comes back late in the timer.
export const MissingLetters: React.FC<{s: Extract<Segment, {kind: 'question'}>; total: number; opening: Opening}> = ({s, total, opening}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = useTheme();
  const {q, timing, n, dur} = s;
  const rv = timing.enter + timing.think;
  const revealed = f >= rv;
  const hintAt = timing.enter + Math.round(timing.think * HINT_AT);
  const mask = maskOf(q.answer);
  const out = exitAt(f, dur, 9);
  const words = q.answer.toUpperCase().split(' ');
  const align = t.layout === 'stage' ? 'center' : 'left';
  const longest = Math.max(...words.map((w) => w.length));
  const gap = 10;
  const tile = Math.min(150, Math.floor((900 - gap * (longest - 1)) / longest));
  const seconds = timing.think / FPS;
  const changes = secondMarks(timing.enter, timing.think, FPS);
  const lastChange = changes.filter((c) => c.at <= f).pop()?.at ?? -100;
  let nth = 0; // among the hidden letters
  let k = 0;
  return (
    <AbsoluteFill style={{color: t.text, opacity: 1 - out}}>
      <div style={{opacity: n === 1 ? ramp(f, 4, 14) : 1}}>
        <Notches n={n} total={total} rv={rv} />
      </div>
      {/* The game and what to do stay up: the tiles alone don't say it. */}
      <div style={{position: 'absolute', left: 80, top: 205, width: 900, opacity: ramp(f, 0, 6)}}>
        <FitText max={150} w={900} h={330 - RULE} lines={2} align={align} after={<Rule text={opening.rule} w={900} align={align} />}>
          {opening.title.map((w, i) => (
            <React.Fragment key={i}>{w.endsWith('*') ? <Highlight p={ramp(f, 2, 12)}>{w.slice(0, -1)}</Highlight> : w} </React.Fragment>
          ))}
        </FitText>
      </div>
      <div style={{position: 'absolute', left: 80, top: LETTERS.tiles, width: 920, height: 400, justifyContent: 'center', display: 'flex', flexDirection: 'column', gap: 24, alignItems: 'center'}}>
        {words.map((w, wi) => (
          <div key={wi} style={{display: 'flex', gap}}>
            {[...w].map((ch, ci) => {
              const i = k++;
              // The mask counts the spaces between words too.
              const gone = mask.hidden[i + wi];
              const hint = i + wi === mask.hint;
              const back = gone ? (hint ? hintAt : rv + nth++ * 2) : 0;
              const shown = !gone || revealed || (hint && f >= hintAt);
              const a = slap(f, 2 + i * 0.7, fps);
              return (
                <div
                  key={ci}
                  style={{
                    width: tile,
                    height: tile * 1.2,
                    boxSizing: 'border-box',
                    display: 'grid',
                    placeItems: 'center',
                    background: gone ? (shown && f >= back ? t.accent : 'transparent') : t.card,
                    border: `${Math.max(3, t.lineW * 0.8)}px ${gone && !(shown && f >= back) ? 'dashed' : 'solid'} ${t.id === 'sticker' || t.id === 'neon' ? t.line : gone && !shown ? t.text : t.line}`,
                    borderRadius: Math.min(t.radius, tile * 0.16),
                    color: gone ? t.accentInk : t.cardInk,
                    ...display(t, tile * 0.82),
                    textShadow: 'none',
                    lineHeight: 1,
                    opacity: a.opacity,
                    transform: `scale(${gone && shown ? 1 + pulse(f, back, 10) * 0.25 : 1})`,
                  }}
                >
                  {shown && f >= back ? ch : ''}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {revealed && q.media.kind !== 'text' && (
        <Card w={LETTERS.art.size} h={LETTERS.art.size} color={cardColor(q.media, t)} style={{left: 390, top: LETTERS.art.y, opacity: ramp(f, rv + 2, rv + 8), transform: `scale(${slap(f, rv + 2, fps).scale}) rotate(${-4 * t.tilt}deg)`}}>
          <MediaTile media={q.media} size={q.media.kind === 'logo' ? 190 : 290} />
        </Card>
      )}
      {!revealed && (
        <div style={{position: 'absolute', left: 100, top: LETTERS.timer, opacity: ramp(f, 4, 10)}}>
          <Timer t={clamp01((f - timing.enter) / timing.think)} seconds={seconds} width={850} h={70} frame={f} pulse={pulse(f, lastChange, 9)} />
        </div>
      )}
      <Sfx at={0} name="whoosh" volume={0.2} />
      {changes.slice(-3).map((c, i) => (
        <Sfx key={c.at} at={c.at} name={i === 2 ? 'tick-last' : 'tick'} volume={0.3} />
      ))}
      <Sfx at={hintAt} name="pop" volume={0.35} />
      <Sfx at={rv} name="correct" volume={0.32} />
    </AbsoluteFill>
  );
};
