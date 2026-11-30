import type { FeatureCollection, LineString, Point } from 'geojson'
import type { BasemapId } from './lib/basemaps'

export interface LayerMeta {
  id: string
  name: string
  category: string
  /** caminho relativo do GeoJSON (normalmente .geojson.gz) */
  file: string
  /** bytes baixados (comprimido) */
  size: number
  /** bytes do GeoJSON descomprimido (ausente em catálogos antigos) */
  rawSize?: number
  /** casas decimais das coordenadas */
  precision?: number
  features: number
  vertices: number
  geometryTypes: string[]
  bbox: [number, number, number, number]
  crs: string
  fields: string[]
  lite?: { file: string; size: number; rawSize?: number; vertices: number }
}

export interface Catalog {
  generatedAt: string
  layers: LayerMeta[]
}

export type Quality = 'full' | 'lite'

/** Camada já carregada, pronta para ser entregue a qualquer biblioteca */
export interface LoadedLayer {
  meta: LayerMeta
  data: FeatureCollection
  color: string
  quality: Quality
  /** download (rede) */
  fetchMs: number
  /** descompressão gzip (0 se o arquivo não for comprimido) */
  decompressMs: number
  /** JSON.parse */
  parseMs: number
  /** bytes do GeoJSON descomprimido */
  bytes: number
  /** bytes efetivamente baixados */
  downloadBytes: number
  /** nº de feições antes dos filtros (presente só quando filtrada) */
  total?: number
}

/** Câmera neutra: zoom na escala de tiles 256px (padrão Leaflet/OpenLayers) */
export interface Camera {
  center: [number, number] // [lng, lat]
  zoom: number
}

export type LibId =
  | 'leaflet-svg'
  | 'leaflet-canvas'
  | 'maplibre'
  | 'maplibre-globe'
  | 'openlayers'
  | 'openlayers-webgl'
  | 'deckgl'

export interface AdapterOptions {
  basemap: BasemapId
  camera: Camera
  onCameraChange?: (c: Camera) => void
  onFeatureClick?: (hit: FeatureHit | null) => void
  /** Só registrado quando fornecido (benchmark não usa, para não distorcer medições) */
  onFeatureHover?: (hover: FeatureHover | null) => void
  /** Clique em qualquer ponto do mapa (em feição ou não), em [lng, lat] */
  onMapClick?: (p: [number, number]) => void
  /** Posição do mouse em [lng, lat]; null ao sair do mapa */
  onPointerMove?: (p: [number, number] | null) => void
}

/**
 * Sobreposição desenhada acima dos dados (medição, destaque de busca, zona de filtro).
 * line/preview/vertex = medição · highlight/highlight-point = resultado de busca · zone = área do filtro espacial
 */
export type OverlayRole = 'line' | 'preview' | 'vertex' | 'highlight' | 'highlight-point' | 'zone'
export type OverlayFC = FeatureCollection<LineString | Point, { role: OverlayRole }>
export type InteractionMode = 'default' | 'measure'

export interface FeatureHit {
  layerId: string
  properties: Record<string, unknown>
}

/** Feição sob o cursor, com posição em pixels relativa ao container do mapa */
export interface FeatureHover extends FeatureHit {
  x: number
  y: number
}

/** Interface comum que cada biblioteca implementa */
export interface MapAdapter {
  /** Define as camadas exibidas; resolve quando o mapa terminou de desenhar */
  setLayers(layers: LoadedLayer[]): Promise<void>
  setCamera(c: Camera): void
  getCamera(): Camera
  fitBounds(bbox: [number, number, number, number]): void
  /** Resolve quando o próximo frame com o estado atual foi totalmente desenhado */
  whenIdle(): Promise<void>
  resize(): void
  /** Desenha (ou limpa) a sobreposição de medição acima dos dados */
  setOverlay(fc: OverlayFC | null): void
  /** 'measure': cursor em cruz, sem zoom por duplo clique */
  setMode(mode: InteractionMode): void
  destroy(): void
}

export interface LibInfo {
  id: LibId
  name: string
  short: string
  renderer: 'SVG' | 'Canvas 2D' | 'WebGL' | 'WebGL2'
  /** Consegue desenhar mapa base vetorial (estilo MapLibre)? */
  vectorBasemap: boolean
  color: string
  version: string
  license: string
  description: string
  pros: string[]
  cons: string[]
  load: () => Promise<(el: HTMLElement, opts: AdapterOptions) => Promise<MapAdapter>>
}
