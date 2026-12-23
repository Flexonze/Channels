import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {FitText} from '../brand/Fit';
import {cardColor, effectAt, MediaTile} from '../brand/Media';
import {Bg, Burst, Card, Sticker} from '../brand/primitives';
import {display, Theme, ThemeProvider, useTheme} from '../brand/theme';
import {maskOf} from '../episode/letters';
import {thing} from '../episode/shorts';
import {afterNumber} from '../episode/timeline';
import type {Episode, Media, Mode, Question, ShortKind} from '../episode/types';

// 1280x720, one per episode, in the episode's art direction. The five looks
// are laid out differently, not just colored differently, because the channel
// is testing which one people click. Nothing important in the bottom-right
// corner: YouTube's duration badge sits there.

const W = 1280;
const H = 720;

// The words on the picture: what the quiz is about, big, and the game as the
// tag. Until 2026-12-22 it was the other way round ("a, b, c or d?", "3
// seconds"), and nobody scrolling past could tell it was about songs or
// flags. The channel's two biggest videos said "guess the 2010s song".
const words = (ep: Episode): {big: string; small: string} => {
  const n = ep.questions.length;
  const noun = ep.noun;
  const subject = `${ep.title.lead} ${ep.title.highlight}`;
  switch (ep.mode) {
    case 'speed':
      return {big: subject, small: `${ep.levels[0].seconds} seconds each`};
    case 'blur':
      return {big: subject, small: 'too blurry?'};
    case 'zoom':
      return {big: subject, small: 'too close?'};
    case 'real-or-fake':
      return {big: 'real or fake?', small: `${n} ${noun}`};
    case 'higher-lower':
      // "who wins?" over two faces said nothing about movies: 1.2% clicked on it.
      return {big: `which ${subject.replace(/^guess the /, '')} wins?`, small: noun};
    case 'choices':
      return {big: subject, small: 'a, b, c or d?'};
    default:
      // A count of words on cards says little; a count of songs or logos sells the video.
      // "71 90s songs" reads as one number.
      if (afterNumber(noun) !== noun) return {big: subject, small: `${n} ${afterNumber(noun)}`};
      return {big: ep.questions[0]?.media.kind === 'text' ? subject : `${n} ${noun}`, small: 'easy to impossible'};
  }
};

// The picture an item has, when it has one that can fill a frame.
const picture = (m: Media): string | null => (m.kind === 'image' ? m.src : m.kind === 'screens' ? m.srcs[m.srcs.length - 1] : m.kind === 'audio' ? (m.art ?? null) : null);
// Faces sit in the upper part of portraits.
const focus = (m: Media) => (m.kind === 'image' && m.aspect < 1 ? 'center 18%' : 'center');

// An item filling a box, in the game's disguise.
const Fill: React.FC<{q: Question; w: number; h: number; mode?: Mode; at?: number; pad?: number; text?: number}> = ({q, w, h, mode, at = 0.34, pad = 0.62, text = 0.92}) => {
  const t = useTheme();
  const src = picture(q.media);
  const flag = q.media.kind === 'image' && /\/flags\//.test(q.media.src);
  return (
    <div style={{width: w, height: h, position: 'relative', overflow: 'hidden', background: src && !flag ? '#000' : cardColor(q.media, t), display: 'grid', placeItems: 'center'}}>
      <div style={{width: '100%', height: '100%', display: 'grid', placeItems: 'center', ...effectAt(mode, q.media, 'easy', at, Math.min(w, h))}}>
        {src && !flag ? (
          <Img src={staticFile(src)} style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: focus(q.media)}} />
        ) : (
          <MediaTile media={q.media} cap={150} size={Math.min(w, h) * (q.media.kind === 'text' ? text : flag ? 0.9 : q.media.kind === 'emoji' ? 0.85 : pad)} />
        )}
      </div>
    </div>
  );
};

// What the thumbnail shows: one hero, or the two sides of a duel.
const cast = (ep: Episode) => {
  const qs = ep.teaser.map((i) => ep.questions[i]).filter(Boolean);
  // A fake name is the hook of real or fake, so a question with one leads.
  const hero = (ep.mode === 'real-or-fake' ? (qs.find((q) => q.claim && q.claim !== q.answer) ?? ep.questions.find((q) => q.claim !== q.answer)) : undefined) ?? qs[0];
  const duel = ep.mode === 'higher-lower' && hero.rival;
  const rival: Question | null = duel ? {...hero, id: hero.rival!.id, answer: hero.rival!.answer, media: hero.rival!.media} : null;
  return {hero, rival, others: qs.filter((q) => q !== hero)};
};

const Tag: React.FC<{text: string; size: number; bg: string; ink: string; style?: React.CSSProperties}> = ({text, size, bg, ink, style}) => {
  const t = useTheme();
  return <div style={{position: 'absolute', background: bg, color: ink, padding: `${size * 0.12}px ${size * 0.4}px`, whiteSpace: 'nowrap', ...display(t, size), textShadow: 'none', lineHeight: 1.15, ...style}}>{text}</div>;
};

// ---------- sticker: cartoon cards on yellow ----------

const StickerThumb: React.FC<{ep: Episode}> = ({ep}) => {
  const t = useTheme();
  const {big, small} = words(ep);
  const {hero, rival, others} = cast(ep);
  const cards = rival
    ? [
        {q: hero, x: 640, y: 210, s: 300, r: -6},
        {q: rival, x: 940, y: 300, s: 300, r: 6},
      ]
    : [
        {q: others[0], x: 930, y: 40, s: 270, r: 8},
        {q: others[1] ?? others[0], x: 960, y: 330, s: 260, r: -5},
        {q: hero, x: 610, y: 150, s: 400, r: -6},
      ];
  return (
    <AbsoluteFill>
      <Bg drift={false} />
      {cards.filter((c) => c.q).map((c, i) => (
        <Card key={i} w={c.s} h={c.s} d={12} color={cardColor(c.q.media, t)} style={{left: c.x, top: c.y, transform: `rotate(${c.r}deg)`}}>
          <Fill q={c.q} w={c.s - 12} h={c.s - 12} mode={ep.mode} />
        </Card>
      ))}
      {rival && (
        <Burst size={150} style={{left: 865, top: 400}}>
          <span style={{...display(t, 64), color: t.badInk}}>vs</span>
        </Burst>
      )}
      <div style={{position: 'absolute', left: 48, top: 56, color: t.card, WebkitTextStroke: `14px ${t.ink}`, paintOrder: 'stroke fill'}}>
        <FitText max={230} w={540} h={400} lines={3} style={{textTransform: 'uppercase', filter: `drop-shadow(9px 9px 0 ${t.ink})`, lineHeight: 0.9}}>
          {big}
        </FitText>
      </div>
      <div style={{position: 'absolute', left: 54, top: 500}}>
        <Sticker color={t.accent} size={62} rotate={-3}>
          {ep.mode === 'real-or-fake' ? `${hero.claim}?` : small}
        </Sticker>
      </div>
      {/* Only beside a short tag: it sat on top of the long ones. */}
      {(ep.mode === 'real-or-fake' ? `${hero.claim}?` : small).length <= 12 && <Img src={staticFile('brand/exploding_head_3d.png')} style={{position: 'absolute', left: 470, top: 520, width: 170, transform: 'rotate(-8deg)'}} />}
    </AbsoluteFill>
  );
};

// ---------- photo: a tabloid cover with one huge picture ----------

const PhotoThumb: React.FC<{ep: Episode}> = ({ep}) => {
  const t = useTheme();
  const {big, small} = words(ep);
  const {hero, rival} = cast(ep);
  const classic = ep.mode === 'classic' || !ep.mode;
  // Photos melt into the black; logos, flags and emoji get a hard slanted edge.
  const photo = !!picture(hero.media) && !(hero.media.kind === 'image' && /\/flags\//.test(hero.media.src));
  return (
    <AbsoluteFill style={{background: '#000'}}>
      {rival ? (
        <>
          <div style={{position: 'absolute', left: 0, top: 0}}>
            <Fill q={hero} w={640} h={H} />
          </div>
          <div style={{position: 'absolute', left: 640, top: 0}}>
            <Fill q={rival} w={640} h={H} />
          </div>
          <div style={{position: 'absolute', left: 632, top: 0, width: 16, height: H, background: t.accent}} />
        </>
      ) : (
        <div style={{position: 'absolute', right: 0, top: 0, ...(photo ? {} : {clipPath: 'polygon(130px 0, 100% 0, 100% 100%, 0 100%)'})}}>
          <div style={hero.media.kind === 'text' ? {transform: 'translateX(45px)'} : undefined}>
            <Fill q={hero} w={photo ? 820 : 700} h={H} mode={ep.mode} at={0.36} pad={0.72} text={0.68} />
          </div>
        </div>
      )}
      <AbsoluteFill style={{background: !photo && !rival ? 'none' : rival ? 'linear-gradient(0deg, rgba(0,0,0,.85) 0, rgba(0,0,0,0) 55%)' : 'linear-gradient(90deg, #000 36%, rgba(0,0,0,.55) 50%, rgba(0,0,0,0) 68%)'}} />
      {rival ? (
        <>
          <div style={{position: 'absolute', left: 0, width: W, top: 400, color: t.accent}}>
            <FitText max={230} w={W} h={250} lines={2} align="center" style={{lineHeight: 1.04}}>
              {big}
            </FitText>
          </div>
          <Tag text={small} size={56} bg={t.accent2} ink="#fff" style={{left: 40, top: 40}} />
        </>
      ) : (
        <>
          <div style={{position: 'absolute', left: 40, top: classic ? 10 : 36, color: t.accent}}>
            <FitText max={classic ? 500 : 330} w={620} h={classic ? 470 : 500} lines={classic ? 1 : 3} style={{lineHeight: 1.04}}>
              {classic ? String(ep.questions.length) : big}
            </FitText>
          </div>
          <Tag text={ep.mode === 'real-or-fake' ? `${hero.claim}?` : classic ? ep.noun : small} size={classic ? 104 : 80} bg={t.accent2} ink="#fff" style={{left: 0, top: classic ? 500 : 548, paddingLeft: 44}} />
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------- neon: a glowing sign in the dark ----------

const NeonThumb: React.FC<{ep: Episode}> = ({ep}) => {
  const t = useTheme();
  const {big, small} = words(ep);
  const {hero, rival, others} = cast(ep);
  const tube = (c: string): React.CSSProperties => ({border: `8px solid #fff`, boxShadow: `0 0 18px ${c}, 0 0 60px ${c}, inset 0 0 24px ${c}`, outline: `5px solid ${c}`, borderRadius: 30, overflow: 'hidden', position: 'absolute'});
  return (
    <AbsoluteFill>
      <Bg drift={false} />
      {rival ? (
        <>
          <div style={{...tube(t.accent2), left: 70, top: 60, width: 440, height: 380}}>
            <Fill q={hero} w={424} h={364} />
          </div>
          <div style={{...tube(t.accent), left: 770, top: 60, width: 440, height: 380}}>
            <Fill q={rival} w={424} h={364} />
          </div>
          <div style={{position: 'absolute', left: 540, width: 200, top: 170, textAlign: 'center', ...display(t, 150), color: '#fff'}}>vs</div>
          <div style={{position: 'absolute', left: 60, top: 480, color: '#fff'}}>
            <FitText max={200} w={980} h={215} lines={2} style={{lineHeight: 0.95}}>
              {big}
            </FitText>
          </div>
        </>
      ) : (
        <>
          <div style={{...tube(t.accent), left: 960, top: 70, width: 260, height: 260, opacity: 0.55}}>{others[0] && <Fill q={others[0]} w={244} h={244} mode={ep.mode} at={0.2} />}</div>
          <div style={{...tube(t.accent2), left: 620, top: 130, width: 480, height: 480, background: t.bg}}>
            <Fill q={hero} w={464} h={464} mode={ep.mode} />
          </div>
          <div style={{position: 'absolute', left: 56, top: 70, color: '#fff'}}>
            <FitText max={210} w={545} h={430} lines={3}>
              {big}
            </FitText>
          </div>
          <div style={{position: 'absolute', left: 60, top: 560, width: 540, color: t.accent2}}>
            <FitText max={80} w={540} h={90} lines={1} style={{textShadow: `0 0 14px ${t.accent2}`}}>
              {ep.mode === 'real-or-fake' ? `${hero.claim}?` : small}
            </FitText>
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------- minimal: one thing on a white wall ----------

const MinimalThumb: React.FC<{ep: Episode}> = ({ep}) => {
  const t = useTheme();
  const {big, small} = words(ep);
  const {hero, rival} = cast(ep);
  const frame = (x: number, y: number, w: number, h: number, q: Question) => (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, background: '#fff', boxShadow: '0 30px 70px rgba(23,23,26,.20), 0 4px 10px rgba(23,23,26,.10)', display: 'grid', placeItems: 'center'}}>
      <Fill q={q} w={w - 44} h={h - 44} mode={ep.mode} />
    </div>
  );
  return (
    <AbsoluteFill style={{background: t.bg}}>
      {rival ? (
        <>
          {frame(90, 60, 430, 430, hero)}
          {frame(760, 60, 430, 430, rival)}
          <div style={{position: 'absolute', left: 0, width: W, top: 215, textAlign: 'center', ...display(t, 110), fontStyle: 'italic'}}>or</div>
          <div style={{position: 'absolute', left: 90, top: 530, color: t.text}}>
            <FitText max={150} w={860} h={160} lines={2}>
              {big}
            </FitText>
          </div>
        </>
      ) : (
        <>
          {frame(690, 70, 500, 560, hero)}
          <div style={{position: 'absolute', left: 90, top: 150, color: t.text}}>
            <FitText max={190} w={550} h={390} lines={3} style={{lineHeight: 0.92}}>
              {big}
            </FitText>
          </div>
          <div style={{position: 'absolute', left: 94, top: 575, fontFamily: t.body, fontWeight: 700, fontSize: 46, color: t.text}}>{ep.mode === 'real-or-fake' ? `${hero.claim}?` : small}</div>
          <div style={{position: 'absolute', left: 92, top: 70, width: 54, height: 54, borderRadius: 99, background: t.accent}} />
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------- retro: a seventies game show set ----------

const Bulbs: React.FC<{x: number; y: number; w: number; h: number; t: Theme}> = ({x, y, w, h, t}) => {
  const n = 34;
  return (
    <svg width={w} height={h} style={{position: 'absolute', left: x, top: y, overflow: 'visible'}}>
      {Array.from({length: n}, (_, i) => {
        // Evenly along a rounded rectangle, close enough by angle.
        const a = (2 * Math.PI * i) / n;
        const k = Math.pow(Math.abs(Math.cos(a)) ** 5 + Math.abs(Math.sin(a)) ** 5, -1 / 5);
        return <circle key={i} cx={w / 2 + (w / 2) * k * Math.cos(a)} cy={h / 2 + (h / 2) * k * Math.sin(a)} r={11} fill={i % 2 ? '#FFF1D6' : t.accent2} stroke={t.line} strokeWidth={3} />;
      })}
    </svg>
  );
};

const RetroThumb: React.FC<{ep: Episode}> = ({ep}) => {
  const t = useTheme();
  const {big, small} = words(ep);
  const {hero, rival} = cast(ep);
  const set = (x: number, y: number, w: number, h: number, q: Question) => (
    <>
      <div style={{position: 'absolute', left: x - 34, top: y - 34, width: w + 68, height: h + 68, borderRadius: 90, background: t.accent, border: `6px solid ${t.line}`, boxSizing: 'border-box', boxShadow: `0 14px 0 ${t.line}`}} />
      <Bulbs x={x - 16} y={y - 16} w={w + 32} h={h + 32} t={t} />
      <div style={{position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 62, overflow: 'hidden', border: `6px solid ${t.line}`, boxSizing: 'border-box'}}>
        <Fill q={q} w={w - 12} h={h - 12} mode={ep.mode} />
      </div>
    </>
  );
  return (
    <AbsoluteFill>
      <Bg drift={false} />
      {rival ? (
        <>
          {set(90, 70, 400, 350, hero)}
          {set(790, 70, 400, 350, rival)}
          <div style={{position: 'absolute', left: 0, width: W, top: 170, textAlign: 'center', ...display(t, 150), color: t.accent2}}>vs</div>
          <div style={{position: 'absolute', left: 60, top: 505, color: t.text}}>
            <FitText max={190} w={1000} h={190} lines={2}>
              {big}
            </FitText>
          </div>
        </>
      ) : (
        <>
          {set(680, 90, 510, 450, hero)}
          <div style={{position: 'absolute', left: 50, top: 60, color: t.text}}>
            <FitText max={210} w={570} h={430} lines={3}>
              {big}
            </FitText>
          </div>
          <div style={{position: 'absolute', left: 50, top: 560}}>
            <Sticker color={t.accent2} size={64} rotate={-4}>
              {ep.mode === 'real-or-fake' ? `${hero.claim}?` : small}
            </Sticker>
          </div>
        </>
      )}
    </AbsoluteFill>
  );
};

const LOOKS = {sticker: StickerThumb, photo: PhotoThumb, neon: NeonThumb, minimal: MinimalThumb, retro: RetroThumb};

export const Thumbnail: React.FC<{ep: Episode}> = ({ep}) => {
  const Look = LOOKS[ep.style ?? 'sticker'];
  return (
    <ThemeProvider style={ep.style}>
      <Look ep={ep} />
    </ThemeProvider>
  );
};

// ---------- Shorts ----------

// 1080x1920, set through the API once YouTube has processed the Short. Below
// y 1560 is background only: the Shorts shelf lays the title over the bottom.
const SHORT_WORDS: Record<ShortKind, (ep: Episode) => string> = {
  mini: (ep) => (ep.mode === 'real-or-fake' ? 'real or fake?' : ep.mode === 'higher-lower' ? 'who wins?' : `${ep.title.lead} ${ep.title.highlight}`),
  choices: () => 'a, b, c or d?',
  'real-or-fake': () => 'real or fake?',
  'missing-letters': (ep) => `guess the ${thing(ep)[0]}`,
};

const ShortArt: React.FC<{ep: Episode; kind: ShortKind}> = ({ep, kind}) => {
  const t = useTheme();
  const s = ep.shorts?.find((x) => x.kind === kind);
  const item = s?.items.find((x) => x.claim && x.claim !== ep.questions[x.q].answer) ?? s?.items[0];
  const q = item ? ep.questions[item.q] : ep.questions[0];
  const letters = kind === 'missing-letters';
  const mode: Mode | undefined = kind === 'mini' ? ep.mode : undefined;
  const mask = maskOf(q.answer);
  const masked = mask.chars.map((c, i) => (mask.hidden[i] ? '_' : c)).join(' ');
  return (
    <AbsoluteFill style={{color: t.text}}>
      <Bg drift={false} />
      <div style={{position: 'absolute', left: 70, top: 140}}>
        <FitText max={260} w={940} h={480} lines={2} align={t.layout === 'stage' ? 'center' : 'left'}>
          {SHORT_WORDS[kind](ep)}
        </FitText>
      </div>
      <Card w={860} h={760} color={letters ? t.card : cardColor(q.media, t)} style={{left: 110, top: 680, transform: `rotate(${-3 * t.tilt}deg)`}}>
        {letters ? (
          <div style={{width: 780, color: t.cardInk}}>
            <FitText max={190} w={780} h={640} lines={4} align="center" style={{textShadow: 'none'}}>
              {masked}
            </FitText>
          </div>
        ) : (
          <Fill q={q} w={860 - t.lineW * 2} h={760 - t.lineW * 2} mode={mode} />
        )}
      </Card>
      <div style={{position: 'absolute', left: 0, width: 1080, top: 1470, textAlign: 'center'}}>
        <Sticker color={t.accent} ink={t.accentInk} size={72} rotate={-2}>
          {item?.claim ? `${item.claim}?` : letters ? 'missing letters' : kind === 'mini' ? `${s?.items.length ?? ''} ${ep.noun}` : ep.noun}
        </Sticker>
      </div>
    </AbsoluteFill>
  );
};

export const ShortThumbnail: React.FC<{ep: Episode; short?: ShortKind}> = ({ep, short = 'mini'}) => (
  <ThemeProvider style={ep.style}>
    <ShortArt ep={ep} kind={short} />
  </ThemeProvider>
);
