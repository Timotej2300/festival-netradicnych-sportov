import type { ReactNode, InputHTMLAttributes, SelectHTMLAttributes } from 'react'

export function LiveDot({ label = 'LIVE' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-1 text-[11px] font-bold tracking-widest text-red-300">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-live rounded-full bg-red-500" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
      </span>
      {label}
    </span>
  )
}

export function Card({ children, className = '', strong = false }: { children: ReactNode; className?: string; strong?: boolean }) {
  return <div className={`${strong ? 'glass-strong' : 'glass'} rounded-3xl p-5 animate-rise ${className}`}>{children}</div>
}

export function Field({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" {...p} />
    </label>
  )
}

export function SelectField({ label, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select className="input appearance-none" {...p}>{children}</select>
    </label>
  )
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null
  return <p className="rounded-2xl border border-red-400/30 bg-red-500/15 px-4 py-3 text-sm text-red-200">{text}</p>
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'bad' }) {
  const t = {
    neutral: 'bg-white/10 text-white/80',
    ok: 'bg-lime/20 text-lime',
    warn: 'bg-amber-400/20 text-amber-300',
    bad: 'bg-red-500/20 text-red-300',
  }[tone]
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${t}`}>{children}</span>
}

export function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className="leading-none">
      <div className={`display text-lime ${small ? 'text-xl' : 'text-5xl'}`}>Festival</div>
      <div className={`display text-white ${small ? 'text-sm' : 'text-2xl'}`}>netradičných športov</div>
    </div>
  )
}
