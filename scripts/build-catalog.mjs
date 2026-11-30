// Converte os shapefiles zipados em GeoJSON + catalog.json em public/data.
// Uso: npm run data            (lê SHAPEFILES_DIR do arquivo .env.local)
//      node scripts/build-catalog.mjs <pasta_dos_zips>
import { readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, unlinkSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { join, basename } from 'node:path'
import { unzipSync } from 'fflate'
import * as shapefile from 'shapefile'
import simplify from 'simplify-js'

const SRC = process.argv[2] ?? process.env.SHAPEFILES_DIR
if (!SRC) {
  console.error('Informe a pasta dos shapefiles: defina SHAPEFILES_DIR no .env.local ou passe como argumento.')
  process.exit(1)
}
const OUT = join(import.meta.dirname, '..', 'public', 'data')
// Camadas acima de 15 MB (GeoJSON bruto) ganham versão simplificada e coordenadas com 5 casas (~1 m)
// em vez de 6 (~10 cm), para caberem com folga nos limites do GitHub (arquivo ≤ 100 MB, aviso > 50 MB).
const LITE_THRESHOLD = 15 * 1024 * 1024
const PRECISION = 6
const PRECISION_BIG = 5
const LITE_TOLERANCE = 0.002 // graus (~200 m)

mkdirSync(OUT, { recursive: true })

const slugify = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[°º]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

function categorize(name) {
  if (/^Blocos Arrematados/i.test(name)) return 'Blocos Arrematados'
  if (/^Blocos Ofertados/i.test(name)) return 'Blocos Ofertados'
  if (/^OPC/i.test(name)) return 'Oferta Permanente de Concessão (OPC)'
  if (/^OPP/i.test(name)) return 'Oferta Permanente de Partilha (OPP)'
  if (/Sísmica|Multifísico/i.test(name)) return 'Aquisição de Dados'
  if (/Refinarias|Usinas|Centrais|Formuladores|Polos|Terminais|Gasodutos/i.test(name))
    return 'Infraestrutura'
  return 'Áreas e Limites'
}

const roundTo = (digits) => {
  const k = 10 ** digits
  const r = (n) => Math.round(n * k) / k
  const rc = (c) => (typeof c[0] === 'number' ? c.map(r) : c.map(rc))
  return rc
}
const round = (n) => Math.round(n * 1e6) / 1e6
const roundCoords = roundTo(PRECISION)
const roundCoordsBig = roundTo(PRECISION_BIG)

function simplifyRing(ring) {
  if (ring.length < 5) return ring
  const pts = simplify(ring.map(([x, y]) => ({ x, y })), LITE_TOLERANCE, false)
  const out = pts.map((p) => [p.x, p.y])
  return out.length >= 4 ? out : ring
}
function simplifyLine(line) {
  if (line.length < 3) return line
  const pts = simplify(line.map(([x, y]) => ({ x, y })), LITE_TOLERANCE, false)
  return pts.map((p) => [p.x, p.y])
}
function simplifyGeom(g) {
  if (!g) return g
  switch (g.type) {
    case 'LineString': return { ...g, coordinates: simplifyLine(g.coordinates) }
    case 'MultiLineString': return { ...g, coordinates: g.coordinates.map(simplifyLine) }
    case 'Polygon': return { ...g, coordinates: g.coordinates.map(simplifyRing) }
    case 'MultiPolygon': return { ...g, coordinates: g.coordinates.map((p) => p.map(simplifyRing)) }
    default: return g
  }
}
function countVertices(g) {
  if (!g) return 0
  const walk = (c) => (typeof c[0] === 'number' ? 1 : c.reduce((a, x) => a + walk(x), 0))
  return walk(g.coordinates)
}

/** Serializa feature a feature (evita estourar o limite de string do V8) */
function serialize(features) {
  const parts = ['{"type":"FeatureCollection","features":[']
  features.forEach((f, i) => parts.push((i ? ',' : '') + JSON.stringify(f)))
  parts.push(']}')
  return Buffer.from(parts.join(''))
}

/**
 * Grava GeoJSON comprimido (.geojson.gz). O navegador descomprime com DecompressionStream,
 * então funciona em qualquer hospedagem estática (GitHub Pages incluso).
 * gzip sem data no cabeçalho = saída determinística (o git só vê mudança se os dados mudarem).
 * Grava em temporário e renomeia: o servidor de dev nunca serve um arquivo pela metade.
 */
function writeGz(path, raw) {
  const gz = gzipSync(raw, { level: 9 })
  writeFileSync(path + '.tmp', gz)
  renameSync(path + '.tmp', path)
  return gz.length
}

const catalog = []
const zips = readdirSync(SRC).filter((f) => f.toLowerCase().endsWith('.zip')).sort()

for (const zipName of zips) {
  const name = basename(zipName, '.zip').replace(/-zip$/i, '').replace(/\s+/g, ' ').trim()
  const id = slugify(name)
  process.stdout.write(`→ ${name} ... `)
  try {
    const files = unzipSync(readFileSync(join(SRC, zipName)))
    const key = (ext) => Object.keys(files).find((k) => k.toLowerCase().endsWith(ext))
    const shpKey = key('.shp')
    const dbfKey = key('.dbf')
    const cstKey = key('.cst') ?? key('.cpg')
    const encoding = cstKey ? new TextDecoder().decode(files[cstKey]).trim() || 'ISO-8859-1' : 'ISO-8859-1'
    const prj = key('.prj') ? new TextDecoder().decode(files[key('.prj')]) : ''
    const crs = /EPSG","(\d+)"\]\]\s*$/.exec(prj)?.[1]

    const source = await shapefile.open(files[shpKey], dbfKey ? files[dbfKey] : undefined, { encoding })
    const features = []
    let vertices = 0
    const bbox = [Infinity, Infinity, -Infinity, -Infinity]
    const geomTypes = new Set()
    for (;;) {
      const r = await source.read()
      if (r.done) break
      const f = r.value
      if (!f.geometry) continue
      for (const [k, v] of Object.entries(f.properties ?? {})) {
        if (typeof v === 'string') {
          const clean = v.replace(/\u0000/g, '').trim()
          f.properties[k] = clean === '' ? null : clean
        }
      }
      f.geometry.coordinates = roundCoords(f.geometry.coordinates)
      geomTypes.add(f.geometry.type)
      vertices += countVertices(f.geometry)
      const walk = (c) => {
        if (typeof c[0] === 'number') {
          if (c[0] < bbox[0]) bbox[0] = c[0]
          if (c[1] < bbox[1]) bbox[1] = c[1]
          if (c[0] > bbox[2]) bbox[2] = c[0]
          if (c[1] > bbox[3]) bbox[3] = c[1]
        } else c.forEach(walk)
      }
      walk(f.geometry.coordinates)
      features.push(f)
    }

    let raw = serialize(features)
    const big = raw.length > LITE_THRESHOLD
    if (big) {
      for (const f of features) f.geometry.coordinates = roundCoordsBig(f.geometry.coordinates)
      raw = serialize(features)
    }
    const size = writeGz(join(OUT, `${id}.geojson.gz`), raw)
    const entry = {
      id,
      name,
      category: categorize(name),
      file: `data/${id}.geojson.gz`,
      /** bytes baixados (comprimido) */
      size,
      /** bytes do GeoJSON descomprimido */
      rawSize: raw.length,
      precision: big ? PRECISION_BIG : PRECISION,
      features: features.length,
      vertices,
      geometryTypes: [...geomTypes],
      bbox: bbox.map(round),
      crs: crs ? `EPSG:${crs}` : 'desconhecido',
      fields: features[0] ? Object.keys(features[0].properties ?? {}) : [],
    }

    if (big) {
      let liteVertices = 0
      const lite = features.map((f) => {
        const geometry = simplifyGeom(f.geometry)
        liteVertices += countVertices(geometry)
        return { ...f, geometry }
      })
      const liteRaw = serialize(lite)
      entry.lite = {
        file: `data/${id}.lite.geojson.gz`,
        size: writeGz(join(OUT, `${id}.lite.geojson.gz`), liteRaw),
        rawSize: liteRaw.length,
        vertices: liteVertices,
      }
    }
    catalog.push(entry)
    const mb = (n) => (n / 1048576).toFixed(1)
    console.log(`${features.length} feições, ${mb(raw.length)} MB → ${mb(size)} MB gz${entry.lite ? ` (+lite ${mb(entry.lite.size)} MB gz)` : ''}`)
  } catch (e) {
    console.log(`ERRO: ${e.message}`)
  }
}

writeFileSync(join(OUT, 'catalog.json.tmp'), JSON.stringify({ generatedAt: new Date().toISOString(), layers: catalog }, null, 2))
renameSync(join(OUT, 'catalog.json.tmp'), join(OUT, 'catalog.json'))

// remove arquivos de dados que não estão mais no catálogo (camadas removidas, formato antigo .geojson)
const keep = new Set(catalog.flatMap((l) => [l.file, l.lite?.file].filter(Boolean).map((f) => basename(f))))
let removed = 0
for (const f of readdirSync(OUT)) {
  if (f !== 'catalog.json' && !keep.has(f) && /\.(geojson|geojson\.gz|tmp)$/.test(f)) {
    unlinkSync(join(OUT, f))
    removed++
  }
}
const total = catalog.reduce((a, l) => a + l.size + (l.lite?.size ?? 0), 0)
const biggest = catalog.reduce((a, l) => (l.size > a.size ? l : a), catalog[0])
console.log(`\n${catalog.length} camadas → ${OUT}/catalog.json`)
console.log(`total para publicar: ${(total / 1048576).toFixed(1)} MB · maior arquivo: ${biggest.name} (${(biggest.size / 1048576).toFixed(1)} MB)`)
if (removed) console.log(`${removed} arquivo(s) antigo(s) removido(s)`)
if (catalog.some((l) => l.size > 95 * 1048576)) console.warn('ATENÇÃO: há arquivo acima de ~100 MB, o GitHub vai recusar o push.')
