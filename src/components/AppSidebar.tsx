import { BarChart3, BookOpen, Columns2, Eye, EyeOff, RotateCcw, Gauge, LayoutDashboard, Layers, Map as MapIcon, X } from 'lucide-react'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarGroupAction, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail,
} from '@/components/ui/sidebar'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { useAppState, type Route } from '@/lib/store'
import { BasemapSelect } from './BasemapSelect'
import { fmtBytes } from '@/lib/data'

const NAV: { route: Route; label: string; icon: typeof MapIcon }[] = [
  { route: 'overview', label: 'Visão geral', icon: LayoutDashboard },
  { route: 'catalog', label: 'Catálogo de camadas', icon: Layers },
  { route: 'explore', label: 'Explorar mapa', icon: MapIcon },
  { route: 'compare', label: 'Comparar lado a lado', icon: Columns2 },
  { route: 'benchmark', label: 'Benchmark', icon: Gauge },
  { route: 'libs', label: 'Bibliotecas', icon: BookOpen },
]

export function AppSidebar({ route, navigate }: { route: Route; navigate: (r: Route) => void }) {
  const { catalog, selected, toggleLayer, colorOf, quality, setQuality, basemap, setBasemap, hidden, setHidden, toggleHidden, resetDefaults } = useAppState()
  const allHidden = selected.length > 0 && selected.every((l) => hidden.includes(l.id))
  const anyHidden = selected.some((l) => hidden.includes(l.id))

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" onClick={() => navigate('overview')}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <BarChart3 className="size-4" />
              </div>
              <div className="grid flex-1 text-left leading-tight">
                <span className="truncate font-semibold">Geo Lab</span>
                <span className="truncate text-xs text-muted-foreground">Comparador de mapas</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navegação</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map((n) => (
                <SidebarMenuItem key={n.route}>
                  <SidebarMenuButton isActive={route === n.route} tooltip={n.label} onClick={() => navigate(n.route)}>
                    <n.icon />
                    <span>{n.label}</span>
                  </SidebarMenuButton>
                  {n.route === 'catalog' && catalog && <SidebarMenuBadge>{catalog.layers.length}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel>
            Camadas ativas ({selected.length - selected.filter((l) => hidden.includes(l.id)).length}/{selected.length} visíveis)
          </SidebarGroupLabel>
          {selected.length > 0 && (
            <SidebarGroupAction
              title={anyHidden ? 'Mostrar todas' : 'Ocultar todas'}
              onClick={() => setHidden(anyHidden ? [] : selected.map((l) => l.id))}
            >
              {anyHidden ? <Eye /> : <EyeOff />}
              <span className="sr-only">{anyHidden ? 'Mostrar todas' : 'Ocultar todas'}</span>
            </SidebarGroupAction>
          )}
          <SidebarGroupContent>
            <SidebarMenu>
              {selected.length === 0 && (
                <p className="px-2 text-xs text-muted-foreground">Nenhuma. Adicione pelo catálogo.</p>
              )}
              {selected.map((l) => (
                <SidebarMenuItem key={l.id}>
                  <SidebarMenuButton
                    size="sm"
                    title={`${l.name} · clique para ${hidden.includes(l.id) ? 'mostrar' : 'ocultar'}`}
                    aria-pressed={!hidden.includes(l.id)}
                    onClick={() => toggleHidden(l.id)}
                    className={hidden.includes(l.id) ? 'text-muted-foreground' : ''}
                  >
                    {hidden.includes(l.id) ? <EyeOff className="opacity-60" /> : <Eye style={{ color: colorOf(l.id) }} />}
                    <span className={`truncate ${hidden.includes(l.id) ? 'line-through opacity-60' : ''}`}>{l.name}</span>
                  </SidebarMenuButton>
                  <SidebarMenuAction showOnHover onClick={() => toggleLayer(l.id)} title="Remover">
                    <X />
                  </SidebarMenuAction>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            {selected.length > 0 && (
              <p className="px-2 pt-1 text-[11px] text-muted-foreground">
                {fmtBytes(selected.reduce((a, l) => a + (quality === 'lite' && l.lite ? l.lite.size : l.size), 0))} para baixar ·{' '}
                <button className="underline-offset-2 hover:underline" onClick={() => navigate('catalog')}>gerenciar</button>
                {allHidden && ' · todas ocultas'}
              </p>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="group-data-[collapsible=icon]:hidden">
        <div className="space-y-3 rounded-lg border bg-background p-3 text-sm">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label>Mapa base</Label>
              {/* no topo do cartão: no rodapé ficava sob o ícone flutuante do Vite DevTools (modo dev) */}
              <Button
                size="xs" variant="ghost" className="-mr-1.5 h-6 px-1.5 text-[11px] text-muted-foreground"
                title="Infraestrutura selecionada, MapLibre GL JS, OpenFreeMap, sem filtros"
                onClick={resetDefaults}
              >
                <RotateCcw /> Restaurar padrões
              </Button>
            </div>
            <BasemapSelect value={basemap} onChange={setBasemap} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="sw-lite" title="Usa versões simplificadas das camadas gigantes (Sísmica 2D/3D)">
              Simplificar camadas grandes
            </Label>
            <Switch id="sw-lite" checked={quality === 'lite'} onCheckedChange={(v) => setQuality(v ? 'lite' : 'full')} />
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
