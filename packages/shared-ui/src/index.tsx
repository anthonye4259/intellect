import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from 'react';

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        display: 'inline-grid',
        placeItems: 'center',
        borderRadius: Math.round(size * 0.31),
        background: 'linear-gradient(145deg, #26231f, #0d0c0b)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,.16), 0 8px 24px rgba(0,0,0,.18)',
        color: '#f4efe5',
        fontSize: Math.round(size * 0.48),
        fontWeight: 650,
        letterSpacing: '-0.08em',
        lineHeight: 1,
      }}
    >
      ◇
    </span>
  );
}

export function Button({
  children,
  variant = 'primary',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
}) {
  return (
    <button {...props} className={`ui-button ui-button--${variant} ${props.className ?? ''}`}>
      {children}
    </button>
  );
}

export function Card({ children, ...props }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div {...props} className={`ui-card ${props.className ?? ''}`}>
      {children}
    </div>
  );
}

export function Spinner({ label = 'Working' }: { label?: string }) {
  return (
    <span className="ui-spinner-wrap" role="status">
      <span className="ui-spinner" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ScoreRing({ score }: { score: number }) {
  const bounded = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <span
      className="ui-score-ring"
      aria-label={`${bounded} relevance score out of 100`}
      style={{ '--score': `${bounded * 3.6}deg` } as CSSProperties}
    >
      {bounded}
    </span>
  );
}
