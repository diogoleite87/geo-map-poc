import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { LIBS, libById } from '@/libs/registry'
import { cn } from '@/lib/utils'
import type { LibId } from '@/types'

const GROUPS: { label: string; match: (r: string) => boolean }[] = [
  { label: 'CPU · SVG / Canvas 2D', match: (r) => r === 'SVG' || r === 'Canvas 2D' },
  { label: 'GPU · WebGL', match: (r) => r.startsWith('WebGL') },
]

/** Seletor de biblioteca de mapa: abre abaixo do botão e fica acima dos controles dos mapas */
export function LibSelect({
  value, onChange, className,
}: { value: LibId; onChange: (id: LibId) => void; className?: string }) {
  const current = libById(value)
  return (
    <Select value={value} onValueChange={(v) => onChange(v as LibId)}>
      <SelectTrigger size="sm" className={cn('w-52', className)} aria-label="Biblioteca de mapa">
        <SelectValue>
          <span className="size-2 shrink-0 rounded-full" style={{ background: current.color }} />
          <span className="truncate">{current.name}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" align="start" className="z-[2000] w-64">
        {GROUPS.map((g, i) => (
          <SelectGroup key={g.label}>
            {i > 0 && <SelectSeparator />}
            <SelectLabel>{g.label}</SelectLabel>
            {LIBS.filter((l) => g.match(l.renderer)).map((l) => (
              <SelectItem key={l.id} value={l.id}>
                <span className="size-2 shrink-0 rounded-full" style={{ background: l.color }} />
                <span className="flex-1">{l.name}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}
