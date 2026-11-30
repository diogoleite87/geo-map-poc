import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Catalog, LayerMeta, LibId, LoadedLayer, Quality } from '../types'
import { loadLayer } from './data'
import type { BasemapId } from './basemaps'
import { applyFilters, loadStates, type Filters, type StateShape } from './filters'

export interface AppState {
  catalog: Catalog | null
  catalogError: string | null
  selectedIds: string[]
  selected: LayerMeta[]
  toggleLayer: (id: string) => void
  setSelected: (ids: string[]) => void
  colorOf: (id: string) => string
  quality: Quality
  setQuality: (q: Quality) => void
  basemap: BasemapId
  setBasemap: (b: BasemapId) => void
  filters: Filters
  setFilters: (f: Filters | ((f: Filters) => Filters)) => void
  /** biblioteca do Explorar */
  lib: LibId
  setLib: (id: LibId) => void
  /** volta seleção, biblioteca, mapa base, filtros e visibilidade ao padrão */
  resetDefaults: () => void
  /** camadas selecionadas mas ocultas no mapa (continuam carregadas) */
  hidden: string[]
  setHidden: (ids: string[]) => void
  toggleHidden: (id: string) => void
}

export const AppStateContext = createContext<AppState | null>(null)

export function useAppState() {
  const v = useContext(AppStateContext)
  if (!v) throw new Error('useAppState fora do provider')
  return v
}

/** Carrega as camadas selecionadas (com cache) */
export function useLoadedLayers(metas: LayerMeta[], quality: Quality, colorOf: (id: string) => string) {
  const key = metas.map((m) => m.id).join('|') + ':' + quality
  const [result, setResult] = useState<{ key: string; layers: LoadedLayer[]; error: string | null }>({
    key: '',
    layers: [],
    error: null,
  })

  useEffect(() => {
    let cancel = false
    Promise.all(metas.map((m) => loadLayer(m, quality, colorOf(m.id))))
      .then((layers) => !cancel && setResult({ key, layers, error: null }))
      .catch((e) => !cancel && setResult((r) => ({ key, layers: r.layers, error: String(e?.message ?? e) })))
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { layers: result.layers, loading: result.key !== key, error: result.error }
}

/** Contorno do estado escolhido no filtro espacial (carregado sob demanda) */
export function useStateShape(filters: Filters) {
  const { catalog } = useAppState()
  const name = filters.spatial.kind === 'state' ? filters.spatial.state : null
  const [shape, setShape] = useState<{ name: string; shape: StateShape | null } | null>(null)
  useEffect(() => {
    if (!name) return
    let cancel = false
    loadStates(catalog?.layers.find((l) => l.id === 'estados')).then((all) => {
      if (!cancel) setShape({ name, shape: all.find((s) => s.name === name) ?? null })
    })
    return () => {
      cancel = true
    }
  }, [name, catalog])
  return name && shape?.name === name ? shape.shape : null
}

/** Aplica os filtros globais às camadas (fica fora de qualquer medição de desempenho das libs) */
export function useFilteredLayers(layers: LoadedLayer[]) {
  const { filters } = useAppState()
  const state = useStateShape(filters)
  return useMemo(() => applyFilters(layers, filters, state), [layers, filters, state])
}

/** Roteamento simples por hash */
export type Route = 'overview' | 'catalog' | 'explore' | 'compare' | 'benchmark' | 'libs'
const ROUTES: Route[] = ['overview', 'catalog', 'explore', 'compare', 'benchmark', 'libs']
const parseRoute = (): Route => {
  const h = location.hash.replace(/^#\/?/, '').split('?')[0] as Route
  return ROUTES.includes(h) ? h : 'overview'
}

export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(parseRoute)
  useEffect(() => {
    const on = () => setRoute(parseRoute())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return [route, (r) => (location.hash = `/${r}`)]
}
