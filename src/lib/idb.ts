// IndexedDB: základ pre offline dáta (príručka, mapa, fronta akcií) – využije sa vo Fáze 2.
// Osobné údaje sa sem zámerne neukladajú; pri odhlásení sa všetko zmaže.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'

interface FnsDB extends DBSchema {
  kv: { key: string; value: unknown }
  outbox: { key: number; value: { action: string; payload: unknown; createdAt: number }; autoIncrement: true }
}

let dbp: Promise<IDBPDatabase<FnsDB>> | null = null

function db() {
  dbp ??= openDB<FnsDB>('fns', 1, {
    upgrade(d) {
      d.createObjectStore('kv')
      d.createObjectStore('outbox', { autoIncrement: true })
    },
  })
  return dbp
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get('kv', key)) as T | undefined
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put('kv', value, key)
}
export async function queueAction(action: string, payload: unknown) {
  await (await db()).add('outbox', { action, payload, createdAt: Date.now() })
}
export async function clearAllLocal() {
  const d = await db()
  await d.clear('kv')
  await d.clear('outbox')
  if ('caches' in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map((k) => caches.delete(k)))
  }
}
