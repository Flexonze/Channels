import React from 'react';
import {AbsoluteFill, Html5Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig, Easing} from 'remotion';
import {FitText} from '../brand/Fit';
import {Hud, Notches} from '../brand/Hud';
import {cardColor, MediaView} from '../brand/Media';
import {clamp01, exitAt, lerp, pulse, ramp, slap} from '../brand/motion';
import {Burst, Card, Highlight, Sparkle, Sticker} from '../brand/primitives';
import {Sfx} from '../brand/Sfx';
import {display, Theme, useTheme} from '../brand/theme';
import {Timer} from '../brand/Timer';
import {clipOf, doubles, LEVEL_POINTS, Segment} from '../episode/timeline';
import type {Opening} from '../episode/shorts';
import type {Episode, Media, Mode, Question} from '../episode/types';
import {Box, Layout, layoutFor} from './layouts';

type QSegment = Extract<Segment, {kind: 'question'}>;

// ---------- motion ----------

// How things arrive and leave in each look. p is 0 to 1 for leaving.
const arrive = (t: Theme, f: number, delay: number, fps: number): {opacity: number; transform: string} => {
  if (t.id === 'photo') {
    const p = ramp(f, delay, delay + 7);
    return {opacity: p, transform: `translateY(${(1 - p) * 70}px)`};
  }
  if (t.id === 'minimal') {
    const p = ramp(f, delay, delay + 14);
    return {opacity: p, transform: `translateY(${(1 - p) * 24}px)`};
  }
  if (t.id === 'neon') {
    const p = ramp(f, delay, delay + 8);
    const flicker = f - delay === 3 || f - delay === 5 ? 0.35 : 1;
    return {opacity: Math.min(1, p * 1.4) * flicker, transform: `scale(${lerp(0.92, 1, p)})`};
  }
  const s = slap(f, delay, fps);
  return {opacity: s.opacity, transform: `scale(${s.scale})`};
};
export const leave = (t: Theme, p: number, W: number): {opacity: number; transform: string} => {
  if (p <= 0) return {opacity: 1, transform: ''};
  if (t.id === 'photo') return {opacity: 1 - p, transform: `translateY(${-p * 90}px)`};
  if (t.id === 'minimal') return {opacity: 1 - p, transform: ''};
  if (t.id === 'neon') return {opacity: 1 - p, transform: `scale(${1 + p * 0.08})`};
  const dir = t.id === 'retro' ? 1 : -1;
  return {opacity: 1, transform: `translateX(${dir * p * (W + 500)}px)`};
};

// When the timer's number changes, and to what.
export const secondMarks = (enter: number, think: number, fps: number) => {
  const first = Math.ceil(think / fps - 1e-6);
  return [{at: enter, shows: first}, ...Array.from({length: Math.max(0, first - 1)}, (_, i) => ({at: enter + think - (first - 1 - i) * fps, shows: first - 1 - i}))];
};

// ---------- words ----------

// "word*" is highlighted, "|" breaks the line (only where the prompt wraps).
const Prompt: React.FC<{words: string[]; f: number; breaks: boolean; at?: number}> = ({words, f, breaks, at = 10}) => (
  <>
    {words.map((raw, i) => {
      if (raw === '|') return breaks ? <br key={i} /> : null;
      const w = raw.replace(/\*$/, '');
      return (
        <React.Fragment key={i}>
          {raw.endsWith('*') ? <Highlight p={ramp(f, at, at + 10)}>{w}</Highlight> : w}{' '}
        </React.Fragment>
      );
    })}
  </>
);

// What to do, under the title a Short opens with.
export const RULE = 96;
export const Rule: React.FC<{text: string; w: number; align: 'left' | 'center'}> = ({text, w, align}) => (
  <div style={{marginTop: 18}}>
    <FitText max={76} min={36} w={w} h={RULE - 18} lines={1} align={align}>
      {text}
    </FitText>
  </div>
);

// The last word and the year never split, so the year can't end up alone.
const AnswerText: React.FC<{answer: string; year?: number; by?: string}> = ({answer, year, by}) => {
  const words = answer.split(' ');
  const last = words.pop();
  return (
    <>
      {words.map((x) => `${x} `).join('')}
      <span style={{whiteSpace: 'nowrap'}}>
        {last}
        {/[.!?]$/.test(answer) ? '' : '!'}
        {(by ?? year) && <span style={{fontSize: '0.42em', opacity: 0.6, letterSpacing: 0, marginLeft: '0.35em', textShadow: 'none'}}>{by ?? year}</span>}
      </span>
    </>
  );
};

// What's asked, in each game's words.
const promptFor = (ep: Episode, mode: Mode, q: Question, claim: string | undefined, opening?: Opening): string[] => {
  if (opening) return opening.title;
  if (mode === 'real-or-fake') return [q.media.kind === 'text' ? 'is' : 'is', q.media.kind === 'text' ? 'it' : 'this', '|', ...`${claim}?`.split(' ').map((w) => `${w}*`)];
  if (mode === 'higher-lower') return ['which', 'gets', 'looked', 'up', 'more?*'];
  return ep.prompt;
};

// ---------- answer pieces ----------

const Option: React.FC<{box: Box; tag?: string; text: string; state: 'open' | 'right' | 'wrong'; f: number; rv: number; tone?: 'good' | 'bad'; delay: number; size: number}> = ({box, tag, text, state, f, rv, tone, delay, size}) => {
  const t = useTheme();
  const {fps} = useVideoConfig();
  const a = arrive(t, f, delay, fps);
  const pop = state === 'right' ? pulse(f, rv, 14) * 0.08 + 0.02 : 0;
  const fade = state === 'wrong' ? 1 - 0.72 * ramp(f, rv, rv + 8) : 1;
  const on = state === 'right';
  const bg = tone ? (tone === 'good' ? t.good : t.bad) : on ? t.good : t.card;
  const ink = tone ? (tone === 'good' ? t.goodInk : t.badInk) : on ? t.goodInk : t.cardInk;
  return (
    <div
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.w,
        height: box.h,
        boxSizing: 'border-box',
        background: bg,
        border: t.id === 'photo' ? 'none' : `${t.lineW}px solid ${t.id === 'neon' ? (tone === 'bad' ? t.bad : tone === 'good' || on ? t.good : t.line) : t.line}`,
        borderRadius: Math.min(t.radius, box.h * 0.3),
        boxShadow: t.shadow(state === 'right' ? 10 : 6),
        display: 'flex',
        alignItems: 'center',
        justifyContent: tag ? 'flex-start' : 'center',
        gap: 22,
        padding: tag ? '0 26px' : 0,
        color: ink,
        opacity: a.opacity * fade,
        transform: `${a.transform} scale(${1 + pop})`,
        zIndex: on ? 2 : 1,
      }}
    >
      {tag && (
        <span style={{...display(t, size * 0.9), textShadow: 'none', color: on ? ink : t.id === 'minimal' ? t.accent : t.id === 'photo' ? t.accent2 : t.id === 'neon' ? t.accent : t.accent2, width: size * 0.9, flexShrink: 0}}>{tag}</span>
      )}
      <FitText max={size} min={22} w={box.w - (tag ? size * 0.9 + 22 + 52 + t.lineW * 2 : 40)} h={box.h - 10} lines={tag ? 2 : 1} align={tag ? 'left' : 'center'} style={{textShadow: 'none'}}>
        {text}
      </FitText>
    </div>
  );
};

const splitBox = (b: Box, cols: number, n: number, gap = 18): Box[] => {
  const rows = Math.ceil(n / cols);
  const w = (b.w - gap * (cols - 1)) / cols;
  const h = (b.h - gap * (rows - 1)) / rows;
  return Array.from({length: n}, (_, i) => ({x: b.x + (i % cols) * (w + gap), y: b.y + Math.floor(i / cols) * (h + gap), w, h}));
};

const Fact: React.FC<{fact: string; box: Box; at: number; align: 'left' | 'center'}> = ({fact, box, at, align}) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = useTheme();
  const a = arrive(t, f, at, fps);
  const wide = align === 'center';
  const plain = t.id === 'photo' || t.id === 'minimal';
  return (
    <div
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.w,
        boxSizing: 'border-box',
        textAlign: align,
        fontFamily: t.body,
        fontWeight: 500,
        fontSize: wide ? 33 : 36,
        lineHeight: 1.22,
        color: plain ? t.text : t.cardInk,
        opacity: a.opacity,
        transform: `${a.transform} rotate(${wide ? 0 : t.tilt * 1.2}deg)`,
        ...(plain ? {} : {background: t.card, border: `${t.lineW}px solid ${t.line}`, borderRadius: Math.min(22, t.radius), boxShadow: t.shadow(8), padding: wide ? '14px 28px' : '18px 28px'}),
      }}
    >
      {fact}
    </div>
  );
};

const fmtViews = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}k`);

// ---------- higher or lower ----------

const Duelist: React.FC<{name: string; media: Media; value: number; box: Box & {rot: number}; won: boolean; f: number; rv: number; enter: number; think: number; delay: number; out: number; W: number}> = ({name, media, value, box, won, f, rv, enter, think, delay, out, W}) => {
  const t = useTheme();
  const {fps} = useVideoConfig();
  const revealed = f >= rv;
  const a = arrive(t, f, delay, fps);
  const l = leave(t, out, W);
  const count = ramp(f, rv, rv + fps * 0.7, Easing.out(Easing.cubic));
  const dim = revealed && !won ? 1 - 0.5 * ramp(f, rv + fps * 0.5, rv + fps * 0.8) : 1;
  const narrow = box.w < 500;
  // The card hugs a portrait instead of leaving bars beside it.
  const cw = media.kind === 'image' ? Math.min(box.w, Math.round(box.h * Math.max(0.8, media.aspect))) : box.w;
  return (
    <div style={{opacity: a.opacity * l.opacity * dim, transform: l.transform}}>
      <Card w={cw} h={box.h} color={cardColor(media, t)} style={{left: box.x + (box.w - cw) / 2, top: box.y, transform: `${a.transform} rotate(${box.rot}deg) scale(${won && revealed ? 1 + ramp(f, rv + fps * 0.5, rv + fps * 0.8) * 0.04 : 1})`}}>
        <MediaView media={media} w={cw - t.lineW * 2} h={box.h - t.lineW * 2} f={f} enter={enter} think={think} revealed={revealed} fps={fps} mode="higher-lower" />
      </Card>
      <div style={{position: 'absolute', left: box.x, top: box.y + box.h + 26, width: box.w, opacity: a.opacity, color: t.text}}>
        <FitText max={narrow ? 60 : 72} min={30} w={box.w} h={narrow ? 130 : 84} lines={narrow ? 2 : 1} align="center">
          {name}
        </FitText>
        {revealed && (
          <div style={{textAlign: 'center', marginTop: 8, ...display(t, narrow ? 62 : 76), color: won ? (t.id === 'sticker' ? t.ink : t.id === 'minimal' ? t.accent : t.good) : t.text}}>{fmtViews(value * count)}</div>
        )}
      </div>
    </div>
  );
};

// ---------- the scene ----------

export const QuestionScene: React.FC<{ep: Episode; s: QSegment; mode: Mode; orientation: 'long' | 'short'; total: number; opening?: Opening}> = ({ep, s, mode, orientation, total, opening}) => {
  // Its own length, not useVideoConfig's: that one is cut short where a
  // looping Short ends partway into its first question.
  const {q, n, timing, claim, dur} = s;
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  const t = useTheme();
  const L: Layout = layoutFor(t, orientation, mode, q.media);
  const long = orientation === 'long';
  const quick = mode === 'speed';
  const {enter, think} = timing;
  const seconds = think / fps;
  const rv = enter + think; // reveal frame
  const at = clamp01((f - enter) / think);
  const revealed = f >= rv;
  const duel = mode === 'higher-lower' && q.rival;
  const real = claim === q.answer;

  // The count changes once a second, counted back from the reveal so every
  // change is on the beat. Pulse the badge on each and tick on the last three.
  const changes = secondMarks(enter, think, fps);
  const lastChange = changes.filter((c) => c.at <= f).pop()?.at ?? -100;
  const badgePulse = revealed ? 0 : pulse(f, lastChange, 9);
  // A song clip plays from the start of the timer; no ticks over it.
  const song = clipOf(s);
  const clip = song?.frames ?? 0;
  const clipAt = song?.at ?? enter;
  const ticks = changes.filter((c) => c.shows <= (quick ? 1 : 3) && c.at >= clipAt + clip);

  const exitLen = quick ? 7 : t.id === 'sticker' || t.id === 'retro' ? 13 : 9;
  const out = exitAt(f, dur, exitLen);
  const gone = leave(t, out, L.W);
  const goneText = leave(t, exitAt(f, dur, Math.max(5, exitLen - 3)), L.W);

  const cardIn = arrive(t, f, 0, fps);
  const urgency = revealed ? 0 : clamp01((f - (rv - fps)) / fps);
  const shake = Math.sin(f * 2.3) * 1.8 * urgency * t.tilt;
  const lean = t.id === 'sticker' ? lerp(-14, L.card.rot, slap(f, 0, fps).s) - out * 12 : L.card.rot * t.tilt;
  const timerIn = arrive(t, f, opening ? 1 : 6, fps);
  const timerAway = ramp(f, rv, rv + 8, Easing.in(Easing.cubic));
  const words = promptFor(ep, mode, q, claim, opening);
  const clues = mode === 'classic' && q.media.kind === 'screens' ? q.media.srcs.length : 1;
  const clueStarts = Array.from({length: clues - 1}, (_, i) => enter + Math.round(((i + 1) * think) / clues));
  const dbl = doubles(mode) && long;
  const half = enter + Math.round(think / 2);
  const base = LEVEL_POINTS[q.level];

  // A Short starts with its first question settled, so its words arrive first.
  const promptIn = arrive(t, f, opening ? 0 : 3, fps);
  const promptAway = ramp(f, rv - 1, rv + 5, Easing.in(Easing.cubic));
  const answerIn = arrive(t, f, rv + 2, fps);
  // The fact comes up as the host gets to it.
  const told = s.cues?.find((c) => c.at >= rv);
  const factAt = told ? told.at + (told.line.turn ?? Math.min(24, told.line.frames)) - 4 : rv + 14;
  // With captions the host's own words are on screen, and the fact is in them.
  const showFact = long && q.fact && L.fact && revealed && !told?.line.words;
  // Real or fake and choices keep the answer in the buttons, so the headline
  // there names it plainly.
  const oneLine = t.layout === 'stage' && long; // no room under the answer, so the artist goes beside it
  const verdict = mode === 'real-or-fake' ? (real ? 'real' : 'fake') : null;

  return (
    <AbsoluteFill style={{color: t.text}}>
      {long ? (
        <Hud ep={ep} n={n} level={s.level} firstOfLevel={s.firstOfLevel} before={s.before} worth={s.worth} rv={rv} />
      ) : (
        <div style={{opacity: n === 1 ? ramp(f, 4, 14) : 1}}>
          <Notches n={n} total={total} rv={rv} />
        </div>
      )}
      {long && !duel && t.layout === 'split' && <Sparkle size={64} color={t.accent} style={{left: 1800, top: 150, transform: `rotate(${f * -2}deg) scale(${slap(f, 12, fps).s})`, opacity: 1 - out}} />}

      {duel ? (
        <>
          <Duelist name={q.answer} media={q.media} value={q.value ?? 0} box={swapped(q) ? L.card2! : L.card} won f={f} rv={rv} enter={enter} think={think} delay={swapped(q) ? 4 : 0} out={out} W={L.W} />
          <Duelist name={q.rival!.answer} media={q.rival!.media} value={q.rival!.value} box={swapped(q) ? L.card : L.card2!} won={false} f={f} rv={rv} enter={enter} think={think} delay={swapped(q) ? 0 : 4} out={out} W={L.W} />
          <Burst size={long ? 170 : 150} color={t.accent2} style={{left: L.W / 2 - (long ? 85 : 75), top: L.card.y + L.card.h / 2 - 85, ...gone, opacity: gone.opacity * cardIn.opacity}}>
            <span style={{...display(t, long ? 62 : 54), textShadow: 'none', color: t.id === 'neon' ? t.accent2 : t.id === 'sticker' || t.id === 'minimal' ? '#FFFFFF' : t.id === 'photo' ? '#FFFFFF' : t.cardInk}}>vs</span>
          </Burst>
        </>
      ) : (
        <Card
          w={L.card.w}
          h={L.card.h}
          color={cardColor(q.media, t)}
          style={{left: L.card.x, top: L.card.y, opacity: cardIn.opacity * gone.opacity, transform: `${gone.transform} ${cardIn.transform} rotate(${lean + shake}deg)`}}
        >
          <MediaView media={q.media} w={L.card.w - t.lineW * 2} h={L.card.h - t.lineW * 2} f={f} enter={enter} think={think} revealed={revealed} fps={fps} mode={mode} level={q.level} />
        </Card>
      )}

      {f < rv + 5 && (
        <div style={{position: 'absolute', left: L.prompt.x, top: L.prompt.y, width: L.prompt.w, opacity: promptIn.opacity * (1 - promptAway), transform: `${promptIn.transform} translateY(${-promptAway * 50}px)`, transformOrigin: L.align === 'center' ? 'center' : 'left center'}}>
          <FitText key={words.join(' ')} max={L.prompt.size} w={L.prompt.w} h={L.prompt.h - (opening ? RULE : 0)} lines={opening ? 2 : L.prompt.lines} align={L.align} after={opening ? <Rule text={opening.rule} w={L.prompt.w} align={L.align} /> : null}>
            <Prompt words={words} f={f} breaks={L.prompt.lines > 1} at={opening ? 2 : 10} />
          </FitText>
        </div>
      )}

      {duel && revealed && (
        <div style={{position: 'absolute', left: L.prompt.x, top: L.prompt.y + (long ? 22 : 60), width: L.prompt.w, textAlign: 'center', fontFamily: t.body, fontWeight: 700, fontSize: long ? 52 : 50, lineHeight: 1.2, opacity: ramp(f, rv + 4, rv + 10) * goneText.opacity, transform: goneText.transform}}>
          Wikipedia views, last 60 days
        </div>
      )}

      {/* Mounted all along so it's measured before the reveal. */}
      {!duel && (
        <div style={{position: 'absolute', left: L.answer.x, top: L.answer.y, width: L.answer.w, visibility: revealed ? 'visible' : 'hidden', opacity: answerIn.opacity * goneText.opacity, transform: `${goneText.transform} ${answerIn.transform}`, transformOrigin: L.align === 'center' ? 'center' : 'left center'}}>
          <FitText
            max={L.answer.size}
            w={L.answer.w}
            h={L.answer.h}
            lines={oneLine ? 1 : 3}
            align={L.align}
            after={
              q.byline && !oneLine ? <div style={{fontFamily: t.body, fontWeight: 700, fontSize: 40, opacity: 0.7, marginTop: 12, textAlign: L.align}}>{q.byline}</div> : null
            }
          >
            {verdict === 'fake' ? <span style={{opacity: 0.6}}>{"that's "}</span> : null}
            <AnswerText answer={q.answer} year={q.year} by={oneLine ? q.byline : undefined} />
          </FitText>
        </div>
      )}

      {L.opts && mode === 'real-or-fake' && (
        <div style={{...goneText}}>
          {splitBox(L.opts, 2, 2, 24).map((box, i) => {
            const isReal = i === 0;
            return <Option key={i} box={box} text={isReal ? 'real' : 'fake'} tone={isReal ? 'good' : 'bad'} state={!revealed ? 'open' : isReal === real ? 'right' : 'wrong'} f={f} rv={rv} delay={opening ? i : 6 + i * 2} size={84} />;
          })}
        </div>
      )}
      {L.opts && mode === 'choices' && q.options && (
        <div style={{...goneText}}>
          {splitBox(L.opts, L.optCols, q.options.length, long ? 16 : 14).map((box, i) => (
            <Option key={i} box={box} tag={'ABCD'[i]} text={q.options![i]} state={!revealed ? 'open' : q.options![i] === q.answer ? 'right' : 'wrong'} f={f} rv={rv} delay={opening ? i : 5 + i * 2} size={50} />
          ))}
        </div>
      )}

      {showFact && <div style={{...goneText}}>
        <Fact fact={q.fact!} box={L.fact!} at={factAt} align={L.align} />
      </div>}

      {revealed && long && !duel && !quick && (
        <Burst size={L.burst.size} style={{left: L.burst.x, top: L.burst.y, ...gone, transform: `${gone.transform} scale(${slap(f, rv + 8, fps).s}) rotate(${-8 * t.tilt}deg)`}}>
          <div style={{...display(t, L.burst.size * 0.28), textShadow: 'none', lineHeight: 0.95, color: t.id === 'sticker' ? t.badInk : t.accentInk}}>
            +{base}
            <div style={{fontFamily: t.body, fontWeight: 700, fontSize: L.burst.size * 0.095, letterSpacing: 0, textTransform: 'none'}}>{dbl ? `or +${base * 2} early` : base === 1 ? 'point' : 'points'}</div>
          </div>
        </Burst>
      )}

      {timerAway < 1 && (
        <div style={{position: 'absolute', left: L.timer.x, top: L.timer.y, opacity: timerIn.opacity * (1 - timerAway), transform: `${timerIn.transform} translateY(${timerAway * 60}px)`}}>
          <Timer t={at} seconds={seconds} width={L.timer.w} h={L.timer.h} frame={f} pulse={badgePulse} mark={dbl ? 0.5 : undefined} />
          {dbl && f < half + 6 && (
            <div style={{position: 'absolute', left: 0, top: -L.timer.h * 1.25, opacity: 1 - ramp(f, half, half + 6), transform: `scale(${1 - ramp(f, half, half + 6) * 0.3})`, transformOrigin: 'left center'}}>
              <Sticker color={t.accent} ink={t.accentInk} size={34} rotate={-2}>
                double points
              </Sticker>
            </div>
          )}
        </div>
      )}

      {clip > 0 && q.media.kind === 'audio' && (
        <Sequence from={clipAt} durationInFrames={clip} layout="none" name="song clip">
          <Html5Audio
            src={staticFile(q.media.src)}
            trimBefore={Math.round(q.media.start * fps)}
            volume={(x) => 0.9 * interpolate(x, [0, 4, clip - 6, clip], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})}
          />
        </Sequence>
      )}
      <Sfx at={0} name="whoosh" volume={quick ? 0.12 : 0.2} />
      {clueStarts.map((x) => (
        <Sfx key={`clue${x}`} at={x} name="pop" volume={0.55} />
      ))}
      {ticks.map((k) => (
        <Sfx key={k.at} at={k.at} name={k.shows === 1 ? 'tick-last' : 'tick'} volume={0.3} />
      ))}
      {dbl && <Sfx at={half} name="half" volume={0.22} />}
      <Sfx at={rv} name={verdict === 'fake' ? 'buzz' : 'correct'} volume={verdict === 'fake' ? 0.4 : quick ? 0.22 : 0.32} />
      {long && <Sfx at={rv + 8} name="coin" volume={quick ? 0.08 : 0.12} />}
    </AbsoluteFill>
  );
};

// Which side the winner is on: by its id, so it's the same on every frame.
const swapped = (q: Question) => [...(q.id + q.rival!.id)].reduce((n, c) => n + c.charCodeAt(0), 0) % 2 === 1;
