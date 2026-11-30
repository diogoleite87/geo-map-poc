import { useRef, useState } from 'react'
import { Download, Play, Square, Trash2, Trophy } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppState } from '@/lib/store'
import { LIBS, libById } from '@/libs/registry'
import { fmtInt, fmtMs, loadLayer, unionBBox } from '@/lib/data'
import { BRAZIL_CAMERA } from '@/lib/basemap'
import { basemapById } from '@/lib/basemaps'
import { activeFilterCount, applyFilters, countVertices, describeFilters, loadStates } from '@/lib/filters'
import { loadHistory, runOne, saveHistory, type BenchResult, type BenchRun } from '@/lib/perf'
import type { LibId } from '@/types'

type MetricKey =
  | 'renderMs' | 'initMs' | 'zoomIdleMs' | 'fps' | 'p95FrameMs' | 'longFrames' | 'heapDeltaMB'
  | 'measureDrawMs' | 'measureFps' | 'measureP95FrameMs' | 'measureUpdateMs'
const METRICS: { key: MetricKey; label: string; better: 'low' | 'high'; fmt: (v: number) => string; hint: string; group?: 'medição' }[] = [
  { key: 'renderMs', label: 'Render inicial', better: 'low', fmt: fmtMs, hint: 'Tempo desde entregar o GeoJSON até o mapa terminar de desenhar' },
  { key: 'fps', label: 'FPS (pan/zoom)', better: 'high', fmt: (v) => v.toFixed(1), hint: 'Média de quadros por segundo durante a animação de câmera' },
  { key: 'p95FrameMs', label: 'Frame p95', better: 'low', fmt: fmtMs, hint: '95% dos quadros foram mais rápidos que isso' },
  { key: 'longFrames', label: 'Travadas (>50ms)', better: 'low', fmt: (v) => String(v), hint: 'Quadros acima de 50 ms (perceptíveis)' },
  { key: 'zoomIdleMs', label: 'Zoom → idle', better: 'low', fmt: fmtMs, hint: 'Tempo para estabilizar após um salto de +2 níveis de zoom' },
  { key: 'initMs', label: 'Init do mapa', better: 'low', fmt: fmtMs, hint: 'Criação do mapa + basemap até o primeiro idle' },
  { key: 'heapDeltaMB', label: 'Δ Heap JS', better: 'low', fmt: (v) => `${v.toFixed(1)} MB`, hint: 'Variação aproximada da memória JS (só Chrome)' },
  { key: 'measureDrawMs', label: 'Medição: 1º desenho', better: 'low', fmt: fmtMs, group: 'medição', hint: 'Linha com 12 vértices (geodésica) até aparecer na tela' },
  { key: 'measureFps', label: 'Medição: FPS', better: 'high', fmt: (v) => v.toFixed(1), group: 'medição', hint: 'FPS enquanto a prévia segue o cursor (redesenha a cada quadro)' },
  { key: 'measureP95FrameMs', label: 'Medição: frame p95', better: 'low', fmt: fmtMs, group: 'medição', hint: '95% dos quadros durante a medição foram mais rápidos que isso' },
  { key: 'measureUpdateMs', label: 'Medição: custo/atualização', better: 'low', fmt: (v) => `${v.toFixed(2)} ms`, group: 'medição', hint: 'Tempo de JS gasto pela biblioteca em cada atualização da linha' },
]

export default function Benchmark() {
  const { selected, colorOf, quality, basemap, filters, catalog } = useAppState()
  const [libs, setLibs] = useState<LibId[]>(LIBS.map((l) => l.id).filter((id) => id !== 'leaflet-svg'))
  const [duration, setDuration] = useState(5)
  const [withMeasure, setWithMeasure] = useState(true)
  const [withFilters, setWithFilters] = useState(false)
  const nFilters = activeFilterCount(filters)
  const [running, setRunning] = useState(false)
  const [phase, setPhase] = useState('')
  const [progress, setProgress] = useState(0)
  const [history, setHistory] = useState<BenchRun[]>(loadHistory)
  const [current, setCurrent] = useState<BenchRun | null>(history[0] ?? null)
  const hostRef = useRef<HTMLDivElement>(null)
  const stopRef = useRef(false)

  const totalVertices = selected.reduce((a, l) => a + (quality === 'lite' && l.lite ? l.lite.vertices : l.vertices), 0)

  async function run() {
    if (!selected.length || !libs.length) return
    setRunning(true)
    stopRef.current = false
    setProgress(0)
    try {
      setPhase('baixando GeoJSON')
      let loaded = await Promise.all(selected.map((m) => loadLayer(m, quality, colorOf(m.id))))
      // por padrão os filtros NÃO entram: o benchmark mede as libs com os dados completos
      const filterDesc = withFilters && nFilters ? describeFilters(filters, loaded) : undefined
      if (filterDesc) {
        setPhase('aplicando filtros')
        const sp = filters.spatial
        const state = sp.kind === 'state' && sp.state
          ? (await loadStates(catalog?.layers.find((l) => l.id === 'estados'))).find((x) => x.name === sp.state) ?? null
          : null
        loaded = applyFilters(loaded, filters, state)
      }
      const bbox = unionBBox(loaded)
      const runRec: BenchRun = {
        id: crypto.randomUUID(),
        date: new Date().toISOString(),
        layers: loaded.map((l) => ({
          id: l.meta.id, name: l.meta.name, features: l.data.features.length,
          vertices: l.total != null ? countVertices(l.data) : l.quality === 'lite' && l.meta.lite ? l.meta.lite.vertices : l.meta.vertices,
          quality: l.quality,
        })),
        basemap,
        durationMs: duration * 1000,
        measure: withMeasure,
        filters: filterDesc,
        results: [],
      }
      setCurrent(runRec)
      for (const [i, lib] of libs.entries()) {
        if (stopRef.current) break
        const r = await runOne(
          lib, hostRef.current!, loaded,
          { basemap, camera: BRAZIL_CAMERA, bbox, durationMs: duration * 1000, measure: withMeasure },
          (p) => setPhase(`${libById(lib).name}: ${p}`),
        )
        runRec.results = [...runRec.results, r]
        setCurrent({ ...runRec })
        setProgress(((i + 1) / libs.length) * 100)
      }
      const h = [runRec, ...history]
      setHistory(h)
      saveHistory(h)
      toast.success('Benchmark concluído')
    } catch (e) {
      toast.error(String(e))
    } finally {
      setRunning(false)
      setPhase('')
    }
  }

  function exportJson(r: BenchRun) {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `benchmark-${r.date.slice(0, 19).replace(/:/g, '-')}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Configuração</CardTitle>
            <CardDescription>
              Cada biblioteca roda isolada, em sequência, no mesmo container e com os mesmos dados.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Bibliotecas</Label>
              {LIBS.map((l) => (
                <label key={l.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={libs.includes(l.id)}
                    disabled={running}
                    onCheckedChange={(v) => setLibs((ls) => (v ? LIBS.map((x) => x.id).filter((id) => ls.includes(id) || id === l.id) : ls.filter((x) => x !== l.id)))}
                  />
                  <span className="size-2.5 rounded-full" style={{ background: l.color }} />
                  {l.name}
                  <span className="ml-auto text-xs text-muted-foreground">{l.renderer}</span>
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <Label>Duração da animação</Label>
                <span className="tabular-nums text-muted-foreground">{duration}s por lib</span>
              </div>
              <Slider min={2} max={15} step={1} value={[duration]} onValueChange={([v]) => setDuration(v)} disabled={running} />
            </div>

            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={withMeasure} disabled={running} onCheckedChange={(v) => setWithMeasure(v === true)} className="mt-0.5" />
              <span>
                Incluir ferramenta de medição
                <span className="block text-xs text-muted-foreground">
                  Desenha uma linha geodésica de 12 pontos e move o cursor por {Math.max(2, duration / 2)}s, medindo o custo de redesenho.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2 text-sm">
              <Checkbox
                checked={withFilters && nFilters > 0} disabled={running || nFilters === 0}
                onCheckedChange={(v) => setWithFilters(v === true)} className="mt-0.5"
              />
              <span>
                Aplicar filtros ativos {nFilters > 0 && <Badge variant="secondary" className="ml-1 h-4 px-1">{nFilters}</Badge>}
                <span className="block text-xs text-muted-foreground">
                  {nFilters === 0
                    ? 'Nenhum filtro ativo.'
                    : 'Desligado: as libs recebem os dados completos (recomendado para comparar). Ligado: só as feições filtradas.'}
                </span>
              </span>
            </label>

            <div className="rounded-md border p-3 text-sm">
              <div className="font-medium">Dados ({selected.length} camadas)</div>
              <div className="text-muted-foreground">
                {fmtInt(totalVertices)} vértices · mapa base: {basemapById(basemap).name} · {quality === 'lite' ? 'simplificado' : 'completo'}
              </div>
              {selected.some((l) => l.id === 'sismica-2d') && quality === 'full' && (
                <p className="mt-1 text-xs text-amber-600">Sísmica 2D completa (~180 MB) pode travar SVG/Canvas.</p>
              )}
              {basemapById(basemap).kind === 'vector' && libs.some((id) => !libById(id).vectorBasemap) && (
                <p className="mt-1 text-xs text-amber-600">
                  Mapa base vetorial: Leaflet usará OSM raster, então o fundo não será igual para todas. Para uma comparação
                  justa, escolha um mapa base raster ou "Nenhum".
                </p>
              )}
            </div>

            {running ? (
              <Button variant="destructive" className="w-full" onClick={() => (stopRef.current = true)}>
                <Square /> Parar após a lib atual
              </Button>
            ) : (
              <Button className="w-full" disabled={!selected.length || !libs.length} onClick={run}>
                <Play /> Rodar benchmark
              </Button>
            )}
            {running && (
              <div className="space-y-1">
                <Progress value={progress} />
                <p className="text-xs text-muted-foreground">{phase}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader>
            <CardTitle>Área de teste</CardTitle>
            <CardDescription>O mapa em teste aparece aqui. Não interaja durante a medição.</CardDescription>
          </CardHeader>
          <CardContent>
            <div ref={hostRef} className="relative h-[420px] overflow-hidden rounded-md border bg-muted" />
          </CardContent>
        </Card>
      </div>

      {!selected.length && (
        <Alert>
          <AlertTitle>Nenhuma camada selecionada</AlertTitle>
          <AlertDescription>Selecione camadas no Catálogo antes de rodar o benchmark.</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="result">
        <TabsList>
          <TabsTrigger value="result">Resultado</TabsTrigger>
          <TabsTrigger value="history">Histórico ({history.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="result">{current ? <Results run={current} onExport={exportJson} /> : <p className="p-4 text-sm text-muted-foreground">Rode um benchmark para ver os resultados.</p>}</TabsContent>
        <TabsContent value="history">
          <Card>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Camadas</TableHead>
                    <TableHead className="text-right">Vértices</TableHead>
                    <TableHead>Mais rápida (render)</TableHead>
                    <TableHead>Maior FPS</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((h) => {
                    const ok = h.results.filter((r) => !r.error)
                    const bestR = [...ok].sort((a, b) => a.renderMs - b.renderMs)[0]
                    const bestF = [...ok].sort((a, b) => b.fps - a.fps)[0]
                    return (
                      <TableRow key={h.id} className="cursor-pointer" onClick={() => setCurrent(h)}>
                        <TableCell className="whitespace-nowrap">{new Date(h.date).toLocaleString('pt-BR')}</TableCell>
                        <TableCell className="max-w-72 truncate">{h.layers.map((l) => l.name).join(', ')}</TableCell>
                        <TableCell className="text-right tabular-nums">{fmtInt(h.layers.reduce((a, l) => a + l.vertices, 0))}</TableCell>
                        <TableCell>{bestR ? libById(bestR.lib).short : '—'}</TableCell>
                        <TableCell>{bestF ? libById(bestF.lib).short : '—'}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="icon-sm" variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation()
                              const n = history.filter((x) => x.id !== h.id)
                              setHistory(n)
                              saveHistory(n)
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function Results({ run, onExport }: { run: BenchRun; onExport: (r: BenchRun) => void }) {
  const ok = run.results.filter((r) => !r.error)
  const shown = METRICS.filter((m) => m.group !== 'medição' || run.measure)
  const best = (m: (typeof METRICS)[number]) => {
    const vals = ok.map((r) => r[m.key]).filter((v): v is number => v != null && Number.isFinite(v))
    if (!vals.length) return null
    return m.better === 'low' ? Math.min(...vals) : Math.max(...vals)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-start justify-between">
          <div>
            <CardTitle>Resultados</CardTitle>
            <CardDescription>
              {new Date(run.date).toLocaleString('pt-BR')} · {run.layers.length} camadas ·{' '}
              {fmtInt(run.layers.reduce((a, l) => a + l.vertices, 0))} vértices · animação {run.durationMs / 1000}s
              {run.measure ? ' · com medição' : ''}
              {run.filters ? ` · filtrado: ${run.filters}` : ''}
            </CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => onExport(run)}>
            <Download /> Exportar JSON
          </Button>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Biblioteca</TableHead>
                {shown.map((m) => (
                  <TableHead key={m.key} className="text-right" title={m.hint}>
                    {m.label} <span className="text-[10px] text-muted-foreground">{m.better === 'low' ? '↓' : '↑'}</span>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {run.results.map((r) => (
                <TableRow key={r.lib}>
                  <TableCell className="font-medium whitespace-nowrap">
                    <span className="mr-2 inline-block size-2.5 rounded-full" style={{ background: libById(r.lib).color }} />
                    {libById(r.lib).name}
                    {r.error && <Badge variant="destructive" className="ml-2" title={r.error}>erro</Badge>}
                  </TableCell>
                  {shown.map((m) => {
                    const v = r[m.key]
                    const isBest = v != null && v === best(m) && ok.length > 1
                    return (
                      <TableCell key={m.key} className={`text-right tabular-nums ${isBest ? 'font-semibold text-emerald-600' : ''}`}>
                        {v == null || !Number.isFinite(v) ? '—' : m.fmt(v)}
                        {isBest && <Trophy className="ml-1 inline size-3" />}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-3 text-xs text-muted-foreground">
            Download/parse do GeoJSON é comum a todas e fica fora da medição. A primeira execução de cada lib inclui o import do módulo
            (não mostrado). Δ Heap é aproximado: o GC pode rodar a qualquer momento.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {METRICS.filter((m) => m.key !== 'heapDeltaMB' && (m.group !== 'medição' || run.measure)).map((m) => (
          <MetricBars key={m.key} metric={m} results={ok} />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Camadas usadas</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {run.layers.map((l) => (
            <Badge key={l.id} variant="outline">
              {l.name} · {fmtInt(l.vertices)} vért. {l.quality === 'lite' && '(lite)'}
            </Badge>
          ))}
          <Badge variant="secondary">
            mapa base: {typeof run.basemap === 'string' ? basemapById(run.basemap).name : run.basemap ? 'OSM' : 'nenhum'}
          </Badge>
          <Badge variant="secondary">{navigator.hardwareConcurrency} núcleos de CPU</Badge>
        </CardContent>
      </Card>
    </div>
  )
}

function MetricBars({ metric, results }: { metric: (typeof METRICS)[number]; results: BenchResult[] }) {
  const vals = results.map((r) => ({ r, v: r[metric.key] as number | null })).filter((x) => x.v != null && Number.isFinite(x.v))
  const max = Math.max(...vals.map((x) => x.v!), 1e-9)
  const sorted = [...vals].sort((a, b) => (metric.better === 'low' ? a.v! - b.v! : b.v! - a.v!))
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="text-sm">
          {metric.label} <span className="font-normal text-muted-foreground">({metric.better === 'low' ? 'menor é melhor' : 'maior é melhor'})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {sorted.map(({ r, v }) => (
          <div key={r.lib} className="grid grid-cols-[110px_1fr_64px] items-center gap-2 text-xs">
            <span className="truncate">{libById(r.lib).short}</span>
            <div className="h-3 rounded bg-muted">
              <div className="h-3 rounded" style={{ width: `${Math.max(2, (v! / max) * 100)}%`, background: libById(r.lib).color }} />
            </div>
            <span className="text-right tabular-nums">{metric.fmt(v!)}</span>
          </div>
        ))}
        {!sorted.length && <p className="text-xs text-muted-foreground">Sem dados</p>}
      </CardContent>
    </Card>
  )
}
