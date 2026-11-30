import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { FeatureHit, FeatureHover, LibId, LoadedLayer, MapAdapter, OverlayFC } from '@/types'
import { LayerSymbol } from './LayerSymbol'
import { featureLabel } from '@/lib/feature'
import { basemapById, type BasemapId } from '@/lib/basemaps'
import { libById } from '@/libs/registry'
import { BRAZIL_CAMERA } from '@/lib/basemap'
import type { CameraBus, MapStats } from '@/lib/camera'

interface Props {
  lib: LibId
  layers: LoadedLayer[]
  basemap: BasemapId
  bus?: CameraBus
  panelId?: string
  onFeatureClick?: (hit: FeatureHit | null) => void
  onStats?: (s: MapStats) => void
  /** Mostra tooltip com camada/feição ao passar o mouse (padrão: ligado) */
  hoverTooltip?: boolean
  /** Sobreposição de medição desenhada pela própria biblioteca */
  overlay?: OverlayFC | null
  /** Modo de medição: cursor em cruz, sem zoom por duplo clique, sem tooltip */
  measuring?: boolean
  onMapClick?: (p: [number, number]) => void
  onPointerMove?: (p: [number, number] | null) => void
}

type PlacedHover = FeatureHover & { flipX: boolean; flipY: boolean }

interface Mounted {
  key: string
  adapter: MapAdapter
}

export function MapView({
  lib, layers, basemap, bus, panelId = 'main', onFeatureClick, onStats, hoverTooltip = true,
  overlay = null, measuring = false, onMapClick, onPointerMove,
}: Props) {
  const [hoverState, setHoverState] = useState<{ key: string; hover: PlacedHover } | null>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState<Mounted | null>(null)
  const [drawn, setDrawn] = useState<{ adapter: MapAdapter; layers: LoadedLayer[] } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const statsRef = useRef<MapStats>({ status: 'iniciando' })
  const cbRef = useRef({ onFeatureClick, onStats, onMapClick, onPointerMove })
  useLayoutEffect(() => {
    cbRef.current = { onFeatureClick, onStats, onMapClick, onPointerMove }
  })

  const mapKey = `${lib}:${basemap}`
  const adapter = mounted?.key === mapKey ? mounted.adapter : null
  const hover = hoverState?.key === mapKey ? hoverState.hover : null
  const busy = !failed && (!adapter || drawn?.adapter !== adapter || drawn.layers !== layers)
  const label = !adapter ? 'iniciando' : 'renderizando'

  // cria / destrói o mapa quando muda a biblioteca ou o basemap
  useEffect(() => {
    const emit = (patch: Partial<MapStats>) => {
      statsRef.current = { ...statsRef.current, ...patch }
      cbRef.current.onStats?.(statsRef.current)
    }
    const host = hostRef.current!
    const el = document.createElement('div')
    el.className = 'map-host'
    host.append(el)
    let disposed = false
    let created: MapAdapter | null = null
    let unsub: (() => void) | undefined
    emit({ status: 'iniciando', initMs: undefined, renderMs: undefined, error: undefined })
    const t0 = performance.now()

    libById(lib)
      .load()
      .then((factory) =>
        factory(el, {
          basemap,
          camera: bus?.last ?? BRAZIL_CAMERA,
          onCameraChange: (c) => bus?.publish(panelId, c),
          onFeatureClick: (h) => cbRef.current.onFeatureClick?.(h),
          onMapClick: (p) => cbRef.current.onMapClick?.(p),
          onPointerMove: (p) => cbRef.current.onPointerMove?.(p),
          onFeatureHover: hoverTooltip
            ? (h) =>
                setHoverState(
                  h
                    ? {
                        key: `${lib}:${basemap}`,
                        hover: { ...h, flipX: h.x > host.clientWidth - 300, flipY: h.y > host.clientHeight - 110 },
                      }
                    : null,
                )
            : undefined,
        }),
      )
      .then(async (a) => {
        if (disposed) return a.destroy()
        created = a
        await a.whenIdle()
        if (disposed) return
        unsub = bus?.subscribe(panelId, (c) => a.setCamera(c))
        emit({ initMs: performance.now() - t0 })
        setFailed(null)
        setMounted({ key: `${lib}:${basemap}`, adapter: a })
      })
      .catch((e) => {
        emit({ status: 'erro', error: String(e?.message ?? e) })
        setFailed(String(e?.message ?? e))
      })

    const ro = new ResizeObserver(() => created?.resize())
    ro.observe(host)
    return () => {
      disposed = true
      ro.disconnect()
      unsub?.()
      created?.destroy()
      el.remove()
    }
  }, [lib, basemap, bus, panelId, hoverTooltip])

  // sobreposição de medição e modo de interação
  useEffect(() => {
    adapter?.setOverlay(overlay)
  }, [adapter, overlay])
  useEffect(() => {
    adapter?.setMode(measuring ? 'measure' : 'default')
  }, [adapter, measuring])

  // entrega as camadas ao mapa
  useEffect(() => {
    if (!adapter) return
    const emit = (patch: Partial<MapStats>) => {
      statsRef.current = { ...statsRef.current, ...patch }
      cbRef.current.onStats?.(statsRef.current)
    }
    let cancel = false
    emit({ status: 'renderizando' })
    const t0 = performance.now()
    adapter
      .setLayers(layers)
      .then(() => {
        if (cancel) return
        emit({ status: 'pronto', renderMs: performance.now() - t0 })
        setDrawn({ adapter, layers })
      })
      .catch((e) => {
        emit({ status: 'erro', error: String(e?.message ?? e) })
        setFailed(String(e?.message ?? e))
      })
    return () => {
      cancel = true
    }
  }, [adapter, layers])

  return (
    <div className={`relative isolate h-full w-full overflow-hidden bg-slate-50 ${measuring ? 'measuring' : ''}`}>
      <div ref={hostRef} className="absolute inset-0" />
      {busy && (
        <div className="pointer-events-none absolute inset-x-0 top-2 z-[1000] flex justify-center">
          <span className="flex items-center gap-2 rounded-full bg-background/90 px-3 py-1 text-xs shadow">
            <Loader2 className="size-3 animate-spin" /> {label}…
          </span>
        </div>
      )}
      {basemapById(basemap).kind === 'vector' && !libById(lib).vectorBasemap && (
        <div className="pointer-events-none absolute right-2 bottom-7 z-[1001] rounded bg-background/90 px-2 py-0.5 text-[10px] text-muted-foreground shadow">
          {libById(lib).short} não desenha mapa base vetorial · usando OSM raster
        </div>
      )}
      {hover && !measuring && <HoverTooltip hover={hover} layers={layers} />}
      {failed && (
        <div className="absolute inset-x-4 top-12 z-[1000] rounded-md bg-destructive/10 p-3 text-xs text-destructive">
          Erro: {failed}
        </div>
      )}
    </div>
  )
}

function HoverTooltip({ hover, layers }: { hover: PlacedHover; layers: LoadedLayer[] }) {
  const layer = layers.find((l) => l.meta.id === hover.layerId)
  if (!layer) return null
  const label = featureLabel(layer.meta.fields, hover.properties)
  return (
    <div
      className="pointer-events-none absolute z-[1001] max-w-72 rounded-md border bg-popover px-2.5 py-1.5 text-xs text-popover-foreground shadow-md"
      style={{
        left: hover.x + (hover.flipX ? -14 : 14),
        top: hover.y + (hover.flipY ? -14 : 14),
        transform: `translate(${hover.flipX ? '-100%' : '0'}, ${hover.flipY ? '-100%' : '0'})`,
      }}
    >
      <div className="flex items-center gap-1.5 font-medium">
        <LayerSymbol meta={layer.meta} color={layer.color} size={12} />
        <span className="truncate">{layer.meta.name}</span>
      </div>
      {label && (
        <div className="mt-0.5 truncate">
          <span className="text-muted-foreground">{label.field}: </span>
          {label.value}
        </div>
      )}
      <div className="mt-0.5 text-[10px] text-muted-foreground">clique para ver atributos</div>
    </div>
  )
}
