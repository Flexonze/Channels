import React from 'react';
import {Img, staticFile} from 'remotion';
import type {Media, Mode} from '../episode/types';
import type {LevelKey} from './tokens';
import {pulse, slap} from './motion';
import {Sticker} from './primitives';
import {display, Theme, useTheme} from './theme';
import {C} from './tokens';

export const LogoSvg: React.FC<{path: string; hex: string; size: number}> = ({path, hex, size}) => (
  <svg viewBox="0 0 24 24" width={size} height={size} style={{display: 'block'}}>
    <path d={path} fill={hex} />
  </svg>
);

// Card color behind an item: the theme's card, ink for logos too light to read
// on it, and a light card in the neon look for art drawn to sit on white.
export const cardColor = (media: Media, t?: Theme) => {
  if (media.kind === 'logo' && media.bg) return media.bg;
  if (!t) return C.cream;
  return t.id === 'neon' && (media.kind === 'logo' || media.kind === 'emoji') ? '#F4F0FF' : t.card;
};

// ---------- reveal effects ----------

// Where a zoomed-in picture starts. A logo starts on its own outline (the
// first point of its path), so the opening frame is never blank; photos start
// around the upper middle, where faces are.
export const zoomOrigin = (media: Media): {x: number; y: number} => {
  if (media.kind === 'logo') {
    const m = /^[Mm]\s*(-?[\d.]+)[\s,]*(-?[\d.]+)/.exec(media.path);
    // The path's 24-unit box is 66% of the card, centered.
    const at = (v: number) => 50 + ((v - 12) / 24) * 66;
    if (m) return {x: at(Number(m[1])), y: at(Number(m[2]))};
  }
  if (media.kind === 'image') return media.aspect < 1.1 ? {x: 50, y: 34} : {x: 46, y: 46};
  return {x: 42, y: 45};
};
// Nearly the same at every level: a harder question is a less famous picture,
// not a famous one nobody could make out.
const ZOOM: Record<LevelKey, number> = {easy: 4.5, medium: 5, hard: 5.5, impossible: 6};

// How a picture looks at a point in the timer: t from 0 to 1. Both effects
// hold on to most of their disguise until past halfway.
export const effectAt = (mode: Mode | undefined, media: Media, level: LevelKey, t: number, size: number): React.CSSProperties => {
  if (mode === 'zoom') {
    const start = ZOOM[level];
    const o = zoomOrigin(media);
    return {transform: `scale(${Math.pow(start, 1 - Math.pow(t, 0.85))})`, transformOrigin: `${o.x}% ${o.y}%`};
  }
  if (mode === 'blur') {
    const k = level === 'easy' ? 0.05 : level === 'medium' ? 0.053 : level === 'hard' ? 0.057 : 0.06;
    const b = size * k * Math.pow(1 - t, 1.15);
    return b > 0.4 ? {filter: `blur(${b.toFixed(2)}px)`, transform: 'scale(1.04)'} : {};
  }
  return {};
};

const fitBox = (aspect: number, maxW: number, maxH: number) => (maxW / maxH > aspect ? {w: maxH * aspect, h: maxH} : {w: maxW, h: maxW / aspect});

// Photos come in any shape. Tall portraits crop to 4:5 and keep the top,
// where faces are; panoramas crop to 2:1 around the middle. Flags (4:3) are
// inside the range and show whole.
const photoFrame = (aspect: number) => {
  const a = Math.min(2, Math.max(0.8, aspect));
  return {aspect: a, position: aspect < 0.8 ? 'center 22%' : 'center'};
};

// A hairline around flags, or Japan's has no edge on a white card.
const flagEdge = (src: string, t: Theme): React.CSSProperties => (/\/flags\//.test(src) && t.id !== 'sticker' ? {boxShadow: '0 0 0 2px rgba(23,23,26,.22)'} : {});

// A record for song questions: ink disc, grooves, pink label (or the cover).
export const Vinyl: React.FC<{size: number; rotate?: number; art?: string}> = ({size, rotate = 0, art}) => (
  <div style={{position: 'relative', width: size, height: size, transform: `rotate(${rotate}deg)`}}>
    <svg viewBox="0 0 100 100" width={size} height={size} style={{display: 'block', position: 'absolute', inset: 0}}>
      <circle cx="50" cy="50" r="48" fill={C.ink} />
      {[44, 40, 36, 32, 28].map((r) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#3B3245" strokeWidth="0.8" />
      ))}
      <path d="M 22 28 A 34 34 0 0 1 44 16" fill="none" stroke={C.cream} strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" />
      {!art && <circle cx="50" cy="50" r="17" fill={C.pink} stroke={C.ink} strokeWidth="1.5" />}
      <circle cx="50" cy="50" r="2.6" fill={C.cream} />
    </svg>
    {art && (
      <Img
        src={staticFile(art)}
        style={{position: 'absolute', left: size * 0.33, top: size * 0.33, width: size * 0.34, height: size * 0.34, borderRadius: '50%', objectFit: 'cover'}}
      />
    )}
  </div>
);

// Equalizer bars that bounce while a clip plays and settle when it stops.
const Bars: React.FC<{n: number; w: number; h: number; f: number; active: boolean}> = ({n, w, h, f, active}) => {
  const t = useTheme();
  const bw = w / n - 10;
  return (
    <div style={{display: 'flex', alignItems: 'flex-end', gap: 10, height: h}}>
      {Array.from({length: n}, (_, i) => {
        const v = active ? 0.25 + 0.75 * Math.abs(Math.sin(f * (0.21 + (i % 3) * 0.07) + i * 1.7)) : 0.12;
        return <div key={i} style={{width: bw, height: h * v, background: i % 2 ? t.accent : t.accent2, border: t.id === 'sticker' ? `4px solid ${t.line}` : 'none', borderRadius: Math.min(8, t.radius)}} />;
      })}
    </div>
  );
};

// A text clue with ___ shown as an empty slot to fill.
const TextLine: React.FC<{line: string; size: number}> = ({line, size}) => {
  const t = useTheme();
  const parts = line.split(/_{3,}/);
  return (
    <div>
      {parts.map((p, i) => (
        <React.Fragment key={i}>
          {p}
          {i < parts.length - 1 && (
            <span style={{display: 'inline-block', width: '2.8em', height: '0.78em', margin: '0 0.12em', borderBottom: `${Math.max(5, size * 0.09)}px solid ${t.accent}`}} />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};

// The largest size at which the text fills about half of a w x h box (a
// glyph takes about 0.6 em²), between 40 and 120 px.
const textSize = (chars: number, w: number, h: number) => Math.round(Math.min(120, Math.max(40, Math.sqrt((w * h * 0.5) / (0.6 * Math.max(1, chars))))));

// Which screenshot a games question shows at a point in the timer.
export const clueIndex = (n: number, t: number, revealed: boolean) => (revealed ? n - 1 : Math.min(n - 1, Math.floor(t * n)));

// The item inside a question card. f is the scene's local frame; the timer
// runs from `enter` for `think` frames.
// mode blur and zoom disguise the picture until the answer. Outside classic
// episodes a screens question shows one frame: the middle one, or the easiest
// when there's little time or it's disguised.
export const MediaView: React.FC<{media: Media; w: number; h: number; f: number; enter: number; think: number; revealed: boolean; fps: number; mode?: Mode; level?: LevelKey}> = ({mode, level = 'medium', ...p}) => {
  const t = p.revealed ? 1 : Math.max(0, Math.min(1, (p.f - p.enter) / p.think));
  const media: Media =
    p.media.kind === 'screens' && mode && mode !== 'classic' ? {...p.media, srcs: [p.media.srcs[mode === 'real-or-fake' || mode === 'choices' ? Math.floor(p.media.srcs.length / 2) : p.media.srcs.length - 1]]} : p.media;
  const look = effectAt(mode, media, level, t, Math.min(p.w, p.h));
  return (
    <div style={{width: p.w, height: p.h, display: 'grid', placeItems: 'center', position: 'relative', ...look}}>
      <PlainMedia {...p} media={media} />
    </div>
  );
};

const PlainMedia: React.FC<{media: Media; w: number; h: number; f: number; enter: number; think: number; revealed: boolean; fps: number}> = ({
  media,
  w,
  h,
  f,
  enter,
  think,
  revealed,
  fps,
}) => {
  const t = Math.max(0, Math.min(1, (f - enter) / think));
  const th = useTheme();
  // The sticker look frames photos on its cream card; the others run them
  // close to the card's edge.
  const [fw, fh] = th.id === 'sticker' ? [0.84, 0.8] : [1, 1];
  const frameLine = th.id === 'sticker' ? `${th.lineW * 0.8}px solid ${th.line}` : 'none';
  switch (media.kind) {
    case 'logo':
      return <LogoSvg path={media.path} hex={media.hex} size={Math.min(w, h) * 0.66} />;
    case 'image': {
      const frame = photoFrame(media.aspect);
      const box = fitBox(frame.aspect, w * fw, h * fh);
      return (
        <Img
          src={staticFile(media.src)}
          style={{width: box.w, height: box.h, border: frameLine, borderRadius: th.id === 'sticker' ? 10 : 0, objectFit: 'cover', objectPosition: frame.position, display: 'block', ...flagEdge(media.src, th)}}
        />
      );
    }
    case 'emoji': {
      const n = media.srcs.length;
      const size = Math.min(h * 0.52, (w * 0.9) / n - 16);
      return (
        <div style={{display: 'flex', gap: 16, alignItems: 'center'}}>
          {media.srcs.map((src, i) => {
            const s = slap(f, 3 + i * 4, fps);
            return <Img key={i} src={staticFile(src)} style={{width: size, height: size, opacity: s.opacity, transform: `scale(${s.scale})`}} />;
          })}
        </div>
      );
    }
    case 'audio': {
      const size = Math.min(w, h) * 0.6;
      const playing = !revealed && f >= enter && f < enter + media.seconds * fps;
      if (revealed && media.art) {
        return <Img src={staticFile(media.art)} style={{width: Math.min(w, h) * 0.84, height: Math.min(w, h) * 0.84, border: frameLine, borderRadius: 10, objectFit: 'cover', display: 'block'}} />;
      }
      return (
        <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 28}}>
          <Vinyl size={size} rotate={playing ? (f - enter) * 4 : 0} />
          <Bars n={9} w={size * 1.15} h={size * 0.2} f={f} active={playing} />
        </div>
      );
    }
    case 'text': {
      const chars = media.lines.join(' ').length;
      // A whole question fills its card, so it reads from the couch.
      const size = chars > 25 ? textSize(chars, w * 0.86, h * 1.05) : textSize(chars, w * 0.86, h * 0.62);
      return (
        <div style={{width: w * 0.86, textAlign: 'center', ...display(th, size), lineHeight: 1.12, textShadow: 'none', textTransform: 'none', color: th.cardInk}}>
          {media.lines.map((l, i) => (
            <TextLine key={i} line={l} size={size} />
          ))}
          {media.sub && <div style={{fontSize: Math.max(28, size * 0.42), fontFamily: th.body, fontWeight: 700, opacity: 0.6, marginTop: size * 0.35, letterSpacing: 0}}>{media.sub}</div>}
        </div>
      );
    }
    case 'screens': {
      const n = media.srcs.length;
      const i = clueIndex(n, t, revealed);
      const p = i === 0 || revealed ? 0 : pulse(f, enter + Math.round((i * think) / n), 10);
      return (
        <div style={{position: 'absolute', inset: 0}}>
          <Img src={staticFile(media.srcs[i])} style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: `scale(${1 + p * 0.06})`}} />
          <div style={{position: 'absolute', inset: 0, background: C.cream, opacity: p * 0.7}} />
          {!revealed && n > 1 && (
            <div style={{position: 'absolute', left: 20, top: 18}}>
              <Sticker color={th.bad} ink={th.badInk} size={30} rotate={-3}>
                clue {i + 1} of {n}
              </Sticker>
            </div>
          )}
        </div>
      );
    }
  }
};

// Static version for intro cards, thumbnails and the contact sheet.
// cap: the largest type for a text question, which a thumbnail wants much bigger.
export const MediaTile: React.FC<{media: Media; size: number; cap?: number; style?: React.CSSProperties}> = ({media, size, cap = 64, style}) => {
  const th = useTheme();
  switch (media.kind) {
    case 'logo':
      return <LogoSvg path={media.path} hex={media.hex} size={size} />;
    case 'image': {
      const frame = photoFrame(media.aspect);
      const box = fitBox(frame.aspect, size, size);
      return <Img src={staticFile(media.src)} style={{width: box.w, height: box.h, border: th.id === 'sticker' ? `4px solid ${th.line}` : 'none', borderRadius: th.id === 'sticker' ? 6 : 0, objectFit: 'cover', objectPosition: frame.position, ...flagEdge(media.src, th), ...style}} />;
    }
    case 'emoji': {
      const n = Math.min(3, media.srcs.length);
      const s = size / n;
      return (
        <div style={{display: 'flex'}}>
          {media.srcs.slice(0, n).map((src, i) => (
            <Img key={i} src={staticFile(src)} style={{width: s, height: s}} />
          ))}
        </div>
      );
    }
    case 'screens':
      return <Img src={staticFile(media.srcs[media.srcs.length - 1])} style={{position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover'}} />;
    case 'audio':
      return <Vinyl size={size * 0.9} rotate={-12} art={media.art} />;
    case 'text': {
      // Tiles are small, so no 40 px floor here.
      const longest = Math.max(1, ...media.lines.join(' ').split(' ').map((x) => x.length));
      const fs = Math.max(12, Math.min(cap, (size * 0.96) / (longest * 0.52), Math.sqrt((size * size * 0.35) / (0.6 * Math.max(1, media.lines.join(' ').length)))));
      return (
        <div style={{width: size, textAlign: 'center', ...display(th, fs), textShadow: 'none', textTransform: 'none', lineHeight: 1.14, color: th.cardInk, ...style}}>
          {media.lines.map((l, i) => (
            <TextLine key={i} line={l} size={fs} />
          ))}
        </div>
      );
    }
  }
};
