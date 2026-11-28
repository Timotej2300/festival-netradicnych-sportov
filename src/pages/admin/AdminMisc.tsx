import AdminCrud from './AdminCrud'
import { PRIORITY_OPTS, TASK_STATUS_OPTS, personLabel, useOptions } from './useOptions'

export function AdminProgram() {
  const venues = useOptions('venues', (r) => r.name)
  return (
    <AdminCrud table="program_items" title="Program festivalu" order="starts_at"
      fields={[
        { key: 'title', label: 'Názov', type: 'text', required: true },
        { key: 'starts_at', label: 'Začiatok', type: 'datetime', required: true },
        { key: 'ends_at', label: 'Koniec', type: 'datetime', required: true },
        { key: 'venue_id', label: 'Športovisko', type: 'select', options: venues },
        { key: 'status', label: 'Stav', type: 'select', required: true, options: [{ value: 'scheduled', label: 'Podľa plánu' }, { value: 'delayed', label: 'Posunuté' }, { value: 'moved', label: 'Presunuté' }, { value: 'cancelled', label: 'Zrušené' }] },
        { key: 'status_note', label: 'Poznámka k stavu (napr. kvôli počasiu)', type: 'text', col: false },
        { key: 'description', label: 'Popis', type: 'textarea', col: false },
      ]} />
  )
}

export function AdminTemplates() {
  const zones = useOptions('zones', (r) => r.name)
  return (
    <AdminCrud table="shift_templates" title="Šablóny zmien" order="name"
      fields={[
        { key: 'name', label: 'Názov', type: 'text', required: true },
        { key: 'start_time', label: 'Od', type: 'time', required: true },
        { key: 'end_time', label: 'Do', type: 'time', required: true },
        { key: 'zone_id', label: 'Zóna', type: 'select', options: zones },
        { key: 'activity', label: 'Činnosť', type: 'text' },
      ]} />
  )
}

export function AdminTasks() {
  const people = useOptions('profiles', personLabel, 'id,first_name,last_name')
  const teams = useOptions('teams', (r) => r.name)
  const zones = useOptions('zones', (r) => r.name)
  return (
    <AdminCrud table="tasks" title="Úlohy a zadania" order="created_at"
      fields={[
        { key: 'title', label: 'Názov', type: 'text', required: true },
        { key: 'priority', label: 'Priorita', type: 'select', options: PRIORITY_OPTS, required: true },
        { key: 'status', label: 'Stav', type: 'select', options: TASK_STATUS_OPTS, required: true },
        { key: 'assignee_id', label: 'Priradené osobe', type: 'select', options: people },
        { key: 'team_id', label: 'Tím', type: 'select', options: teams },
        { key: 'zone_id', label: 'Zóna', type: 'select', options: zones, col: false },
        { key: 'min_age', label: 'Min. vek', type: 'number', col: false },
        { key: 'activity', label: 'Činnosť (pre obmedzenia maloletých)', type: 'text', col: false },
        { key: 'due_at', label: 'Termín', type: 'datetime' },
        { key: 'description', label: 'Popis', type: 'textarea', col: false },
      ]} />
  )
}

export function AdminHandbook() {
  return (
    <AdminCrud table="handbook_pages" title="Príručka dobrovoľníka" order="category"
      defaults={{ updated_at: new Date().toISOString() }}
      fields={[
        { key: 'title', label: 'Názov', type: 'text', required: true },
        { key: 'category', label: 'Kategória', type: 'text', required: true },
        { key: 'sort', label: 'Poradie', type: 'number' },
        { key: 'body', label: 'Text', type: 'textarea', required: true, col: false },
      ]} />
  )
}
