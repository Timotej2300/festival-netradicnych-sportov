// Kontrola pred nasadením: v kóde frontendu nesmie byť žiadny tajný kľúč a .env nesmie ísť do gitu.
// Použitie: node scripts/check-secrets.mjs
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const patterns = [
  [/service_role/i, 'odkaz na service_role'],
  [/SERVICE_ROLE_KEY/, 'SERVICE_ROLE_KEY'],
  [/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, 'JWT token v kóde'],
  [/VAPID_PRIVATE/, 'VAPID privátny kľúč'],
  [/CODE_PEPPER\s*=/, 'CODE_PEPPER'],
]
function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) { if (!['node_modules', 'dist', '.git'].includes(f)) walk(p) } else if (/\.(ts|tsx|js|html|json|webmanifest)$/.test(f)) {
      const t = readFileSync(p, 'utf8')
      for (const [re, name] of patterns) if (re.test(t)) bad.push(`${p}: ${name}`)
    }
  }
}
for (const d of ['src', 'public', 'index.html']) { if (existsSync(d)) statSync(d).isDirectory() ? walk(d) : (() => { const t = readFileSync(d, 'utf8'); for (const [re, n] of patterns) if (re.test(t)) bad.push(`${d}: ${n}`) })() }
if (existsSync('dist')) walk('dist')
const gi = existsSync('.gitignore') ? readFileSync('.gitignore', 'utf8') : ''
if (!/^\.env$/m.test(gi)) bad.push('.gitignore neobsahuje .env')
if (bad.length) { console.error('✗ NÁJDENÉ PROBLÉMY:\n' + bad.join('\n')); process.exit(1) }
console.log('✓ Žiadne tajné kľúče vo frontende, .env je ignorovaný.')
