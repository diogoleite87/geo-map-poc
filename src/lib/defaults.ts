import type { Catalog, LibId, Quality } from '../types'
import type { BasemapId } from './basemaps'

// Padrões do app (usados na primeira visita e em "Restaurar padrões")
export const DEFAULT_CATEGORY = 'Infraestrutura'
export const DEFAULT_LIB: LibId = 'maplibre'
export const DEFAULT_BASEMAP: BasemapId = 'ofm-positron'
export const DEFAULT_QUALITY: Quality = 'lite'

/** Camadas selecionadas por padrão: todas da categoria Infraestrutura */
export const defaultSelection = (c: Catalog) => c.layers.filter((l) => l.category === DEFAULT_CATEGORY).map((l) => l.id)
