import { useEffect, useMemo, useState } from 'react'
import { Crosshair, Filter, Plus, Trash2, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { LayerSymbol } from './LayerSymbol'
import { useAppState } from '@/lib/store'
import {
  OP_LABEL, activeFilterCount, distinctValues, isNumericField, loadStates, normalize,
  type Cond, type CondOp, type Filters, type StateShape,
} from '@/lib/filters'
import { fmtDMS } from '@/lib/geodesy'
import { fmtInt } from '@/lib/data'
import type { LoadedLayer } from '@/types'

const uid = () => Math.random().toString(36).slice(2, 9)

function ValuePicker({ layer, cond, onChange }: { layer: LoadedLayer; cond: Cond; onChange: (values: string[]) => void }) {
  const [q, setQ] = useState('')
  const values = useMemo(() => distinctValues(layer.data, cond.field), [layer, cond.field])
  const shown = values.filter((v) => !q || normalize(v.value).includes(normalize(q))).slice(0, 200)
  return (
    <div className="space-y-1">
      <Input className="h-7 text-xs" placeholder={`Buscar em ${values.length} valores…`} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-36 overflow-y-auto rounded border p-1">
        {shown.map(({ value, count }) => (
          <label key={value} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-xs hover:bg-muted">
            <Checkbox
              checked={cond.values.includes(value)}
              onCheckedChange={(on) => onChange(on ? [...cond.values, value] : cond.values.filter((v) => v !== value))}
            />
            <span className="flex-1 truncate">{value || <em className="text-muted-foreground">(vazio)</em>}</span>
            <span className="text-muted-foreground tabular-nums">{fmtInt(count)}</span>
          </label>
        ))}
        {!shown.length && <p className="px-1 text-xs text-muted-foreground">Nenhum valor</p>}
      </div>
      {cond.values.length > 0 && (
        <button className="text-[11px] text-muted-foreground underline" onClick={() => onChange([])}>
          limpar {cond.values.length} selecionado(s)
        </button>
      )}
    </div>
  )
}

function CondEditor({ layer, cond, onChange, onRemove }: {
  layer: LoadedLayer; cond: Cond; onChange: (c: Cond) => void; onRemove: () => void
}) {
  const numeric = useMemo(() => isNumericField(layer.data, cond.field), [layer, cond.field])
  const ops: CondOp[] = numeric ? ['in', 'notin', 'gt', 'lt'] : ['in', 'notin', 'contains']
  return (
    <div className="space-y-1.5 rounded-md border p-2">
      <div className="flex items-center gap-1.5">
        <Select value={cond.field} onValueChange={(field) => onChange({ ...cond, field, values: [], text: '', num: undefined, op: 'in' })}>
          <SelectTrigger size="sm" className="h-7 min-w-0 flex-1 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent position="popper" className="z-[2000] max-h-72">
            {layer.meta.fields.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={cond.op} onValueChange={(op) => onChange({ ...cond, op: op as CondOp })}>
          <SelectTrigger size="sm" className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent position="popper" className="z-[2000]">
            {ops.map((o) => <SelectItem key={o} value={o}>{OP_LABEL[o]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button size="icon-xs" variant="ghost" title="Remover condição" onClick={onRemove}><Trash2 /></Button>
      </div>
      {(cond.op === 'in' || cond.op === 'notin') && (
        <ValuePicker layer={layer} cond={cond} onChange={(values) => onChange({ ...cond, values })} />
      )}
      {cond.op === 'contains' && (
        <Input className="h-7 text-xs" placeholder="texto (ignora acentos/maiúsculas)" value={cond.text ?? ''} onChange={(e) => onChange({ ...cond, text: e.target.value })} />
      )}
      {(cond.op === 'gt' || cond.op === 'lt') && (
        <Input
          className="h-7 text-xs" type="number" placeholder="valor"
          value={cond.num ?? ''}
          onChange={(e) => onChange({ ...cond, num: e.target.value === '' ? undefined : Number(e.target.value) })}
        />
      )}
    </div>
  )
}

export function FilterButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { filters } = useAppState()
  const n = activeFilterCount(filters)
  return (
    <Button size="sm" variant={open ? 'default' : 'outline'} onClick={onToggle} title="Filtros por atributo e espaciais">
      <Filter /> Filtros {n > 0 && <Badge variant={open ? 'secondary' : 'default'} className="ml-0.5 h-4 px-1">{n}</Badge>}
    </Button>
  )
}

/** Painel de filtros: por atributo (por camada) e espacial (estado ou raio) */
export function FilterPanel({ layers, filtered, picking, onPickCenter, onClose, className }: {
  layers: LoadedLayer[]
  filtered: LoadedLayer[]
  picking: boolean
  onPickCenter: () => void
  onClose: () => void
  className?: string
}) {
  const { filters, setFilters, catalog } = useAppState()
  const [states, setStates] = useState<StateShape[]>([])
  const [addLayer, setAddLayer] = useState<string>('')

  useEffect(() => {
    if (filters.spatial.kind !== 'state' || states.length) return
    let cancel = false
    loadStates(catalog?.layers.find((l) => l.id === 'estados')).then((s) => !cancel && setStates(s))
    return () => {
      cancel = true
    }
  }, [filters.spatial.kind, states.length, catalog])

  const setLayerConds = (layerId: string, fn: (cs: Cond[]) => Cond[]) =>
    setFilters((f: Filters) => {
      const next = fn(f.attr[layerId] ?? [])
      const attr = { ...f.attr }
      if (next.length) attr[layerId] = next
      else delete attr[layerId]
      return { ...f, attr }
    })

  const shown = filtered.reduce((a, l) => a + l.data.features.length, 0)
  const total = layers.reduce((a, l) => a + l.data.features.length, 0)
  const sp = filters.spatial

  return (
    <Card size="sm" className={`flex min-h-0 w-full shrink flex-col gap-0 overflow-hidden py-0 sm:w-80 ${className ?? ''}`}>
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2">
        <Filter className="size-4" />
        <span className="text-sm font-medium">Filtros</span>
        <span className="text-xs text-muted-foreground tabular-nums">{fmtInt(shown)} de {fmtInt(total)} feições</span>
        <Button size="icon-xs" variant="ghost" className="ml-auto" title="Fechar" onClick={onClose}><X /></Button>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto px-3 py-2">
        {/* ---- atributos ---- */}
        <section className="space-y-2">
          <h4 className="text-xs font-medium text-muted-foreground uppercase">Por atributo</h4>
          {layers.map((l) => {
            const conds = filters.attr[l.meta.id] ?? []
            if (!conds.length) return null
            const f = filtered.find((x) => x.meta.id === l.meta.id)
            return (
              <div key={l.meta.id} className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium">
                  <LayerSymbol meta={l.meta} color={l.color} size={12} />
                  <span className="truncate">{l.meta.name}</span>
                  <span className="ml-auto font-normal text-muted-foreground tabular-nums">
                    {fmtInt(f?.data.features.length ?? 0)}/{fmtInt(l.data.features.length)}
                  </span>
                </div>
                {conds.map((c) => (
                  <CondEditor
                    key={c.id} layer={l} cond={c}
                    onChange={(nc) => setLayerConds(l.meta.id, (cs) => cs.map((x) => (x.id === c.id ? nc : x)))}
                    onRemove={() => setLayerConds(l.meta.id, (cs) => cs.filter((x) => x.id !== c.id))}
                  />
                ))}
              </div>
            )
          })}
          <div className="flex gap-1.5">
            <Select value={addLayer} onValueChange={setAddLayer}>
              <SelectTrigger size="sm" className="h-7 min-w-0 flex-1 text-xs">
                <SelectValue placeholder="Escolha uma camada…" />
              </SelectTrigger>
              <SelectContent position="popper" className="z-[2000]">
                {layers.map((l) => (
                  <SelectItem key={l.meta.id} value={l.meta.id}>
                    <LayerSymbol meta={l.meta} color={l.color} size={12} /> {l.meta.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              size="sm" variant="outline" className="h-7" disabled={!addLayer}
              onClick={() => {
                const l = layers.find((x) => x.meta.id === addLayer)
                if (!l) return
                // começa por um campo "legível" (UF, MUNICIPIO, NOME...) se houver
                const field = l.meta.fields.find((f) => /^(uf|municipio|estado|nome|name|operador|bacia)$/i.test(f)) ?? l.meta.fields[0]
                setLayerConds(l.meta.id, (cs) => [...cs, { id: uid(), field, op: 'in', values: [] }])
              }}
            >
              <Plus /> Condição
            </Button>
          </div>
          {!layers.length && <p className="text-xs text-muted-foreground">Nenhuma camada carregada.</p>}
        </section>

        {/* ---- espacial ---- */}
        <section className="space-y-2 border-t pt-2">
          <h4 className="text-xs font-medium text-muted-foreground uppercase">Espacial (todas as camadas)</h4>
          <ToggleGroup
            type="single" variant="outline" size="sm" className="w-full"
            value={sp.kind}
            onValueChange={(k) => {
              if (!k) return
              setFilters((f: Filters) => ({
                ...f,
                spatial: k === 'state' ? { kind: 'state', state: null } : k === 'radius' ? { kind: 'radius', center: null, km: 100 } : { kind: 'none' },
              }))
            }}
          >
            <ToggleGroupItem value="none" className="flex-1 text-xs">Nenhum</ToggleGroupItem>
            <ToggleGroupItem value="state" className="flex-1 text-xs">Estado</ToggleGroupItem>
            <ToggleGroupItem value="radius" className="flex-1 text-xs">Raio</ToggleGroupItem>
          </ToggleGroup>

          {sp.kind === 'state' && (
            <div className="space-y-1">
              <Select value={sp.state ?? ''} onValueChange={(state) => setFilters((f: Filters) => ({ ...f, spatial: { kind: 'state', state } }))}>
                <SelectTrigger size="sm" className="h-7 w-full text-xs">
                  <SelectValue placeholder={states.length ? 'Escolha o estado…' : 'Carregando estados…'} />
                </SelectTrigger>
                <SelectContent position="popper" className="z-[2000] max-h-72">
                  {states.map((s) => <SelectItem key={s.name} value={s.name}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">Limites simplificados (~1 km).</p>
            </div>
          )}

          {sp.kind === 'radius' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Button size="sm" variant={picking ? 'default' : 'outline'} className="h-7" onClick={onPickCenter}>
                  <Crosshair /> {picking ? 'Clique no mapa…' : sp.center ? 'Mudar centro' : 'Escolher centro'}
                </Button>
                {sp.center && (
                  <span className="font-mono text-[10px] leading-tight text-muted-foreground">
                    {fmtDMS(sp.center[1], true)}<br />{fmtDMS(sp.center[0], false)}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Slider
                  min={1} max={1000} step={1} value={[Math.min(1000, sp.km)]} className="flex-1"
                  onValueChange={([km]) => setFilters((f: Filters) => ({ ...f, spatial: { ...sp, km } }))}
                />
                <Input
                  className="h-7 w-20 text-xs" type="number" min={0.1} step={1} value={sp.km}
                  onChange={(e) => {
                    const km = Math.max(0.1, Number(e.target.value) || 0.1)
                    setFilters((f: Filters) => ({ ...f, spatial: { ...sp, km } }))
                  }}
                />
                <span className="text-xs text-muted-foreground">km</span>
              </div>
              <p className="text-[11px] text-muted-foreground">Distância geodésica.</p>
            </div>
          )}

          {sp.kind !== 'none' && (
            <label className="flex items-start gap-2 text-xs">
              <Checkbox
                className="mt-0.5"
                checked={sp.mode === 'touch'}
                onCheckedChange={(v) => setFilters((f: Filters) => (f.spatial.kind === 'none' ? f : { ...f, spatial: { ...f.spatial, mode: v ? 'touch' : 'center' } }))}
              />
              <span>
                Incluir o que toca o limite
                <span className="block text-[11px] text-muted-foreground">
                  {sp.mode === 'touch'
                    ? 'Qualquer parte da feição dentro da área (inclui vizinhos que encostam na divisa).'
                    : 'Padrão: o centro da feição (ponto, meio da linha ou centroide) precisa estar dentro.'}
                </span>
              </span>
            </label>
          )}
        </section>
      </div>

      <div className="flex shrink-0 justify-end border-t px-3 py-2">
        <Button
          size="xs" variant="outline" disabled={activeFilterCount(filters) === 0 && !Object.keys(filters.attr).length && sp.kind === 'none'}
          onClick={() => setFilters({ attr: {}, spatial: { kind: 'none' } })}
        >
          <Trash2 /> Limpar todos os filtros
        </Button>
      </div>
    </Card>
  )
}
