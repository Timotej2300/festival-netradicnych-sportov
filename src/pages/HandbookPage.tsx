import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useData } from '../lib/useData'
import { Card, Pill } from '../components/ui'

interface Page { id: string; title: string; category: string; body: string; sort: number }

// Príručka sa po prvom načítaní uloží do IndexedDB a je dostupná aj bez signálu.
export default function HandbookPage() {
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const { data, offline, loading } = useData<Page[]>('handbook', async () => {
    const { data, error } = await supabase.from('handbook_pages').select('id,title,category,body,sort').order('category').order('sort')
    if (error) throw error
    return data ?? []
  })

  const pages = (data ?? []).filter((p) => `${p.title} ${p.body}`.toLowerCase().includes(q.toLowerCase()))
  const cats = [...new Set(pages.map((p) => p.category))]
  const cur = pages.find((p) => p.id === open)

  if (cur) {
    return (
      <div className="space-y-4">
        <button className="text-lime" onClick={() => setOpen(null)}>‹ Späť</button>
        <Card strong>
          <h1 className="display text-4xl">{cur.title}</h1>
          <div className="mt-4 whitespace-pre-wrap leading-relaxed text-white/90">{cur.body}</div>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Príručka</h1>
      {offline && <Pill tone="warn">Offline – uložená verzia</Pill>}
      <input className="input" placeholder="Hľadať…" value={q} onChange={(e) => setQ(e.target.value)} />
      {cats.map((c) => (
        <section key={c} className="space-y-2">
          <h2 className="label">{c}</h2>
          {pages.filter((p) => p.category === c).map((p) => (
            <button key={p.id} onClick={() => setOpen(p.id)} className="glass flex w-full items-center justify-between rounded-2xl p-4 text-left transition active:scale-[.98]">
              <span className="font-semibold">{p.title}</span><span className="text-lime">›</span>
            </button>
          ))}
        </section>
      ))}
      {!loading && pages.length === 0 && <Card>Nič sa nenašlo.</Card>}
    </div>
  )
}
