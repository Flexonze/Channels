import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {Sticker} from '../brand/primitives';
import {C, FONT, LINE, shadow} from '../brand/tokens';
import type {Box, Cutout, LabSubject} from '../episode/thumbs';

// Pieces for thumbnails: the die-cut sticker filter, backgrounds, cutouts
// placed by their faces, bubbles, a magnifying glass, a red circle. Shared
// by src/scenes/ThumbnailLab.tsx and src/scenes/ThumbScenes.tsx.
// 1280x720. Nothing important in the bottom-right corner: YouTube's
// duration badge sits there.

export const W = 1280;
export const H = 720;
export const RAY = '#FFC62E';

// ---------- Die-cut sticker filter ----------

// Cutouts and emoji get a cream border, an ink outline and a hard shadow,
// drawn from their transparency. sil-* fill the shape with ink instead: a
// mystery silhouette.
export type Die = {id: string; cream: number; ink: number; shadow: number; fill?: string};
export const DIES: Die[] = [
  {id: 'die-l', cream: 12, ink: 7, shadow: 14},
  {id: 'die-m', cream: 9, ink: 6, shadow: 11},
  {id: 'die-s', cream: 7, ink: 5, shadow: 8},
  {id: 'sil-l', cream: 12, ink: 7, shadow: 14, fill: C.ink},
  {id: 'sil-m', cream: 9, ink: 6, shadow: 11, fill: C.ink},
];

// The alpha grown by r, blurred and cut again so the corners come out round.
export const grow = (r: number, result: string) => [
  <feMorphology key={`${result}-m`} in="SourceAlpha" operator="dilate" radius={r} />,
  <feGaussianBlur key={`${result}-b`} stdDeviation={r / 3} />,
  <feComponentTransfer key={`${result}-t`} result={result}>
    <feFuncA type="linear" slope={6} intercept={-2} />
  </feComponentTransfer>,
];

export const dieFilter = (d: Die) => (
  <filter key={d.id} id={d.id} x="-30%" y="-30%" width="160%" height="160%" colorInterpolationFilters="sRGB">
    {/* Trim the soft fringe a cutout keeps from its old background. */}
    <feMorphology in="SourceAlpha" operator="erode" radius={1.5} />
    {/* Silhouettes get a hard edge: half-transparent ink over cream reads as grey. */}
    <feComponentTransfer result="core">
      <feFuncA type="linear" slope={d.fill ? 4 : 1} intercept={d.fill ? -1 : 0} />
    </feComponentTransfer>
    {d.fill ? <feFlood floodColor={d.fill} /> : null}
    <feComposite in={d.fill ? undefined : 'SourceGraphic'} in2="core" operator="in" result="art" />
    {grow(d.cream, 'a1')}
    <feFlood floodColor={C.cream} />
    <feComposite in2="a1" operator="in" result="creamRing" />
    {grow(d.cream + d.ink, 'a2')}
    <feFlood floodColor={C.ink} />
    <feComposite in2="a2" operator="in" result="inkRing" />
    <feOffset in="inkRing" dx={d.shadow} dy={d.shadow} result="drop" />
    <feMerge>
      <feMergeNode in="drop" />
      <feMergeNode in="inkRing" />
      <feMergeNode in="creamRing" />
      <feMergeNode in="art" />
    </feMerge>
  </filter>
);

export const Defs: React.FC = () => (
  <svg width={0} height={0} style={{position: 'absolute'}}>
    <defs>{DIES.map(dieFilter)}</defs>
  </svg>
);

// ---------- Backgrounds ----------

export const Sunburst: React.FC<{cx: number; cy: number; color?: string; ray?: string; n?: number}> = ({cx, cy, color = C.bg, ray = RAY, n = 22}) => {
  const R = 2600;
  const d = Array.from({length: n}, (_, i) => {
    const a0 = (2 * Math.PI * i) / n;
    const a1 = a0 + Math.PI / n;
    return `M${cx},${cy} L${cx + R * Math.cos(a0)},${cy + R * Math.sin(a0)} L${cx + R * Math.cos(a1)},${cy + R * Math.sin(a1)} Z`;
  }).join(' ');
  const id = `glow-${cx}-${cy}`;
  return (
    <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
      <defs>
        <radialGradient id={id} cx={cx} cy={cy} r={620} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFF4B8" stopOpacity="0.95" />
          <stop offset="1" stopColor="#FFF4B8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={color} />
      <path d={d} fill={ray} />
      <rect width={W} height={H} fill={`url(#${id})`} />
    </svg>
  );
};

export const dots = (color: string, size = 34, r = 3.2) => ({
  backgroundImage: `radial-gradient(${color} ${r}px, transparent ${r + 0.4}px)`,
  backgroundSize: `${size}px ${size}px`,
});

// Two panels split on a slant, mint for easy and ink for impossible.
export const SPLIT = {top: 700, bottom: 580};
export const leftPoly = `polygon(0 0, ${SPLIT.top}px 0, ${SPLIT.bottom}px ${H}px, 0 ${H}px)`;
export const rightPoly = `polygon(${SPLIT.top}px 0, ${W}px 0, ${W}px ${H}px, ${SPLIT.bottom}px ${H}px)`;

export const Panel: React.FC<{clip: string; color: string; dot: string; children?: React.ReactNode}> = ({clip, color, dot, children}) => (
  <AbsoluteFill style={{clipPath: clip, background: color, overflow: 'hidden'}}>
    <AbsoluteFill style={dots(dot)} />
    {children}
  </AbsoluteFill>
);

export const Seam: React.FC = () => (
  <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
    <line x1={SPLIT.top} y1={-20} x2={SPLIT.bottom} y2={H + 20} stroke={C.ink} strokeWidth={34} />
    <line x1={SPLIT.top} y1={-20} x2={SPLIT.bottom} y2={H + 20} stroke={C.cream} strokeWidth={16} />
  </svg>
);

export const Pills: React.FC<{top?: number; side?: number; size?: number}> = ({top = 34, side = 40, size = 50}) => (
  <>
    <div style={{position: 'absolute', left: side, top}}>
      <Sticker color={C.cream} size={size} rotate={-4}>
        easy
      </Sticker>
    </div>
    <div style={{position: 'absolute', right: side + 4, top}}>
      <Sticker color={C.red} ink={C.cream} size={size} rotate={4}>
        impossible
      </Sticker>
    </div>
  </>
);

// ---------- Pieces ----------

export const QMark: React.FC<{size: number; x: number; y: number; color?: string; rotate?: number}> = ({size, x, y, color = C.bg, rotate = 0}) => (
  <div
    style={{
      position: 'absolute',
      left: x,
      top: y,
      fontFamily: FONT,
      fontWeight: 800,
      fontSize: size,
      lineHeight: 1,
      color,
      WebkitTextStroke: `${size * 0.05}px ${C.ink}`,
      paintOrder: 'stroke fill',
      textShadow: `${size * 0.05}px ${size * 0.05}px 0 ${C.ink}`,
      transform: `translate(-50%, -50%) rotate(${rotate}deg)`,
    }}
  >
    ?
  </div>
);

export type Place = {left: number; top: number; width: number; height: number};

export const Placed: React.FC<{src: string; p: Place; style?: React.CSSProperties}> = ({src, p, style}) => (
  <Img src={staticFile(src)} style={{position: 'absolute', left: p.left, top: p.top, width: p.width, height: p.height, maxWidth: 'none', ...style}} />
);

// Where a face usually is when Vision found none.
export const GUESS_CUT: Box = {x: 0.3, y: 0.06, w: 0.4, h: 0.3};
export const GUESS_PHOTO: Box = {x: 0.3, y: 0.12, w: 0.4, h: 0.3};

// A cutout sized so its face is faceW wide and centred on (cx, cy), and long
// enough that its bottom edge, where the photo cut the person off, falls
// below the frame.
export const placeCut = (cut: Cutout, faceW: number, cx: number, cy: number): Place => {
  const f = cut.face ?? GUESS_CUT;
  let s = faceW / (f.w * cut.w);
  const below = (1 - (f.y + f.h / 2)) * cut.h;
  if (cy + below * s < H + 40) s = Math.min(s * 1.6, (H + 40 - cy) / below);
  const width = cut.w * s;
  const height = cut.h * s;
  return {left: cx - (f.x + f.w / 2) * width, top: cy - (f.y + f.h / 2) * height, width, height};
};

export const photoSize = (s: LabSubject) => s.photo ?? {w: (s.media.kind === 'image' ? s.media.aspect : 1) * 1000, h: 1000};

// A whole photo with its face faceW wide and centred on (cx, cy), then grown
// and shifted until it covers a bw x bh box.
export const placePhoto = (s: LabSubject, faceW: number, cx: number, cy: number, bw = W, bh = H): Place => {
  const {w: pw, h: ph} = photoSize(s);
  const f = s.face ?? GUESS_PHOTO;
  const scale = Math.max(faceW / (f.w * pw), bw / pw, bh / ph);
  const width = pw * scale;
  const height = ph * scale;
  const left = Math.min(0, Math.max(bw - width, cx - (f.x + f.w / 2) * width));
  const top = Math.min(0, Math.max(bh - height, cy - (f.y + f.h / 2) * height));
  return {left, top, width, height};
};

export const imageSrc = (s: LabSubject) => (s.media.kind === 'image' ? s.media.src : s.media.kind === 'screens' ? s.media.srcs[s.media.srcs.length - 1] : '');
export const hardestScreen = (s: LabSubject) => (s.media.kind === 'screens' ? s.media.srcs[0] : imageSrc(s));
export const emojiSrcs = (s: LabSubject) => (s.media.kind === 'emoji' ? s.media.srcs : []);

// When the photo cut the person off at the bottom and the cutout ends inside
// the frame, a row of pixels just above its bottom edge (the edge itself is
// soft) is stretched down past the frame, so the body runs off the edge
// instead of ending on an outlined straight cut.
export const CutSticker: React.FC<{cut: Cutout; faceW: number; cx: number; cy: number; rotate?: number; filter?: string}> = ({cut, faceW, cx, cy, rotate = 0, filter = 'die-l'}) => {
  const p = placeCut(cut, faceW, cx, cy);
  const ext = cut.bleeds && p.top + p.height < H + 60 ? H + 260 - (p.top + p.height) : 0;
  return (
    <div
      style={{
        position: 'absolute',
        left: p.left,
        top: p.top,
        width: p.width,
        height: p.height + ext,
        filter: `url(#${filter})`,
        transform: `rotate(${rotate}deg)`,
        transformOrigin: `${cx - p.left}px ${cy - p.top}px`,
      }}
    >
      <Img src={staticFile(cut.src)} style={{position: 'absolute', left: 0, top: 0, width: p.width, height: p.height, maxWidth: 'none'}} />
      {ext > 0 && (
        <svg width={p.width} height={ext + 2} viewBox={`0 ${cut.h - 8} ${cut.w} 1`} preserveAspectRatio="none" style={{position: 'absolute', left: 0, top: p.height - 2}}>
          <image href={staticFile(cut.src)} width={cut.w} height={cut.h} />
        </svg>
      )}
    </div>
  );
};

// A round sticker: a photo centred on its face, a screenshot, an emoji, or
// a red mystery disc with a silhouette and a question mark.
export const Bubble: React.FC<{s?: LabSubject; cx: number; cy: number; r: number; mystery?: boolean}> = ({s, cx, cy, r, mystery}) => {
  const ring = Math.max(7, r * 0.06);
  const inner = 2 * r - 2 * ring;
  let content: React.ReactNode = null;
  if (mystery) {
    content = (
      <>
        <AbsoluteFill style={dots('#E9473A', 26, 2.6)} />
        {s?.cut && <Placed src={s.cut.src} p={placeCut(s.cut, inner * 0.42, inner / 2, inner * 0.5)} style={{filter: 'brightness(0)'}} />}
        <QMark size={inner * 0.62} x={inner / 2} y={inner * 0.5} rotate={-6} />
      </>
    );
  } else if (s?.media.kind === 'image') {
    content = <Placed src={s.media.src} p={placePhoto(s, inner * 0.5, inner / 2, inner * 0.5, inner, inner)} />;
  } else if (s?.media.kind === 'screens') {
    content = <Img src={staticFile(imageSrc(s))} style={{width: '100%', height: '100%', objectFit: 'cover'}} />;
  } else if (s?.media.kind === 'emoji') {
    content = <Img src={staticFile(s.media.srcs[0])} style={{position: 'absolute', left: inner * 0.18, top: inner * 0.18, width: inner * 0.64, height: inner * 0.64}} />;
  }
  return (
    <div
      style={{
        position: 'absolute',
        left: cx - r,
        top: cy - r,
        width: 2 * r,
        height: 2 * r,
        borderRadius: '50%',
        overflow: 'hidden',
        boxSizing: 'border-box',
        border: `${ring}px solid ${C.cream}`,
        boxShadow: `0 0 0 ${LINE}px ${C.ink}, ${r * 0.07}px ${r * 0.07}px 0 ${LINE}px ${C.ink}`,
        background: mystery ? C.red : C.cream,
      }}
    >
      {content}
    </div>
  );
};

// A person as a die-cut sticker, or as a round one when there is no cutout.
export const Person: React.FC<{s: LabSubject; faceW: number; cx: number; cy: number; rotate?: number; filter?: string}> = ({s, faceW, cx, cy, rotate, filter}) =>
  s.cut ? <CutSticker cut={s.cut} faceW={faceW} cx={cx} cy={cy} rotate={rotate} filter={filter} /> : <Bubble s={s} cx={cx} cy={cy + faceW * 0.25} r={faceW * 0.9} />;

export const EmojiSticker: React.FC<{src: string; size: number; x: number; y: number; rotate?: number; filter?: string}> = ({src, size, x, y, rotate = 0, filter = 'die-m'}) => (
  <Img
    src={staticFile(src)}
    style={{position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, filter: `url(#${filter})`, transform: `rotate(${rotate}deg)`}}
  />
);

// Hand-drawn red ring with an arrow pointing at it, from the top right.
export const RedCircle: React.FC<{x: number; y: number; r: number}> = ({x, y, r}) => {
  const ax = W - 90;
  const ay = 80;
  const tx = x + r * 1.15;
  const ty = y - r * 0.85;
  const ang = Math.atan2(ty - ay, tx - ax);
  const head = 46;
  const p1 = `${tx},${ty}`;
  const p2 = `${tx - head * Math.cos(ang - 0.5)},${ty - head * Math.sin(ang - 0.5)}`;
  const p3 = `${tx - head * Math.cos(ang + 0.5)},${ty - head * Math.sin(ang + 0.5)}`;
  const curve = `M${ax},${ay} Q${(ax + tx) / 2 + 60},${(ay + ty) / 2 - 70} ${tx - 26 * Math.cos(ang)},${ty - 26 * Math.sin(ang)}`;
  const ring = (dx: number, dy: number, rot: number) => (
    <ellipse cx={x + dx} cy={y + dy} rx={r * 1.25} ry={r * 0.9} transform={`rotate(${rot} ${x} ${y})`} fill="none" strokeLinecap="round" />
  );
  return (
    <svg width={W} height={H} style={{position: 'absolute', inset: 0, overflow: 'visible'}}>
      <g stroke={C.ink} strokeWidth={26}>
        {ring(0, 0, -8)}
        <path d={curve} fill="none" strokeLinecap="round" />
      </g>
      <polygon points={`${p1} ${p2} ${p3}`} fill={C.red} stroke={C.ink} strokeWidth={8} strokeLinejoin="round" />
      <g stroke={C.red} strokeWidth={13}>
        {ring(0, 0, -8)}
        {ring(4, -6, -3)}
        <path d={curve} fill="none" strokeLinecap="round" />
      </g>
    </svg>
  );
};

// A magnifying glass at (x, y): the picture under it shown sharp and larger,
// over the same picture blurred. framed: how to place the picture inside the
// glass instead (its inner box is 2r - 32 px square), for framing a face
// whole when the background had to zoom in to cover the frame.
export const LENS_RING = 16;
export const Lens: React.FC<{src: string; bg: Place; x: number; y: number; r: number; mag: number; framed?: Place}> = ({src, bg, x, y, r, mag, framed}) => {
  const ring = LENS_RING;
  const inside: Place = framed ?? {
    left: x + (bg.left - x) * mag - (x - r) - ring,
    top: y + (bg.top - y) * mag - (y - r) - ring,
    width: bg.width * mag,
    height: bg.height * mag,
  };
  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: x - 38,
          top: y + r - 24,
          width: 76,
          height: 260,
          background: C.cream,
          border: `${LINE}px solid ${C.ink}`,
          borderRadius: 38,
          boxShadow: shadow(12),
          transform: 'rotate(38deg)',
          transformOrigin: '38px 0',
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: x - r,
          top: y - r,
          width: 2 * r,
          height: 2 * r,
          borderRadius: '50%',
          overflow: 'hidden',
          boxSizing: 'border-box',
          border: `${ring}px solid ${C.cream}`,
          boxShadow: `0 0 0 ${LINE + 2}px ${C.ink}, 16px 16px 0 ${LINE + 2}px ${C.ink}`,
          background: C.cream,
        }}
      >
        <Placed src={src} p={inside} />
        <svg width={2 * r} height={2 * r} style={{position: 'absolute', left: -ring, top: -ring}}>
          <path d={`M ${r - r * 0.8 * Math.cos(0.35)} ${r - r * 0.8 * Math.sin(0.35)} A ${r * 0.8} ${r * 0.8} 0 0 1 ${r - r * 0.8 * Math.cos(1.2)} ${r - r * 0.8 * Math.sin(1.2)}`} fill="none" stroke={C.cream} strokeOpacity={0.6} strokeWidth={10} strokeLinecap="round" />
        </svg>
      </div>
    </>
  );
};

export const BlurredBg: React.FC<{src: string; p: Place}> = ({src, p}) => (
  <>
    <Placed src={src} p={p} style={{filter: 'blur(18px) saturate(1.25)'}} />
    <AbsoluteFill style={{background: C.bg, mixBlendMode: 'multiply', opacity: 0.32}} />
    <AbsoluteFill style={dots('rgba(28,21,37,0.22)')} />
  </>
);

// A screenshot scaled by k so the spot Vision found most eye-catching sits
// at (x, y), as far as the frame allows.
export const placeFocus = (s: LabSubject, k: number, x: number, y: number): Place => {
  const f = s.focus ?? {x: 0.4, y: 0.4, w: 0.2, h: 0.2};
  const width = W * k;
  const height = H * k;
  const left = Math.min(0, Math.max(W - width, x - (f.x + f.w / 2) * width));
  const top = Math.min(0, Math.max(H - height, y - (f.y + f.h / 2) * height));
  return {left, top, width, height};
};

