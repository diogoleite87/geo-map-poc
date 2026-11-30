// Catálogo de mapas base abertos / sem API key.
// Raster: funcionam em todas as bibliotecas. Vetorial: MapLibre, deck.gl e OpenLayers
// (via ol-mapbox-style); no Leaflet cai para o OSM raster.

export type BasemapId =
  | 'none'
  | 'osm'
  | 'opentopo'
  | 'hot'
  | 'esri-imagery'
  | 'nasa-bluemarble'
  | 'ofm-liberty'
  | 'ofm-positron'

export interface Basemap {
  id: BasemapId
  name: string
  kind: 'none' | 'raster' | 'vector'
  group: string
  /** Raster: template XYZ, pode conter {s} */
  url?: string
  subdomains?: string[]
  maxZoom?: number
  /** Vetorial: URL do estilo MapLibre/Mapbox GL */
  styleUrl?: string
  attribution: string
  license: string
  openSource: boolean
  site: string
  terms?: string
  github?: string
  description: string
}

const OSM_ATTR = '© OpenStreetMap contributors'

export const BASEMAPS: Basemap[] = [
  {
    id: 'none', name: 'Nenhum', kind: 'none', group: 'Sem fundo',
    attribution: '', license: '—', openSource: true, site: '',
    description: 'Só os dados. Ideal para medir o custo puro de renderização vetorial.',
  },
  {
    id: 'osm', name: 'OpenStreetMap', kind: 'raster', group: 'Raster',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', maxZoom: 19,
    attribution: OSM_ATTR, license: 'ODbL (dados) · CC BY-SA (tiles)', openSource: true,
    site: 'https://www.openstreetmap.org', terms: 'https://operations.osmfoundation.org/policies/tiles/',
    github: 'openstreetmap/openstreetmap-website',
    description: 'Estilo padrão do OSM. Uso leve: não indicado para produção com muito tráfego.',
  },
  {
    id: 'opentopo', name: 'OpenTopoMap', kind: 'raster', group: 'Raster',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', subdomains: ['a', 'b', 'c'], maxZoom: 17,
    attribution: `${OSM_ATTR}, SRTM | Estilo © OpenTopoMap (CC-BY-SA)`, license: 'CC BY-SA', openSource: true,
    site: 'https://opentopomap.org', terms: 'https://opentopomap.org/about', github: 'der-stefan/OpenTopoMap',
    description: 'Topográfico com curvas de nível e relevo sombreado. Zoom máximo 17.',
  },
  {
    id: 'hot', name: 'OSM Humanitário (HOT)', kind: 'raster', group: 'Raster',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png', subdomains: ['a', 'b', 'c'], maxZoom: 19,
    attribution: `${OSM_ATTR}, estilo HOT, hospedado por OSM France`, license: 'CC0 (estilo) · ODbL (dados)', openSource: true,
    site: 'https://www.hotosm.org', terms: 'https://wiki.openstreetmap.org/wiki/Tile_servers',
    github: 'hotosm/HDM-CartoCSS',
    description: 'Cores suaves e menos poluído visualmente. Servidor comunitário, uso leve.',
  },
  {
    id: 'esri-imagery', name: 'Satélite (Esri World Imagery)', kind: 'raster', group: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', maxZoom: 19,
    attribution: 'Tiles © Esri — Esri, Maxar, Earthstar Geographics e comunidade GIS', license: 'Proprietária (termos Esri)',
    openSource: false, site: 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9',
    terms: 'https://www.esri.com/en-us/legal/terms/full-master-agreement',
    description: 'Imagem de satélite de alta resolução. Gratuito sem chave, mas NÃO é open source.',
  },
  {
    id: 'nasa-bluemarble', name: 'Blue Marble (NASA GIBS)', kind: 'raster', group: 'Satélite',
    url: 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
    maxZoom: 8,
    attribution: 'Imagens: NASA EOSDIS GIBS / Blue Marble', license: 'Domínio público (NASA)', openSource: true,
    site: 'https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api',
    terms: 'https://www.earthdata.nasa.gov/engage/open-data-services-software/data-use-guidance',
    github: 'nasa-gibs/gibs-web-examples',
    description: 'O planeta com relevo e batimetria. Ótimo para a visão do mundo todo; zoom máximo 8.',
  },
  {
    id: 'ofm-liberty', name: 'OpenFreeMap Liberty', kind: 'vector', group: 'Vetorial',
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    attribution: `OpenFreeMap ${OSM_ATTR}`, license: 'MIT (software) · ODbL (dados)', openSource: true,
    site: 'https://openfreemap.org', terms: 'https://openfreemap.org/tos/', github: 'hyperknot/openfreemap',
    description: 'Vector tiles abertos e gratuitos, sem chave. Rótulos nítidos em qualquer zoom.',
  },
  {
    id: 'ofm-positron', name: 'OpenFreeMap Positron', kind: 'vector', group: 'Vetorial',
    styleUrl: 'https://tiles.openfreemap.org/styles/positron',
    attribution: `OpenFreeMap ${OSM_ATTR}`, license: 'MIT (software) · ODbL (dados)', openSource: true,
    site: 'https://openfreemap.org', terms: 'https://openfreemap.org/tos/', github: 'hyperknot/openfreemap',
    description: 'Versão clara e discreta, que destaca as camadas de dados.',
  },
]

export const basemapById = (id: BasemapId) => BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[1]

/** Expande {s} em uma lista de URLs (MapLibre / OpenLayers) */
export function rasterUrls(b: Basemap): string[] {
  if (!b.url) return []
  return b.subdomains?.length ? b.subdomains.map((s) => b.url!.replace('{s}', s)) : [b.url]
}

/** Biblioteca sem suporte a estilo vetorial cai para o OSM raster */
export function resolveFor(b: Basemap, supportsVector: boolean): Basemap {
  return b.kind === 'vector' && !supportsVector ? basemapById('osm') : b
}
