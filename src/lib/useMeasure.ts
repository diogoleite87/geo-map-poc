import { useEffect, useMemo, useRef, useState } from 'react'
import type { Feature, LineString, Point } from 'geojson'
import type { OverlayFC, OverlayRole } from '../types'
import { greatCircle, inverse, type LngLat } from './geodesy'

export interface Segment {
  from: number
  to: number
  distance: number
  azimuth: number
  cumulative: number
}

export function computeSegments(points: LngLat[]): Segment[] {
  let cumulative = 0
  return points.slice(1).map((p, i) => {
    const { distance, azimuth } = inverse(points[i], p)
    cumulative += distance
    return { from: i + 1, to: i + 2, distance, azimuth, cumulative }
  })
}

/** Densifica cada trecho no arco geodésico, mantendo a linha contínua */
function geodesicPath(points: LngLat[]): LngLat[] {
  const out: LngLat[] = []
  points.slice(1).forEach((p, i) => {
    let a = points[i]
    // desloca o início para continuar do fim anterior (antimeridiano)
    if (out.length) {
      const last = out[out.length - 1]
      a = [last[0], a[1]]
      p = [p[0] + (last[0] - points[i][0]), p[1]]
    }
    const seg = greatCircle(a, p)
    out.push(...(out.length ? seg.slice(1) : seg))
  })
  return out
}

export function buildOverlay(points: LngLat[], cursor: LngLat | null, active: boolean): OverlayFC {
  const features: Feature<LineString | Point, { role: OverlayRole }>[] = []
  if (points.length >= 2) {
    features.push({ type: 'Feature', properties: { role: 'line' }, geometry: { type: 'LineString', coordinates: geodesicPath(points) } })
  }
  if (active && cursor && points.length >= 1) {
    features.push({
      type: 'Feature', properties: { role: 'preview' },
      geometry: { type: 'LineString', coordinates: greatCircle(points[points.length - 1], cursor) },
    })
  }
  for (const p of points) features.push({ type: 'Feature', properties: { role: 'vertex' }, geometry: { type: 'Point', coordinates: p } })
  return { type: 'FeatureCollection', features }
}

/** GeoJSON para exportar: vértices originais + medidas nas propriedades */
export function exportGeoJSON(points: LngLat[]) {
  const segs = computeSegments(points)
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {
          tipo: 'medicao',
          metodo: 'geodésica (Vincenty, elipsoide WGS 84)',
          distancia_total_m: Number((segs.at(-1)?.cumulative ?? 0).toFixed(3)),
          trechos: segs.map((s) => ({ de: s.from, para: s.to, distancia_m: Number(s.distance.toFixed(3)), azimute_graus: Number(s.azimuth.toFixed(4)) })),
        },
        geometry: { type: 'LineString', coordinates: points },
      },
      ...points.map((p, i) => ({ type: 'Feature', properties: { ponto: i + 1 }, geometry: { type: 'Point', coordinates: p } })),
    ],
  }
}

const same = (a: LngLat, b: LngLat) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9

/** Estado da ferramenta de medição (2 ou mais pontos) */
export function useMeasure() {
  const [active, setActive] = useState(false)
  const [points, setPoints] = useState<LngLat[]>([])
  const [cursor, setCursor] = useState<LngLat | null>(null)
  const raf = useRef(0)

  const start = () => {
    setPoints([])
    setCursor(null)
    setActive(true)
  }
  const finish = () => {
    setActive(false)
    setCursor(null)
  }
  const clear = () => {
    setPoints([])
    setCursor(null)
  }
  const cancel = () => {
    clear()
    setActive(false)
  }
  const undo = () => setPoints((p) => p.slice(0, -1))
  const resume = () => setActive(true)

  /** Clique no mapa: adiciona ponto. Clique repetido no mesmo lugar (duplo clique) conclui. */
  const addPoint = (p: LngLat) => {
    if (!active) return
    const last = points[points.length - 1]
    if (last && same(last, p)) {
      if (points.length >= 2) finish()
      return
    }
    setPoints((ps) => [...ps, p])
  }
  const lastCursor = useRef<LngLat | null>(null)
  const moveCursor = (p: LngLat | null) => {
    if (!active) return
    // algumas bibliotecas reemitem a mesma posição após redesenhar; ignorar evita ciclo de renderização
    const prev = lastCursor.current
    if (p === prev || (p && prev && same(p, prev))) return
    lastCursor.current = p
    cancelAnimationFrame(raf.current)
    raf.current = requestAnimationFrame(() => setCursor(p))
  }

  // atalhos de teclado enquanto mede
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.key === 'Escape') {
        setPoints([])
        setCursor(null)
        setActive(false)
      } else if (e.key === 'Enter') {
        setActive(false)
        setCursor(null)
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault()
        setPoints((p) => p.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const overlay = useMemo(() => (points.length || active ? buildOverlay(points, cursor, active) : null), [points, cursor, active])
  const segments = useMemo(() => computeSegments(points), [points])
  const preview = useMemo(
    () => (active && cursor && points.length ? inverse(points[points.length - 1], cursor) : null),
    [active, cursor, points],
  )

  return { active, points, cursor, overlay, segments, preview, start, finish, resume, clear, cancel, undo, addPoint, moveCursor }
}

export type MeasureState = ReturnType<typeof useMeasure>
