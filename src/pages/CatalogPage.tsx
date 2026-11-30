import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Loader2, Map as MapIcon, Search } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { useAppState, type Route } from '@/lib/store'
import { fmtBytes, fmtInt, fmtMs, loadLayer } from '@/lib/data'
import type { LayerMeta, LoadedLayer } from '@/types'

export default function CatalogPage({ navigate }: { navigate: (r: Route) => void }) {
  const { catalog, selectedIds, toggleLayer, setSelected, colorOf, quality } = useAppState()
  const [q, setQ] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    const filtered = (catalog?.layers ?? []).filter(
      (l) => !needle || l.id.includes(needle) || l.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').includes(needle),
    )
    const g = new Map<string, LayerMeta[]>()
    for (const l of filtered) g.set(l.category, [...(g.get(l.category) ?? []), l])
    return [...g.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [catalog, q])

  const active = catalog?.layers.find((l) => l.id === activeId) ?? null

  return (
    <div className="grid h-full gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
      <Card className="flex min-h-0 flex-col">
        <CardHeader className="gap-3">
          <div className="relative">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Buscar camada…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{selectedIds.length} selecionada(s)</span>
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setSelected([])}>
              Limpar seleção
            </Button>
          </div>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 p-0">
          <ScrollArea className="h-[calc(100svh-15rem)]">
            <div className="px-4 pb-4">
              {groups.map(([cat, items]) => {
                const allOn = items.every((i) => selectedIds.includes(i.id))
                const someOn = !allOn && items.some((i) => selectedIds.includes(i.id))
                return (
                  <Collapsible key={cat} defaultOpen={items.length < 15 || !!q} className="group/c mb-1">
                    <div className="flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-muted">
                      <CollapsibleTrigger className="flex flex-1 items-center gap-1 text-left text-sm font-medium">
                        <ChevronRight className="size-4 transition-transform group-data-[state=open]/c:rotate-90" />
                        {cat}
                        <Badge variant="secondary" className="ml-auto">{items.length}</Badge>
                      </CollapsibleTrigger>
                      <Checkbox
                        checked={allOn ? true : someOn ? 'indeterminate' : false}
                        title="Selecionar categoria inteira"
                        onCheckedChange={(v) =>
                          setSelected(
                            v
                              ? [...new Set([...selectedIds, ...items.map((i) => i.id)])]
                              : selectedIds.filter((id) => !items.some((i) => i.id === id)),
                          )
                        }
                      />
                    </div>
                    <CollapsibleContent className="ml-5 border-l pl-2">
                      {items.map((l) => (
                        <div
                          key={l.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted ${activeId === l.id ? 'bg-muted' : ''}`}
                          onClick={() => setActiveId(l.id)}
                        >
                          <span className="size-2.5 shrink-0 rounded-full" style={{ background: colorOf(l.id) }} />
                          <span className="flex-1 truncate">{l.name}</span>
                          <span className="text-xs tabular-nums text-muted-foreground">{fmtInt(l.features)}</span>
                          <Checkbox
                            checked={selectedIds.includes(l.id)}
                            onClick={(e) => e.stopPropagation()}
                            onCheckedChange={() => toggleLayer(l.id)}
                          />
                        </div>
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                )
              })}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>

      {active ? (
        <LayerDetail
          key={active.id}
          meta={active}
          color={colorOf(active.id)}
          quality={quality}
          selected={selectedIds.includes(active.id)}
          onToggle={() => toggleLayer(active.id)}
          onOpen={() => {
            if (!selectedIds.includes(active.id)) toggleLayer(active.id)
            navigate('explore')
          }}
        />
      ) : (
        <Card className="flex items-center justify-center">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Selecione uma camada</EmptyTitle>
              <EmptyDescription>Clique numa camada à esquerda para ver metadados e atributos. Marque a caixa para adicioná-la aos mapas.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </Card>
      )}
    </div>
  )
}

function LayerDetail({
  meta, color, quality, selected, onToggle, onOpen,
}: {
  meta: LayerMeta; color: string; quality: 'full' | 'lite'; selected: boolean; onToggle: () => void; onOpen: () => void
}) {
  const heavy = (meta.rawSize ?? meta.size) > 20 * 1048576 && !(quality === 'lite' && meta.lite)
  const [requested, setRequested] = useState(!heavy)
  const [layer, setLayer] = useState<LoadedLayer | null>(null)
  const loading = requested && !layer
  const load = () => setRequested(true)

  useEffect(() => {
    if (!requested) return
    let cancel = false
    loadLayer(meta, quality, color).then((l) => !cancel && setLayer(l))
    return () => {
      cancel = true
    }
  }, [requested, meta, quality, color])

  const rows = layer?.data.features.slice(0, 200) ?? []
  const info: [string, string][] = [
    ['Categoria', meta.category],
    ['Feições', fmtInt(meta.features)],
    ['Vértices', fmtInt(meta.vertices)],
    ['Geometria', meta.geometryTypes.join(', ')],
    ['SRC', meta.crs],
    ['GeoJSON', `${fmtBytes(meta.rawSize ?? meta.size)} (${fmtBytes(meta.size)} p/ baixar)`],
    ['Precisão', meta.precision ? `${meta.precision} casas (~${meta.precision >= 6 ? '10 cm' : '1 m'})` : '—'],
    ['Versão lite', meta.lite ? `${fmtBytes(meta.lite.rawSize ?? meta.lite.size)} · ${fmtInt(meta.lite.vertices)} vértices` : '—'],
    ['Extensão', meta.bbox.map((n) => n.toFixed(2)).join(', ')],
  ]

  return (
    <Card className="flex min-h-0 flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ background: color }} />
          {meta.name}
        </CardTitle>
        <CardDescription>{meta.id}.geojson</CardDescription>
        <div className="flex gap-2 pt-2">
          <Button size="sm" variant={selected ? 'secondary' : 'default'} onClick={onToggle}>
            {selected ? 'Remover da seleção' : 'Adicionar à seleção'}
          </Button>
          <Button size="sm" variant="outline" onClick={onOpen}>
            <MapIcon /> Abrir no mapa
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex min-h-0 flex-1 flex-col gap-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
          {info.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-medium break-words">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">
            Atributos {layer && <span className="text-muted-foreground">(primeiras {rows.length} de {fmtInt(meta.features)})</span>}
          </h3>
          {layer && (
            <span className="text-xs text-muted-foreground">
              download {fmtMs(layer.fetchMs)} · descompressão {fmtMs(layer.decompressMs)} · parse {fmtMs(layer.parseMs)}
            </span>
          )}
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Carregando…
          </div>
        )}
        {!layer && !loading && heavy && (
          <div className="text-sm text-muted-foreground">
            Camada grande ({fmtBytes(meta.rawSize ?? meta.size)}, {fmtBytes(meta.size)} para baixar).{' '}
            <Button variant="link" className="h-auto p-0" onClick={load}>Carregar atributos mesmo assim</Button>
          </div>
        )}
        {layer && (
          <ScrollArea className="min-h-0 flex-1 rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  {meta.fields.map((f) => (
                    <TableHead key={f} className="whitespace-nowrap">{f}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    {meta.fields.map((f) => (
                      <TableCell key={f} className="max-w-64 truncate whitespace-nowrap">
                        {String(r.properties?.[f] ?? '')}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
