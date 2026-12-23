import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {display, useTheme} from './theme';
import {C} from './tokens';

export type Brand = {name: string; hex: string; path: string};

export const BrandLogo: React.FC<{brand: Brand; size: number; color?: string}> = ({brand, size, color}) => (
  <svg viewBox="0 0 24 24" width={size} height={size} style={{display: 'block'}}>
    <path d={brand.path} fill={color ?? brand.hex} />
  </svg>
);

// The texture behind everything. It drifts slowly so a held frame never looks
// frozen. color and dot override the theme's own, for level cards.
const DOT_TILE = 34;
const DRIFT = 0.35; // px a frame

const Dots: React.FC<{color: string; o: number}> = ({color, o}) => (
  <AbsoluteFill
    style={{
      backgroundImage: `radial-gradient(${color} 3.2px, transparent 3.6px)`,
      backgroundSize: `${DOT_TILE}px ${DOT_TILE}px`,
      backgroundPosition: `${o}px ${o}px`,
    }}
  />
);

// Slanted bands of slightly lighter dark, like a sports broadcast.
const Slashes: React.FC<{color: string; o: number}> = ({color, o}) => (
  <AbsoluteFill style={{backgroundImage: `repeating-linear-gradient(115deg, transparent 0 190px, ${color} 190px 300px)`, backgroundPosition: `${o * 2}px 0`, backgroundSize: '331px 100%'}} />
);

// A glowing grid running to the horizon.
const Grid: React.FC<{color: string; glow: string; o: number}> = ({color, glow, o}) => (
  <>
    <AbsoluteFill style={{background: `radial-gradient(ellipse 80% 45% at 50% 62%, ${glow}44, transparent 70%)`}} />
    <div style={{position: 'absolute', left: '-60%', right: '-60%', top: '60%', height: '90%', perspective: 420, overflow: 'hidden'}}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: 'rotateX(64deg)',
          transformOrigin: 'top center',
          backgroundImage: `linear-gradient(${color} 3px, transparent 3px), linear-gradient(90deg, ${color} 3px, transparent 3px)`,
          backgroundSize: '90px 90px',
          backgroundPosition: `0 ${o * 3}px`,
        }}
      />
    </div>
  </>
);

// Rings of a sunrise in the corner, slowly turning rays behind them.
const Sunrise: React.FC<{o: number; rays?: string}> = ({o, rays = '#12696D'}) => (
  <AbsoluteFill style={{overflow: 'hidden'}}>
    <div style={{position: 'absolute', left: '50%', top: '104%', width: 4200, height: 4200, marginLeft: -2100, marginTop: -2100, background: `repeating-conic-gradient(${rays} 0 7.5deg, transparent 7.5deg 15deg)`, transform: `rotate(${o * 0.12}deg)`}} />
    {['#3A1D12', '#E8542F', '#F2A33A', '#FFF1D6'].map((c, i) => {
      const d = 560 - i * 100;
      return <div key={c} style={{position: 'absolute', left: '50%', top: '104%', width: d, height: d, marginLeft: -d / 2, marginTop: -d / 2, borderRadius: '50%', background: c}} />;
    })}
  </AbsoluteFill>
);

// How far each texture drifts before it looks the same again.
const PERIOD: Record<string, number> = {sticker: DOT_TILE, photo: 331 / 2, neon: 90 / 3, retro: 15 / 0.12, minimal: 1};

// loop: a looping Short's length in frames. The speed is rounded so the
// texture moves a whole number of repeats, and the last frame meets the first.
export const Bg: React.FC<{color?: string; dot?: string; drift?: boolean; loop?: number}> = ({color, dot, drift = true, loop}) => {
  const f = useCurrentFrame();
  const t = useTheme();
  const period = PERIOD[t.id];
  const speed = loop ? (period * Math.max(1, Math.round((loop * DRIFT) / period))) / loop : DRIFT;
  const o = drift ? f * speed : 0;
  const over = color !== undefined;
  const tint = dot ?? (over ? 'rgba(0,0,0,.07)' : t.pattern);
  return (
    <AbsoluteFill style={{background: color ?? t.bg}}>
      {t.id === 'sticker' && <Dots color={tint} o={o} />}
      {t.id === 'photo' && <Slashes color={tint} o={o} />}
      {t.id === 'neon' && !over && <Grid color={t.pattern} glow={t.accent} o={o} />}
      {t.id === 'neon' && over && <Dots color={tint} o={o} />}
      {t.id === 'retro' && <Sunrise o={o} rays={over ? 'rgba(0,0,0,.08)' : undefined} />}
    </AbsoluteFill>
  );
};

const burstPoints = (n: number, r1: number, r2: number) =>
  Array.from({length: n * 2}, (_, i) => {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`;
  }).join(' ');

// The loud round shape behind a number. A star in the sticker look, a plain
// disc or tag in the others.
export const Burst: React.FC<{size: number; color?: string; style?: React.CSSProperties; children?: React.ReactNode; points?: number}> = ({
  size,
  color,
  style,
  children,
  points,
}) => {
  const t = useTheme();
  const fill = color ?? (t.id === 'sticker' ? C.red : t.accent);
  const star = t.id === 'sticker' || t.id === 'retro';
  const n = points ?? (t.id === 'retro' ? 26 : 16);
  return (
    <div style={{position: 'absolute', width: size, height: size, ...style}}>
      {star ? (
        <svg viewBox="-4 -4 108 108" width={size} height={size} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
          <polygon points={burstPoints(n, 50, t.id === 'retro' ? 44 : 38)} fill={t.line} transform="translate(4 4)" />
          <polygon points={burstPoints(n, 50, t.id === 'retro' ? 44 : 38)} fill={fill} stroke={t.line} strokeWidth={2.4} strokeLinejoin="round" />
        </svg>
      ) : (
        <div
          style={{
            position: 'absolute',
            inset: size * 0.06,
            borderRadius: t.id === 'photo' ? 6 : '50%',
            background: t.id === 'neon' ? t.card : fill,
            border: t.id === 'neon' ? `${t.lineW}px solid ${fill}` : 'none',
            boxShadow: t.id === 'neon' ? `0 0 ${size * 0.12}px ${fill}, inset 0 0 ${size * 0.08}px ${fill}` : t.shadow(8),
          }}
        />
      )}
      <div style={{position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center'}}>{children}</div>
    </div>
  );
};

export const Sparkle: React.FC<{size: number; color?: string; style?: React.CSSProperties}> = ({size, color = C.cream, style}) => {
  const t = useTheme();
  if (t.id !== 'sticker') return null;
  return (
  <svg viewBox="0 0 100 100" width={size} height={size} style={{position: 'absolute', ...style}}>
    <path
      d="M50 2 C56 38 62 44 98 50 C62 56 56 62 50 98 C44 62 38 56 2 50 C38 44 44 38 50 2Z"
      fill={color}
      stroke={C.ink}
      strokeWidth={5}
      strokeLinejoin="round"
    />
  </svg>
  );
};

// A small label. A pill in most looks, a hard-edged tag in the tabloid one,
// and only an underlined word in the minimal one.
export const Sticker: React.FC<{
  children: React.ReactNode;
  color?: string;
  rotate?: number;
  size?: number;
  ink?: string;
  scale?: number;
  opacity?: number;
  style?: React.CSSProperties;
}> = ({children, color, rotate = 0, size = 34, ink, scale = 1, opacity = 1, style}) => {
  const t = useTheme();
  const bg = color ?? t.card;
  const fg = ink ?? t.cardInk;
  const turn = `rotate(${rotate * t.tilt}deg)`;
  return (
    <div
      style={{
        display: 'inline-block',
        background: t.id === 'neon' && !color ? 'transparent' : bg,
        color: fg,
        border: t.id === 'photo' ? 'none' : `${Math.max(2, t.lineW * 0.8)}px solid ${t.id === 'neon' ? (color ?? t.line) : t.line}`,
        borderRadius: t.id === 'photo' || t.id === 'minimal' ? t.radius : 999,
        padding: `${size * 0.22}px ${size * 0.7}px`,
        boxShadow: t.id === 'minimal' ? 'none' : t.id === 'photo' ? 'none' : t.id === 'neon' ? `0 0 ${size * 0.5}px ${color ?? t.line}88` : t.shadow(6),
        ...display(t, size),
        ...(t.id === 'sticker' ? {letterSpacing: -0.5} : {}),
        textShadow: 'none',
        lineHeight: 1.1,
        whiteSpace: 'nowrap',
        transform: `${turn} scale(${scale})`,
        opacity,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

export const Card: React.FC<{
  w: number;
  h: number;
  color?: string;
  d?: number;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}> = ({w, h, color, d = 14, style, children}) => {
  const t = useTheme();
  return (
    <div
      style={{
        position: 'absolute',
        width: w,
        height: h,
        background: color ?? t.card,
        border: `${t.lineW}px solid ${t.line}`,
        borderRadius: Math.min(t.radius, h * 0.2),
        boxShadow: t.shadow(d),
        overflow: 'hidden',
        display: 'grid',
        placeItems: 'center',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

// Marks a word: a marker swipe, a solid bar, a glow, an underline or a color.
// p wipes it in from the left.
export const Highlight: React.FC<{children: React.ReactNode; color?: string; p?: number}> = ({children, color, p = 1}) => {
  const t = useTheme();
  const c = color ?? t.accent;
  if (t.id === 'neon') return <span style={{color: t.accent2, textShadow: `0 0 0.14em ${t.accent2}, 0 0 0.45em ${t.accent2}88`}}>{children}</span>;
  if (t.id === 'retro') return <span style={{color: t.accent2}}>{children}</span>;
  const box: React.CSSProperties =
    t.id === 'photo'
      ? {left: '-0.12em', right: '-0.12em', top: '0.06em', bottom: '-0.02em', borderRadius: 0}
      : t.id === 'minimal'
        ? {left: 0, right: 0, top: '92%', height: '0.05em', borderRadius: 0}
        : {left: '-4%', right: '-4%', top: '38%', bottom: '2%', borderRadius: 10};
  return (
    <span style={{position: 'relative', display: 'inline-block', color: t.id === 'photo' ? t.accentInk : undefined}}>
      <span
        data-deco
        style={{
          position: 'absolute',
          ...box,
          background: c,
          transform: `rotate(${-2 * t.tilt}deg) scaleX(${p})`,
          transformOrigin: 'left center',
        }}
      />
      <span style={{position: 'relative'}}>{children}</span>
    </span>
  );
};

export const pad2 = (n: number) => String(n).padStart(2, '0');
