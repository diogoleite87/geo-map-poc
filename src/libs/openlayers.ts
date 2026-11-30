import OLMap from 'ol/Map'
import View from 'ol/View'
import TileLayer from 'ol/layer/Tile'
import XYZ from 'ol/source/XYZ'
import VectorLayer from 'ol/layer/Vector'
import WebGLVectorLayer from 'ol/layer/WebGLVector'
import VectorSource from 'ol/source/Vector'
import GeoJSON from 'ol/format/GeoJSON'
import { Circle, Fill, Stroke, Style } from 'ol/style'
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj'
import { defaults as defaultControls } from 'ol/control/defaults'
import type BaseLayer from 'ol/layer/Base'
import type { FeatureLike } from 'ol/Feature'
import 'ol/ol.css'
import type { AdapterOptions, Camera, FeatureHover, LoadedLayer, MapAdapter, OverlayFC } from '../types'
import DoubleClickZoom from 'ol/interaction/DoubleClickZoom'
import { HIGHLIGHT, MEASURE_DASH, MEASURE_HALO, MEASURE_HALO_WIDTH, MEASURE_INK, MEASURE_VERTEX_RADIUS, MEASURE_WIDTH } from '../lib/overlayStyle'
import { MapboxVectorLayer } from 'ol-mapbox-style'
import { basemapById, rasterUrls, type Basemap } from '../lib/basemaps'
import { geomKind, hexToRgb } from '../lib/data'

const format = new GeoJSON({ dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' })

function canvasLayer(l: LoadedLayer) {
  const [r, g, b] = hexToRgb(l.color)
  const kind = geomKind(l.meta)
  const style =
    kind === 'point'
      ? new Style({
          image: new Circle({ radius: 4, fill: new Fill({ color: l.color }), stroke: new Stroke({ color: '#fff', width: 1 }) }),
        })
      : new Style({
          fill: new Fill({ color: `rgba(${r},${g},${b},0.25)` }),
          stroke: new Stroke({ color: l.color, width: kind === 'polygon' ? 1 : 1.5 }),
        })
  return new VectorLayer({
    source: new VectorSource({ features: format.readFeatures(l.data) }),
    style,
    properties: { layerId: l.meta.id },
  })
}

function webglLayer(l: LoadedLayer) {
  const [r, g, b] = hexToRgb(l.color)
  const kind = geomKind(l.meta)
  return new WebGLVectorLayer({
    source: new VectorSource({ features: format.readFeatures(l.data) }),
    style: {
      'fill-color': [r, g, b, 0.25],
      'stroke-color': [r, g, b, 1],
      'stroke-width': kind === 'polygon' ? 1 : 1.5,
      'circle-radius': 4,
      'circle-fill-color': [r, g, b, 0.9],
      'circle-stroke-color': [255, 255, 255, 1],
      'circle-stroke-width': 1,
    },
    properties: { layerId: l.meta.id },
  })
}

function baseLayers(bm: Basemap): BaseLayer[] {
  if (bm.kind === 'raster') {
    return [
      new TileLayer({
        source: new XYZ({ urls: rasterUrls(bm), attributions: bm.attribution, maxZoom: bm.maxZoom ?? 19, crossOrigin: 'anonymous' }),
      }),
    ]
  }
  if (bm.kind === 'vector' && bm.styleUrl) {
    // ol-mapbox-style interpreta o estilo MapLibre e desenha os vector tiles em Canvas
    return [new MapboxVectorLayer({ styleUrl: bm.styleUrl, declutter: true })]
  }
  return []
}

const wrapLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

const measureStyles = {
  line: [
    new Style({ stroke: new Stroke({ color: MEASURE_HALO, width: MEASURE_HALO_WIDTH }) }),
    new Style({ stroke: new Stroke({ color: MEASURE_INK, width: MEASURE_WIDTH, lineDash: [...MEASURE_DASH] }) }),
  ],
  preview: [new Style({ stroke: new Stroke({ color: 'rgba(15,23,42,0.55)', width: 1.5, lineDash: [...MEASURE_DASH] }) })],
  vertex: [
    new Style({
      image: new Circle({ radius: MEASURE_VERTEX_RADIUS, fill: new Fill({ color: '#fff' }), stroke: new Stroke({ color: MEASURE_INK, width: 2 }) }),
    }),
  ],
  highlight: [
    new Style({ stroke: new Stroke({ color: MEASURE_HALO, width: 7 }) }),
    new Style({ stroke: new Stroke({ color: HIGHLIGHT, width: 3.5 }) }),
  ],
  'highlight-point': [
    new Style({
      image: new Circle({ radius: 11, fill: new Fill({ color: 'rgba(245,158,11,0.25)' }), stroke: new Stroke({ color: HIGHLIGHT, width: 3 }) }),
    }),
  ],
  zone: [new Style({ stroke: new Stroke({ color: HIGHLIGHT, width: 2, lineDash: [8, 5] }) })],
}

export function createOpenLayers(renderer: 'canvas' | 'webgl') {
  return async (el: HTMLElement, opts: AdapterOptions): Promise<MapAdapter> => {
    const view = new View({ center: fromLonLat(opts.camera.center), zoom: opts.camera.zoom })
    const map = new OLMap({
      target: el,
      view,
      controls: defaultControls({ rotate: false, attributionOptions: { collapsible: true } }),
      layers: baseLayers(basemapById(opts.basemap)),
    })

    let silent = false
    const getCamera = (): Camera => {
      const [lng, lat] = toLonLat(view.getCenter() ?? [0, 0])
      return { center: [lng, lat], zoom: view.getZoom() ?? 0 }
    }
    view.on(['change:center', 'change:resolution'], () => {
      if (!silent) opts.onCameraChange?.(getCamera())
    })

    let vectors: BaseLayer[] = []
    // só as camadas de dados entram na detecção (não o mapa base vetorial nem a medição)
    const layerFilter = (l: BaseLayer) => vectors.includes(l)

    // sobreposição (medição/destaque/zona): criada só no primeiro uso
    let overlaySource: VectorSource | null = null
    const ensureOverlay = () => {
      if (!overlaySource) {
        overlaySource = new VectorSource()
        map.addLayer(
          new VectorLayer({
            source: overlaySource,
            zIndex: 1000,
            style: (f) => measureStyles[f.get('role') as keyof typeof measureStyles] ?? measureStyles.line,
          }),
        )
      }
      return overlaySource
    }

    const lngLatOf = (coord: number[]): [number, number] => {
      const [lng, lat] = toLonLat(coord)
      return [wrapLng(lng), lat]
    }
    if (opts.onMapClick) map.on('click', (e) => opts.onMapClick?.(lngLatOf(e.coordinate)))
    if (opts.onPointerMove) {
      map.on('pointermove', (e) => opts.onPointerMove?.(lngLatOf(e.coordinate)))
      el.addEventListener('mouseleave', () => opts.onPointerMove?.(null))
    }

    if (opts.onFeatureClick) map.on('singleclick', (e) => {
      let hit: { layerId: string; properties: Record<string, unknown> } | null = null
      map.forEachFeatureAtPixel(
        e.pixel,
        (f: FeatureLike, layer) => {
          const { geometry: _g, ...props } = f.getProperties()
          void _g
          hit = { layerId: String(layer?.get('layerId') ?? ''), properties: props }
          return true
        },
        { hitTolerance: 3, layerFilter },
      )
      opts.onFeatureClick?.(hit)
    })

    if (opts.onFeatureHover) {
      map.on('pointermove', (e) => {
        if (e.dragging) return
        const hover =
          map.forEachFeatureAtPixel(
            e.pixel,
            (f: FeatureLike, layer): FeatureHover => {
              const { geometry: _g, ...props } = f.getProperties()
              void _g
              return { layerId: String(layer?.get('layerId') ?? ''), properties: props, x: e.pixel[0], y: e.pixel[1] }
            },
            { hitTolerance: 3, layerFilter },
          ) ?? null
        el.style.cursor = hover ? 'pointer' : ''
        opts.onFeatureHover?.(hover)
      })
      el.addEventListener('mouseleave', () => opts.onFeatureHover?.(null))
    }

    const whenIdle = () =>
      new Promise<void>((resolve) => {
        map.once('rendercomplete', () => resolve())
        map.render()
      })

    return {
      async setLayers(layers) {
        vectors.forEach((v) => {
          map.removeLayer(v)
          v.dispose()
        })
        vectors = layers.map((l) => (renderer === 'webgl' ? webglLayer(l) : canvasLayer(l)))
        vectors.forEach((v) => map.addLayer(v))
        await whenIdle()
      },
      setCamera(c) {
        silent = true
        view.setCenter(fromLonLat(c.center))
        view.setZoom(c.zoom)
        silent = false
      },
      getCamera,
      fitBounds(b) {
        view.fit(transformExtent(b, 'EPSG:4326', 'EPSG:3857'), { padding: [20, 20, 20, 20], size: map.getSize() })
      },
      whenIdle,
      resize: () => map.updateSize(),
      setOverlay(fc: OverlayFC | null) {
        if (!fc?.features.length && !overlaySource) return
        const src = ensureOverlay()
        src.clear()
        if (fc?.features.length) src.addFeatures(format.readFeatures(fc))
      },
      setMode(mode) {
        map.getInteractions().forEach((i) => {
          if (i instanceof DoubleClickZoom) i.setActive(mode !== 'measure')
        })
      },
      destroy() {
        vectors.forEach((v) => v.dispose())
        map.setTarget(undefined)
        map.dispose()
      },
    }
  }
}
