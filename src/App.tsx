import { lazy, Suspense } from 'react'
import { Loader2 } from 'lucide-react'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Separator } from '@/components/ui/separator'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { AppSidebar } from '@/components/AppSidebar'
import { AppStateProvider } from '@/components/AppStateProvider'
import { useAppState, useRoute, type Route } from '@/lib/store'

const Overview = lazy(() => import('@/pages/Overview'))
const CatalogPage = lazy(() => import('@/pages/CatalogPage'))
const Explore = lazy(() => import('@/pages/Explore'))
const Compare = lazy(() => import('@/pages/Compare'))
const Benchmark = lazy(() => import('@/pages/Benchmark'))
const Libraries = lazy(() => import('@/pages/Libraries'))

const TITLES: Record<Route, string> = {
  overview: 'Visão geral',
  catalog: 'Catálogo de camadas',
  explore: 'Explorar mapa',
  compare: 'Comparar lado a lado',
  benchmark: 'Benchmark de desempenho',
  libs: 'Bibliotecas',
}

function Shell() {
  const [route, navigate] = useRoute()
  const { catalogError } = useAppState()
  const fullBleed = route === 'explore' || route === 'compare'

  return (
    <SidebarProvider>
      <AppSidebar route={route} navigate={navigate} />
      <SidebarInset className="flex h-svh min-w-0 flex-col overflow-hidden">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
          <h1 className="text-sm font-medium">{TITLES[route]}</h1>
        </header>
        <div className={fullBleed ? 'relative min-h-0 flex-1' : 'min-h-0 flex-1 overflow-auto p-4 md:p-6'}>
          {catalogError ? (
            <Alert variant="destructive" className="m-4 max-w-xl">
              <AlertTitle>Dados não encontrados</AlertTitle>
              <AlertDescription>
                {catalogError}. Gere os arquivos com <code>npm run data</code>.
              </AlertDescription>
            </Alert>
          ) : (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-muted-foreground">
                  <Loader2 className="size-5 animate-spin" />
                </div>
              }
            >
              {route === 'overview' && <Overview navigate={navigate} />}
              {route === 'catalog' && <CatalogPage navigate={navigate} />}
              {route === 'explore' && <Explore />}
              {route === 'compare' && <Compare />}
              {route === 'benchmark' && <Benchmark />}
              {route === 'libs' && <Libraries />}
            </Suspense>
          )}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}

export default function App() {
  return (
    <AppStateProvider>
      <TooltipProvider>
        <Shell />
        <Toaster />
      </TooltipProvider>
    </AppStateProvider>
  )
}
