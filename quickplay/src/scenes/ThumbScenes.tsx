import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {C, LINE, shadow} from '../brand/tokens';
import type {Episode} from '../episode/types';
import {LAB_LABELS, sceneFor, SCENE_LABELS} from '../episode/thumbs';
import type {LabCast, LabSubject, LabVariant, Scene} from '../episode/thumbs';
import {
  Bubble,
  CutSticker,
  dots,
  emojiSrcs,
  H,
  hardestScreen,
  imageSrc,
  leftPoly,
  Panel,
  Person,
  Pills,
  Placed,
  placePhoto,
  QMark,
  rightPoly,
  Seam,
  Sunburst,
  W,
} from './ThumbKit';

// Topic scenes for thumbnails: props that say what the quiz is about with no
// words, in two set-ups each. versus: an easy item against an impossible
// one. lineup: a row of well-known items ending on a mystery.
//   carpet  celebrities: a press wall, camera flashes, a velvet rope
//   player  creators: a video player they burst out of, an "up next" column
//   tv      shows: retro TV sets showing the emoji puzzle
//   game    games: a handheld console, cartridges with screenshot labels

const RED_DEEP = '#C4162C';
const SPARKLE = 'M50 2 C56 38 62 44 98 50 C62 56 56 62 50 98 C44 62 38 56 2 50 C38 44 44 38 50 2Z';

export const labLabel = (ep: Episode, v: LabVariant) => {
  if (!v.startsWith('scene-')) return LAB_LABELS[v];
  const scene = SCENE_LABELS[sceneFor(ep.format, ep.questions[0].media.kind)];
  return `${scene}: ${v === 'scene-versus' ? 'easy vs impossible' : 'line-up'}`;
};

// ---------- Red carpet ----------

const flashPoints = Array.from({length: 16}, (_, i) => {
  const a = (Math.PI * i) / 8 - Math.PI / 2;
  const r = i % 2 ? 7 : (i / 2) % 2 ? 34 : 72;
  return `${(r * Math.cos(a)).toFixed(1)},${(r * Math.sin(a)).toFixed(1)}`;
}).join(' ');

// A camera flash: a white glint with a warm glow.
const Flash: React.FC<{x: number; y: number; size: number}> = ({x, y, size}) => (
  <svg viewBox="-100 -100 200 200" width={size * 2} height={size * 2} style={{position: 'absolute', left: x - size, top: y - size}}>
    <defs>
      <radialGradient id="flash-glow">
        <stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
        <stop offset="0.22" stopColor="#FFF4B8" stopOpacity="0.8" />
        <stop offset="1" stopColor="#FFF4B8" stopOpacity="0" />
      </radialGradient>
    </defs>
    <circle r="100" fill="url(#flash-glow)" />
    <polygon points={flashPoints} fill="#FFFFFF" />
  </svg>
);

// The step-and-repeat wall behind red-carpet photos, in brand sparkles.
const PressWall: React.FC = () => (
  <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
    <defs>
      <pattern id="press-wall" width="170" height="120" patternUnits="userSpaceOnUse">
        <path d={SPARKLE} transform="translate(26 16) scale(0.34)" fill={C.bg} opacity="0.3" />
        <path d={SPARKLE} transform="translate(112 76) scale(0.24)" fill={C.pink} opacity="0.26" />
      </pattern>
    </defs>
    <rect width={W} height={H} fill={C.ink} />
    <rect width={W} height={H} fill="url(#press-wall)" />
  </svg>
);

// A velvet rope sagging across the front of the frame between two brass posts.
const Rope: React.FC = () => {
  const d = 'M 10 588 Q 640 740 1270 588';
  const post = (x: number) => (
    <g key={x}>
      <rect x={x - 15} y={584} width={30} height={170} rx={8} fill={C.bg} stroke={C.ink} strokeWidth={7} />
      <circle cx={x} cy={578} r={25} fill={C.bg} stroke={C.ink} strokeWidth={7} />
    </g>
  );
  return (
    <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
      <path d={d} fill="none" stroke={C.ink} strokeWidth={36} strokeLinecap="round" />
      <path d={d} fill="none" stroke={RED_DEEP} strokeWidth={22} strokeLinecap="round" />
      <path d="M 10 581 Q 640 732 1270 581" fill="none" stroke={C.redLight} strokeWidth={5} strokeLinecap="round" />
      {post(22)}
      {post(1258)}
    </svg>
  );
};

const CarpetLineup: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second, extras, mystery} = cast;
  const flashes = [
    [90, 110, 95],
    [330, 60, 80],
    [665, 95, 110],
    [950, 70, 90],
    [1200, 150, 100],
    [410, 420, 70],
    [990, 430, 64],
    [150, 470, 60],
  ];
  return (
    <AbsoluteFill>
      <PressWall />
      {flashes.map(([x, y, s], i) => (
        <Flash key={i} x={x} y={y} size={s} />
      ))}
      {second && <Person s={second} faceW={150} cx={210} cy={300} rotate={-4} filter="die-m" />}
      {extras[0] && <Person s={extras[0]} faceW={150} cx={805} cy={305} rotate={3} filter="die-m" />}
      {mystery?.cut && <CutSticker cut={mystery.cut} faceW={140} cx={1075} cy={300} rotate={4} filter="sil-m" />}
      {mystery && <QMark size={230} x={1075} y={300} rotate={8} />}
      <Person s={hero} faceW={185} cx={510} cy={275} rotate={-2} />
      <Rope />
    </AbsoluteFill>
  );
};

// Every camera on the star, none on the unknown: the impossible one stands in
// the dark under a single spotlight.
const CarpetVersus: React.FC<{cast: LabCast}> = ({cast}) => {
  const easy = cast.hero;
  const hard = cast.mystery ?? cast.second ?? cast.hero;
  const flashes = [
    [70, 90, 110],
    [300, 45, 95],
    [575, 125, 115],
    [95, 390, 95],
    [575, 410, 100],
    [190, 230, 70],
    [470, 270, 65],
  ];
  return (
    <AbsoluteFill>
      <PressWall />
      <AbsoluteFill style={{clipPath: leftPoly, background: 'radial-gradient(circle at 330px 330px, rgba(255,244,184,0.55), rgba(255,216,74,0.18) 45%, transparent 75%)'}} />
      <AbsoluteFill style={{clipPath: rightPoly, background: 'rgba(8,5,12,0.72)'}} />
      <svg width={W} height={H} style={{position: 'absolute', inset: 0, clipPath: rightPoly}}>
        <defs>
          <linearGradient id="spot" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFF4B8" stopOpacity="0.55" />
            <stop offset="1" stopColor="#FFF4B8" stopOpacity="0.12" />
          </linearGradient>
        </defs>
        <polygon points="945,-10 1015,-10 1210,720 750,720" fill="url(#spot)" />
      </svg>
      <AbsoluteFill style={{clipPath: leftPoly}}>
        {flashes.map(([x, y, s], i) => (
          <Flash key={i} x={x} y={y} size={s} />
        ))}
      </AbsoluteFill>
      <Seam />
      <Person s={easy} faceW={225} cx={330} cy={300} rotate={-3} />
      <Person s={hard} faceW={205} cx={980} cy={315} rotate={3} />
      <Rope />
      <Pills />
    </AbsoluteFill>
  );
};

// ---------- Video player ----------

// A video player: the person's photo blurred behind as the video, the
// person themselves bursting out through the top of the frame, and the
// controls on top. buffering: a spinner and a question mark instead.
const Player: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  s?: LabSubject;
  progress: number;
  faceW?: number;
  faceY?: number;
  buffering?: boolean;
  flat?: boolean;
  edge?: string;
}> = ({x, y, w, h, s, progress, faceW = 200, faceY = 0.32, buffering, flat, edge = C.ink}) => {
  const radius = Math.max(14, w * 0.03);
  const frame: React.CSSProperties = {position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: radius, overflow: 'hidden', boxSizing: 'border-box'};
  const bar = h * 0.045;
  const pop = !!s?.cut && !buffering && !flat;
  const inset = LINE + 2;
  return (
    <>
      <div style={{...frame, background: C.ink, border: `${inset}px solid ${edge}`, boxShadow: `${Math.max(8, w * 0.016)}px ${Math.max(8, w * 0.016)}px 0 ${edge === C.ink ? C.ink : 'rgba(0,0,0,0.5)'}`}}>
        {s && s.media.kind === 'image' && (
          <Placed
            src={s.media.src}
            p={placePhoto(s, faceW * (pop ? 0.75 : 1), w / 2 - inset, h * (pop ? 0.42 : 0.45), w - 2 * inset, h - 2 * inset)}
            style={{filter: pop ? 'blur(7px) brightness(0.62) saturate(1.3)' : buffering ? 'blur(10px) brightness(0.45)' : undefined}}
          />
        )}
        {buffering && <AbsoluteFill style={{background: s ? 'rgba(28,21,37,0.35)' : C.ink, ...dots('rgba(255,247,227,0.08)', 26, 2.4)}} />}
      </div>
      {pop && s?.cut && (
        <div style={{position: 'absolute', inset: 0, clipPath: `polygon(${x + inset}px -50px, ${x + w - inset}px -50px, ${x + w - inset}px ${y + h - inset}px, ${x + inset}px ${y + h - inset}px)`}}>
          <CutSticker cut={s.cut} faceW={faceW} cx={x + w / 2} cy={y + h * faceY} filter="die-m" />
        </div>
      )}
      <div style={{...frame, left: x + inset, top: y + inset, width: w - 2 * inset, height: h - 2 * inset, borderRadius: radius - inset}}>
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: h * 0.3, background: 'linear-gradient(transparent, rgba(28,21,37,0.8))'}} />
        <svg width={w} height={h} style={{position: 'absolute', inset: 0}}>
          <polygon points={`${w * 0.045},${h - bar * 4.2} ${w * 0.045},${h - bar * 1.8} ${w * 0.045 + bar * 2.1},${h - bar * 3}`} fill={C.cream} />
          <rect x={w * 0.12} y={h - bar * 3.4} width={w * 0.84} height={bar * 0.8} rx={bar * 0.4} fill={C.cream} opacity={0.35} />
          <rect x={w * 0.12} y={h - bar * 3.4} width={w * 0.84 * progress} height={bar * 0.8} rx={bar * 0.4} fill={C.red} />
          <circle cx={w * 0.12 + w * 0.84 * progress} cy={h - bar * 3} r={bar * 0.95} fill={C.red} stroke={C.cream} strokeWidth={bar * 0.3} />
        </svg>
        {buffering && (
          <>
            <svg width={w} height={h} style={{position: 'absolute', inset: 0}}>
              {Array.from({length: 10}, (_, i) => {
                const a = (2 * Math.PI * i) / 10 - Math.PI / 2;
                const r = Math.min(w, h) * 0.3;
                return <circle key={i} cx={w / 2 + r * Math.cos(a)} cy={h * 0.45 + r * Math.sin(a)} r={Math.min(w, h) * 0.035} fill={C.cream} opacity={0.15 + (0.85 * i) / 9} />;
              })}
            </svg>
            <QMark size={Math.min(w, h) * 0.5} x={w / 2} y={h * 0.45} />
          </>
        )}
      </div>
    </>
  );
};

const PlayerLineup: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second, extras, mystery} = cast;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{background: C.bg, ...dots(C.dot)}} />
      <Player x={40} y={118} w={800} h={450} s={hero} progress={0.68} faceW={235} faceY={0.33} />
      <Bubble s={hero} cx={92} cy={636} r={44} />
      <div style={{position: 'absolute', left: 160, top: 606, width: 480, height: 26, borderRadius: 13, background: C.ink}} />
      <div style={{position: 'absolute', left: 160, top: 646, width: 300, height: 20, borderRadius: 10, background: C.ink, opacity: 0.35}} />
      <Player x={885} y={38} w={355} h={200} s={second} progress={0.4} faceW={110} flat />
      <Player x={885} y={262} w={355} h={200} s={extras[0]} progress={0.85} faceW={110} flat />
      <Player x={885} y={486} w={355} h={190} s={mystery} progress={0.02} faceW={110} buffering />
    </AbsoluteFill>
  );
};

const PlayerVersus: React.FC<{cast: LabCast}> = ({cast}) => {
  const easy = cast.hero;
  const hard = cast.mystery ?? cast.second ?? cast.hero;
  return (
    <AbsoluteFill>
      <Panel clip={leftPoly} color={C.mint} dot="#35BE8F" />
      <Panel clip={rightPoly} color={C.ink} dot="#2B2236" />
      <Seam />
      <Player x={40} y={250} w={560} h={315} s={easy} progress={0.92} faceW={205} faceY={0.3} />
      <Player x={680} y={265} w={560} h={315} s={hard} progress={0.03} faceW={190} faceY={0.3} edge={C.cream} />
      <Pills />
    </AbsoluteFill>
  );
};

// ---------- TV sets ----------

// TV static: grey noise with scanlines.
const Static: React.FC = () => (
  <>
    <svg width="100%" height="100%" style={{position: 'absolute', inset: 0}}>
      <filter id="tv-static" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="7" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncR type="linear" slope="1.8" intercept="-0.35" />
          <feFuncG type="linear" slope="1.8" intercept="-0.35" />
          <feFuncB type="linear" slope="1.8" intercept="-0.35" />
          <feFuncA type="linear" slope="0" intercept="1" />
        </feComponentTransfer>
      </filter>
      <rect width="100%" height="100%" filter="url(#tv-static)" />
    </svg>
    <AbsoluteFill style={{background: 'repeating-linear-gradient(0deg, rgba(28,21,37,0.28) 0 3px, transparent 3px 7px)'}} />
  </>
);

// A retro TV set: body, screen, two knobs, a speaker grille, rabbit-ear
// antennas (ears: tip positions as fractions of the body) and legs.
const TV: React.FC<{
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  rotate?: number;
  ears?: [number, number][];
  screen: React.ReactNode;
  dark?: boolean;
  wire?: string;
}> = ({x, y, w, h, color, rotate = 0, ears = [[0.32, -0.36], [0.62, -0.42]], screen, dark, wire = C.ink}) => {
  const line = Math.max(5, w * 0.014);
  const sw = w * 0.66;
  const sh = h * 0.76;
  const knob = w * 0.095;
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, transform: `rotate(${rotate}deg)`}}>
      <svg width={w} height={h} style={{position: 'absolute', left: 0, top: 0, overflow: 'visible'}}>
        {ears.map(([ex, ey], i) => (
          <g key={i}>
            <line x1={w * 0.48} y1={h * 0.02} x2={w * ex} y2={h * ey} stroke={wire} strokeWidth={line * 1.3} strokeLinecap="round" />
            <circle cx={w * ex} cy={h * ey} r={line * 2.2} fill={C.red} stroke={C.ink} strokeWidth={line} />
          </g>
        ))}
        {ears.length > 0 && <path d={`M ${w * 0.38} ${h * 0.02} A ${w * 0.1} ${w * 0.1} 0 0 1 ${w * 0.58} ${h * 0.02}`} fill={wire} />}
        {[0.16, 0.78].map((lx) => (
          <rect key={lx} x={w * lx} y={h * 0.96} width={w * 0.07} height={h * 0.1} rx={line} fill={C.ink} />
        ))}
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: color,
          border: `${line * 1.4}px solid ${C.ink}`,
          borderRadius: h * 0.1,
          boxShadow: shadow(Math.max(8, w * 0.022)),
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: w * 0.05,
            top: h * 0.1,
            width: sw,
            height: sh,
            borderRadius: h * 0.09,
            border: `${line * 1.2}px solid ${C.ink}`,
            background: dark ? C.ink : C.cream,
            overflow: 'hidden',
            boxSizing: 'border-box',
            display: 'grid',
            placeItems: 'center',
            boxShadow: 'inset 0 0 0 6px rgba(255,255,255,0.35)',
          }}
        >
          {screen}
        </div>
        {[0.24, 0.5].map((ky) => (
          <div
            key={ky}
            style={{
              position: 'absolute',
              left: w * 0.79,
              top: h * ky,
              width: knob,
              height: knob,
              borderRadius: '50%',
              background: C.cream,
              border: `${line}px solid ${C.ink}`,
              boxSizing: 'border-box',
            }}
          >
            <div style={{position: 'absolute', left: '45%', top: '8%', width: '10%', height: '42%', background: C.ink, borderRadius: 4}} />
          </div>
        ))}
        {[0.74, 0.8, 0.86].map((ly) => (
          <div key={ly} style={{position: 'absolute', left: w * 0.775, top: h * ly, width: w * 0.12, height: line, borderRadius: line, background: C.ink}} />
        ))}
      </div>
    </div>
  );
};

const EmojiScreen: React.FC<{s?: LabSubject; w: number; h: number}> = ({s, w, h}) => {
  const srcs = s ? emojiSrcs(s).slice(0, 3) : [];
  const size = Math.min(h * 0.68, (w * 0.9) / Math.max(1, srcs.length));
  return (
    <div style={{display: 'flex', gap: size * 0.04, alignItems: 'center'}}>
      {srcs.map((src, i) => (
        <Img key={i} src={staticFile(src)} style={{width: size, height: size}} />
      ))}
    </div>
  );
};

const StaticScreen: React.FC<{w: number; h: number}> = ({w, h}) => (
  <>
    <Static />
    <QMark size={Math.min(w, h) * 0.62} x={w / 2} y={h / 2} />
  </>
);

const tvScreen = (w: number, h: number) => ({w: w * 0.66 - 14, h: h * 0.76 - 14});

const TvVersus: React.FC<{cast: LabCast}> = ({cast}) => {
  const easy = cast.hero;
  const hard = cast.mystery ?? cast.second ?? cast.hero;
  const a = {x: 40, y: 220, w: 560, h: 400};
  const b = {x: 690, y: 235, w: 545, h: 390};
  return (
    <AbsoluteFill>
      <Panel clip={leftPoly} color={C.mint} dot="#35BE8F" />
      <Panel clip={rightPoly} color={C.ink} dot="#2B2236" />
      <Seam />
      <TV {...a} color={C.pink} rotate={-4} screen={<EmojiScreen s={easy} {...tvScreen(a.w, a.h)} />} />
      <TV {...b} color={C.red} rotate={4} ears={[[0.22, -0.34], [0.44, -0.3]]} wire={C.cream} screen={<EmojiScreen s={hard} {...tvScreen(b.w, b.h)} />} />
      <Pills />
    </AbsoluteFill>
  );
};

// A wall of TVs, each showing a puzzle; one shows static and a question mark.
const TvWall: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second, extras} = cast;
  const sets = [
    {x: 40, y: 80, w: 320, h: 235, color: C.pink, rotate: -5, s: second, ears: undefined},
    {x: 60, y: 390, w: 300, h: 220, color: C.mint, rotate: 3, s: extras[0], ears: [] as [number, number][]},
    {x: 925, y: 395, w: 300, h: 220, color: C.cream, rotate: -3, s: extras[1], ears: [] as [number, number][]},
    {x: 920, y: 75, w: 320, h: 235, color: C.red, rotate: 5, s: undefined, ears: undefined},
  ];
  const big = {x: 385, y: 190, w: 520, h: 380};
  return (
    <AbsoluteFill>
      <Sunburst cx={645} cy={360} />
      {sets.map((t, i) => (
        <TV
          key={i}
          x={t.x}
          y={t.y}
          w={t.w}
          h={t.h}
          color={t.color}
          rotate={t.rotate}
          ears={t.ears}
          dark={!t.s}
          screen={t.s ? <EmojiScreen s={t.s} {...tvScreen(t.w, t.h)} /> : <StaticScreen {...tvScreen(t.w, t.h)} />}
        />
      ))}
      <TV {...big} color={C.blue} rotate={-2} screen={<EmojiScreen s={hero} {...tvScreen(big.w, big.h)} />} />
    </AbsoluteFill>
  );
};

// ---------- Games ----------

// A handheld console with the screen in the middle, a D-pad on the left and
// two buttons on the right.
const Handheld: React.FC<{x: number; y: number; w: number; h: number; color: string; children: React.ReactNode}> = ({x, y, w, h, color, children}) => {
  const line = 8;
  const sw = w * 0.6;
  const sh = (sw * 9) / 16;
  const sx = (w - sw) / 2;
  const sy = (h - sh) / 2 - h * 0.02;
  const pad = h * 0.27;
  const btn = h * 0.13;
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h}}>
      <div style={{position: 'absolute', inset: 0, background: color, border: `${line}px solid ${C.ink}`, borderRadius: h * 0.24, boxShadow: shadow(16), boxSizing: 'border-box'}} />
      <div style={{position: 'absolute', left: sx - 18, top: sy - 18, width: sw + 36, height: sh + 36, background: C.ink, borderRadius: 26}} />
      <div style={{position: 'absolute', left: sx, top: sy, width: sw, height: sh, borderRadius: 12, overflow: 'hidden', background: C.ink}}>{children}</div>
      <svg width={w} height={h} style={{position: 'absolute', inset: 0}}>
        <g transform={`translate(${sx / 2} ${h * 0.44})`}>
          <rect x={-pad / 2} y={-pad / 6} width={pad} height={pad / 3} rx={8} fill={C.ink} />
          <rect x={-pad / 6} y={-pad / 2} width={pad / 3} height={pad} rx={8} fill={C.ink} />
          <circle r={pad / 10} fill="#3B3245" />
        </g>
        {[
          [w - sx / 2 + btn * 0.75, h * 0.36, C.bg],
          [w - sx / 2 - btn * 0.75, h * 0.52, C.pink],
        ].map(([bx, by, c], i) => (
          <circle key={i} cx={bx as number} cy={by as number} r={btn / 2} fill={c as string} stroke={C.ink} strokeWidth={line} />
        ))}
        {[0, 1].map((i) => (
          <rect key={i} x={sx / 2 - h * 0.1 + i * h * 0.12} y={h * 0.74} width={h * 0.08} height={h * 0.035} rx={h * 0.018} fill={C.ink} />
        ))}
        {[0, 1, 2].map((i) => (
          <line key={i} x1={w - sx / 2 - h * 0.08 + i * h * 0.05} y1={h * 0.82} x2={w - sx / 2 - h * 0.02 + i * h * 0.05} y2={h * 0.72} stroke={C.ink} strokeWidth={line * 0.8} strokeLinecap="round" />
        ))}
      </svg>
    </div>
  );
};

const GameVersus: React.FC<{cast: LabCast}> = ({cast}) => {
  const easy = cast.hero;
  const hard = cast.mystery ?? cast.second ?? cast.hero;
  const w = 1220;
  const h = 600;
  const sw = w * 0.6;
  const sh = (sw * 9) / 16;
  return (
    <AbsoluteFill>
      <Sunburst cx={640} cy={360} />
      <Handheld x={30} y={70} w={w} h={h} color={C.blue}>
        <AbsoluteFill style={{clipPath: `polygon(0 0, ${sw * 0.56}px 0, ${sw * 0.46}px ${sh}px, 0 ${sh}px)`}}>
          <Img src={staticFile(imageSrc(easy))} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        </AbsoluteFill>
        <AbsoluteFill style={{clipPath: `polygon(${sw * 0.56}px 0, ${sw}px 0, ${sw}px ${sh}px, ${sw * 0.46}px ${sh}px)`}}>
          <Img src={staticFile(hardestScreen(hard))} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
          <AbsoluteFill style={{background: C.ink, opacity: 0.2}} />
        </AbsoluteFill>
        <svg width={sw} height={sh} style={{position: 'absolute', inset: 0}}>
          <line x1={sw * 0.56} y1={-10} x2={sw * 0.46} y2={sh + 10} stroke={C.ink} strokeWidth={22} />
          <line x1={sw * 0.56} y1={-10} x2={sw * 0.46} y2={sh + 10} stroke={C.cream} strokeWidth={10} />
        </svg>
        <Pills top={14} side={14} size={34} />
      </Handheld>
    </AbsoluteFill>
  );
};

// A game cartridge: grip ridges on top, a label with a screenshot (or a
// question mark), an arrow under the label.
const Cartridge: React.FC<{x: number; y: number; w: number; h: number; color: string; rotate: number; s?: LabSubject; mystery?: boolean}> = ({x, y, w, h, color, rotate, s, mystery}) => {
  const line = 7;
  const lx = w * 0.1;
  const ly = h * 0.24;
  const lw = w * 0.8;
  const lh = h * 0.6;
  const focus = s?.focus;
  const pos = focus ? `${Math.round((focus.x + focus.w / 2) * 100)}% ${Math.round((focus.y + focus.h / 2) * 100)}%` : 'center';
  return (
    <div style={{position: 'absolute', left: x, top: y, width: w, height: h, transform: `rotate(${rotate}deg)`}}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: color,
          border: `${line}px solid ${C.ink}`,
          borderRadius: `${w * 0.06}px ${w * 0.06}px ${w * 0.1}px ${w * 0.1}px`,
          boxShadow: shadow(14),
          boxSizing: 'border-box',
        }}
      />
      <svg width={w} height={h} style={{position: 'absolute', inset: 0}}>
        {[0.07, 0.11, 0.15].map((r) => (
          <line key={r} x1={w * 0.2} y1={h * r} x2={w * 0.8} y2={h * r} stroke={C.ink} strokeWidth={line * 0.8} strokeLinecap="round" opacity={0.75} />
        ))}
        <polygon points={`${w * 0.45},${h * 0.89} ${w * 0.55},${h * 0.89} ${w * 0.5},${h * 0.94}`} fill={C.ink} />
      </svg>
      <div
        style={{
          position: 'absolute',
          left: lx,
          top: ly,
          width: lw,
          height: lh,
          background: mystery ? C.ink : C.cream,
          border: `${line}px solid ${C.ink}`,
          borderRadius: 10,
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {mystery ? (
          <>
            <AbsoluteFill style={dots('rgba(255,247,227,0.12)', 24, 2.4)} />
            <QMark size={lh * 0.78} x={(lw - 2 * line) / 2} y={(lh - 2 * line) / 2} rotate={-6} />
          </>
        ) : (
          s && <Img src={staticFile(imageSrc(s))} style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: pos}} />
        )}
      </div>
    </div>
  );
};

const GameLineup: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second, extras} = cast;
  return (
    <AbsoluteFill>
      <Sunburst cx={640} cy={330} />
      <Cartridge x={40} y={175} w={275} h={370} color={C.pink} rotate={-8} s={second} />
      <Cartridge x={655} y={180} w={275} h={370} color={C.mint} rotate={-3} s={extras[0]} />
      <Cartridge x={955} y={150} w={285} h={385} color={C.red} rotate={7} mystery />
      <Cartridge x={320} y={120} w={320} h={430} color={C.blue} rotate={3} s={hero} />
    </AbsoluteFill>
  );
};

// ---------- Dispatch ----------

const SCENES: Record<Scene, {versus: React.FC<{cast: LabCast}>; lineup: React.FC<{cast: LabCast}>}> = {
  carpet: {versus: CarpetVersus, lineup: CarpetLineup},
  player: {versus: PlayerVersus, lineup: PlayerLineup},
  tv: {versus: TvVersus, lineup: TvWall},
  game: {versus: GameVersus, lineup: GameLineup},
};

export const SceneThumb: React.FC<{ep: Episode; cast: LabCast; mode: 'versus' | 'lineup'}> = ({ep, cast, mode}) => {
  const Comp = SCENES[sceneFor(ep.format, cast.hero.media.kind)][mode];
  return <Comp cast={cast} />;
};
