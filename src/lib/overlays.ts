import type { Feature, Geometry, LineString, Point, Position } from 'geojson'
import type { OverlayFC, OverlayRole } from '../types'
import { circleRing, type Filters, type StateShape } from './filters'

type OF = Feature<LineString | Point, { role: OverlayRole }>

const line = (coordinates: Position[], role: OverlayRole): OF => ({ type: 'Feature', properties: { role }, geometry: { type: 'LineString', coordinates } })
const point = (coordinates: Position, role: OverlayRole): OF => ({ type: 'Feature', properties: { role }, geometry: { type: 'Point', coordinates } })

/** Contornos de uma geometria qualquer como linhas/pontos de sobreposição */
export function outline(g: Geometry | null, lineRole: OverlayRole, pointRole: OverlayRole): OF[] {
  if (!g) return []
  switch (g.type) {
    case 'Point': return [point(g.coordinates, pointRole)]
    case 'MultiPoint': return g.coordinates.map((c) => point(c, pointRole))
    case 'LineString': return [line(g.coordinates, lineRole)]
    case 'MultiLineString': return g.coordinates.map((c) => line(c, lineRole))
    case 'Polygon': return g.coordinates.map((r) => line(r, lineRole))
    case 'MultiPolygon': return g.coordinates.flatMap((p) => p.map((r) => line(r, lineRole)))
    case 'GeometryCollection': return g.geometries.flatMap((x) => outline(x, lineRole, pointRole))
  }
}

/** Zona do filtro espacial: círculo do raio ou contorno do estado */
export function zoneOverlay(filters: Filters, state: StateShape | null): OF[] {
  const sp = filters.spatial
  if (sp.kind === 'radius' && sp.center) return [line(circleRing(sp.center, sp.km * 1000), 'zone'), point(sp.center, 'vertex')]
  if (sp.kind === 'state' && state) return outline(state.geometry, 'zone', 'vertex')
  return []
}

export function mergeOverlays(...parts: (OverlayFC | OF[] | null | undefined)[]): OverlayFC | null {
  const features = parts.flatMap((p) => (!p ? [] : Array.isArray(p) ? p : p.features))
  return features.length ? { type: 'FeatureCollection', features } : null
}
