# Geo Lab

Comparador de bibliotecas de mapas open source (Leaflet, MapLibre GL JS, OpenLayers e deck.gl)
com dados reais de shapefiles. Aplicação 100% estática: roda no GitHub Pages, sem backend.

## Rodar localmente

```bash
npm install
npm run dev
```

## Dados

Os dados prontos para consumo ficam versionados em `public/data/`:

- `catalog.json`: lista das camadas (categoria, nº de feições, vértices, extensão, campos, tamanhos).
- `<camada>.geojson.gz`: GeoJSON comprimido com gzip (o navegador descomprime com `DecompressionStream`).
- `<camada>.lite.geojson.gz`: versão simplificada das camadas grandes.

Coordenadas em SIRGAS 2000 / WGS 84 (graus), com 6 casas decimais (~10 cm). Camadas acima de
15 MB usam 5 casas (~1 m) para caber nos limites do GitHub (arquivo ≤ 100 MB).

### Atualizar os dados a partir dos shapefiles

1. Copie `.env.example` para `.env.local` e defina `SHAPEFILES_DIR` com a pasta dos `.zip`.
2. Rode `npm run data`.
3. Faça commit de `public/data/`.

Cada `.zip` deve conter `.shp`, `.dbf`, `.prj` e, opcionalmente, `.cst`/`.cpg` com a codificação.

## Publicar no GitHub Pages

1. Suba o repositório para o GitHub (branch `main` ou `master`).
2. Em **Settings → Pages → Build and deployment**, escolha **Source: GitHub Actions**.
3. Cada push na `main`/`master` executa `.github/workflows/deploy-pages.yml`, que compila e publica.

O app usa roteamento por hash (`#/explore`), então funciona em subcaminho sem configuração extra.

## Serviços externos usados pelo navegador

Mapa base (OpenStreetMap, OpenTopoMap, Esri, NASA GIBS, OpenFreeMap), busca de lugares (Nominatim/OSM)
e estatísticas da página Bibliotecas (GitHub e npm). Com mapa base "Nenhum" e sem essas buscas,
o app funciona apenas com os dados locais.
