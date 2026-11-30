import type { FeatureCollection } from 'geojson'
import type { Catalog, LayerMeta, LoadedLayer, Quality } from '../types'

const BASE = import.meta.env.BASE_URL

export const PALETTE = [
  '#2563eb', '#dc2626', '#16a34a', '#d97706', '#9333ea',
  '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5',
]

let catalogPromise: Promise<Catalog> | null = null
export function loadCatalog(): Promise<Catalog> {
  catalogPromise ??= fetch(`${BASE}data/catalog.json`).then((r) => {
    if (!r.ok) throw new Error('catalog.json não encontrado — rode `npm run data`')
    return r.json()
  })
  return catalogPromise
}

const cache = new Map<string, Promise<LoadedLayer>>()

export function layerFile(meta: LayerMeta, quality: Quality) {
  return quality === 'lite' && meta.lite
    ? { ...meta.lite, rawSize: meta.lite.rawSize ?? meta.lite.size }
    : { file: meta.file, size: meta.size, rawSize: meta.rawSize ?? meta.size, vertices: meta.vertices }
}

/** gzip começa com os bytes 1f 8b */
const isGzip = (b: Uint8Array) => b.length > 2 && b[0] === 0x1f && b[1] === 0x8b

/**
 * Lê o GeoJSON, comprimido ou não. Se o servidor já descomprimiu (Content-Encoding: gzip),
 * os bytes chegam sem a assinatura gzip e vão direto para o parse.
 */
async function readText(buf: ArrayBuffer): Promise<{ text: string; decompressMs: number }> {
  const bytes = new Uint8Array(buf)
  if (!isGzip(bytes)) return { text: new TextDecoder().decode(bytes), decompressMs: 0 }
  const t0 = performance.now()
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const text = await new Response(stream).text()
  return { text, decompressMs: performance.now() - t0 }
}

export function loadLayer(meta: LayerMeta, quality: Quality, color: string): Promise<LoadedLayer> {
  const q: Quality = quality === 'lite' && meta.lite ? 'lite' : 'full'
  const key = `${meta.id}:${q}`
  let p = cache.get(key)
  if (!p) {
    p = (async () => {
      const t0 = performance.now()
      const res = await fetch(`${BASE}${layerFile(meta, q).file}`)
      if (!res.ok) throw new Error(`${meta.name}: HTTP ${res.status}`)
      const buf = await res.arrayBuffer()
      const t1 = performance.now()
      const { text, decompressMs } = await readText(buf)
      const t2 = performance.now()
      const data = JSON.parse(text) as FeatureCollection
      const t3 = performance.now()
      return {
        meta, data, color, quality: q,
        fetchMs: t1 - t0, decompressMs, parseMs: t3 - t2,
        bytes: text.length, downloadBytes: buf.byteLength,
      }
    })()
    p.catch(() => cache.delete(key))
    cache.set(key, p)
  }
  return p.then((l) => ({ ...l, color }))
}

export function clearCache() {
  cache.clear()
}

export function unionBBox(layers: { meta: LayerMeta }[]): [number, number, number, number] | null {
  if (!layers.length) return null
  return layers.reduce<[number, number, number, number]>(
    (b, l) => [
      Math.min(b[0], l.meta.bbox[0]),
      Math.min(b[1], l.meta.bbox[1]),
      Math.max(b[2], l.meta.bbox[2]),
      Math.max(b[3], l.meta.bbox[3]),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  )
}

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1048576).toFixed(1)} MB`
}
export const fmtInt = (n: number) => n.toLocaleString('pt-BR')
export const fmtMs = (n: number | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : n < 1000 ? `${n.toFixed(0)} ms` : `${(n / 1000).toFixed(2)} s`

/** Geometria predominante para escolher simbologia */
export function geomKind(meta: LayerMeta): 'point' | 'line' | 'polygon' {
  const t = meta.geometryTypes.join(',')
  if (/Polygon/.test(t)) return 'polygon'
  if (/LineString/.test(t)) return 'line'
  return 'point'
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
