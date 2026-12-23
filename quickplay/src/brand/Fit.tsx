import React, {useLayoutEffect, useRef, useState} from 'react';
import {continueRender, delayRender} from 'remotion';
import {display, fontsReady, useTheme} from './theme';

// Text at the largest size that fits a box, measured in the page once the
// font has loaded. Letter widths vary too much between typefaces (and names)
// to estimate. Prefers fewer lines while the text stays big.
export const FitText: React.FC<{
  children: React.ReactNode;
  max: number;
  min?: number;
  w: number;
  h: number;
  lines?: number;
  align?: 'left' | 'center' | 'right';
  style?: React.CSSProperties;
  after?: React.ReactNode; // laid out under the text, outside the fitting
}> = ({children, max, min = 34, w, h, lines = 3, align = 'left', style, after}) => {
  const t = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(max);
  const leading = typeof style?.lineHeight === 'number' ? style.lineHeight : t.leading;
  const [handle] = useState(() => delayRender('fitting text'));
  useLayoutEffect(() => {
    let done = false;
    const finish = () => {
      if (!done) continueRender(handle);
      done = true;
    };
    fontsReady()
      .then(() => document.fonts.ready)
      .then(() => {
        const el = ref.current;
        if (el) {
          // A highlight that's still growing would make the size depend on the
          // frame it's measured at, and a Short's loop would jump.
          el.querySelectorAll<HTMLElement>('[data-deco]').forEach((d) => (d.style.display = 'none'));
          const fits = (s: number, maxLines: number) => {
            const d = display(t, s);
            el.style.fontSize = `${d.fontSize}px`;
            el.style.letterSpacing = `${d.letterSpacing}px`;
            const count = Math.round(el.offsetHeight / ((d.fontSize as number) * leading));
            return el.scrollWidth <= w + 1 && count <= maxLines && el.offsetHeight <= h;
          };
          const sizes = Array.from({length: Math.floor((max - min) / 2) + 1}, (_, i) => max - i * 2);
          const best = (n: number, floor: number) => (n <= lines ? sizes.find((s) => s >= floor && fits(s, n)) : undefined);
          setSize(best(1, max * 0.68) ?? best(2, max * 0.5) ?? best(3, min) ?? best(4, min) ?? min);
        }
      })
      .finally(finish);
    return finish;
  }, [handle, h, leading, lines, max, min, t, w]);
  return (
    <>
      <div ref={ref} aria-hidden style={{position: 'absolute', left: 0, top: 0, width: w, visibility: 'hidden', ...display(t, max), ...style}}>
        {children}
      </div>
      <div style={{width: w, textAlign: align, ...display(t, size), ...style}}>{children}</div>
      {after}
    </>
  );
};
