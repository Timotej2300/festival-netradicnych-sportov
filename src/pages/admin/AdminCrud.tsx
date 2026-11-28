import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { ErrorNote } from '../../components/ui'

export interface Opt { value: string; label: string }
export interface FieldDef {
  key: string
  label: string
  type: 'text' | 'number' | 'datetime' | 'time' | 'select' | 'textarea'
  options?: Opt[]
  required?: boolean
  /** zobraziť v tabuľke */
  col?: boolean
}

interface Props {
  table: string
  title: string
  fields: FieldDef[]
  order?: string
  select?: string
  extra?: ReactNode
  /** Doplní hodnoty pred uložením (napr. súradnice z mapy). */
  defaults?: Record<string, unknown>
  render?: (row: Record<string, unknown>, key: string) => ReactNode
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Univerzálny editor záznamov ročníka (zóny, športoviská, program, úlohy, inventár, príručka…).
export default function AdminCrud({ table, title, fields, order = 'created_at', select = '*', extra, defaults, render }: Props) {
  const { edition } = useAuth()
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [form, setForm] = useState<Record<string, string>>({})
  const [editId, setEditId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from(table).select(select).order(order)
    if (e) setError(e.message)
    setRows((data as unknown as Record<string, unknown>[]) ?? [])
  }, [table, select, order])
  useEffect(() => { void load() }, [load])

  function toPayload() {
    const out: Record<string, unknown> = { ...(defaults ?? {}) }
    for (const f of fields) {
      const v = form[f.key] ?? ''
      if (v === '') { out[f.key] = null; continue }
      out[f.key] = f.type === 'number' ? Number(v) : f.type === 'datetime' ? new Date(v).toISOString() : v
    }
    return out
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    const payload = toPayload()
    const res = editId
      ? await supabase.from(table).update(payload).eq('id', editId)
      : await supabase.from(table).insert({ ...payload, edition_id: edition!.id })
    if (res.error) { setError(res.error.code === '23505' ? 'Taký záznam už existuje.' : res.error.message); return }
    setForm({}); setEditId(null); await load()
  }

  function edit(r: Record<string, unknown>) {
    const f: Record<string, string> = {}
    fields.forEach((d) => {
      const v = r[d.key]
      f[d.key] = v == null ? '' : d.type === 'datetime' ? toLocalInput(String(v)) : d.type === 'time' ? String(v).slice(0, 5) : String(v)
    })
    setForm(f); setEditId(String(r.id)); window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function remove(id: string) {
    if (!confirm('Naozaj odstrániť?')) return
    const { error: e } = await supabase.from(table).delete().eq('id', id)
    if (e) setError(e.message); else await load()
  }

  const cell = (r: Record<string, unknown>, f: FieldDef) => {
    if (render) { const x = render(r, f.key); if (x !== undefined) return x }
    const v = r[f.key]
    if (v == null || v === '') return '—'
    if (f.type === 'datetime') return new Date(String(v)).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short' })
    if (f.type === 'select') return f.options?.find((o) => o.value === v)?.label ?? String(v)
    if (f.type === 'time') return String(v).slice(0, 5)
    return String(v).length > 60 ? String(v).slice(0, 60) + '…' : String(v)
  }

  return (
    <div className="space-y-5">
      <h1 className="display text-5xl">{title}</h1>
      {extra}
      <form onSubmit={submit} className="glass space-y-3 rounded-3xl p-5">
        <div className="label">{editId ? 'Úprava záznamu' : 'Nový záznam'}</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map((f) => (
            <label key={f.key} className={`block ${f.type === 'textarea' ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
              <span className="label">{f.label}</span>
              {f.type === 'select' ? (
                <select className="input appearance-none" value={form[f.key] ?? ''} required={f.required} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                  <option value="" className="text-black">—</option>
                  {f.options?.map((o) => <option key={o.value} value={o.value} className="text-black">{o.label}</option>)}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea className="input min-h-28" value={form[f.key] ?? ''} required={f.required} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              ) : (
                <input className="input" type={f.type === 'datetime' ? 'datetime-local' : f.type} step={f.type === 'number' ? 'any' : undefined}
                  value={form[f.key] ?? ''} required={f.required} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
            </label>
          ))}
        </div>
        <ErrorNote text={error} />
        <div className="flex gap-2">
          <button className="btn-primary">{editId ? 'Uložiť zmeny' : 'Pridať'}</button>
          {editId && <button type="button" className="btn-glass" onClick={() => { setEditId(null); setForm({}) }}>Zrušiť úpravu</button>}
        </div>
      </form>

      <div className="glass overflow-x-auto rounded-3xl">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-white/50">
            <tr>{fields.filter((f) => f.col !== false).map((f) => <th key={f.key} className="p-4">{f.label}</th>)}<th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="border-t border-white/10">
                {fields.filter((f) => f.col !== false).map((f, i) => <td key={f.key} className={`p-4 ${i === 0 ? 'font-semibold' : 'text-white/80'}`}>{cell(r, f)}</td>)}
                <td className="space-x-2 whitespace-nowrap pr-4 text-right">
                  <button className="rounded-lg bg-white/10 px-3 py-1" onClick={() => edit(r)}>Upraviť</button>
                  <button className="rounded-lg bg-white/10 px-3 py-1 hover:text-red-300" onClick={() => void remove(String(r.id))}>Zmazať</button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td className="p-6 text-white/50" colSpan={fields.length + 1}>Zatiaľ nič.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
