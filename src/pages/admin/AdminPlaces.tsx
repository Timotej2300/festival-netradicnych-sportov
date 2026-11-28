import AdminCrud from './AdminCrud'
import CoordPicker from './CoordPicker'
import { personLabel, useOptions } from './useOptions'

const coords = [
  { key: 'lat', label: 'Šírka (lat)', type: 'number' as const, col: false },
  { key: 'lng', label: 'Dĺžka (lng)', type: 'number' as const, col: false },
]

export function AdminZones() {
  const people = useOptions('profiles', personLabel, 'id,first_name,last_name')
  return (
    <AdminCrud table="zones" title="Festivalové zóny" order="name" extra={<CoordPicker />}
      fields={[
        { key: 'name', label: 'Názov', type: 'text', required: true },
        { key: 'capacity', label: 'Kapacita', type: 'number' },
        { key: 'responsible_id', label: 'Zodpovedná osoba', type: 'select', options: people },
        { key: 'description', label: 'Popis', type: 'textarea', col: false },
        ...coords,
      ]} />
  )
}

export function AdminVenues() {
  const people = useOptions('profiles', personLabel, 'id,first_name,last_name')
  const zones = useOptions('zones', (r) => r.name)
  return (
    <AdminCrud table="venues" title="Športoviská" order="name" extra={<CoordPicker />}
      fields={[
        { key: 'name', label: 'Názov', type: 'text', required: true },
        { key: 'sport', label: 'Šport', type: 'text' },
        { key: 'zone_id', label: 'Zóna', type: 'select', options: zones },
        { key: 'capacity', label: 'Kapacita', type: 'number' },
        { key: 'responsible_id', label: 'Zodpovedná osoba', type: 'select', options: people },
        { key: 'description', label: 'Popis', type: 'textarea', col: false },
        ...coords,
      ]} />
  )
}

const POINT_KINDS = [
  ['info', 'Informácie'], ['wc', 'WC'], ['food', 'Občerstvenie'], ['water', 'Voda'], ['first_aid', 'Prvá pomoc'],
  ['entrance', 'Vstup'], ['parking', 'Parkovisko'], ['sos', 'SOS'], ['other', 'Iné'],
].map(([value, label]) => ({ value, label }))

export function AdminPoints() {
  return (
    <AdminCrud table="map_points" title="Body záujmu" order="name" extra={<CoordPicker />}
      fields={[
        { key: 'name', label: 'Názov', type: 'text', required: true },
        { key: 'kind', label: 'Typ', type: 'select', options: POINT_KINDS, required: true },
        { key: 'lat', label: 'Šírka (lat)', type: 'number', required: true },
        { key: 'lng', label: 'Dĺžka (lng)', type: 'number', required: true },
        { key: 'description', label: 'Popis', type: 'textarea', col: false },
      ]} />
  )
}
