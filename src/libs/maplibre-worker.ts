import { setWorkerUrl } from 'maplibre-gl'
// O MapLibre resolve o worker relativo ao próprio módulo, o que quebra com o
// pré-bundle do Vite. Apontamos explicitamente para o arquivo do worker.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'

setWorkerUrl(workerUrl)
