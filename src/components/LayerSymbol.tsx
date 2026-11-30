import type { LayerMeta } from '@/types'
import { geomKind } from '@/lib/data'

/** Símbolo de legenda conforme a geometria: polígono, linha ou ponto */
export function LayerSymbol({ meta, color, size = 14 }: { meta: LayerMeta; color: string; size?: number }) {
  const kind = geomKind(meta)
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" className="shrink-0" aria-hidden>
      {kind === 'polygon' && (
        <rect x="1.5" y="1.5" width="11" height="11" rx="2" fill={color} fillOpacity={0.3} stroke={color} strokeWidth="1.5" />
      )}
      {kind === 'line' && (
        <path d="M1 11 C4 3, 9 13, 13 3" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      )}
      {kind === 'point' && <circle cx="7" cy="7" r="4.5" fill={color} stroke="white" strokeWidth="1.5" />}
    </svg>
  )
}
