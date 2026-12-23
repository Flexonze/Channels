import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {Sparkle} from '../brand/primitives';
import {C, FONT} from '../brand/tokens';
import type {Episode} from '../episode/types';
import type {LabCast, LabSubject, LabVariant} from '../episode/thumbs';
import {
  BlurredBg,
  Bubble,
  CutSticker,
  Defs,
  emojiSrcs,
  EmojiSticker,
  GUESS_PHOTO,
  H,
  hardestScreen,
  imageSrc,
  Lens,
  LENS_RING,
  leftPoly,
  Panel,
  Person,
  Pills,
  Place,
  Placed,
  placeFocus,
  placePhoto,
  photoSize,
  QMark,
  RedCircle,
  rightPoly,
  Seam,
  Sunburst,
  W,
} from './ThumbKit';
import {labLabel, SceneThumb} from './ThumbScenes';

// Thumbnail alternatives, rendered side by side by scripts/thumb-lab.ts for
// choosing a new look. 1280x720, no title, no count.

// ---------- Variants ----------

const Sticker1: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second} = cast;
  if (hero.media.kind === 'emoji') {
    const srcs = emojiSrcs(hero).slice(0, 3);
    const spots = [
      {x: 200, y: 370, r: -9},
      {x: 470, y: 330, r: 5},
      {x: 740, y: 375, r: -4},
    ];
    return (
      <AbsoluteFill>
        <Sunburst cx={560} cy={360} />
        {srcs.map((src, i) => (
          <EmojiSticker key={i} src={src} size={250} x={spots[i].x} y={spots[i].y} rotate={spots[i].r} />
        ))}
        <QMark size={460} x={1040} y={350} color={C.red} rotate={10} />
        <Sparkle size={70} style={{left: 360, top: 70}} />
        <Sparkle size={44} style={{left: 640, top: 560}} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <Sunburst cx={860} cy={300} />
      {second && second.cut && <CutSticker cut={second.cut} faceW={175} cx={320} cy={310} rotate={-5} filter="sil-m" />}
      {second && <QMark size={270} x={320} y={310} rotate={-8} />}
      <Person s={hero} faceW={290} cx={860} cy={270} rotate={3} />
      <Sparkle size={70} style={{left: 540, top: 60}} />
      <Sparkle size={44} style={{left: 1170, top: 90}} />
    </AbsoluteFill>
  );
};

const Versus: React.FC<{cast: LabCast}> = ({cast}) => {
  const easy = cast.hero;
  const hard = cast.mystery ?? cast.second ?? cast.hero;
  if (easy.media.kind === 'screens') {
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{clipPath: leftPoly}}>
          <Img src={staticFile(imageSrc(easy))} style={{position: 'absolute', left: -80, top: 0, width: 860, height: H, objectFit: 'cover'}} />
        </AbsoluteFill>
        <AbsoluteFill style={{clipPath: rightPoly}}>
          <Img src={staticFile(hardestScreen(hard))} style={{position: 'absolute', left: 560, top: 0, width: 760, height: H, objectFit: 'cover'}} />
          <AbsoluteFill style={{background: C.ink, opacity: 0.25}} />
        </AbsoluteFill>
        <Seam />
        <Pills />
      </AbsoluteFill>
    );
  }
  if (easy.media.kind === 'emoji') {
    const row = (s: LabSubject, x0: number, rot: number) =>
      emojiSrcs(s)
        .slice(0, 3)
        .map((src, i) => <EmojiSticker key={`${s.id}-${i}`} src={src} size={175} x={x0 + i * 180} y={390 + (i % 2 ? -36 : 0)} rotate={rot * (i % 2 ? -1 : 1)} filter="die-s" />);
    return (
      <AbsoluteFill>
        <Panel clip={leftPoly} color={C.mint} dot="#35BE8F" />
        <Panel clip={rightPoly} color={C.ink} dot="#2B2236" />
        <Seam />
        {row(easy, 140, -6)}
        {row(hard, 790, 6)}
        <Pills />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <Panel clip={leftPoly} color={C.mint} dot="#35BE8F" />
      <Panel clip={rightPoly} color={C.ink} dot="#2B2236" />
      <Seam />
      <Person s={easy} faceW={250} cx={320} cy={320} rotate={-3} />
      <Person s={hard} faceW={250} cx={965} cy={320} rotate={3} />
      <Pills />
    </AbsoluteFill>
  );
};

const LensVariant: React.FC<{cast: LabCast}> = ({cast}) => {
  const s = cast.hero;
  const x = 520;
  const y = 330;
  const r = 235;
  if (s.media.kind === 'screens') {
    const src = hardestScreen(s);
    const bg = placeFocus(s, 1.25, x, y);
    return (
      <AbsoluteFill style={{background: C.ink, overflow: 'hidden'}}>
        <BlurredBg src={src} p={bg} />
        <Lens src={src} bg={bg} x={x} y={y} r={r} mag={1.6} />
        <QMark size={400} x={1015} y={340} rotate={10} />
      </AbsoluteFill>
    );
  }
  const src = imageSrc(s);
  const inner = 2 * r - 2 * LENS_RING;
  return (
    <AbsoluteFill style={{background: C.ink, overflow: 'hidden'}}>
      <BlurredBg src={src} p={placePhoto(s, 200, x, y)} />
      <Lens src={src} bg={placePhoto(s, 200, x, y)} x={x} y={y} r={r} mag={1} framed={placePhoto(s, inner * 0.56, inner / 2, inner * 0.52, inner, inner)} />
      <QMark size={400} x={1015} y={340} rotate={10} />
    </AbsoluteFill>
  );
};

const Zoom: React.FC<{cast: LabCast}> = ({cast}) => {
  const s = cast.hero;
  if (s.media.kind === 'screens') {
    const k = 2;
    const p = placeFocus(s, k, 560, 400);
    const f = s.focus ?? {x: 0.4, y: 0.4, w: 0.2, h: 0.2};
    const fx = p.left + (f.x + f.w / 2) * p.width;
    const fy = p.top + (f.y + f.h / 2) * p.height;
    const r = Math.max(90, Math.min(210, (f.w * p.width) / 2.2));
    return (
      <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
        <Placed src={hardestScreen(s)} p={p} />
        <RedCircle x={fx} y={fy} r={r} />
      </AbsoluteFill>
    );
  }
  const {w: pw} = photoSize(s);
  const f = s.face ?? GUESS_PHOTO;
  // Zoom in, but no further than about 2.4x the photo's own pixels.
  const faceW = Math.min(1000, f.w * pw * 2.4);
  const p = placePhoto(s, faceW, 520, 400);
  // The eye on the right of the picture, so the arrow from the top right
  // doesn't cross the face. A guess when Vision found no eyes.
  const eye = [...(f.eyes ?? [])].sort((a, b) => b.x - a.x)[0] ?? {x: f.x + f.w * 0.7, y: f.y + f.h * 0.38};
  const eyeX = p.left + eye.x * p.width;
  const eyeY = p.top + eye.y * p.height;
  const r = Math.max(70, f.w * p.width * 0.16);
  return (
    <AbsoluteFill style={{overflow: 'hidden', background: C.ink}}>
      <Placed src={imageSrc(s)} p={p} />
      <RedCircle x={eyeX} y={eyeY} r={r} />
    </AbsoluteFill>
  );
};

const Bubbles: React.FC<{cast: LabCast}> = ({cast}) => {
  const others = [cast.second, ...cast.extras].filter(Boolean) as LabSubject[];
  const spots = [
    {cx: 250, cy: 215, r: 150, s: others[0]},
    {cx: 265, cy: 548, r: 122, s: others[1]},
    {cx: 1035, cy: 218, r: 150, s: others[2]},
  ];
  return (
    <AbsoluteFill>
      <Sunburst cx={640} cy={350} />
      {spots.map((b, i) => b.s && <Bubble key={i} s={b.s} cx={b.cx} cy={b.cy} r={b.r} />)}
      <Bubble s={cast.mystery} cx={1010} cy={540} r={122} mystery />
      <Bubble s={cast.hero} cx={640} cy={350} r={238} />
    </AbsoluteFill>
  );
};

const Lineup: React.FC<{cast: LabCast}> = ({cast}) => {
  const {hero, second, extras, mystery} = cast;
  const shadowed = mystery ?? extras[1];
  return (
    <AbsoluteFill>
      <Sunburst cx={640} cy={160} />
      {second && <Person s={second} faceW={160} cx={205} cy={300} rotate={-4} filter="die-m" />}
      {extras[0] && <Person s={extras[0]} faceW={160} cx={815} cy={310} rotate={3} filter="die-m" />}
      {shadowed?.cut && <CutSticker cut={shadowed.cut} faceW={150} cx={1080} cy={300} rotate={4} filter="sil-m" />}
      {shadowed && <QMark size={240} x={1080} y={300} rotate={8} />}
      <Person s={hero} faceW={200} cx={515} cy={280} rotate={-2} />
    </AbsoluteFill>
  );
};

export const ThumbLab: React.FC<{ep: Episode; cast: LabCast; variant: LabVariant}> = ({ep, cast, variant}) => {
  const body = {
    'scene-versus': <SceneThumb ep={ep} cast={cast} mode="versus" />,
    'scene-lineup': <SceneThumb ep={ep} cast={cast} mode="lineup" />,
    sticker: <Sticker1 cast={cast} />,
    versus: <Versus cast={cast} />,
    lens: <LensVariant cast={cast} />,
    zoom: <Zoom cast={cast} />,
    bubbles: <Bubbles cast={cast} />,
    lineup: <Lineup cast={cast} />,
  }[variant];
  return (
    <AbsoluteFill style={{overflow: 'hidden'}}>
      <Defs />
      {body}
    </AbsoluteFill>
  );
};

// ---------- Comparison sheet ----------

const SCALE = 0.5;
const GAP = 40;
const FEED = 0.25; // about the size of a thumbnail in a phone's feed

export const labSheetSize = (n: number) => {
  const rows = Math.ceil(n / 2);
  const feedRows = Math.ceil(n / 3);
  return {width: 2 * W * SCALE + 3 * GAP, height: 110 + rows * (H * SCALE + 70) + 80 + feedRows * (H * FEED + 60) + GAP};
};

const Shrunk: React.FC<{scale: number; children: React.ReactNode}> = ({scale, children}) => (
  <div style={{width: W * scale, height: H * scale, overflow: 'hidden', position: 'relative', borderRadius: 12 * scale * 2, boxShadow: `0 0 0 3px ${C.ink}`}}>
    <div style={{width: W, height: H, transform: `scale(${scale})`, transformOrigin: '0 0', position: 'absolute', left: 0, top: 0}}>{children}</div>
  </div>
);

export const ThumbLabSheet: React.FC<{ep: Episode; cast: LabCast; variants: LabVariant[]}> = ({ep, cast, variants}) => {
  const label: React.CSSProperties = {fontFamily: FONT, fontWeight: 700, color: C.ink};
  return (
    <AbsoluteFill style={{background: '#F4EDE0', padding: GAP}}>
      <Defs />
      <div style={{...label, fontSize: 40, fontWeight: 800, height: 70}}>{ep.id} · thumbnail lab</div>
      <div style={{display: 'grid', gridTemplateColumns: `repeat(2, ${W * SCALE}px)`, columnGap: GAP, rowGap: 30}}>
        {variants.map((v, i) => (
          <div key={v}>
            <div style={{...label, fontSize: 28, height: 40}}>
              {String.fromCharCode(65 + i)}. {labLabel(ep, v)}
            </div>
            <Shrunk scale={SCALE}>
              <ThumbLab ep={ep} cast={cast} variant={v} />
            </Shrunk>
          </div>
        ))}
      </div>
      <div style={{...label, fontSize: 30, marginTop: 50, height: 50}}>At feed size</div>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 24}}>
        {variants.map((v, i) => (
          <div key={v}>
            <div style={{...label, fontSize: 22, height: 30}}>{String.fromCharCode(65 + i)}</div>
            <Shrunk scale={FEED}>
              <ThumbLab ep={ep} cast={cast} variant={v} />
            </Shrunk>
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};
