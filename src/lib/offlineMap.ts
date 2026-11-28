// Predstiahnutie dlaždíc mapy areálu pre offline použitie.
// OSM tile policy odrádza od hromadného sťahovania, preto je počet dlaždíc prísne obmedzený.
// Pre ostrý festival zváž vlastného poskytovateľa dlaždíc (napr. MapTiler) a zmeň TILE_URL.
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const MAX_TILES = 400

export interface Bounds { south: number; west: number; north: number; east: number }

function lon2x(lon: number, z: number) { return Math.floor(((lon + 180) / 360) * 2 ** z) }
function lat2y(lat: number, z: number) {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}

export function tileUrls(b: Bounds, zooms: number[]): string[] {
  const urls: string[] = []
  for (const z of zooms) {
    const x0 = lon2x(b.west, z), x1 = lon2x(b.east, z)
    const y0 = lat2y(b.north, z), y1 = lat2y(b.south, z)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      urls.push(TILE_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))
    }
  }
  return urls
}

export async function downloadOfflineMap(b: Bounds, onProgress: (done: number, total: number) => void) {
  let zooms = [14, 15, 16, 17]
  let urls = tileUrls(b, zooms)
  while (urls.length > MAX_TILES && zooms.length > 1) { zooms = zooms.slice(0, -1); urls = tileUrls(b, zooms) }
  if (urls.length > MAX_TILES) throw new Error('Oblasť mapy je príliš veľká na offline stiahnutie.')
  let done = 0
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map((u) => fetch(u, { mode: 'no-cors' }).catch(() => null)))
    done = Math.min(urls.length, i + 6)
    onProgress(done, urls.length)
  }
  return urls.length
}
