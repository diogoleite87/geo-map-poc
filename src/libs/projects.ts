import type { LibId } from '../types'

/** Projeto open source por trás de uma ou mais variantes comparadas no app */
export interface Project {
  id: string
  name: string
  color: string
  repo: string // owner/name no GitHub
  npm: string
  site: string
  docs: string
  examples: string
  variants: LibId[]
  maintainer: string
  /** Licença declarada pelo projeto (usada quando o GitHub não reconhece o arquivo) */
  license: string
  tagline: string
}

export const PROJECTS: Project[] = [
  {
    id: 'leaflet', name: 'Leaflet', color: '#16a34a',
    repo: 'Leaflet/Leaflet', license: 'BSD-2-Clause', npm: 'leaflet',
    site: 'https://leafletjs.com', docs: 'https://leafletjs.com/reference.html', examples: 'https://leafletjs.com/examples.html',
    variants: ['leaflet-svg', 'leaflet-canvas'], maintainer: 'Comunidade (criado por Volodymyr Agafonkin)',
    tagline: 'Mapas interativos simples e leves para web e mobile.',
  },
  {
    id: 'maplibre', name: 'MapLibre GL JS', color: '#2563eb',
    repo: 'maplibre/maplibre-gl-js', license: 'BSD-3-Clause', npm: 'maplibre-gl',
    site: 'https://maplibre.org', docs: 'https://maplibre.org/maplibre-gl-js/docs/', examples: 'https://maplibre.org/maplibre-gl-js/docs/examples/',
    variants: ['maplibre', 'maplibre-globe'], maintainer: 'MapLibre Organization',
    tagline: 'Mapas vetoriais em WebGL, fork aberto do Mapbox GL JS.',
  },
  {
    id: 'openlayers', name: 'OpenLayers', color: '#d97706',
    repo: 'openlayers/openlayers', license: 'BSD-2-Clause', npm: 'ol',
    site: 'https://openlayers.org', docs: 'https://openlayers.org/en/latest/apidoc/', examples: 'https://openlayers.org/en/latest/examples/',
    variants: ['openlayers', 'openlayers-webgl'], maintainer: 'Comunidade OpenLayers (OSGeo)',
    tagline: 'Biblioteca GIS completa: projeções, OGC, edição, raster e vetorial.',
  },
  {
    id: 'deckgl', name: 'deck.gl', color: '#9333ea',
    repo: 'visgl/deck.gl', license: 'MIT', npm: '@deck.gl/core',
    site: 'https://deck.gl', docs: 'https://deck.gl/docs', examples: 'https://deck.gl/examples',
    variants: ['deckgl'], maintainer: 'vis.gl / OpenJS Foundation',
    tagline: 'Visualização de grandes volumes de dados geoespaciais na GPU.',
  },
]
