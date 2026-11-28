import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useData } from '../lib/useData'
import { Card, Pill } from '../components/ui'

interface Item { id: string; name: string; category: string | null; total_qty: number; status: string; zones: { name: string } | null }
interface Loan { id: string; item_id: string; qty: number; issued_at: string; inventory_items: { name: string } | null }

const ST: Record<string, { l: string; t: 'ok' | 'warn' | 'bad' }> = {
  ok: { l: 'V poriadku', t: 'ok' }, damaged: { l: 'Poškodené', t: 'warn' }, repair: { l: 'V oprave', t: 'warn' }, lost: { l: 'Stratené', t: 'bad' },
}

// Dobrovoľník vidí vybavenie a to, čo má sám vydané. Výdaj a vrátenie robí organizátor.
export default function InventoryPage() {
  const { profile } = useAuth()
  const items = useData<Item[]>('inventory', async () => {
    const { data, error } = await supabase.from('inventory_items').select('id,name,category,total_qty,status,zones(name)').order('name')
    if (error) throw error
    return (data as unknown as Item[]) ?? []
  })
  const loans = useData<Loan[]>('my-loans', async () => {
    const { data, error } = await supabase.from('inventory_loans').select('id,item_id,qty,issued_at,inventory_items(name)').eq('profile_id', profile!.id).is('returned_at', null)
    if (error) throw error
    return (data as unknown as Loan[]) ?? []
  })

  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Inventár</h1>
      {!!loans.data?.length && (
        <Card strong>
          <div className="label">Mám vydané</div>
          <ul className="space-y-1">{loans.data.map((l) => <li key={l.id} className="flex justify-between"><span>{l.inventory_items?.name}</span><b>{l.qty}×</b></li>)}</ul>
          <p className="mt-2 text-xs text-white/50">Vrátenie potvrdzuje organizátor.</p>
        </Card>
      )}
      <section className="space-y-2">
        <h2 className="label">Vybavenie</h2>
        {items.data?.map((i) => (
          <Card key={i.id} className="!p-4">
            <div className="flex items-start justify-between gap-3"><div className="font-semibold">{i.name}</div><Pill tone={ST[i.status].t}>{ST[i.status].l}</Pill></div>
            <div className="text-sm text-white/60">{i.total_qty} ks{i.zones?.name && ` · ${i.zones.name}`}{i.category && ` · ${i.category}`}</div>
          </Card>
        ))}
        {items.data?.length === 0 && <Card>Inventár je prázdny.</Card>}
      </section>
    </div>
  )
}
