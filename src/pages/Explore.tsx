import { useMemo, useState } from 'react'
import { Globe2, Maximize, X } from 'lucide-react'
import { WORLD_CAMERA } from '@/lib/basemap'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { LibSelect } from '@/components/LibSelect'
import { MapLegend } from '@/components/MapLegend'
import { MapView } from '@/components/MapView'
import { CameraBus, fitAll, fitBBox, type MapStats } from '@/lib/camera'
import { StatsBadges } from '@/components/StatsBar'
import { useAppState, useFilteredLayers, useLoadedLayers, useStateShape } from '@/lib/store'
import { useFps } from '@/lib/perf'
import { useMeasure } from '@/lib/useMeasure'
import { MeasureButton, MeasurePanel } from '@/components/MeasurePanel'
import { FilterButton, FilterPanel } from '@/components/FilterPanel'
import { SearchBox } from '@/components/SearchBox'
import { geometryBBox, type Filters } from '@/lib/filters'
import { mergeOverlays, outline, zoneOverlay } from '@/lib/overlays'
import type { FeatureHit, OverlayFC } from '@/types'


export default function Explore() {
  const { selected, colorOf, quality, basemap, catalog, filters, setFilters, hidden, lib, setLib } = useAppState()
  const [hit, setHit] = useState<FeatureHit | null>(null)
  const [stats, setStats] = useState<MapStats>({ status: 'iniciando' })
  const [bus] = useState(() => new CameraBus())
  const fps = useFps()
  const measure = useMeasure()

  const [filterOpen, setFilterOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [highlight, setHighlight] = useState<OverlayFC | null>(null)

  const { layers, loading, error } = useLoadedLayers(selected, quality, colorOf)
  const filtered = useFilteredLayers(layers)
  const visible = useMemo(() => filtered.filter((l) => !hidden.includes(l.meta.id)), [filtered, hidden])
  const stateShape = useStateShape(filters)
  const overlay = useMemo(
    () => mergeOverlays(zoneOverlay(filters, stateShape), highlight, measure.overlay),
    [filters, stateShape, highlight, measure.overlay],
  )
  const hitName = catalog?.layers.find((l) => l.id === hit?.layerId)?.name

  return (
    <div className="absolute inset-0">
      <MapView
        lib={lib}
        layers={visible}
        basemap={basemap}
        bus={bus}
        onFeatureClick={(h) => !measure.active && !picking && setHit(h)}
        onStats={setStats}
        overlay={overlay}
        measuring={measure.active || picking}
        onMapClick={(p) => {
          if (picking) {
            setPicking(false)
            setFilters((f: Filters) => (f.spatial.kind === 'radius' ? { ...f, spatial: { ...f.spatial, center: p } } : f))
          } else measure.addPoint(p)
        }}
        onPointerMove={measure.moveCursor}
      />

      {/* coluna esquerda: busca, medição, filtros */}
      <div className="pointer-events-none absolute top-3 bottom-56 left-14 z-10 flex w-80 max-w-[calc(100%-4.5rem)] flex-col gap-2 [&>*]:pointer-events-auto">
        <SearchBox
          layers={visible}
          onClear={() => setHighlight(null)}
          onFeature={(r) => {
            const b = geometryBBox(r.feature.geometry)
            if (b) fitBBox(bus, b, r.feature.geometry.type.includes('Point') ? 13 : 16)
            setHighlight(mergeOverlays(outline(r.feature.geometry, 'highlight', 'highlight-point')))
            setHit({ layerId: r.layer.meta.id, properties: (r.feature.properties ?? {}) as Record<string, unknown> })
          }}
          onPlace={(p) => {
            if (p.bbox) fitBBox(bus, p.bbox, 14)
            else bus.publish('__place__', { center: [p.lng, p.lat], zoom: 12 })
            setHighlight(mergeOverlays(outline({ type: 'Point', coordinates: [p.lng, p.lat] }, 'highlight', 'highlight-point')))
            setHit(null)
          }}
        />
        <MeasurePanel m={measure} />
        {filterOpen && (
          <FilterPanel
            layers={layers}
            filtered={filtered}
            picking={picking}
            onPickCenter={() => {
              if (measure.active) measure.finish()
              setPicking((v) => !v)
            }}
            onClose={() => {
              setFilterOpen(false)
              setPicking(false)
            }}
          />
        )}
      </div>

      {/* barra superior */}
      <div className="pointer-events-none absolute top-3 right-3 left-[23rem] z-10 flex flex-wrap items-start justify-end gap-2">
        <Card size="sm" className="pointer-events-auto flex-row items-center gap-3 px-3 py-2">
          <LibSelect
            value={lib}
            onChange={(v) => {
              setLib(v)
              setHit(null)
            }}
          />
          <StatsBadges stats={stats} fps={fps} />
          <FilterButton open={filterOpen} onToggle={() => setFilterOpen((v) => !v)} />
          <MeasureButton m={measure} />
          <Button size="icon-sm" variant="outline" title="Enquadrar camadas" onClick={() => fitAll(bus, visible)}>
            <Maximize />
          </Button>
          <Button size="icon-sm" variant="outline" title="Ver o mundo inteiro" onClick={() => bus.publish('__world__', WORLD_CAMERA)}>
            <Globe2 />
          </Button>
        </Card>
      </div>

      {/* legenda */}
      {error && (
        <Alert variant="destructive" className="absolute bottom-8 left-80 z-10 w-80">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <MapLegend
        className="absolute bottom-8 left-3 z-10"
        layers={filtered}
        loading={loading}
        onZoom={(l) => fitAll(bus, [l])}
      />

      {/* inspetor de feição */}
      {hit && (
        <Card size="sm" className="absolute top-16 right-3 z-10 w-80 gap-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="truncate text-sm">{hitName ?? hit.layerId}</CardTitle>
            <Button size="icon-xs" variant="ghost" onClick={() => setHit(null)}><X /></Button>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-72">
              <dl className="space-y-1.5 pr-3 text-xs">
                {Object.entries(hit.properties).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium break-words">{v == null || v === '' ? '—' : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </ScrollArea>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
