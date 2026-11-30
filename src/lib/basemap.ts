// Câmeras padrão e utilitários de quadro. O catálogo de mapas base fica em ./basemaps.ts

export const BRAZIL_CAMERA = { center: [-52, -15] as [number, number], zoom: 4 }
export const WORLD_CAMERA = { center: [-20, 15] as [number, number], zoom: 1.6 }

/** Aguarda N frames de animação */
export const nextFrames = (n = 2) =>
  new Promise<void>((resolve) => {
    const step = (k: number) => (k <= 0 ? resolve() : requestAnimationFrame(() => step(k - 1)))
    step(n)
  })
