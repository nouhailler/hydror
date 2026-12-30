import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ---------------------------------------------------------------------------
// Boutons
// ---------------------------------------------------------------------------
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'text-abyss-950 font-semibold bg-gradient-to-r from-cyan-300 via-cyan-400 to-teal-300 shadow-[0_8px_24px_-8px_rgb(34_211_238/0.65)] hover:brightness-110 hover:shadow-[0_10px_30px_-8px_rgb(34_211_238/0.8)]',
  secondary:
    'text-ink-100 bg-white/[0.05] border border-white/10 hover:bg-white/[0.09] hover:border-white/20',
  subtle: 'text-cyan-200 bg-cyan-400/10 border border-cyan-300/20 hover:bg-cyan-400/15',
  ghost: 'text-ink-300 hover:text-ink-50 hover:bg-white/[0.06]',
  danger: 'text-rose-100 bg-rose-500/15 border border-rose-400/30 hover:bg-rose-500/25',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-[15px] gap-2.5 rounded-xl',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: React.ReactNode;
}) {
  return (
    <button
      {...props}
      className={cx(
        'inline-flex items-center justify-center font-medium whitespace-nowrap transition-all duration-200 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        className,
      )}
    >
      {icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  active,
  className,
  children,
  tone = 'default',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean; tone?: 'default' | 'amber' }) {
  return (
    <button
      {...props}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        'inline-flex items-center justify-center w-10 h-10 rounded-xl transition-all duration-200 active:scale-95',
        active
          ? tone === 'amber'
            ? 'bg-amber-300 text-abyss-950 shadow-[0_6px_20px_-6px_rgb(252_211_77/0.7)]'
            : 'bg-cyan-300 text-abyss-950 shadow-[0_6px_20px_-6px_rgb(34_211_238/0.7)]'
          : 'text-ink-200 hover:text-white hover:bg-white/[0.08]',
        className,
      )}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------
export type Tone = 'cyan' | 'teal' | 'amber' | 'rose' | 'slate' | 'lime' | 'sky' | 'violet';

const TONES: Record<Tone, string> = {
  cyan: 'bg-cyan-400/12 text-cyan-200 ring-cyan-300/25',
  teal: 'bg-teal-400/12 text-teal-200 ring-teal-300/25',
  amber: 'bg-amber-400/12 text-amber-200 ring-amber-300/25',
  rose: 'bg-rose-500/14 text-rose-200 ring-rose-300/30',
  slate: 'bg-white/[0.06] text-ink-200 ring-white/10',
  lime: 'bg-lime-400/12 text-lime-200 ring-lime-300/25',
  sky: 'bg-sky-400/12 text-sky-200 ring-sky-300/25',
  violet: 'bg-violet-400/12 text-violet-200 ring-violet-300/25',
};

export function Badge({
  tone = 'slate',
  dot,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current animate-shimmer" />}
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Cartes et titres
// ---------------------------------------------------------------------------
export function Card({
  className,
  children,
  as: As = 'section',
  ...rest
}: React.HTMLAttributes<HTMLElement> & { as?: 'section' | 'div' | 'article' }) {
  return (
    <As {...rest} className={cx('surface rounded-2xl', className)}>
      {children}
    </As>
  );
}

export function CardHeader({
  icon,
  title,
  subtitle,
  actions,
  accent = 'cyan',
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  accent?: Tone;
}) {
  const accentBg: Record<Tone, string> = {
    cyan: 'from-cyan-400/25 to-cyan-400/5 text-cyan-200',
    teal: 'from-teal-400/25 to-teal-400/5 text-teal-200',
    amber: 'from-amber-400/25 to-amber-400/5 text-amber-200',
    rose: 'from-rose-400/25 to-rose-400/5 text-rose-200',
    slate: 'from-white/15 to-white/5 text-ink-200',
    lime: 'from-lime-400/25 to-lime-400/5 text-lime-200',
    sky: 'from-sky-400/25 to-sky-400/5 text-sky-200',
    violet: 'from-violet-400/25 to-violet-400/5 text-violet-200',
  };
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <div
            className={cx(
              'w-9 h-9 shrink-0 rounded-xl bg-gradient-to-br ring-1 ring-inset ring-white/10 flex items-center justify-center',
              accentBg[accent],
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-semibold text-ink-50 leading-tight">{title}</h3>
          {subtitle && <p className="text-xs text-ink-400 mt-0.5 leading-snug">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cx('text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400', className)}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Indicateur chiffré
// ---------------------------------------------------------------------------
export function Stat({
  label,
  value,
  unit,
  hint,
  icon,
  accent = 'cyan',
  className,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: Tone;
  className?: string;
}) {
  const bar: Record<Tone, string> = {
    cyan: 'from-cyan-300 to-cyan-500',
    teal: 'from-teal-300 to-teal-500',
    amber: 'from-amber-200 to-amber-400',
    rose: 'from-rose-300 to-rose-500',
    slate: 'from-slate-300 to-slate-500',
    lime: 'from-lime-200 to-lime-400',
    sky: 'from-sky-300 to-sky-500',
    violet: 'from-violet-300 to-violet-500',
  };
  const iconTone: Record<Tone, string> = {
    cyan: 'text-cyan-300',
    teal: 'text-teal-300',
    amber: 'text-amber-300',
    rose: 'text-rose-300',
    slate: 'text-ink-300',
    lime: 'text-lime-300',
    sky: 'text-sky-300',
    violet: 'text-violet-300',
  };
  return (
    <div className={cx('relative surface rounded-2xl p-3.5 overflow-hidden', className)}>
      <div className={cx('absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-gradient-to-b', bar[accent])} />
      <div className="flex items-center justify-between gap-2 pl-1.5">
        <span className="text-[11px] font-medium text-ink-400 truncate">{label}</span>
        {icon && <span className={cx('shrink-0', iconTone[accent])}>{icon}</span>}
      </div>
      <div className="flex items-baseline gap-1 mt-1.5 pl-1.5">
        <span className="font-display text-[22px] font-semibold text-ink-50 tabular leading-none">{value}</span>
        {unit && <span className="text-xs text-ink-400 font-medium">{unit}</span>}
      </div>
      {hint && <div className="text-[11px] text-ink-400 mt-1.5 pl-1.5 leading-snug">{hint}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Contrôles
// ---------------------------------------------------------------------------
export function Switch({
  checked,
  onChange,
  label,
  accent = '#22d3ee',
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  accent?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-[22px] w-[38px] shrink-0 items-center rounded-full transition-colors duration-200',
        checked ? '' : 'bg-white/10',
      )}
      style={checked ? { background: accent } : undefined}
    >
      <span
        className={cx(
          'inline-block h-[16px] w-[16px] rounded-full bg-white shadow-md transition-transform duration-200',
          checked ? 'translate-x-[19px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  accent = '#22d3ee',
  label,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  accent?: string;
  label: string;
  className?: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      className={cx('range', className)}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ ['--fill' as string]: `${fill}%`, ['--accent' as string]: accent }}
    />
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  className,
}: {
  value: T;
  /** demoId : identifiant de démonstration (data-demo-id) pour les tutoriels vidéo, sans effet sur le comportement. */
  options: { value: T; label: React.ReactNode; icon?: React.ReactNode; demoId?: string }[];
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}) {
  return (
    <div className={cx('inline-flex p-1 rounded-xl bg-black/25 ring-1 ring-inset ring-white/[0.07]', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={active}
            data-demo-id={o.demoId}
            className={cx(
              'relative flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors',
              size === 'sm' ? 'h-7 px-2.5 text-[11px]' : 'h-8 px-3 text-xs',
              active ? 'text-abyss-950' : 'text-ink-300 hover:text-ink-50',
            )}
          >
            {active && (
              <motion.span
                layoutId={undefined}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-cyan-200 to-teal-200 shadow"
                initial={false}
              />
            )}
            <span className="relative inline-flex items-center gap-1.5">
              {o.icon}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center h-5 min-w-5 px-1.5 rounded-md bg-white/[0.07] ring-1 ring-inset ring-white/10 text-[10px] font-mono text-ink-300">
      {children}
    </kbd>
  );
}

export function ProgressBar({ value, color, className }: { value: number; color: string; className?: string }) {
  return (
    <div className={cx('h-1.5 rounded-full bg-white/[0.07] overflow-hidden', className)}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={false}
        animate={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Fenêtres modales et panneaux latéraux
// ---------------------------------------------------------------------------
export function useEscape(active: boolean, onEscape: () => void) {
  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onEscape();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [active, onEscape]);
}

export function Modal({
  open,
  onClose,
  children,
  className,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  useEscape(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="absolute inset-0 bg-abyss-950/70 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className={cx(
              'relative glass w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl overflow-hidden',
              className,
            )}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Drawer({
  open,
  onClose,
  children,
  side = 'right',
  className,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  side?: 'right' | 'left';
  className?: string;
}) {
  useEscape(open, onClose);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-abyss-950/60 backdrop-blur-[2px]" onClick={onClose} />
          <motion.aside
            className={cx(
              'absolute top-0 bottom-0 w-full sm:w-[440px] glass flex flex-col',
              side === 'right' ? 'right-0 sm:rounded-l-3xl' : 'left-0 sm:rounded-r-3xl',
              className,
            )}
            initial={{ x: side === 'right' ? '100%' : '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: side === 'right' ? '100%' : '-100%' }}
            transition={{ type: 'spring', stiffness: 280, damping: 32 }}
          >
            {children}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function CloseButton({ onClick, label = 'Fermer' }: { onClick: () => void; label?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      className="w-9 h-9 shrink-0 rounded-xl text-ink-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center transition-colors"
    >
      <X className="w-[18px] h-[18px]" />
    </button>
  );
}

// ---------------------------------------------------------------------------
// Formatage
// ---------------------------------------------------------------------------
const nf = (d: number) => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmt = (v: number, digits = 0) => nf(digits).format(v);
export const fmtSigned = (v: number, digits = 0) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(digits).format(Math.abs(v));

/**
 * Arrondi à n chiffres significatifs : évite d'afficher une précision que les
 * données d'entrée (synthétiques, méthodes empiriques) ne permettent pas.
 */
export const roundSig = (v: number, n = 2) => {
  if (!Number.isFinite(v) || v === 0) return v;
  const p = Math.pow(10, n - Math.ceil(Math.log10(Math.abs(v))));
  return Math.round(v * p) / p;
};
