import { Deck, type MapViewState } from '@deck.gl/core'
import { GeoJsonLayer } from '@deck.gl/layers'
import { PathStyleExtension } from '@deck.gl/extensions'
import type { Layer } from '@deck.gl/core'
import { Map as MLMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import './maplibre-worker'
import type { Feature } from 'geojson'
import type { AdapterOptions, Camera, LoadedLayer, MapAdapter, OverlayFC } from '../types'
import { HIGHLIGHT_RGB, MEASURE_DASH, MEASURE_HALO_WIDTH, MEASURE_INK_RGB, MEASURE_VERTEX_RADIUS, MEASURE_WIDTH } from '../lib/overlayStyle'
import { baseStyle } from './maplibre'
import { geomKind, hexToRgb } from '../lib/data'
import { nextFrames } from '../lib/basemap'

// deck.gl usa a mesma escala de zoom do MapLibre (512px)
const toDeck = (c: Camera): MapViewState => ({ longitude: c.center[0], latitude: c.center[1], zoom: c.zoom - 1, pitch: 0, bearing: 0 })

/** deck.gl em canvas próprio sobre um MapLibre não interativo (basemap) */
export async function createDeck(el: HTMLElement, opts: AdapterOptions): Promise<MapAdapter> {
  const baseEl = document.createElement('div')
  baseEl.className = 'map-host'
  const deckCanvas = document.createElement('canvas')
  deckCanvas.className = 'map-host'
  deckCanvas.style.width = '100%'
  deckCanvas.style.height = '100%'
  el.append(baseEl, deckCanvas)

  const base = new MLMap({
    container: baseEl,
    style: baseStyle(opts.basemap),
    interactive: false,
    center: opts.camera.center,
    zoom: opts.camera.zoom - 1,
    attributionControl: { compact: true },
    renderWorldCopies: false,
  })

  let viewState = toDeck(opts.camera)
  let silent = false
  const getCamera = (): Camera => ({ center: [viewState.longitude, viewState.latitude], zoom: viewState.zoom + 1 })
  const syncBase = () => base.jumpTo({ center: [viewState.longitude, viewState.latitude], zoom: viewState.zoom })

  // camadas de dados + sobreposição de medição (sempre por cima)
  let dataLayers: Layer[] = []
  let overlayLayers: Layer[] = []
  const render = () => deck.setProps({ layers: [...dataLayers, ...overlayLayers] })
  const dashExt = new PathStyleExtension({ dash: true })

  let idleResolvers: (() => void)[] = []
  const deck = new Deck({
    canvas: deckCanvas,
    viewState,
    controller: { doubleClickZoom: true, dragRotate: false },
    layers: [],
    useDevicePixels: true,
    onViewStateChange: ({ viewState: vs }) => {
      viewState = vs as MapViewState
      deck.setProps({ viewState })
      syncBase()
      if (!silent) opts.onCameraChange?.(getCamera())
    },
    // picking na GPU só quando alguém usa (o benchmark não passa callbacks)
    onClick: opts.onFeatureClick
      ? (info) => {
          const f = info.object as Feature | undefined
          opts.onFeatureClick?.(f ? { layerId: String(info.layer?.id ?? ''), properties: (f.properties ?? {}) as Record<string, unknown> } : null)
        }
      : undefined,
    onHover:
      opts.onFeatureHover
        ? (info) => {
            const f = info.object as Feature | undefined
            opts.onFeatureHover?.(
              f ? { layerId: String(info.layer?.id ?? ''), properties: (f.properties ?? {}) as Record<string, unknown>, x: info.x, y: info.y } : null,
            )
          }
        : undefined,
    onAfterRender: () => {
      if (idleResolvers.length && deck.isInitialized && (deck.props.layers as GeoJsonLayer[]).every((l) => l.isLoaded)) {
        const rs = idleResolvers
        idleResolvers = []
        rs.forEach((r) => r())
      }
    },
    getCursor: ({ isHovering, isDragging }) => (isDragging ? 'grabbing' : isHovering ? 'pointer' : 'grab'),
  })

  await new Promise<void>((r) => (base.loaded() ? r() : base.once('load', () => r())))
  // Coordenadas de clique/movimento direto pelo viewport (sem picking na GPU, que é assíncrono e caro):
  // a medição só precisa da posição, não da feição.
  const unproject = (e: MouseEvent): [number, number] | null => {
    const vp = deck.getViewports()[0]
    if (!vp) return null
    const r = deckCanvas.getBoundingClientRect()
    const [lng, lat] = vp.unproject([e.clientX - r.left, e.clientY - r.top])
    return [lng, lat]
  }
  if (opts.onMapClick) {
    let down: { x: number; y: number } | null = null
    deckCanvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
    deckCanvas.addEventListener('click', (e) => {
      // ignora o "click" que encerra um arrasto (pan)
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return
      const p = unproject(e)
      if (p) opts.onMapClick?.(p)
    })
  }
  if (opts.onPointerMove) {
    deckCanvas.addEventListener('pointermove', (e) => opts.onPointerMove?.(unproject(e)))
    deckCanvas.addEventListener('mouseleave', () => opts.onPointerMove?.(null))
  }

  const whenIdle = async () => {
    await new Promise<void>((resolve) => {
      idleResolvers.push(resolve)
      deck.redraw('whenIdle')
    })
    await nextFrames(1)
  }

  return {
    async setLayers(layers: LoadedLayer[]) {
      {
        dataLayers = layers.map((l) => {
          const rgb = hexToRgb(l.color)
          const kind = geomKind(l.meta)
          return new GeoJsonLayer({
            id: l.meta.id,
            data: l.data,
            pickable: !!(opts.onFeatureClick || opts.onFeatureHover),
            stroked: true,
            filled: true,
            getFillColor: kind === 'point' ? [...rgb, 230] : [...rgb, 64],
            getLineColor: kind === 'point' ? [255, 255, 255, 255] : [...rgb, 255],
            lineWidthUnits: 'pixels',
            getLineWidth: kind === 'line' ? 1.5 : 1,
            pointType: 'circle',
            pointRadiusUnits: 'pixels',
            getPointRadius: 4,
          })
        })
        render()
      }
      await whenIdle()
    },
    setCamera(c) {
      silent = true
      viewState = toDeck(c)
      deck.setProps({ viewState })
      syncBase()
      silent = false
    },
    getCamera,
    fitBounds(b) {
      const cam = base.cameraForBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 20 })
      if (!cam?.center) return
      const center = cam.center as { lng: number; lat: number }
      viewState = { ...viewState, longitude: center.lng, latitude: center.lat, zoom: cam.zoom ?? viewState.zoom }
      deck.setProps({ viewState })
      syncBase()
    },
    whenIdle,
    setOverlay(fc: OverlayFC | null) {
      const feats = fc?.features ?? []
      const pick = (role: string) => ({ type: 'FeatureCollection' as const, features: feats.filter((f) => f.properties.role === role) })
      overlayLayers = feats.length
        ? [
            new GeoJsonLayer({
              id: 'overlay-zone', data: pick('zone'), stroked: true, filled: false,
              getLineColor: [...HIGHLIGHT_RGB, 255], lineWidthUnits: 'pixels', getLineWidth: 2,
              extensions: [dashExt], getDashArray: [4, 2.5],
            } as ConstructorParameters<typeof GeoJsonLayer>[0]),
            new GeoJsonLayer({
              id: 'overlay-highlight-halo', data: pick('highlight'), stroked: true, filled: false,
              getLineColor: [255, 255, 255, 230], lineWidthUnits: 'pixels', getLineWidth: 7, lineCapRounded: true, lineJointRounded: true,
            }),
            new GeoJsonLayer({
              id: 'overlay-highlight', data: pick('highlight'), stroked: true, filled: false,
              getLineColor: [...HIGHLIGHT_RGB, 255], lineWidthUnits: 'pixels', getLineWidth: 3.5, lineCapRounded: true, lineJointRounded: true,
            }),
            new GeoJsonLayer({
              id: 'overlay-highlight-point', data: pick('highlight-point'), pointType: 'circle', stroked: true, filled: true,
              getFillColor: [...HIGHLIGHT_RGB, 64], getLineColor: [...HIGHLIGHT_RGB, 255],
              pointRadiusUnits: 'pixels', getPointRadius: 11, lineWidthUnits: 'pixels', getLineWidth: 3,
            }),
            new GeoJsonLayer({
              id: 'measure-halo', data: pick('line'), stroked: true, filled: false,
              getLineColor: [255, 255, 255, 230], lineWidthUnits: 'pixels', getLineWidth: MEASURE_HALO_WIDTH,
              lineCapRounded: true, lineJointRounded: true,
            }),
            new GeoJsonLayer({
              id: 'measure-line', data: pick('line'), stroked: true, filled: false,
              getLineColor: [...MEASURE_INK_RGB, 255], lineWidthUnits: 'pixels', getLineWidth: MEASURE_WIDTH,
              extensions: [dashExt],
              // dash em múltiplos da largura da linha
              getDashArray: [MEASURE_DASH[0] / MEASURE_WIDTH, MEASURE_DASH[1] / MEASURE_WIDTH],
              dashJustified: true,
            } as ConstructorParameters<typeof GeoJsonLayer>[0]),
            new GeoJsonLayer({
              id: 'measure-preview', data: pick('preview'), stroked: true, filled: false,
              getLineColor: [...MEASURE_INK_RGB, 140], lineWidthUnits: 'pixels', getLineWidth: 1.5,
              extensions: [dashExt], getDashArray: [4, 2.7],
            } as ConstructorParameters<typeof GeoJsonLayer>[0]),
            new GeoJsonLayer({
              id: 'measure-vertex', data: pick('vertex'), pointType: 'circle', stroked: true, filled: true,
              getFillColor: [255, 255, 255, 255], getLineColor: [...MEASURE_INK_RGB, 255],
              pointRadiusUnits: 'pixels', getPointRadius: MEASURE_VERTEX_RADIUS, lineWidthUnits: 'pixels', getLineWidth: 2,
            }),
          ]
        : []
      render()
    },
    setMode(mode) {
      deck.setProps({ controller: { doubleClickZoom: mode !== 'measure', dragRotate: false } })
    },
    resize() {
      base.resize()
      deck.redraw('resize')
    },
    destroy() {
      deck.finalize()
      base.remove()
      baseEl.remove()
      deckCanvas.remove()
    },
  }
}
