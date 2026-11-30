import { useState } from 'react'
import { Check, Copy, Download, Pencil, Ruler, Trash2, Undo2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { compass, fmtDMS, fmtDec, fmtDistance } from '@/lib/geodesy'
import { exportGeoJSON, type MeasureState } from '@/lib/useMeasure'

/** Botão que liga/desliga a ferramenta de medição */
export function MeasureButton({ m, size = 'icon-sm' }: { m: MeasureState; size?: 'icon-sm' | 'sm' }) {
  const on = m.active
  return (
    <Button
      size={size}
      variant={on ? 'default' : 'outline'}
      title={on ? 'Concluir medição (Enter)' : 'Medir / tracejar pontos'}
      aria-pressed={on}
      onClick={() => (on ? m.finish() : m.start())}
    >
      <Ruler />
      {size === 'sm' && (on ? 'Medindo…' : 'Medir')}
    </Button>
  )
}

/** Painel com pontos, trechos, distâncias e rumos */
export function MeasurePanel({ m, className }: { m: MeasureState; className?: string }) {
  const [coordFmt, setCoordFmt] = useState<'dec' | 'dms'>('dec')
  if (!m.active && m.points.length === 0) return null

  const total = m.segments.at(-1)?.cumulative ?? 0
  const fmtPt = ([lng, lat]: [number, number]) =>
    coordFmt === 'dec' ? `${fmtDec(lat)}, ${fmtDec(lng)}` : `${fmtDMS(lat, true)} ${fmtDMS(lng, false)}`
  const json = () => JSON.stringify(exportGeoJSON(m.points), null, 2)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json())
      toast.success('GeoJSON copiado')
    } catch {
      toast.error('Não foi possível copiar')
    }
  }
  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([json()], { type: 'application/geo+json' }))
    a.download = `medicao-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.geojson`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <Card size="sm" className={`flex min-h-0 w-full shrink flex-col gap-0 overflow-hidden py-0 sm:w-80 ${className ?? ''}`}>
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Ruler className="size-4" />
        <span className="text-sm font-medium">Medição</span>
        {m.active ? <Badge>desenhando</Badge> : <Badge variant="secondary">concluída</Badge>}
        <Button size="icon-xs" variant="ghost" className="ml-auto" title="Fechar e limpar (Esc)" onClick={m.cancel}>
          <X />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto px-3 py-2">
        <div className="flex items-baseline justify-between">
          <span className="text-xs text-muted-foreground">Distância total (geodésica)</span>
          <span className="text-lg font-semibold tabular-nums">{fmtDistance(total)}</span>
        </div>
        {m.preview && (
          <div className="text-xs text-muted-foreground tabular-nums">
            <span>até o cursor: </span>
            <span>
              +{fmtDistance(m.preview.distance)} · {m.preview.azimuth.toFixed(1)}° {compass(m.preview.azimuth)} · total{' '}
              {fmtDistance(total + m.preview.distance)}
            </span>
          </div>
        )}

        {m.points.length < 2 && m.active && (
          <p className="rounded-md bg-muted px-2 py-1.5 text-xs text-muted-foreground">
            {m.points.length === 0 ? 'Clique no mapa para o primeiro ponto.' : 'Clique para o próximo ponto.'} Duplo clique ou{' '}
            <kbd className="rounded border px-1">Enter</kbd> conclui · <kbd className="rounded border px-1">⌫</kbd> desfaz ·{' '}
            <kbd className="rounded border px-1">Esc</kbd> cancela
          </p>
        )}

        {m.segments.length > 0 && (
          <div className="overflow-hidden rounded-md border">
            <table className="w-full table-fixed text-[11px] tabular-nums">
              <thead className="bg-muted text-muted-foreground">
                <tr>
                  <th className="w-12 px-1.5 py-1 text-left font-medium">Trecho</th>
                  <th className="px-1.5 py-1 text-right font-medium">Distância</th>
                  <th className="w-[4.6rem] px-1.5 py-1 text-right font-medium">Rumo</th>
                  <th className="px-1.5 py-1 text-right font-medium">Acumulado</th>
                </tr>
              </thead>
              <tbody>
                {m.segments.map((s) => (
                  <tr key={s.from} className="border-t">
                    <td className="truncate px-1.5 py-1">{s.from} → {s.to}</td>
                    <td className="truncate px-1.5 py-1 text-right">{fmtDistance(s.distance)}</td>
                    <td className="truncate px-1.5 py-1 text-right" title="azimute inicial a partir do norte verdadeiro">
                      {s.azimuth.toFixed(0)}° {compass(s.azimuth)}
                    </td>
                    <td className="truncate px-1.5 py-1 text-right">{fmtDistance(s.cumulative)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {m.points.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs leading-tight text-muted-foreground">Pontos (lat, lon)</span>
              <ToggleGroup type="single" size="sm" variant="outline" value={coordFmt} onValueChange={(v) => v && setCoordFmt(v as 'dec' | 'dms')}>
                <ToggleGroupItem value="dec" className="h-6 px-1.5 text-[10px]">decimal</ToggleGroupItem>
                <ToggleGroupItem value="dms" className="h-6 px-1.5 text-[10px]">GMS</ToggleGroupItem>
              </ToggleGroup>
            </div>
            <ol className="space-y-0.5 font-mono text-[11px]">
              {m.points.map((p, i) => (
                <li key={i} className="flex gap-2">
                  <span className="w-4 text-right text-muted-foreground">{i + 1}</span>
                  <span className="min-w-0 truncate select-all" title={fmtPt(p)}>{fmtPt(p)}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap gap-1.5 border-t px-3 py-2">
        {m.active ? (
          <Button size="xs" onClick={m.finish} disabled={m.points.length < 2}>
            <Check /> Concluir
          </Button>
        ) : (
          <Button size="xs" variant="outline" onClick={m.resume}>
            <Pencil /> Continuar
          </Button>
        )}
        <Button size="xs" variant="outline" onClick={m.undo} disabled={!m.points.length}>
          <Undo2 /> Desfazer
        </Button>
        <Button size="xs" variant="outline" onClick={m.clear} disabled={!m.points.length}>
          <Trash2 /> Limpar
        </Button>
        <Button size="xs" variant="outline" onClick={copy} disabled={m.points.length < 2} title="Copiar como GeoJSON">
          <Copy />
        </Button>
        <Button size="xs" variant="outline" onClick={download} disabled={m.points.length < 2} title="Baixar .geojson">
          <Download />
        </Button>
      </div>
    </Card>
  )
}
