import { Badge } from '@/components/ui/badge'
import { fmtMs } from '@/lib/data'
import type { MapStats } from '@/lib/camera'

export function StatsBadges({ stats, fps }: { stats: MapStats; fps?: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <Badge variant="secondary" className="tabular-nums">init {fmtMs(stats.initMs)}</Badge>
      <Badge variant="secondary" className="tabular-nums">render {fmtMs(stats.renderMs)}</Badge>
      {fps != null && (
        <Badge
          variant="secondary"
          className={`tabular-nums ${fps < 30 ? 'text-red-600' : fps < 50 ? 'text-amber-600' : 'text-emerald-600'}`}
        >
          {fps.toFixed(0)} fps
        </Badge>
      )}
      {stats.status === 'erro' && <Badge variant="destructive">erro: {stats.error}</Badge>}
    </div>
  )
}
