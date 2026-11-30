import { useState } from 'react'
import {
  BookOpen, Check, Code2, Download, CalendarDays, ExternalLink, FolderGit2, GitFork, Minus, Package, RefreshCw, Star, Tag, TriangleAlert, Clock, CircleDot,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { LIBS, libById } from '@/libs/registry'
import { PROJECTS, type Project } from '@/libs/projects'
import { BASEMAPS } from '@/lib/basemaps'
import { fmtCompact, timeAgo, useRepoStats, type RepoState } from '@/lib/repoStats'
import { fmtInt } from '@/lib/data'

const FEATURES: { label: string; values: Record<string, boolean | string> }[] = [
  { label: 'Aceleração GPU', values: { 'leaflet-svg': false, 'leaflet-canvas': false, maplibre: true, 'maplibre-globe': true, openlayers: false, 'openlayers-webgl': true, deckgl: true } },
  { label: 'Vector tiles (MVT)', values: { 'leaflet-svg': 'plugin', 'leaflet-canvas': 'plugin', maplibre: true, 'maplibre-globe': true, openlayers: true, 'openlayers-webgl': true, deckgl: true } },
  { label: 'Reprojeção (SRC arbitrário)', values: { 'leaflet-svg': 'plugin', 'leaflet-canvas': 'plugin', maplibre: false, 'maplibre-globe': false, openlayers: true, 'openlayers-webgl': true, deckgl: false } },
  { label: 'WMS / WFS / WMTS', values: { 'leaflet-svg': 'WMS', 'leaflet-canvas': 'WMS', maplibre: 'raster', 'maplibre-globe': 'raster', openlayers: true, 'openlayers-webgl': true, deckgl: 'raster' } },
  { label: '3D / pitch / globo', values: { 'leaflet-svg': false, 'leaflet-canvas': false, maplibre: true, 'maplibre-globe': true, openlayers: false, 'openlayers-webgl': false, deckgl: true } },
  { label: 'Edição/desenho de geometrias', values: { 'leaflet-svg': 'plugin', 'leaflet-canvas': 'plugin', maplibre: 'plugin', 'maplibre-globe': 'plugin', openlayers: true, 'openlayers-webgl': false, deckgl: 'nebula.gl' } },
  { label: 'Mapa base vetorial (estilo MapLibre)', values: { 'leaflet-svg': 'plugin', 'leaflet-canvas': 'plugin', maplibre: true, 'maplibre-globe': true, openlayers: 'ol-mapbox-style', 'openlayers-webgl': 'ol-mapbox-style', deckgl: 'via MapLibre' } },
  { label: 'Camadas analíticas (heatmap, hexbin)', values: { 'leaflet-svg': 'plugin', 'leaflet-canvas': 'plugin', maplibre: 'heatmap', 'maplibre-globe': 'heatmap', openlayers: 'heatmap', 'openlayers-webgl': 'heatmap', deckgl: true } },
]

function Cell({ v }: { v: boolean | string }) {
  if (v === true) return <Check className="mx-auto size-4 text-emerald-600" />
  if (v === false) return <Minus className="mx-auto size-4 text-muted-foreground" />
  return <span className="text-xs text-muted-foreground">{v}</span>
}



function LinkButton({ href, icon: Icon, children }: { href: string; icon: typeof BookOpen; children: string }) {
  return (
    <Button asChild size="sm" variant="outline">
      <a href={href} target="_blank" rel="noreferrer">
        <Icon /> {children}
      </a>
    </Button>
  )
}

function Stat({ icon: Icon, label, value, title }: { icon: typeof Star; label: string; value: string; title?: string }) {
  return (
    <div className="rounded-md border px-2.5 py-2" title={title}>
      <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Icon className="size-3" /> {label}
      </div>
      <div className="font-semibold tabular-nums">{value}</div>
    </div>
  )
}

function ProjectCard({ p, s }: { p: Project; s: RepoState | undefined }) {
  const st = s?.stats
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <span className="size-3 rounded-full" style={{ background: p.color }} />
          {p.name}
          {st?.release && (
            <a href={st.release.url} target="_blank" rel="noreferrer">
              <Badge variant="secondary" className="font-mono">{st.release.tag}</Badge>
            </a>
          )}
        </CardTitle>
        <CardDescription>{p.tagline}</CardDescription>
        <p className="text-xs text-muted-foreground">Mantido por {p.maintainer}</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {!st && s?.loading ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat icon={Star} label="Estrelas" value={fmtCompact(st?.stars)} title={st ? fmtInt(st.stars) : undefined} />
            <Stat icon={GitFork} label="Forks" value={fmtCompact(st?.forks)} title={st ? fmtInt(st.forks) : undefined} />
            <Stat icon={CircleDot} label="Issues + PRs abertos" value={fmtCompact(st?.openIssues)} />
            <Stat icon={Download} label="npm / semana" value={fmtCompact(st?.npmWeekly)} title={st?.npmWeekly ? fmtInt(st.npmWeekly) + ' downloads de ' + p.npm : undefined} />
            <Stat icon={Tag} label="Última release" value={st?.release ? timeAgo(st.release.date) : '—'} title={st?.release ? new Date(st.release.date).toLocaleDateString('pt-BR') : undefined} />
            <Stat icon={Clock} label="Último commit" value={timeAgo(st?.pushedAt)} title={st ? new Date(st.pushedAt).toLocaleString('pt-BR') : undefined} />
            <Stat icon={Code2} label="Licença" value={st?.license ?? p.license} title={st?.license ? 'informada pelo GitHub' : 'declarada no repositório (GitHub não detectou automaticamente)'} />
            <Stat icon={CalendarDays} label="Criado em" value={st ? String(new Date(st.createdAt).getFullYear()) : '—'} />
          </div>
        )}
        {s?.error && (
          <p className="flex items-center gap-1 text-xs text-amber-600">
            <TriangleAlert className="size-3" /> {s.error}{st ? ' (mostrando cache)' : ''}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Variantes no app:</span>
          {p.variants.map((v) => (
            <Badge key={v} variant="outline" className="gap-1">
              <span className="size-1.5 rounded-full" style={{ background: libById(v).color }} />
              {libById(v).name} · {libById(v).renderer}
            </Badge>
          ))}
        </div>
      </CardContent>
      <CardFooter className="flex flex-wrap gap-2">
        <LinkButton href={p.docs} icon={BookOpen}>Documentação</LinkButton>
        <LinkButton href={p.examples} icon={Code2}>Exemplos</LinkButton>
        <LinkButton href={`https://github.com/${p.repo}`} icon={FolderGit2}>GitHub</LinkButton>
        <LinkButton href={`https://www.npmjs.com/package/${p.npm}`} icon={Package}>npm</LinkButton>
        <LinkButton href={p.site} icon={ExternalLink}>Site</LinkButton>
      </CardFooter>
    </Card>
  )
}

function CompareBars({ title, values }: { title: string; values: { p: Project; v: number | undefined }[] }) {
  const max = Math.max(1, ...values.map((x) => x.v ?? 0))
  const sorted = [...values].sort((a, b) => (b.v ?? 0) - (a.v ?? 0))
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {sorted.map(({ p, v }) => (
          <div key={p.id} className="grid grid-cols-[110px_1fr_56px] items-center gap-2 text-xs">
            <span className="truncate">{p.name}</span>
            <div className="h-3 rounded bg-muted">
              <div className="h-3 rounded" style={{ width: `${Math.max(2, ((v ?? 0) / max) * 100)}%`, background: p.color }} />
            </div>
            <span className="text-right tabular-nums">{fmtCompact(v)}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

const BASEMAP_REPOS = [...new Set(BASEMAPS.flatMap((b) => (b.github ? [b.github] : [])))]

export default function Libraries() {
  const [refresh, setRefresh] = useState(0)
  const stats = useRepoStats([...PROJECTS.map((p) => ({ repo: p.repo, npm: p.npm })), ...BASEMAP_REPOS.map((repo) => ({ repo }))], refresh)
  const fetchedAt = Math.max(0, ...Object.values(stats).map((s) => s.stats?.fetchedAt ?? 0))
  const anyLoading = Object.values(stats).some((s) => s.loading)

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Projetos open source comparados</h2>
          <p className="text-sm text-muted-foreground">
            Estatísticas ao vivo do GitHub e do npm
            {fetchedAt > 0 && ` · atualizado ${timeAgo(new Date(fetchedAt).toISOString())} (${new Date(fetchedAt).toLocaleTimeString('pt-BR')})`}
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={anyLoading} onClick={() => setRefresh((r) => r + 1)}>
          <RefreshCw className={anyLoading ? 'animate-spin' : ''} /> Atualizar
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {PROJECTS.map((p) => <ProjectCard key={p.id} p={p} s={stats[p.repo]} />)}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <CompareBars title="Estrelas no GitHub" values={PROJECTS.map((p) => ({ p, v: stats[p.repo]?.stats?.stars }))} />
        <CompareBars title="Downloads npm (última semana)" values={PROJECTS.map((p) => ({ p, v: stats[p.repo]?.stats?.npmWeekly }))} />
        <CompareBars title="Forks" values={PROJECTS.map((p) => ({ p, v: stats[p.repo]?.stats?.forks }))} />
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Variantes testadas</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {LIBS.map((l) => (
            <Card key={l.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span className="size-3 rounded-full" style={{ background: l.color }} />
                  {l.name}
                </CardTitle>
                <CardDescription>{l.description}</CardDescription>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Badge variant="secondary">{l.renderer}</Badge>
                  <Badge variant="outline">v{l.version}</Badge>
                  <Badge variant="outline">{l.license}</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="mb-1 text-xs font-medium text-emerald-700">Prós</div>
                  <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {l.pros.map((p) => <li key={p}>{p}</li>)}
                  </ul>
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-red-700">Contras</div>
                  <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {l.cons.map((p) => <li key={p}>{p}</li>)}
                  </ul>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Matriz de recursos</CardTitle>
          <CardDescription>"plugin" = disponível via extensão de terceiros</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Recurso</TableHead>
                {LIBS.map((l) => (
                  <TableHead key={l.id} className="text-center whitespace-nowrap">{l.short}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {FEATURES.map((f) => (
                <TableRow key={f.label}>
                  <TableCell className="font-medium">{f.label}</TableCell>
                  {LIBS.map((l) => (
                    <TableCell key={l.id} className="text-center"><Cell v={f.values[l.id]} /></TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mapas base disponíveis</CardTitle>
          <CardDescription>Todos sem API key. Selecione na barra lateral.</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mapa base</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Licença</TableHead>
                <TableHead className="text-right">GitHub</TableHead>
                <TableHead>Links</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {BASEMAPS.filter((b) => b.kind !== 'none').map((b) => {
                const gh = b.github ? stats[b.github]?.stats : null
                return (
                  <TableRow key={b.id}>
                    <TableCell>
                      <div className="font-medium">{b.name}</div>
                      <div className="max-w-80 truncate text-xs text-muted-foreground" title={b.description}>{b.description}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{b.kind === 'vector' ? 'vetorial' : 'raster'}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {b.license}
                      {!b.openSource && <Badge variant="outline" className="ml-1 text-amber-600">proprietário</Badge>}
                    </TableCell>
                    <TableCell className="text-right text-xs tabular-nums">
                      {b.github ? (
                        <a className="inline-flex items-center gap-1 hover:underline" href={`https://github.com/${b.github}`} target="_blank" rel="noreferrer">
                          <Star className="size-3" /> {fmtCompact(gh?.stars)}
                        </a>
                      ) : '—'}
                    </TableCell>
                    <TableCell className="space-x-3 text-xs whitespace-nowrap">
                      {b.site && <a className="hover:underline" href={b.site} target="_blank" rel="noreferrer">site ↗</a>}
                      {b.terms && <a className="hover:underline" href={b.terms} target="_blank" rel="noreferrer">termos ↗</a>}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
