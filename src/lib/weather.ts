// Počasie: Open-Meteo (bezplatné, bez API kľúča). Volá sa z prehliadača, výsledok sa ukladá do IndexedDB (useData).
export interface Weather {
  now: { temp: number; feels: number; wind: number; gust: number; code: number; precip: number }
  hours: { time: string; temp: number; pop: number; code: number; gust: number }[]
  fetchedAt: string
}
export interface WeatherAlert { level: 'warn' | 'danger'; title: string; text: string }

export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  const u = new URL('https://api.open-meteo.com/v1/forecast')
  u.search = new URLSearchParams({
    latitude: String(lat), longitude: String(lng), timezone: 'Europe/Bratislava', wind_speed_unit: 'kmh', forecast_days: '2',
    current: 'temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_gusts_10m',
    hourly: 'temperature_2m,precipitation_probability,weather_code,wind_gusts_10m',
  }).toString()
  const r = await fetch(u)
  if (!r.ok) throw new Error('Počasie sa nepodarilo načítať.')
  const j = await r.json()
  const nowIso = new Date().toISOString().slice(0, 13)
  let i0 = (j.hourly.time as string[]).findIndex((t) => t.slice(0, 13) >= nowIso.slice(0, 13))
  if (i0 < 0) i0 = 0
  const hours = (j.hourly.time as string[]).slice(i0, i0 + 12).map((time, k) => ({
    time, temp: j.hourly.temperature_2m[i0 + k], pop: j.hourly.precipitation_probability[i0 + k] ?? 0,
    code: j.hourly.weather_code[i0 + k], gust: j.hourly.wind_gusts_10m[i0 + k],
  }))
  return {
    now: { temp: j.current.temperature_2m, feels: j.current.apparent_temperature, wind: j.current.wind_speed_10m, gust: j.current.wind_gusts_10m, code: j.current.weather_code, precip: j.current.precipitation },
    hours, fetchedAt: new Date().toISOString(),
  }
}

export function describe(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Jasno', icon: '☀️' }
  if (code <= 2) return { label: 'Polooblačno', icon: '⛅' }
  if (code === 3) return { label: 'Zamračené', icon: '☁️' }
  if (code <= 48) return { label: 'Hmla', icon: '🌫️' }
  if (code <= 57) return { label: 'Mrholenie', icon: '🌦️' }
  if (code <= 67) return { label: 'Dážď', icon: '🌧️' }
  if (code <= 77) return { label: 'Sneženie', icon: '🌨️' }
  if (code <= 82) return { label: 'Prehánky', icon: '🌧️' }
  if (code <= 86) return { label: 'Snehové prehánky', icon: '🌨️' }
  return { label: 'Búrka', icon: '⛈️' }
}

// Prahy upozornení – bezpečnostné, nie športové. Organizátor rozhoduje o zmene programu.
export function alertsFor(w: Weather): WeatherAlert[] {
  const out: WeatherAlert[] = []
  const next = w.hours.slice(0, 4)
  if ([w.now.code, ...next.map((h) => h.code)].some((c) => c >= 95)) out.push({ level: 'danger', title: 'Búrka', text: 'Hrozí búrka. Vyhľadaj úkryt a čakaj na pokyny organizátorov.' })
  const gust = Math.max(w.now.gust, ...next.map((h) => h.gust))
  if (gust >= 60) out.push({ level: 'danger', title: 'Silný vietor', text: `Nárazy až ${Math.round(gust)} km/h. Zabezpeč stany a vybavenie.` })
  else if (gust >= 45) out.push({ level: 'warn', title: 'Vietor', text: `Nárazy až ${Math.round(gust)} km/h.` })
  if (Math.max(...next.map((h) => h.pop), 0) >= 70) out.push({ level: 'warn', title: 'Dážď', text: 'V najbližších hodinách je vysoká pravdepodobnosť dažďa.' })
  if (w.now.feels >= 32) out.push({ level: 'warn', title: 'Horúčava', text: 'Pi pravidelne, striedaj sa v tieni a hlás zlý pocit.' })
  if (w.now.feels <= 0) out.push({ level: 'warn', title: 'Mráz', text: 'Obleč sa teplo a vymieňaj sa pri práci vonku.' })
  return out
}
