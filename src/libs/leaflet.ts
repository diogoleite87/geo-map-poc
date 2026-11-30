import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { AdapterOptions, Camera, LoadedLayer, MapAdapter, OverlayFC } from '../types'
import { HIGHLIGHT, MEASURE_DASH, MEASURE_HALO, MEASURE_HALO_WIDTH, MEASURE_INK, MEASURE_VERTEX_RADIUS, MEASURE_WIDTH } from '../lib/overlayStyle'
import { nextFrames } from '../lib/basemap'
import { basemapById, resolveFor } from '../lib/basemaps'
import { geomKind } from '../lib/data'

export function createLeaflet(renderer: 'svg' | 'canvas') {
  return async (el: HTMLElement, opts: AdapterOptions): Promise<MapAdapter> => {
    const r = renderer === 'canvas' ? L.canvas({ padding: 0.2 }) : L.svg({ padding: 0.2 })
    const map = L.map(el, {
      renderer: r,
      preferCanvas: renderer === 'canvas',
      zoomControl: true,
      center: [opts.camera.center[1], opts.camera.center[0]],
      zoom: opts.camera.zoom,
      zoomSnap: 0,
      worldCopyJump: false,
      attributionControl: true,
    })
    // Leaflet não desenha estilo vetorial: cai para OSM raster
    const bm = resolveFor(basemapById(opts.basemap), false)
    if (bm.kind === 'raster' && bm.url) {
      L.tileLayer(bm.url, {
        subdomains: bm.subdomains ?? 'abc',
        attribution: bm.attribution,
        maxNativeZoom: bm.maxZoom,
        maxZoom: 20,
      }).addTo(map)
    }

    let silent = false
    const getCamera = (): Camera => {
      const c = map.getCenter()
      return { center: [c.lng, c.lat], zoom: map.getZoom() }
    }
    map.on('move', () => {
      if (!silent) opts.onCameraChange?.(getCamera())
    })
    // Eventos só são registrados se alguém usa: no benchmark nenhum callback é passado,
    // então não há custo de detecção de clique/hover
    const interactive = !!(opts.onFeatureClick || opts.onFeatureHover || opts.onMapClick)
    if (opts.onMapClick || opts.onFeatureClick) {
      map.on('click', (e: L.LeafletMouseEvent) => {
        opts.onMapClick?.([e.latlng.lng, e.latlng.lat])
        opts.onFeatureClick?.(null)
      })
    }
    if (opts.onPointerMove) {
      map.on('mousemove', (e: L.LeafletMouseEvent) => opts.onPointerMove?.([e.latlng.lng, e.latlng.lat]))
      map.on('mouseout', () => opts.onPointerMove?.(null))
    }

    // sobreposição (medição/destaque/zona): criada só no primeiro uso
    let overlay: { group: L.LayerGroup; renderer: L.Renderer } | null = null
    const ensureOverlay = () => {
      if (!overlay) {
        map.createPane('measure').style.zIndex = '650'
        overlay = { group: L.layerGroup().addTo(map), renderer: L.svg({ pane: 'measure', padding: 0.5 }) }
      }
      return overlay
    }
    const dash = MEASURE_DASH.join(' ')

    let groups: L.GeoJSON[] = []

    return {
      async setLayers(layers: LoadedLayer[]) {
        groups.forEach((g) => g.remove())
        groups = layers.map((l) => {
          const kind = geomKind(l.meta)
          const g = L.geoJSON(l.data, {
            style: () => ({
              color: l.color,
              weight: kind === 'polygon' ? 1 : 1.5,
              fillColor: l.color,
              fillOpacity: 0.25,
              renderer: r,
              interactive,
            }),
            pointToLayer: (_f, latlng) =>
              L.circleMarker(latlng, {
                radius: 4, color: '#fff', weight: 1, fillColor: l.color, fillOpacity: 0.9, renderer: r, interactive,
              }),
          })
          if (opts.onFeatureClick || opts.onMapClick) {
            g.on('click', (e: L.LeafletMouseEvent) => {
              L.DomEvent.stopPropagation(e)
              opts.onMapClick?.([e.latlng.lng, e.latlng.lat])
              const f = (e.propagatedFrom as L.Layer & { feature?: GeoJSON.Feature }).feature
              opts.onFeatureClick?.({ layerId: l.meta.id, properties: (f?.properties ?? {}) as Record<string, unknown> })
            })
          }
          if (opts.onFeatureHover) {
            const hover = (e: L.LeafletMouseEvent) => {
              const f = (e.propagatedFrom as L.Layer & { feature?: GeoJSON.Feature }).feature
              opts.onFeatureHover?.({
                layerId: l.meta.id,
                properties: (f?.properties ?? {}) as Record<string, unknown>,
                x: e.containerPoint.x,
                y: e.containerPoint.y,
              })
            }
            g.on('mouseover', hover)
            g.on('mousemove', hover)
            g.on('mouseout', () => opts.onFeatureHover?.(null))
          }
          g.addTo(map)
          return g
        })
        await nextFrames(2)
      },
      setCamera(c) {
        silent = true
        map.setView([c.center[1], c.center[0]], c.zoom, { animate: false })
        silent = false
      },
      getCamera,
      fitBounds(b) {
        map.fitBounds([[b[1], b[0]], [b[3], b[2]]], { animate: false, padding: [20, 20] })
      },
      whenIdle: () => nextFrames(2),
      resize: () => map.invalidateSize({ animate: false }),
      setOverlay(fc: OverlayFC | null) {
        if (!fc?.features.length && !overlay) return
        const { group, renderer: renderer } = ensureOverlay()
        group.clearLayers()
        const base = { pane: 'measure', renderer, interactive: false }
        for (const f of fc?.features ?? []) {
          const role = f.properties.role
          if (f.geometry.type === 'LineString') {
            const ll = f.geometry.coordinates.map(([x, y]) => L.latLng(y, x))
            if (role === 'line') {
              L.polyline(ll, { ...base, color: MEASURE_HALO, weight: MEASURE_HALO_WIDTH, opacity: 0.9 }).addTo(group)
              L.polyline(ll, { ...base, color: MEASURE_INK, weight: MEASURE_WIDTH, dashArray: dash }).addTo(group)
            } else if (role === 'highlight') {
              L.polyline(ll, { ...base, color: MEASURE_HALO, weight: 7, opacity: 0.9 }).addTo(group)
              L.polyline(ll, { ...base, color: HIGHLIGHT, weight: 3.5 }).addTo(group)
            } else if (role === 'zone') {
              L.polyline(ll, { ...base, color: HIGHLIGHT, weight: 2, dashArray: '8 5' }).addTo(group)
            } else {
              L.polyline(ll, { ...base, color: MEASURE_INK, weight: 1.5, dashArray: dash, opacity: 0.55 }).addTo(group)
            }
          } else {
            const [x, y] = f.geometry.coordinates
            if (role === 'highlight-point') {
              L.circleMarker([y, x], { ...base, radius: 11, color: HIGHLIGHT, weight: 3, fillColor: HIGHLIGHT, fillOpacity: 0.25 }).addTo(group)
            } else {
              L.circleMarker([y, x], {
                ...base, radius: MEASURE_VERTEX_RADIUS, color: MEASURE_INK, weight: 2, fillColor: '#fff', fillOpacity: 1,
              }).addTo(group)
            }
          }
        }
      },
      setMode(mode) {
        if (mode === 'measure') map.doubleClickZoom.disable()
        else map.doubleClickZoom.enable()
      },
      destroy() {
        map.remove()
      },
    }
  }
}
