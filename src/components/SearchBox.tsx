import { useDeferredValue, useMemo, useState } from 'react'
import { Database, Globe2, Loader2, MapPin, Search, X } from 'lucide-react'
import type { Feature } from 'geojson'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { LayerSymbol } from './LayerSymbol'
import { featureLabel } from '@/lib/feature'
import { normalize } from '@/lib/filters'
import type { LoadedLayer } from '@/types'

export interface FeatureResult {
  layer: LoadedLayer
  feature: Feature
  label: string
  sub: string
}

export interface PlaceResult {
  name: string
  type: string
  lng: number
  lat: number
  bbox: [number, number, number, number] | null
}

const SUB_FIELDS = /^(municipio|uf|estado|bacia|operador|operadora|empresa|sigla|cod)/i

/** Busca nas feições carregadas: casa o texto com qualquer atributo de texto */
function searchFeatures(layers: LoadedLayer[], q: string, limit = 40): FeatureResult[] {
  const nq = normalize(q.trim())
  if (nq.length < 2) return []
  const out: FeatureResult[] = []
  for (const layer of layers) {
    for (const feature of layer.data.features) {
      const props = (feature.properties ?? {}) as Record<string, unknown>
      let hit = false
      for (const v of Object.values(props)) {
        if (v != null && typeof v !== 'object' && normalize(String(v)).includes(nq)) {
          hit = true
          break
        }
      }
      if (!hit) continue
      const lab = featureLabel(layer.meta.fields, props)
      const sub = layer.meta.fields
        .filter((f) => SUB_FIELDS.test(f) && f !== lab?.field && props[f] != null && props[f] !== '')
        .slice(0, 2)
        .map((f) => String(props[f]))
        .join(' · ')
      out.push({ layer, feature, label: lab?.value ?? '(sem nome)', sub })
      if (out.length >= limit) return out
    }
  }
  return out
}

/** Geocodificação via Nominatim (OpenStreetMap): aberto e sem chave, uso leve (≤ 1 req/s) */
async function searchPlaces(q: string): Promise<PlaceResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=pt-BR&q=${encodeURIComponent(q)}`
  const r = await fetch(url, { headers: { Accept: 'application/json' } })
  if (!r.ok) throw new Error(`Nominatim respondeu ${r.status}`)
  const data = (await r.json()) as { display_name: string; type: string; lat: string; lon: string; boundingbox?: string[] }[]
  return data.map((d) => ({
    name: d.display_name,
    type: d.type,
    lng: Number(d.lon),
    lat: Number(d.lat),
    // boundingbox do Nominatim = [sul, norte, oeste, leste]
    bbox: d.boundingbox ? [Number(d.boundingbox[2]), Number(d.boundingbox[0]), Number(d.boundingbox[3]), Number(d.boundingbox[1])] : null,
  }))
}

export function SearchBox({ layers, onFeature, onPlace, onClear, className }: {
  layers: LoadedLayer[]
  onFeature: (r: FeatureResult) => void
  onPlace: (p: PlaceResult) => void
  onClear: () => void
  className?: string
}) {
  const [mode, setMode] = useState<'data' | 'place'>('data')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const deferred = useDeferredValue(q)
  const featureResults = useMemo(() => (mode === 'data' ? searchFeatures(layers, deferred) : []), [layers, deferred, mode])
  const [places, setPlaces] = useState<{ q: string; results: PlaceResult[]; error?: string } | null>(null)
  const [placeLoading, setPlaceLoading] = useState(false)

  const runPlaceSearch = () => {
    const query = q.trim()
    if (query.length < 2 || placeLoading) return
    setPlaceLoading(true)
    searchPlaces(query)
      .then((results) => setPlaces({ q: query, results }))
      .catch((e) => setPlaces({ q: query, results: [], error: String(e?.message ?? e) }))
      .finally(() => setPlaceLoading(false))
    setOpen(true)
  }

  const clear = () => {
    setQ('')
    setPlaces(null)
    setOpen(false)
    onClear()
  }

  const showList = open && q.trim().length >= 2

  return (
    <Card size="sm" className={`w-full shrink-0 gap-0 overflow-hidden py-0 sm:w-80 ${className ?? ''}`}>
      <div className="flex items-center gap-1.5 p-1.5">
        <ToggleGroup
          type="single" size="sm" variant="outline" value={mode}
          onValueChange={(v) => {
            if (!v) return
            setMode(v as 'data' | 'place')
            setOpen(true)
          }}
        >
          <ToggleGroupItem value="data" title="Buscar nas feições carregadas" className="h-8 px-2"><Database /></ToggleGroupItem>
          <ToggleGroupItem value="place" title="Buscar cidade/lugar no mundo (OpenStreetMap)" className="h-8 px-2"><Globe2 /></ToggleGroupItem>
        </ToggleGroup>
        <div className="relative flex-1">
          <Search className="absolute top-2 left-2 size-4 text-muted-foreground" />
          <Input
            className="h-8 pr-7 pl-7 text-sm"
            placeholder={mode === 'data' ? 'Buscar nos dados (nome, município…)' : 'Buscar cidade ou lugar + Enter'}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && mode === 'place') runPlaceSearch()
              if (e.key === 'Escape') setOpen(false)
            }}
          />
          {q && (
            <button className="absolute top-2 right-2 text-muted-foreground hover:text-foreground" title="Limpar busca" onClick={clear}>
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {showList && mode === 'data' && (
        <ul className="max-h-72 overflow-y-auto border-t py-1">
          {featureResults.map((r, i) => (
            <li key={i}>
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted"
                onClick={() => {
                  onFeature(r)
                  setOpen(false)
                }}
              >
                <LayerSymbol meta={r.layer.meta} color={r.layer.color} size={12} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.label}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {r.layer.meta.name}{r.sub ? ` · ${r.sub}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {!featureResults.length && <li className="px-3 py-1.5 text-xs text-muted-foreground">Nada encontrado nas camadas carregadas.</li>}
          {featureResults.length >= 40 && <li className="px-3 py-1 text-[10px] text-muted-foreground">Mostrando os 40 primeiros; refine a busca.</li>}
        </ul>
      )}

      {open && mode === 'place' && (placeLoading || places) && (
        <div className="max-h-72 overflow-y-auto border-t py-1">
          {placeLoading && (
            <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Buscando…</p>
          )}
          {places?.error && <p className="px-3 py-1.5 text-xs text-destructive">{places.error}</p>}
          {places && !placeLoading && !places.error && !places.results.length && (
            <p className="px-3 py-1.5 text-xs text-muted-foreground">Nenhum lugar encontrado para “{places.q}”.</p>
          )}
          {places?.results.map((p, i) => (
            <button
              key={i}
              className="flex w-full items-start gap-2 px-3 py-1.5 text-left text-xs hover:bg-muted"
              onClick={() => {
                onPlace(p)
                setOpen(false)
              }}
            >
              <MapPin className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2">{p.name}</span>
                <span className="text-[10px] text-muted-foreground">{p.type}</span>
              </span>
            </button>
          ))}
          <p className="px-3 pt-1 text-[10px] text-muted-foreground">
            Busca enviada ao Nominatim (OpenStreetMap) · dados © colaboradores OSM
          </p>
        </div>
      )}
      {open && mode === 'place' && !placeLoading && !places && q.trim().length >= 2 && (
        <div className="border-t px-3 py-1.5 text-xs text-muted-foreground">
          Pressione <kbd className="rounded border px-1">Enter</kbd> para buscar.{' '}
          <Button variant="link" size="xs" className="h-auto p-0 text-xs" onClick={runPlaceSearch}>Buscar agora</Button>
        </div>
      )}
    </Card>
  )
}
