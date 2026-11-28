import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import AdminCrud from './AdminCrud'
import { personLabel, useOptions } from './useOptions'
import { ErrorNote } from '../../components/ui'

interface Item { id: string; name: string }
interface Loan { id: string; qty: number; issued_at: string; inventory_items: { name: string } | null; profiles: { first_name: string; last_name: string } | null }

function Loans() {
  const { edition } = useAuth()
  const [items, setItems] = useState<Item[]>([])
  const [loans, setLoans] = useState<Loan[]>([])
  const [f, setF] = useState({ item: '', person: '', qty: '1' })
  const [error, setError] = useState<string | null>(null)
  const people = useOptions('profiles', personLabel, 'id,first_name,last_name')

  const load = useCallback(async () => {
    const [i, l] = await Promise.all([
      supabase.from('inventory_items').select('id,name').order('name'),
      supabase.from('inventory_loans').select('id,qty,issued_at,inventory_items(name),profiles(first_name,last_name)').is('returned_at', null).order('issued_at', { ascending: false }),
    ])
    setItems((i.data as Item[]) ?? []); setLoans((l.data as unknown as Loan[]) ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  async function issue(e: FormEvent) {
    e.preventDefault(); setError(null)
    const { data: u } = await supabase.auth.getUser()
    const { error: er } = await supabase.from('inventory_loans').insert({ edition_id: edition!.id, item_id: f.item, profile_id: f.person, qty: Number(f.qty), issued_by: u.user?.id })
    if (er) setError(er.message); else { setF({ ...f, qty: '1' }); await load() }
  }
  async function giveBack(id: string) {
    await supabase.from('inventory_loans').update({ returned_at: new Date().toISOString() }).eq('id', id); await load()
  }

  return (
    <div className="space-y-4">
      <form onSubmit={issue} className="glass space-y-3 rounded-3xl p-5">
        <div className="label">Výdaj vybavenia</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <select className="input appearance-none" required value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })}><option value="" className="text-black">Položka…</option>{items.map((i) => <option key={i.id} value={i.id} className="text-black">{i.name}</option>)}</select>
          <select className="input appearance-none" required value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })}><option value="" className="text-black">Komu…</option>{people.map((p) => <option key={p.value} value={p.value} className="text-black">{p.label}</option>)}</select>
          <input className="input" type="number" min={1} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
        </div>
        <ErrorNote text={error} />
        <button className="btn-primary">Vydať</button>
      </form>
      {!!loans.length && (
        <div className="glass overflow-x-auto rounded-3xl">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-white/50"><tr><th className="p-4">Položka</th><th>Kus</th><th>Komu</th><th>Vydané</th><th /></tr></thead>
            <tbody>{loans.map((l) => (
              <tr key={l.id} className="border-t border-white/10"><td className="p-4 font-semibold">{l.inventory_items?.name}</td><td>{l.qty}</td><td>{l.profiles?.last_name} {l.profiles?.first_name}</td><td>{new Date(l.issued_at).toLocaleString('sk-SK', { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td className="pr-4 text-right"><button className="rounded-lg bg-lime px-3 py-1 font-semibold text-ink" onClick={() => void giveBack(l.id)}>Vrátené</button></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function AdminInventory() {
  const zones = useOptions('zones', (r) => r.name)
  const people = useOptions('profiles', personLabel, 'id,first_name,last_name')
  return (
    <AdminCrud table="inventory_items" title="Inventár a vybavenie" order="name" extra={<Loans />}
      fields={[
        { key: 'name', label: 'Názov', type: 'text', required: true },
        { key: 'category', label: 'Kategória', type: 'text' },
        { key: 'total_qty', label: 'Počet kusov', type: 'number', required: true },
        { key: 'status', label: 'Stav', type: 'select', required: true, options: [{ value: 'ok', label: 'V poriadku' }, { value: 'damaged', label: 'Poškodené' }, { value: 'repair', label: 'V oprave' }, { value: 'lost', label: 'Stratené' }] },
        { key: 'zone_id', label: 'Zóna', type: 'select', options: zones },
        { key: 'responsible_id', label: 'Zodpovedná osoba', type: 'select', options: people, col: false },
        { key: 'note', label: 'Poznámka', type: 'text', col: false },
      ]} />
  )
}
