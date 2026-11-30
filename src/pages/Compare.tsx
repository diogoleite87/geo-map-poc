import { useMemo, useState } from 'react'
import { Globe2, Info, Maximize } from 'lucide-react'
import { WORLD_CAMERA } from '@/lib/basemap'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LibSelect } from '@/components/LibSelect'
import { MapLegend } from '@/components/MapLegend'
import { MapView } from '@/components/MapView'
import { CameraBus, fitAll, type MapStats } from '@/lib/camera'
import { StatsBadges } from '@/components/StatsBar'
import { useAppState, useFilteredLayers, useLoadedLayers, useStateShape } from '@/lib/store'
import { useFps } from '@/lib/perf'
import { useMeasure } from '@/lib/useMeasure'
import { MeasureButton, MeasurePanel } from '@/components/MeasurePanel'
import { FilterButton, FilterPanel } from '@/components/FilterPanel'
import { mergeOverlays, zoneOverlay } from '@/lib/overlays'
import type { Filters } from '@/lib/filters'
import type { LibId } from '@/types'

const DEFAULT: LibId[] = ['maplibre', 'leaflet-canvas', 'openlayers', 'deckgl']

export default function Compare() {
  const { selected, colorOf, quality, basemap, filters, setFilters, hidden } = useAppState()
  const { layers: allLayers, loading } = useLoadedLayers(selected, quality, colorOf)
  const filteredLayers = useFilteredLayers(allLayers)
  const layers = useMemo(() => filteredLayers.filter((l) => !hidden.includes(l.meta.id)), [filteredLayers, hidden])
  const stateShape = useStateShape(filters)
  const [filterOpen, setFilterOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [count, setCount] = useState(2)
  const [libs, setLibs] = useState<LibId[]>(DEFAULT)
  const [sync, setSync] = useState(true)
  const [syncBus] = useState(() => new CameraBus())
  const [stats, setStats] = useState<Record<number, MapStats>>({})
  const fps = useFps()
  const measure = useMeasure()
  const overlay = useMemo(() => mergeOverlays(zoneOverlay(filters, stateShape), measure.overlay), [filters, stateShape, measure.overlay])

  const cols = count === 1 ? 'grid-cols-1' : count === 2 ? 'grid-cols-2' : 'grid-cols-2 grid-rows-2'
  const panels = Array.from({ length: count }, (_, i) => i)

  return (
    <div className="absolute inset-0 flex flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-2">
        <ToggleGroup type="single" variant="outline" size="sm" value={String(count)} onValueChange={(v) => v && setCount(Number(v))}>
          {[1, 2, 3, 4].map((n) => (
            <ToggleGroupItem key={n} value={String(n)}>{n}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="flex items-center gap-2">
          <Switch id="sync" checked={sync} onCheckedChange={setSync} />
          <Label htmlFor="sync">Sincronizar câmera</Label>
        </div>
        <Button size="sm" variant="outline" disabled={!sync} onClick={() => fitAll(syncBus, layers)}>
          <Maximize /> Enquadrar
        </Button>
        <FilterButton open={filterOpen} onToggle={() => setFilterOpen((v) => !v)} />
        <MeasureButton m={measure} size="sm" />
        <Button size="sm" variant="outline" disabled={!sync} onClick={() => syncBus.publish('__world__', WORLD_CAMERA)}>
          <Globe2 /> Mundo
        </Button>
        {loading && <span className="text-xs text-muted-foreground">Baixando GeoJSON…</span>}
        <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          FPS da página: <Badge variant="secondary" className="tabular-nums">{fps.toFixed(0)}</Badge>
          <Tooltip>
            <TooltipTrigger><Info className="size-4" /></TooltipTrigger>
            <TooltipContent className="max-w-xs">
              Todos os mapas dividem a mesma thread principal, então o FPS é da página inteira.
              Para medir FPS isolado por biblioteca, use a aba Benchmark.
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
      <MapLegend
        className="absolute bottom-8 left-3 z-20"
        layers={filteredLayers}
        loading={loading}
        onZoom={(l) => sync && fitAll(syncBus, [l])}
      />
      <MeasurePanel m={measure} className="absolute right-3 bottom-8 z-20" />
      {filterOpen && (
        <FilterPanel
          className="absolute top-14 bottom-8 left-3 z-20 h-fit max-h-[calc(100%-5.5rem)]"
          layers={allLayers}
          filtered={filteredLayers}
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
      <div className={`grid h-full gap-px bg-border ${cols}`}>
        {panels.map((i) => {
          const lib = libs[i]
          return (
            <div key={i} className={`relative min-h-0 bg-background ${count === 3 && i === 2 ? 'col-span-2' : ''}`}>
              <MapView
                key={`${lib}-${sync}`}
                lib={lib}
                layers={layers}
                basemap={basemap}
                bus={sync ? syncBus : undefined}
                panelId={`p${i}`}
                onStats={(s) => setStats((st) => ({ ...st, [i]: s }))}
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
              <Card size="sm" className="absolute top-2 right-2 z-10 flex-row items-center gap-2 px-2 py-1.5">
                <LibSelect
                  value={lib}
                  className="w-48"
                  onChange={(v) => setLibs((ls) => ls.map((x, j) => (j === i ? v : x)))}
                />
                {stats[i] && <StatsBadges stats={stats[i]} />}
              </Card>
            </div>
          )
        })}
      </div>
      </div>
    </div>
  )
}
