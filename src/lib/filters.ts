import type { Feature, FeatureCollection, Geometry, Position } from 'geojson'
import simplify from 'simplify-js'
import type { LayerMeta, LoadedLayer } from '../types'
import { haversine, type LngLat } from './geodesy'
import { loadLayer } from './data'

// ---------- tipos ----------

export type CondOp = 'in' | 'notin' | 'contains' | 'gt' | 'lt'
export interface Cond {
  id: string
  field: string
  op: CondOp
  values: string[] // 'in' / 'notin'
  text?: string // 'contains'
  num?: number // 'gt' / 'lt'
}

/** center = o "centro" da feição (ponto, meio da linha, centroide) precisa estar na área · touch = qualquer parte toca */
export type SpatialMode = 'center' | 'touch'

export type Spatial =
  | { kind: 'none' }
  | { kind: 'state'; state: string | null; mode?: SpatialMode }
  | { kind: 'radius'; center: LngLat | null; km: number; mode?: SpatialMode }

export interface Filters {
  /** condições por camada (todas precisam ser verdadeiras) */
  attr: Record<string, Cond[]>
  spatial: Spatial
}

export const EMPTY_FILTERS: Filters = { attr: {}, spatial: { kind: 'none' } }

export const OP_LABEL: Record<CondOp, string> = {
  in: 'é um de',
  notin: 'não é',
  contains: 'contém',
  gt: 'maior que',
  lt: 'menor que',
}

export const STATES_LAYER_ID = 'estados'

export function activeFilterCount(f: Filters) {
  const attr = Object.values(f.attr).reduce((a, cs) => a + cs.filter(isCondComplete).length, 0)
  const sp = f.spatial.kind === 'state' ? (f.spatial.state ? 1 : 0) : f.spatial.kind === 'radius' ? (f.spatial.center ? 1 : 0) : 0
  return attr + sp
}

export const isCondComplete = (c: Cond) =>
  c.op === 'in' || c.op === 'notin' ? c.values.length > 0 : c.op === 'contains' ? !!c.text?.trim() : c.num != null && Number.isFinite(c.num)

// ---------- atributos ----------

export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const toStr = (v: unknown) => (v == null ? '' : String(v))

export function matchCond(props: Record<string, unknown> | null, c: Cond): boolean {
  if (!isCondComplete(c)) return true
  const v = props?.[c.field]
  switch (c.op) {
    case 'in':
      return c.values.includes(toStr(v))
    case 'notin':
      return !c.values.includes(toStr(v))
    case 'contains':
      return normalize(toStr(v)).includes(normalize(c.text!.trim()))
    case 'gt':
      return typeof v === 'number' ? v > c.num! : Number(v) > c.num!
    case 'lt':
      return typeof v === 'number' ? v < c.num! : Number(v) < c.num!
  }
}

/** Valores distintos de um campo, com contagem (mais frequentes primeiro) */
export function distinctValues(fc: FeatureCollection, field: string, limit = 500) {
  const counts = new Map<string, number>()
  for (const f of fc.features) {
    const k = toStr(f.properties?.[field])
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
    .slice(0, limit)
    .map(([value, count]) => ({ value, count }))
}

const NUMERIC_TEXT = /^-?\d+(\.\d+)?$/
/** marcadores de "sem informação" comuns em .dbf; ignorados ao detectar campo numérico */
const NO_DATA = /^(-+|n\/?a|nd|s\/?i|null)$/i

/** O campo é numérico? (para oferecer > e <). Aceita texto numérico, comum em .dbf (ex.: DIAM_POL = "28") */
export function isNumericField(fc: FeatureCollection, field: string) {
  let n = 0
  for (const f of fc.features.slice(0, 200)) {
    const v = f.properties?.[field]
    if (v == null || v === '' || (typeof v === 'string' && NO_DATA.test(v.trim()))) continue
    if (typeof v !== 'number' && !(typeof v === 'string' && NUMERIC_TEXT.test(v.trim()))) return false
    n++
  }
  return n > 0
}

// ---------- geometria ----------

type BBox = [number, number, number, number]

function eachPosition(g: Geometry | null, cb: (p: Position) => void) {
  if (!g) return
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') cb(c as Position)
    else (c as unknown[]).forEach(walk)
  }
  if (g.type === 'GeometryCollection') g.geometries.forEach((x) => eachPosition(x, cb))
  else walk(g.coordinates)
}

export function geometryBBox(g: Geometry | null): BBox | null {
  let b: BBox | null = null
  eachPosition(g, ([x, y]) => {
    if (!b) b = [x, y, x, y]
    else {
      if (x < b[0]) b[0] = x
      if (y < b[1]) b[1] = y
      if (x > b[2]) b[2] = x
      if (y > b[3]) b[3] = y
    }
  })
  return b
}

/** Até `max` vértices igualmente espaçados da geometria */
function samplePositions(g: Geometry | null, max: number): Position[] {
  const all: Position[] = []
  eachPosition(g, (p) => all.push(p))
  if (all.length <= max) return all
  const step = all.length / max
  return Array.from({ length: max }, (_, i) => all[Math.floor(i * step)])
}

/** Polígono preparado para teste ponto-em-polígono (anéis simplificados + bbox) */
interface PreparedPoly {
  bbox: BBox
  polys: { bbox: BBox; rings: number[][][] }[]
}

function ringBBox(r: number[][]): BBox {
  const b: BBox = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of r) {
    if (x < b[0]) b[0] = x
    if (y < b[1]) b[1] = y
    if (x > b[2]) b[2] = x
    if (y > b[3]) b[3] = y
  }
  return b
}

/** Simplifica os limites (~1 km) para o teste ficar rápido mesmo com camadas grandes */
export function preparePolygon(g: Geometry): PreparedPoly | null {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null
  if (!polys) return null
  const prepared = polys.map((rings) => {
    const simple = rings.map((r) => {
      const s = simplify(r.map(([x, y]) => ({ x, y })), 0.01, false).map((p) => [p.x, p.y])
      return s.length >= 4 ? s : r
    })
    return { bbox: ringBBox(simple[0]), rings: simple }
  })
  const bbox = prepared.reduce<BBox>(
    (b, p) => [Math.min(b[0], p.bbox[0]), Math.min(b[1], p.bbox[1]), Math.max(b[2], p.bbox[2]), Math.max(b[3], p.bbox[3])],
    [Infinity, Infinity, -Infinity, -Infinity],
  )
  return { bbox, polys: prepared }
}

function inRing(x: number, y: number, ring: number[][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function pointInPrepared(x: number, y: number, p: PreparedPoly) {
  if (x < p.bbox[0] || x > p.bbox[2] || y < p.bbox[1] || y > p.bbox[3]) return false
  for (const poly of p.polys) {
    if (x < poly.bbox[0] || x > poly.bbox[2] || y < poly.bbox[1] || y > poly.bbox[3]) continue
    if (inRing(x, y, poly.rings[0]) && !poly.rings.slice(1).some((h) => inRing(x, y, h))) return true
  }
  return false
}

const bboxOverlap = (a: BBox, b: BBox) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1]

/** Ponto representativo: o próprio ponto, o vértice do meio da linha ou o centroide do maior polígono */
export function representativePoint(g: Geometry | null): LngLat | null {
  if (!g) return null
  switch (g.type) {
    case 'Point': return g.coordinates as LngLat
    case 'MultiPoint': return (g.coordinates[0] as LngLat) ?? null
    case 'LineString': return (g.coordinates[Math.floor(g.coordinates.length / 2)] as LngLat) ?? null
    case 'MultiLineString': {
      const longest = g.coordinates.reduce((a, b) => (b.length > a.length ? b : a), [])
      return (longest[Math.floor(longest.length / 2)] as LngLat) ?? null
    }
    case 'Polygon': return ringCentroid(g.coordinates[0])
    case 'MultiPolygon': {
      let best: LngLat | null = null
      let bestArea = -1
      for (const p of g.coordinates) {
        const a = Math.abs(ringArea(p[0]))
        if (a > bestArea) {
          bestArea = a
          best = ringCentroid(p[0])
        }
      }
      return best
    }
    case 'GeometryCollection': return representativePoint(g.geometries[0] ?? null)
  }
}

function ringArea(r: Position[]) {
  let a = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]
  return a / 2
}

function ringCentroid(r: Position[]): LngLat | null {
  const a = ringArea(r)
  if (!a) return (r[0] as LngLat) ?? null
  let cx = 0
  let cy = 0
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const k = r[j][0] * r[i][1] - r[i][0] * r[j][1]
    cx += (r[j][0] + r[i][0]) * k
    cy += (r[j][1] + r[i][1]) * k
  }
  return [cx / (6 * a), cy / (6 * a)]
}

/** Feição toca a área? Amostra até 256 vértices e também testa se a área está dentro da feição */
function featureInPolygon(f: Feature, area: PreparedPoly, areaCenter: LngLat): boolean {
  const fb = geometryBBox(f.geometry)
  if (!fb || !bboxOverlap(fb, area.bbox)) return false
  if (samplePositions(f.geometry, 256).some(([x, y]) => pointInPrepared(x, y, area))) return true
  // feição grande que contém a área inteira (ex.: bacia que engloba o estado)
  const fp = f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon' ? preparePolygon(f.geometry) : null
  return !!fp && pointInPrepared(areaCenter[0], areaCenter[1], fp)
}

function featureInRadius(f: Feature, center: LngLat, meters: number): boolean {
  const fb = geometryBBox(f.geometry)
  if (!fb) return false
  // pré-filtro barato por bbox expandido (graus aproximados)
  const dLat = meters / 111_320
  const dLng = dLat / Math.max(0.05, Math.cos((center[1] * Math.PI) / 180))
  if (fb[0] > center[0] + dLng || fb[2] < center[0] - dLng || fb[1] > center[1] + dLat || fb[3] < center[1] - dLat) return false
  if (samplePositions(f.geometry, 256).some(([x, y]) => haversine(center, [x, y]) <= meters)) return true
  const fp = f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon' ? preparePolygon(f.geometry) : null
  return !!fp && pointInPrepared(center[0], center[1], fp)
}

/** Círculo geodésico aproximado (para desenhar a zona do filtro por raio) */
export function circleRing(center: LngLat, meters: number, n = 96): LngLat[] {
  const R = 6371008.8
  const δ = meters / R
  const φ1 = (center[1] * Math.PI) / 180
  const λ1 = (center[0] * Math.PI) / 180
  const pts: LngLat[] = []
  for (let i = 0; i <= n; i++) {
    const θ = (i / n) * 2 * Math.PI
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ))
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2))
    pts.push([(λ2 * 180) / Math.PI, (φ2 * 180) / Math.PI])
  }
  return pts
}

// ---------- estados ----------

export interface StateShape {
  name: string
  geometry: Geometry
  prepared: PreparedPoly
  center: LngLat
}

let statesPromise: Promise<StateShape[]> | null = null
export function loadStates(meta: LayerMeta | undefined): Promise<StateShape[]> {
  if (!meta) return Promise.resolve([])
  statesPromise ??= loadLayer(meta, 'full', '#000').then((l) =>
    l.data.features
      .flatMap((f) => {
        const prepared = f.geometry && preparePolygon(f.geometry)
        if (!prepared) return []
        const name = String(f.properties?.name ?? f.properties?.NOME ?? f.properties?.nome ?? '')
        const b = prepared.bbox
        return [{ name, geometry: f.geometry, prepared, center: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] as LngLat }]
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  )
  return statesPromise
}

// ---------- aplicação ----------

/** Aplica filtros de atributo e espacial; devolve novas camadas com `total` original */
export function applyFilters(layers: LoadedLayer[], filters: Filters, state: StateShape | null): LoadedLayer[] {
  const sp = filters.spatial
  const touch = sp.kind !== 'none' && sp.mode === 'touch'
  const center = (f: Feature) => representativePoint(f.geometry)
  const spatialTest: ((f: Feature) => boolean) | null =
    sp.kind === 'state' && state
      ? touch
        ? (f) => featureInPolygon(f, state.prepared, state.center)
        : (f) => {
            const c = center(f)
            return !!c && pointInPrepared(c[0], c[1], state.prepared)
          }
      : sp.kind === 'radius' && sp.center
        ? touch
          ? (f) => featureInRadius(f, sp.center!, sp.km * 1000)
          : (f) => {
              const c = center(f)
              return !!c && haversine(sp.center!, c) <= sp.km * 1000
            }
        : null

  return layers.map((l) => {
    const conds = (filters.attr[l.meta.id] ?? []).filter(isCondComplete)
    if (!conds.length && !spatialTest) return l
    const features = l.data.features.filter(
      (f) => conds.every((c) => matchCond(f.properties as Record<string, unknown>, c)) && (!spatialTest || spatialTest(f)),
    )
    return { ...l, data: { ...l.data, features }, total: l.data.features.length }
  })
}

export function countVertices(fc: FeatureCollection) {
  let n = 0
  for (const f of fc.features) eachPosition(f.geometry, () => n++)
  return n
}

/** Descrição curta dos filtros ativos (para registrar no resultado do benchmark) */
export function describeFilters(f: Filters, layers: LoadedLayer[]) {
  const parts: string[] = []
  for (const [layerId, conds] of Object.entries(f.attr)) {
    const name = layers.find((l) => l.meta.id === layerId)?.meta.name ?? layerId
    for (const c of conds.filter(isCondComplete)) {
      const v = c.op === 'in' || c.op === 'notin' ? c.values.join(', ') : c.op === 'contains' ? `"${c.text}"` : String(c.num)
      parts.push(`${name}: ${c.field} ${OP_LABEL[c.op]} ${v}`)
    }
  }
  const sp = f.spatial
  if (sp.kind === 'state' && sp.state) parts.push(`dentro de ${sp.state}`)
  if (sp.kind === 'radius' && sp.center) parts.push(`raio de ${sp.km} km`)
  return parts.join('; ')
}
