import type { Camera, LoadedLayer } from '../types'
import { BRAZIL_CAMERA } from './basemap'
import { unionBBox } from './data'

export interface MapStats {
  initMs?: number
  renderMs?: number
  status: 'iniciando' | 'renderizando' | 'pronto' | 'erro'
  error?: string
}

/** Barramento para sincronizar câmeras entre vários mapas */
export class CameraBus {
  private subs = new Map<string, (c: Camera) => void>()
  last: Camera = BRAZIL_CAMERA
  subscribe(id: string, cb: (c: Camera) => void) {
    this.subs.set(id, cb)
    return () => {
      this.subs.delete(id)
    }
  }
  publish(from: string, c: Camera) {
    this.last = c
    this.subs.forEach((cb, id) => id !== from && cb(c))
  }
}

/** Enquadra todas as camadas em todos os mapas inscritos no barramento */
export function fitAll(bus: CameraBus, layers: LoadedLayer[]) {
  const b = unionBBox(layers)
  if (b) fitBBox(bus, b)
}

/** Enquadra uma extensão [oeste, sul, leste, norte] (aproximado, igual para todas as libs) */
export function fitBBox(bus: CameraBus, b: [number, number, number, number], maxZoom = 18) {
  const lng = (b[0] + b[2]) / 2
  const lat = (b[1] + b[3]) / 2
  const span = Math.max(b[2] - b[0], (b[3] - b[1]) * 1.3, 0.01)
  const zoom = Math.max(1, Math.min(maxZoom, Math.log2(360 / span) + 0.6))
  bus.publish('__fit__', { center: [lng, lat], zoom })
}
