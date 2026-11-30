import { useEffect, useState } from 'react'
import type { Camera, LibId, LoadedLayer, MapAdapter } from '../types'
import { libById } from '../libs/registry'
import { nextFrames } from './basemap'
import type { BasemapId } from './basemaps'
import { buildOverlay } from './useMeasure'
import type { LngLat } from './geodesy'

type PerfMemory = { usedJSHeapSize: number }
export const heapMB = (): number | null => {
  const m = (performance as unknown as { memory?: PerfMemory }).memory
  return m ? m.usedJSHeapSize / 1048576 : null
}

/** FPS ao vivo medido com requestAnimationFrame (thread principal da página) */
export function useFps() {
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let frames = 0
    let last = performance.now()
    let raf = 0
    const loop = (t: number) => {
      frames++
      if (t - last >= 500) {
        setFps((frames * 1000) / (t - last))
        frames = 0
        last = t
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
  return fps
}

export interface BenchResult {
  lib: LibId
  importMs: number
  initMs: number
  renderMs: number
  zoomIdleMs: number
  fps: number
  p95FrameMs: number
  longFrames: number
  heapDeltaMB: number | null
  /** Fase de medição (ausente em execuções antigas ou quando desligada) */
  measureDrawMs?: number
  measureFps?: number
  measureP95FrameMs?: number
  measureUpdateMs?: number
  error?: string
}

export interface BenchRun {
  id: string
  date: string
  layers: { id: string; name: string; features: number; vertices: number; quality: string }[]
  /** id do mapa base (execuções antigas gravavam boolean) */
  basemap: BasemapId | boolean
  durationMs: number
  /** incluiu a fase de medição? */
  measure?: boolean
  /** filtros ativos aplicados aos dados? (descrição legível) */
  filters?: string
  results: BenchResult[]
}

const importedOnce = new Set<LibId>()

/** Evita que uma biblioteca travada segure o benchmark inteiro */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout em "${label}" (${ms / 1000}s)`)), ms)
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    )
  })
}
const PHASE_TIMEOUT = 90_000

/** Trajetória de câmera determinística: zoom-in, pan, zoom-out */
function cameraPath(start: Camera, t: number): Camera {
  const ease = (x: number) => 0.5 - Math.cos(Math.PI * x) / 2
  const [lng, lat] = start.center
  const z = start.zoom
  if (t < 0.33) {
    const k = ease(t / 0.33)
    return { center: [lng, lat], zoom: z + 3 * k }
  }
  if (t < 0.66) {
    const k = ease((t - 0.33) / 0.33)
    const span = 360 / 2 ** (z + 3) * 4
    return { center: [lng + span * Math.sin(k * Math.PI * 2), lat + (span / 2) * (1 - Math.cos(k * Math.PI * 2))], zoom: z + 3 }
  }
  const k = ease((t - 0.66) / 0.34)
  return { center: [lng, lat], zoom: z + 3 - 3.5 * k }
}

function frameStats(frames: number[]) {
  const total = frames.reduce((a, b) => a + b, 0)
  const sorted = [...frames].sort((a, b) => a - b)
  return {
    fps: (frames.length * 1000) / total,
    p95: sorted[Math.floor(sorted.length * 0.95)] ?? NaN,
    long: frames.filter((f) => f > 50).length,
  }
}

/** Anima algo a cada quadro por `ms` e devolve os intervalos entre quadros */
function animate(ms: number, onFrame: (p: number) => void): Promise<number[]> {
  return new Promise((resolve) => {
    const frames: number[] = []
    const t0 = performance.now()
    let last = t0
    const step = (now: number) => {
      frames.push(now - last)
      last = now
      const p = Math.min(1, (now - t0) / ms)
      onFrame(p)
      if (p < 1) requestAnimationFrame(step)
      else resolve(frames.slice(1))
    }
    requestAnimationFrame(step)
  })
}

/** Medição sintética e determinística: 12 vértices em zigue-zague dentro da área visível */
function syntheticMeasure(c: Camera, w: number, h: number) {
  const spanLng = (w / (256 * 2 ** c.zoom)) * 360
  const spanLat = Math.min(150, (h / (256 * 2 ** c.zoom)) * 360 * Math.cos((c.center[1] * Math.PI) / 180))
  const clampLat = (v: number) => Math.max(-80, Math.min(80, v))
  const points: LngLat[] = Array.from({ length: 12 }, (_, i) => [
    c.center[0] + (-0.4 + (0.8 * i) / 11) * spanLng,
    clampLat(c.center[1] + (i % 2 ? 0.25 : -0.25) * spanLat),
  ])
  const cursorAt = (p: number): LngLat => [
    c.center[0] + 0.3 * spanLng * Math.cos(p * Math.PI * 4),
    clampLat(c.center[1] + 0.3 * spanLat * Math.sin(p * Math.PI * 4)),
  ]
  return { points, cursorAt }
}

export async function runOne(
  lib: LibId,
  host: HTMLElement,
  layers: LoadedLayer[],
  opts: { basemap: BasemapId; camera: Camera; bbox: [number, number, number, number] | null; durationMs: number; measure?: boolean },
  onPhase?: (phase: string) => void,
): Promise<BenchResult> {
  const info = libById(lib)
  const res: BenchResult = {
    lib, importMs: NaN, initMs: NaN, renderMs: NaN, zoomIdleMs: NaN, fps: NaN, p95FrameMs: NaN, longFrames: 0, heapDeltaMB: null,
  }
  host.replaceChildren()
  const el = document.createElement('div')
  el.className = 'map-host'
  host.append(el)
  let adapter: MapAdapter | null = null
  const heap0 = heapMB()
  try {
    onPhase?.('importando módulo')
    let t = performance.now()
    const factory = await withTimeout(info.load(), PHASE_TIMEOUT, 'import')
    res.importMs = importedOnce.has(lib) ? 0 : performance.now() - t
    importedOnce.add(lib)

    onPhase?.('inicializando mapa')
    t = performance.now()
    adapter = await withTimeout(factory(el, { basemap: opts.basemap, camera: opts.camera }), PHASE_TIMEOUT, 'init')
    if (opts.bbox) adapter.fitBounds(opts.bbox)
    await withTimeout(adapter.whenIdle(), PHASE_TIMEOUT, 'init idle')
    res.initMs = performance.now() - t

    onPhase?.('renderizando camadas')
    t = performance.now()
    await withTimeout(adapter.setLayers(layers), PHASE_TIMEOUT, 'render')
    res.renderMs = performance.now() - t

    const start = adapter.getCamera()

    onPhase?.('zoom + idle')
    t = performance.now()
    adapter.setCamera({ center: start.center, zoom: start.zoom + 2 })
    await withTimeout(adapter.whenIdle(), PHASE_TIMEOUT, 'zoom idle')
    res.zoomIdleMs = performance.now() - t
    adapter.setCamera(start)
    await withTimeout(adapter.whenIdle(), PHASE_TIMEOUT, 'zoom idle')

    onPhase?.('animação pan/zoom')
    const a = adapter
    const panStats = frameStats(await animate(opts.durationMs, (p) => a.setCamera(cameraPath(start, p))))
    res.fps = panStats.fps
    res.p95FrameMs = panStats.p95
    res.longFrames = panStats.long
    // memória lida ANTES da fase opcional de medição, para não contaminar o núcleo
    const heap1 = heapMB()
    res.heapDeltaMB = heap0 != null && heap1 != null ? heap1 - heap0 : null

    if (opts.measure) {
      a.setCamera(start)
      await withTimeout(a.whenIdle(), PHASE_TIMEOUT, 'medição idle')
      a.setMode('measure')
      const { points, cursorAt } = syntheticMeasure(start, el.clientWidth, el.clientHeight)

      onPhase?.('medição: 1º desenho')
      const full = buildOverlay(points, null, false)
      t = performance.now()
      a.setOverlay(full)
      await withTimeout(a.whenIdle(), PHASE_TIMEOUT, 'medição desenho')
      res.measureDrawMs = performance.now() - t

      onPhase?.('medição: cursor em movimento')
      // a geometria é pré-calculada fora do tempo medido: só conta o trabalho da biblioteca
      let updates = 0
      let updateMs = 0
      const mStats = frameStats(
        await animate(Math.max(2000, opts.durationMs / 2), (p) => {
          const fc = buildOverlay(points, cursorAt(p), true)
          const u0 = performance.now()
          a.setOverlay(fc)
          updateMs += performance.now() - u0
          updates++
        }),
      )
      res.measureFps = mStats.fps
      res.measureP95FrameMs = mStats.p95
      res.measureUpdateMs = updates ? updateMs / updates : NaN
      a.setOverlay(null)
      a.setMode('default')
    }
  } catch (e) {
    res.error = e instanceof Error ? e.message : String(e)
  } finally {
    adapter?.destroy()
    host.replaceChildren()
    await nextFrames(3)
  }
  return res
}

const HISTORY_KEY = 'geolab-bench-history'
export function loadHistory(): BenchRun[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
  } catch {
    return []
  }
}
export function saveHistory(runs: BenchRun[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(runs.slice(0, 30)))
  } catch {
    /* ignore */
  }
}
