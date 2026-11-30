import { useState } from 'react'
import { ChevronDown, Eye, EyeOff, Focus, Maximize, Repeat, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { LayerSymbol } from './LayerSymbol'
import { useAppState } from '@/lib/store'
import { fmtBytes, fmtInt, fmtMs } from '@/lib/data'
import type { LoadedLayer } from '@/types'

const kindLabel: Record<string, string> = {
  Polygon: 'polígonos', MultiPolygon: 'polígonos', LineString: 'linhas', MultiLineString: 'linhas', Point: 'pontos', MultiPoint: 'pontos',
}

/**
 * Legenda com controle de visibilidade (estado global: vale no Explorar, Comparar e sidebar).
 * Ctrl/⌘ + clique numa camada = mostrar só ela.
 */
export function MapLegend({
  layers, loading, className, onZoom,
}: {
  layers: LoadedLayer[]
  loading?: boolean
  className?: string
  /** enquadrar uma camada no mapa */
  onZoom?: (layer: LoadedLayer) => void
}) {
  const { hidden, setHidden, toggleHidden, toggleLayer } = useAppState()
  const [open, setOpen] = useState(true)
  const ids = layers.map((l) => l.meta.id)
  const visibleCount = ids.filter((id) => !hidden.includes(id)).length
  const all = layers.length > 0 && visibleCount === layers.length
  const none = visibleCount === 0
  const vertices = layers
    .filter((l) => !hidden.includes(l.meta.id))
    .reduce((a, l) => a + (l.quality === 'lite' && l.meta.lite ? l.meta.lite.vertices : l.meta.vertices), 0)

  const showAll = () => setHidden(hidden.filter((id) => !ids.includes(id)))
  const hideAll = () => setHidden([...new Set([...hidden, ...ids])])
  const invert = () => setHidden([...hidden.filter((id) => !ids.includes(id)), ...ids.filter((id) => !hidden.includes(id))])
  const solo = (id: string) => setHidden([...hidden.filter((x) => !ids.includes(x)), ...ids.filter((x) => x !== id)])

  return (
    <Card size="sm" className={`w-72 gap-0 overflow-hidden py-0 ${className ?? ''}`}>
      {/* cabeçalho: caixa mestre + título + recolher */}
      <div className="flex items-center gap-2 px-3 py-2">
        <Checkbox
          aria-label={all ? 'Ocultar todas as camadas' : 'Mostrar todas as camadas'}
          title={all ? 'Ocultar todas' : 'Mostrar todas'}
          disabled={!layers.length}
          checked={all ? true : none ? false : 'indeterminate'}
          onCheckedChange={() => (all ? hideAll() : showAll())}
        />
        <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
          <span className="text-sm font-medium">Legenda</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {visibleCount}/{layers.length} visíveis · {fmtInt(vertices)} vért.
          </span>
          <ChevronDown className={`ml-auto size-4 shrink-0 transition-transform ${open ? '' : '-rotate-90'}`} />
        </button>
      </div>

      {open && (
        <>
          {layers.length > 1 && (
            <div className="flex gap-1 border-t px-2 py-1">
              <Button size="xs" variant="ghost" className="h-6 px-1.5 text-[11px]" disabled={all} onClick={showAll}>
                <Eye /> Mostrar todas
              </Button>
              <Button size="xs" variant="ghost" className="h-6 px-1.5 text-[11px]" disabled={none} onClick={hideAll}>
                <EyeOff /> Ocultar todas
              </Button>
              <Button size="xs" variant="ghost" className="ml-auto h-6 px-1.5 text-[11px]" onClick={invert} title="Inverter visibilidade">
                <Repeat /> Inverter
              </Button>
            </div>
          )}
          <div className="max-h-64 overflow-x-hidden overflow-y-auto border-t px-1.5 py-1">
            {loading && <p className="px-1 py-1 text-xs text-muted-foreground">Baixando GeoJSON…</p>}
            {!loading && !layers.length && (
              <p className="px-1 py-1 text-xs text-muted-foreground">Nenhuma camada selecionada. Use o Catálogo.</p>
            )}
            <ul>
              {layers.map((l) => {
                const off = hidden.includes(l.meta.id)
                const kind = [...new Set(l.meta.geometryTypes.map((t) => kindLabel[t] ?? t))].join('/')
                return (
                  <li
                    key={l.meta.id}
                    className="group flex items-center gap-2 rounded px-1 py-1 text-xs hover:bg-muted"
                    title={`${l.meta.name}\n${fmtInt(l.meta.features)} feições (${kind}) · ${fmtBytes(l.downloadBytes)} baixados (${fmtBytes(l.bytes)} descomprimido)\ndownload ${fmtMs(l.fetchMs)} · descompressão ${fmtMs(l.decompressMs)} · parse ${fmtMs(l.parseMs)}\nCtrl/⌘ + clique: mostrar só esta`}
                  >
                    <Checkbox
                      aria-label={off ? `Mostrar ${l.meta.name}` : `Ocultar ${l.meta.name}`}
                      checked={!off}
                      onCheckedChange={() => toggleHidden(l.meta.id)}
                    />
                    <button
                      className={`flex min-w-0 flex-1 items-center gap-2 text-left ${off ? 'opacity-45' : ''}`}
                      onClick={(e) => (e.ctrlKey || e.metaKey ? solo(l.meta.id) : toggleHidden(l.meta.id))}
                    >
                      <LayerSymbol meta={l.meta} color={l.color} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{l.meta.name}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">
                          {l.total != null ? (
                            <span className="font-medium text-amber-700">
                              {fmtInt(l.data.features.length)} de {fmtInt(l.total)} {kind} (filtrado)
                            </span>
                          ) : (
                            <>{fmtInt(l.meta.features)} {kind}</>
                          )}
                          {l.quality === 'lite' && ' · simplificada'}
                        </span>
                      </span>
                    </button>
                    {/* ações aparecem ao passar o mouse (sempre visíveis em telas de toque) */}
                    <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                      <Button size="icon-xs" variant="ghost" title="Mostrar só esta" onClick={() => solo(l.meta.id)}>
                        <Focus />
                      </Button>
                      {onZoom && (
                        <Button size="icon-xs" variant="ghost" title="Enquadrar esta camada" onClick={() => onZoom(l)}>
                          <Maximize />
                        </Button>
                      )}
                      <Button size="icon-xs" variant="ghost" title="Remover do mapa" onClick={() => toggleLayer(l.meta.id)}>
                        <X />
                      </Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </Card>
  )
}
