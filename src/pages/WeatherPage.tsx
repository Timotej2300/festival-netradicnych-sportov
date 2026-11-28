import WeatherCard from '../components/WeatherCard'

export default function WeatherPage() {
  return (
    <div className="space-y-4">
      <h1 className="display animate-rise text-5xl">Počasie</h1>
      <WeatherCard full />
      <p className="text-xs text-white/40">Zdroj: Open-Meteo. Upozornenia sú orientačné; o zmene programu rozhodujú organizátori.</p>
    </div>
  )
}
