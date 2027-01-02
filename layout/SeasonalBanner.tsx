import React, { useEffect, useState } from 'react';
import { SEASONAL_THEMES, seasonalThemeAt, type SeasonalThemeId } from '../utils/seasonalTheme';

function useViewportWidth(): number {
  const [width, setWidth] = useState<number>(() =>
    typeof document !== 'undefined' ? Math.max(320, document.documentElement.clientWidth || 1024) : 1024
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setWidth(Math.max(320, document.documentElement.clientWidth || 1024));
      }, 200);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return width;
}

export const SeasonalBanner: React.FC = () => {
  const [theme, setTheme] = useState<SeasonalThemeId | null>(() => seasonalThemeAt(new Date()));
  const width = useViewportWidth();

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = seasonalThemeAt(new Date());
      setTheme((prev) => (prev === next ? prev : next));
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  if (!theme) return null;

  const cfg = SEASONAL_THEMES[theme];
  const swags = Math.max(2, Math.round(width / 130));
  const colors = cfg.colors;

  if (cfg.motif === 'confetti') {
    const count = Math.max(14, Math.round(width / 24));
    return (
      <div className="cf-seasonal-strip shrink-0 w-full h-7 bg-slate-950 text-slate-400 overflow-hidden pointer-events-none select-none" aria-hidden="true">
        <svg width={width} height={28} viewBox={`0 0 ${width} 28`} className="block w-full h-full">
          {Array.from({ length: count }, (_, i) => {
            const x = ((i + 0.5) * width) / count;
            const y = 6 + ((i * 7) % 14);
            const c = colors[i % colors.length];
            const cls = `cf-s-float b${(i % 3) + 1}`;
            if (i % 3 === 0) {
              return (
                <rect
                  key={i}
                  className={cls}
                  x={x - 4}
                  y={y - 2}
                  width={8}
                  height={4}
                  rx={1.5}
                  fill={c}
                  transform={`rotate(${(i * 29) % 50} ${x.toFixed(1)} ${y.toFixed(1)})`}
                />
              );
            }
            if (i % 3 === 1) {
              return (
                <polygon
                  key={i}
                  className={cls}
                  points={`${x},${y - 4.2} ${x + 3.8},${y} ${x},${y + 4.2} ${x - 3.8},${y}`}
                  fill={c}
                />
              );
            }
            return <circle key={i} className={cls} cx={x} cy={y} r={3.2} fill={c} />;
          })}
        </svg>
      </div>
    );
  }

  let wire = '';
  const nodes: React.ReactNode[] = [];
  let n = 0;

  for (let s = 0; s < swags; s++) {
    const x0 = (s * width) / swags;
    const x1 = ((s + 1) * width) / swags;
    const xm = (x0 + x1) / 2;
    wire += `M${x0.toFixed(1)},1 Q${xm.toFixed(1)},23 ${x1.toFixed(1)},1 `;
    for (let i = 1; i < 6; i++, n++) {
      const t = i / 6;
      const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * xm + t * t * x1;
      const y = (1 - t) * (1 - t) + 2 * (1 - t) * t * 23 + t * t;
      const c = colors[n % colors.length];
      const phase = n % 2 ? 'b2' : 'b1';

      if (cfg.motif === 'flags') {
        nodes.push(
          <polygon
            key={n}
            className={`cf-s-sway ${phase}`}
            points={`${x - 5},${y} ${x + 5},${y} ${x + 5},${y + 10} ${x},${y + 6.8} ${x - 5},${y + 10}`}
            fill={c}
          />
        );
      } else if (cfg.motif === 'eggs') {
        nodes.push(
          <g key={n} className={`cf-s-sway ${phase}`}>
            <line x1={x} y1={y} x2={x} y2={y + 3} stroke="currentColor" strokeWidth={1.3} opacity={0.5} />
            <ellipse cx={x} cy={y + 7.5} rx={3.8} ry={5} fill={c} />
            <line x1={x - 3.2} y1={y + 7.5} x2={x + 3.2} y2={y + 7.5} stroke="#ffffff" strokeWidth={1.2} opacity={0.65} />
          </g>
        );
      } else if (cfg.motif === 'hearts') {
        const cy = y + 7.5;
        nodes.push(
          <g key={n}>
            <line x1={x} y1={y} x2={x} y2={y + 3.5} stroke="currentColor" strokeWidth={1.3} opacity={0.5} />
            <path
              className={`cf-s-pulse ${phase}`}
              d={`M${x},${cy + 4} C${x - 6},${cy + 0.5} ${x - 5},${cy - 4.5} ${x},${cy - 1.2} C${x + 5},${cy - 4.5} ${x + 6},${cy + 0.5} ${x},${cy + 4} Z`}
              fill={c}
            />
          </g>
        );
      } else if (cfg.motif === 'stars') {
        const cy = y + 8;
        nodes.push(
          <g key={n}>
            <line x1={x} y1={y} x2={x} y2={y + 3.5} stroke="currentColor" strokeWidth={1.3} opacity={0.5} />
            <circle className={`cf-s-glow ${phase}`} cx={x} cy={cy} r={7.5} fill={c} />
            <polygon
              className={`cf-s-twinkle ${phase}`}
              points={`${x},${cy - 5} ${x + 1.6},${cy - 1.6} ${x + 5},${cy} ${x + 1.6},${cy + 1.6} ${x},${cy + 5} ${x - 1.6},${cy + 1.6} ${x - 5},${cy} ${x - 1.6},${cy - 1.6}`}
              fill={c}
            />
          </g>
        );
      } else {
        nodes.push(
          <g key={n}>
            <line x1={x} y1={y} x2={x} y2={y + 4.5} stroke="currentColor" strokeWidth={1.5} opacity={0.55} />
            <circle className={`cf-s-glow ${phase}`} cx={x} cy={y + 8.5} r={8.5} fill={c} />
            <circle className={`cf-s-twinkle ${phase}`} cx={x} cy={y + 8.5} r={4.2} fill={c} />
          </g>
        );
      }
    }
  }

  return (
    <div className="cf-seasonal-strip shrink-0 w-full h-7 bg-slate-950 text-slate-400 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <svg width={width} height={28} viewBox={`0 0 ${width} 28`} className="block w-full h-full">
        <path d={wire} fill="none" stroke="currentColor" strokeWidth={1.5} opacity={0.55} />
        {nodes}
      </svg>
    </div>
  );
};
