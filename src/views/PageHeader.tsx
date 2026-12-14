import React from 'react';

export function PageHeader({
  eyebrow,
  title,
  description,
  icon,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: React.ReactNode;
  icon: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="relative overflow-hidden rounded-3xl surface p-5 sm:p-7">
      <div className="absolute inset-0 topo-pattern opacity-70 pointer-events-none" />
      <div className="absolute -right-16 -top-20 w-72 h-72 rounded-full bg-cyan-400/10 blur-3xl pointer-events-none" />
      <div className="absolute right-40 -bottom-24 w-64 h-64 rounded-full bg-teal-400/10 blur-3xl pointer-events-none" />
      <div className="relative flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="flex items-start gap-4 min-w-0">
          <div className="hidden sm:flex w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-br from-cyan-300/25 to-teal-300/5 ring-1 ring-inset ring-cyan-200/20 items-center justify-center text-cyan-200">
            {icon}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-[0.16em] font-semibold text-cyan-300/80">{eyebrow}</div>
            <h1 className="font-display text-2xl sm:text-[30px] font-semibold text-ink-50 leading-tight mt-1">{title}</h1>
            <p className="text-sm text-ink-300 mt-1.5 max-w-2xl leading-relaxed">{description}</p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

export function Page({ children }: { children: React.ReactNode }) {
  return <div className="max-w-[1400px] mx-auto px-3 sm:px-5 lg:px-8 py-5 lg:py-7 pb-28 lg:pb-10 flex flex-col gap-5">{children}</div>;
}
