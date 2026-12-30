import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Lane } from '../domain/model.ts';

const iconPaths = {
  mark: 'M12 2 22 12 12 22 2 12 12 2Zm0 4 6 6-6 6-6-6 6-6Zm0 3v6m-3-3h6',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  down: 'M12 4v15m-6-6 6 6 6-6',
  grid: 'M3 4h7v7H3zm11 0h7v7h-7zM3 15h7v5H3zm11 0h7v5h-7z',
  focus: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 12h8m-4-4v8',
  motion: 'M2 12h5l3-7 4 14 3-7h5',
  undo: 'M8 8H3m0 0 5-5M3 8h10a7 7 0 0 1 0 14h-3',
  reset: 'M20 9a8 8 0 1 0 0 6M20 4v5h-5',
  close: 'm6 6 12 12M6 18 18 6',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v6m0-10v1',
  bolt: 'M13 2 5 14h6l-1 8 9-12h-7l1-8Z',
  chevron: 'm6 9 6 6 6-6',
  filter: 'M4 6h16M7 12h10m-7 6h4',
  compass: 'M12 2 22 12 12 22 2 12 12 2Zm4 6-2.5 5.5L8 16l2.5-5.5L16 8Z',
  ring: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2v8m0 0 7 4m-7-4-7 4',
};

export const lanePaths: Record<Lane, string> = {
  对抗路: 'M4 19 18 5l2-1-1 3L5 21m0-2 2 2M7 8l9 9m1-3 3 3m-4 1 3 3M4 4l4 1-3 3-1-4Z',
  打野: 'm12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7L12 3Zm0 5 4 4-4 4-4-4 4-4Z',
  中路: 'M12 2 20 12l-8 10-8-10L12 2Zm0 5 4 5-4 5-4-5 4-5Z',
  发育路: 'M4 18 20 4m-8 0h8v8M3 11l10 10m-8 0 4-4',
  游走: 'M12 3 20 7v6c0 3-3.5 6.2-8 8-4.5-1.8-8-5-8-8V7l8-4Zm0 6v8m-4-4h8',
};

type IconName = keyof typeof iconPaths;
export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={iconPaths[name]} />
    </svg>
  );
}

export function LaneIcon({ lane, size = 18 }: { lane: Lane; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={lanePaths[lane]} />
    </svg>
  );
}

export function useCurrent<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => { ref.current = value; });
  return ref;
}

export function activate(event: KeyboardEvent, run: () => void) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  run();
}

export function Segments<T extends string>({
  options, value, onChange, label, className = '',
}: {
  options: Array<{ value: T; label: string; title?: string }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={'segments ' + className} role="group" aria-label={label}>
      {options.map((option) => (
        <button type="button" key={option.value} aria-pressed={option.value === value} title={option.title}
          onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function StageHeading({ number, title, id, children }: {
  number: string; title: string; id: string; children?: ReactNode;
}) {
  return (
    <header className="stage-heading">
      <div>
        <div className="stage-kicker" aria-hidden="true"><span>{number}</span><i /></div>
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </header>
  );
}

export function HeroBadge({ name, className = '' }: { name: string; className?: string }) {
  return <span className={'hero-badge ' + className} aria-hidden="true"><span>{name[0]}</span></span>;
}

export type Tip = { x: number; y: number; title: string; lines: string[]; heroName?: string };

export function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  const x = Math.max(8, Math.min(tip.x + 14, window.innerWidth - 244));
  const y = Math.max(8, Math.min(tip.y + 14, window.innerHeight - (tip.heroName ? 66 : 44) - tip.lines.length * 21));
  return createPortal(
    <div className="tooltip" style={{ left: x, top: y }} role="tooltip">
      {tip.heroName
        ? <div className="tooltip-hero"><HeroBadge name={tip.heroName} /><strong>{tip.title}</strong></div>
        : <strong>{tip.title}</strong>}
      {tip.lines.map((line) => <span key={line}>{line}</span>)}
    </div>,
    document.body,
  );
}
