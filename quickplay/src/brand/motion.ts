import {Easing, interpolate, spring} from 'remotion';

const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// A sticker being slapped down: starts big and transparent, lands with a
// small overshoot. Returns the spring value and ready-made style numbers.
export const slap = (frame: number, delay: number, fps = 30) => {
  const s = spring({frame: frame - delay, fps, config: {damping: 12, stiffness: 240, mass: 0.7}});
  return {
    s,
    scale: interpolate(s, [0, 1], [1.45, 1]),
    opacity: interpolate(frame - delay, [0, 3], [0, 1], clamp),
  };
};

// Smooth 0..1 between two frames.
export const ramp = (frame: number, from: number, to: number, easing = Easing.bezier(0.16, 1, 0.3, 1)) =>
  interpolate(frame, [from, to], [0, 1], {...clamp, easing});

// 0..1 over the last `len` frames of a scene, accelerating.
export const exitAt = (frame: number, duration: number, len = 14) =>
  interpolate(frame, [duration - len, duration], [0, 1], {...clamp, easing: Easing.in(Easing.cubic)});

// Decays from 1 to 0 over `len` frames after `at`. Used for pulses.
export const pulse = (frame: number, at: number, len = 8) => (frame < at ? 0 : clamp01(1 - (frame - at) / len));
