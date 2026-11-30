import { ArrowRight, Columns2, Gauge, Layers, Map as MapIcon } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppState, type Route } from '@/lib/store'
import { fmtBytes, fmtInt } from '@/lib/data'
import { LIBS } from '@/libs/registry'

export default function Overview({ navigate }: { navigate: (r: Route) => void }) {
  const { catalog, toggleLayer, selectedIds } = useAppState()
  if (!catalog) return <Skeleton className="h-64 w-full" />

  const layers = catalog.layers
  const totals = layers.reduce(
    (a, l) => ({ features: a.features + l.features, vertices: a.vertices + l.vertices, size: a.size + l.size, raw: a.raw + (l.rawSize ?? l.size) }),
    { features: 0, vertices: 0, size: 0, raw: 0 },
  )
  const cats = Object.entries(
    layers.reduce<Record<string, number>>((a, l) => ((a[l.category] = (a[l.category] ?? 0) + 1), a), {}),
  ).sort((a, b) => b[1] - a[1])
  const biggest = [...layers].sort((a, b) => b.vertices - a.vertices).slice(0, 8)
  const maxCat = Math.max(...cats.map((c) => c[1]))

  const stats = [
    { label: 'Camadas', value: fmtInt(layers.length) },
    { label: 'Feições', value: fmtInt(totals.features) },
    { label: 'Vértices', value: fmtInt(totals.vertices) },
    { label: 'Dados (download)', value: `${fmtBytes(totals.size)}`, hint: `${fmtBytes(totals.raw)} descomprimidos` },
  ]
  const actions: { route: Route; title: string; desc: string; icon: typeof MapIcon }[] = [
    { route: 'catalog', title: 'Catálogo', desc: 'Navegue pelas camadas, atributos e metadados', icon: Layers },
    { route: 'explore', title: 'Explorar', desc: 'Visualize camadas em qualquer biblioteca', icon: MapIcon },
    { route: 'compare', title: 'Comparar', desc: 'Até 4 bibliotecas lado a lado, sincronizadas', icon: Columns2 },
    { route: 'benchmark', title: 'Benchmark', desc: 'Medição automática de carga, render e FPS', icon: Gauge },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader>
              <CardDescription>{s.label}</CardDescription>
              <CardTitle className="text-2xl tabular-nums">{s.value}</CardTitle>
              {'hint' in s && <p className="text-xs text-muted-foreground">{s.hint}</p>}
            </CardHeader>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {actions.map((a) => (
          <button key={a.route} onClick={() => navigate(a.route)} className="text-left">
            <Card className="h-full transition hover:border-primary hover:shadow-md">
              <CardHeader>
                <a.icon className="mb-2 size-5 text-primary" />
                <CardTitle className="flex items-center justify-between">
                  {a.title} <ArrowRight className="size-4 text-muted-foreground" />
                </CardTitle>
                <CardDescription>{a.desc}</CardDescription>
              </CardHeader>
            </Card>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Camadas por categoria</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {cats.map(([c, n]) => (
              <div key={c} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span>{c}</span>
                  <span className="tabular-nums text-muted-foreground">{n}</span>
                </div>
                <div className="h-2 rounded-full bg-muted">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${(n / maxCat) * 100}%` }} />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Camadas mais pesadas</CardTitle>
            <CardDescription>Bons candidatos para estressar as bibliotecas</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Camada</TableHead>
                  <TableHead className="text-right">Vértices</TableHead>
                  <TableHead className="text-right">Tamanho</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {biggest.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="font-medium">
                      {l.name} {l.lite && <Badge variant="secondary">lite</Badge>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtInt(l.vertices)}</TableCell>
                    <TableCell className="text-right tabular-nums" title={`${fmtBytes(l.size)} baixados (comprimido)`}>{fmtBytes(l.rawSize ?? l.size)}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant={selectedIds.includes(l.id) ? 'secondary' : 'outline'} onClick={() => toggleLayer(l.id)}>
                        {selectedIds.includes(l.id) ? 'Remover' : 'Adicionar'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bibliotecas disponíveis para comparação</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {LIBS.map((l) => (
            <Badge key={l.id} variant="outline" className="gap-1.5 py-1">
              <span className="size-2 rounded-full" style={{ background: l.color }} />
              {l.name} · {l.renderer}
            </Badge>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
