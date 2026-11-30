import { Map as MLMap, NavigationControl, type FilterSpecification, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibre-worker'
import type { AdapterOptions, Camera, LoadedLayer, MapAdapter, OverlayFC } from '../types'
import { HIGHLIGHT, MEASURE_DASH, MEASURE_HALO, MEASURE_HALO_WIDTH, MEASURE_INK, MEASURE_VERTEX_RADIUS, MEASURE_WIDTH } from '../lib/overlayStyle'
import { basemapById, rasterUrls, type BasemapId } from '../lib/basemaps'
import { geomKind } from '../lib/data'

// MapLibre usa tiles de 512px: zoom_maplibre = zoom_256 - 1
const toML = (z: number) => z - 1
const fromML = (z: number) => z + 1

/** Estilo do mapa base: URL de estilo vetorial ou estilo raster montado aqui */
export function baseStyle(id: BasemapId): StyleSpecification | string {
  const bm = basemapById(id)
  if (bm.kind === 'vector' && bm.styleUrl) return bm.styleUrl
  return {
    version: 8,
    sources:
      bm.kind === 'raster'
        ? { basemap: { type: 'raster', tiles: rasterUrls(bm), tileSize: 256, attribution: bm.attribution, maxzoom: bm.maxZoom ?? 19 } }
        : {},
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#f8fafc' } },
      ...(bm.kind === 'raster' ? [{ id: 'basemap', type: 'raster' as const, source: 'basemap' }] : []),
    ],
  }
}

export function createMapLibre(projection: 'mercator' | 'globe') {
  return (el: HTMLElement, opts: AdapterOptions) => createMapLibreMap(el, opts, projection === 'globe')
}

async function createMapLibreMap(el: HTMLElement, opts: AdapterOptions, globe: boolean): Promise<MapAdapter> {
  if (globe) el.style.background = 'radial-gradient(circle at 50% 50%, #1e293b, #020617)'
  const map = new MLMap({
    container: el,
    style: baseStyle(opts.basemap),
    center: opts.camera.center,
    zoom: toML(opts.camera.zoom),
    attributionControl: { compact: true },
    renderWorldCopies: true,
  })
  map.addControl(new NavigationControl({ showCompass: globe, visualizePitch: globe }), 'top-left')
  await new Promise<void>((r) => (map.loaded() ? r() : map.once('load', () => r())))
  if (globe) map.setProjection({ type: 'globe' })

  // sobreposição (medição/destaque/zona): criada só no primeiro uso, sempre acima dos dados
  const EMPTY: OverlayFC = { type: 'FeatureCollection', features: [] }
  const OVERLAY_FIRST = 'overlay-zone'
  let overlayReady = false
  const byRole = (...roles: string[]): FilterSpecification => ['in', ['get', 'role'], ['literal', roles]]
  const ensureOverlay = () => {
    if (overlayReady) return
    overlayReady = true
    map.addSource('overlay', { type: 'geojson', data: EMPTY })
    map.addLayer({
      id: OVERLAY_FIRST, type: 'line', source: 'overlay', filter: byRole('zone'),
      paint: { 'line-color': HIGHLIGHT, 'line-width': 2, 'line-dasharray': [4, 2.5] },
    })
    map.addLayer({
      id: 'overlay-highlight-halo', type: 'line', source: 'overlay', filter: byRole('highlight'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MEASURE_HALO, 'line-width': 7, 'line-opacity': 0.9 },
    })
    map.addLayer({
      id: 'overlay-highlight', type: 'line', source: 'overlay', filter: byRole('highlight'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': HIGHLIGHT, 'line-width': 3.5 },
    })
    map.addLayer({
      id: 'overlay-highlight-point', type: 'circle', source: 'overlay', filter: byRole('highlight-point'),
      paint: { 'circle-radius': 11, 'circle-color': HIGHLIGHT, 'circle-opacity': 0.25, 'circle-stroke-color': HIGHLIGHT, 'circle-stroke-width': 3 },
    })
    map.addLayer({
      id: 'measure-halo', type: 'line', source: 'overlay', filter: byRole('line'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': MEASURE_HALO, 'line-width': MEASURE_HALO_WIDTH, 'line-opacity': 0.9 },
    })
    map.addLayer({
      id: 'measure-line', type: 'line', source: 'overlay', filter: byRole('line'),
      paint: { 'line-color': MEASURE_INK, 'line-width': MEASURE_WIDTH, 'line-dasharray': [MEASURE_DASH[0] / MEASURE_WIDTH, MEASURE_DASH[1] / MEASURE_WIDTH] },
    })
    map.addLayer({
      id: 'measure-preview', type: 'line', source: 'overlay', filter: byRole('preview'),
      paint: { 'line-color': MEASURE_INK, 'line-width': 1.5, 'line-opacity': 0.55, 'line-dasharray': [4, 2.7] },
    })
    map.addLayer({
      id: 'measure-vertex', type: 'circle', source: 'overlay', filter: byRole('vertex'),
      paint: { 'circle-radius': MEASURE_VERTEX_RADIUS, 'circle-color': '#ffffff', 'circle-stroke-color': MEASURE_INK, 'circle-stroke-width': 2 },
    })
  }
  /** camadas de dados entram abaixo da sobreposição, se ela já existir */
  const before = () => (overlayReady ? OVERLAY_FIRST : undefined)

  let silent = false
  const getCamera = (): Camera => {
    const c = map.getCenter()
    return { center: [c.lng, c.lat], zoom: fromML(map.getZoom()) }
  }
  map.on('move', () => {
    if (!silent) opts.onCameraChange?.(getCamera())
  })

  let ids: string[] = []
  let clickLayers: string[] = []
  if (opts.onFeatureClick || opts.onMapClick) map.on('click', (e) => {
    const hits = clickLayers.length ? map.queryRenderedFeatures(e.point, { layers: clickLayers }) : []
    const f = hits[0]
    const ll = e.lngLat.wrap()
    opts.onMapClick?.([ll.lng, ll.lat])
    opts.onFeatureClick?.(f ? { layerId: String(f.source), properties: f.properties ?? {} } : null)
  })

  if (opts.onPointerMove) {
    map.on('mousemove', (e) => {
      const ll = e.lngLat.wrap()
      opts.onPointerMove?.([ll.lng, ll.lat])
    })
    map.on('mouseout', () => opts.onPointerMove?.(null))
  }

  if (opts.onFeatureHover) {
    let raf = 0
    map.on('mousemove', (e) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const f = clickLayers.length ? map.queryRenderedFeatures(e.point, { layers: clickLayers })[0] : undefined
        map.getCanvas().style.cursor = f ? 'pointer' : ''
        opts.onFeatureHover?.(f ? { layerId: String(f.source), properties: f.properties ?? {}, x: e.point.x, y: e.point.y } : null)
      })
    })
    map.on('mouseout', () => {
      cancelAnimationFrame(raf)
      opts.onFeatureHover?.(null)
    })
  }

  const whenIdle = () =>
    new Promise<void>((resolve) => {
      map.once('idle', () => resolve())
      map.triggerRepaint()
    })

  return {
    async setLayers(layers: LoadedLayer[]) {
      for (const id of ids) {
        for (const suffix of ['-fill', '-line', '-circle']) if (map.getLayer(id + suffix)) map.removeLayer(id + suffix)
        if (map.getSource(id)) map.removeSource(id)
      }
      ids = []
      clickLayers = []
      for (const l of layers) {
        const id = l.meta.id
        ids.push(id)
        map.addSource(id, { type: 'geojson', data: l.data, tolerance: 0.375 })
        const kind = geomKind(l.meta)
        if (kind === 'polygon') {
          map.addLayer({ id: `${id}-fill`, type: 'fill', source: id, paint: { 'fill-color': l.color, 'fill-opacity': 0.25 } }, before())
          map.addLayer({ id: `${id}-line`, type: 'line', source: id, paint: { 'line-color': l.color, 'line-width': 1 } }, before())
          clickLayers.push(`${id}-fill`)
        } else if (kind === 'line') {
          map.addLayer({ id: `${id}-line`, type: 'line', source: id, paint: { 'line-color': l.color, 'line-width': 1.5 } }, before())
          clickLayers.push(`${id}-line`)
        } else {
          map.addLayer({
            id: `${id}-circle`, type: 'circle', source: id,
            paint: { 'circle-radius': 4, 'circle-color': l.color, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 },
          }, before())
          clickLayers.push(`${id}-circle`)
        }
      }
      await whenIdle()
    },
    setCamera(c) {
      silent = true
      map.jumpTo({ center: c.center, zoom: toML(c.zoom) })
      silent = false
    },
    getCamera,
    fitBounds(b) {
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { animate: false, padding: 20 })
    },
    whenIdle,
    resize: () => map.resize(),
    setOverlay(fc) {
      if (!fc?.features.length && !overlayReady) return
      ensureOverlay()
      ;(map.getSource('overlay') as GeoJSONSource | undefined)?.setData(fc ?? EMPTY)
    },
    setMode(mode) {
      if (mode === 'measure') map.doubleClickZoom.disable()
      else map.doubleClickZoom.enable()
    },
    destroy: () => map.remove(),
  }
}
