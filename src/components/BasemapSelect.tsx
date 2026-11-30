import { ExternalLink } from 'lucide-react'
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { BASEMAPS, basemapById, type BasemapId } from '@/lib/basemaps'

const GROUPS = [...new Set(BASEMAPS.map((b) => b.group))]

/** Seletor de mapa base com licença e links do provedor */
export function BasemapSelect({ value, onChange }: { value: BasemapId; onChange: (id: BasemapId) => void }) {
  const current = basemapById(value)
  return (
    <div className="space-y-1.5">
      <Select value={value} onValueChange={(v) => onChange(v as BasemapId)}>
        <SelectTrigger size="sm" className="w-full" aria-label="Mapa base">
          <SelectValue>{current.name}</SelectValue>
        </SelectTrigger>
        <SelectContent position="popper" side="top" className="z-[2000] w-72">
          {GROUPS.map((g, i) => (
            <SelectGroup key={g}>
              {i > 0 && <SelectSeparator />}
              <SelectLabel>{g}</SelectLabel>
              {BASEMAPS.filter((b) => b.group === g).map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  <span className="flex-1">{b.name}</span>
                  {!b.openSource && <span className="text-[10px] text-amber-600">proprietário</span>}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {current.kind !== 'none' && (
        <div className="space-y-1 text-[11px] leading-snug text-muted-foreground">
          <p>{current.description}</p>
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant="outline" className="h-4 px-1 text-[10px]">{current.kind === 'vector' ? 'vetorial' : 'raster'}</Badge>
            <Badge variant="outline" className="h-4 px-1 text-[10px]">{current.license}</Badge>
          </div>
          <div className="flex gap-2">
            {current.site && (
              <a className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline" href={current.site} target="_blank" rel="noreferrer">
                site <ExternalLink className="size-3" />
              </a>
            )}
            {current.terms && (
              <a className="inline-flex items-center gap-0.5 underline-offset-2 hover:underline" href={current.terms} target="_blank" rel="noreferrer">
                termos de uso <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
