import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Catalog, LayerMeta, LibId, Quality } from '@/types'
import { PALETTE, loadCatalog } from '@/lib/data'
import { AppStateContext, type AppState } from '@/lib/store'
import { BASEMAPS, type BasemapId } from '@/lib/basemaps'
import { EMPTY_FILTERS, type Filters } from '@/lib/filters'
import { LIBS } from '@/libs/registry'
import { DEFAULT_BASEMAP, DEFAULT_LIB, DEFAULT_QUALITY, defaultSelection } from '@/lib/defaults'

const LS = 'geolab-state'

function readLS(): { selectedIds?: string[]; quality?: Quality; basemap?: BasemapId | boolean; filters?: Filters; hidden?: string[]; lib?: LibId } {
  try {
    return JSON.parse(localStorage.getItem(LS) ?? '{}')
  } catch {
    return {}
  }
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(readLS)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState<string | null>(null)
  // null = ainda sem seleção salva: assim que o catálogo carregar, entra a seleção padrão (Infraestrutura)
  const [selectedIds, setSelectedIds] = useState<string[] | null>(Array.isArray(initial.selectedIds) ? initial.selectedIds : null)
  const [quality, setQuality] = useState<Quality>(initial.quality ?? DEFAULT_QUALITY)
  const [lib, setLib] = useState<LibId>(() => (LIBS.some((l) => l.id === initial.lib) ? initial.lib! : DEFAULT_LIB))
  const [basemap, setBasemap] = useState<BasemapId>(() => {
    const b = initial.basemap
    if (b === false) return 'none'
    return typeof b === 'string' && BASEMAPS.some((x) => x.id === b) ? b : DEFAULT_BASEMAP
  })

  const [filters, setFilters] = useState<Filters>(() => initial.filters?.attr ? initial.filters : EMPTY_FILTERS)
  const [hidden, setHidden] = useState<string[]>(() => (Array.isArray(initial.hidden) ? initial.hidden : []))

  useEffect(() => {
    loadCatalog().then(
      (c) => {
        setCatalog(c)
        setSelectedIds((s) => s ?? defaultSelection(c))
      },
      (e) => setCatalogError(String(e?.message ?? e)),
    )
  }, [])
  useEffect(() => {
    try {
      if (selectedIds) localStorage.setItem(LS, JSON.stringify({ selectedIds, quality, basemap, filters, hidden, lib }))
    } catch {
      /* armazenamento indisponível */
    }
  }, [selectedIds, quality, basemap, filters, hidden, lib])

  const value = useMemo<AppState>(() => {
    const all = catalog?.layers ?? []
    const byId = new Map(all.map((l) => [l.id, l]))
    const ids = selectedIds ?? []
    return {
      catalog,
      catalogError,
      selectedIds: ids,
      selected: ids.map((id) => byId.get(id)).filter((x): x is LayerMeta => !!x),
      toggleLayer: (id) => {
        setSelectedIds((s) => (s ?? []).includes(id) ? (s ?? []).filter((x) => x !== id) : [...(s ?? []), id])
        // ao (re)adicionar uma camada ela volta visível
        setHidden((h) => h.filter((x) => x !== id))
      },
      setSelected: setSelectedIds,
      colorOf: (id) => PALETTE[Math.max(0, all.findIndex((l) => l.id === id)) % PALETTE.length],
      quality,
      setQuality,
      basemap,
      setBasemap,
      filters,
      setFilters,
      hidden,
      setHidden,
      toggleHidden: (id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id])),
      lib,
      setLib,
      resetDefaults: () => {
        if (catalog) setSelectedIds(defaultSelection(catalog))
        setLib(DEFAULT_LIB)
        setBasemap(DEFAULT_BASEMAP)
        setQuality(DEFAULT_QUALITY)
        setFilters(EMPTY_FILTERS)
        setHidden([])
      },
    }
  }, [catalog, catalogError, selectedIds, quality, basemap, filters, hidden, lib])

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
}
