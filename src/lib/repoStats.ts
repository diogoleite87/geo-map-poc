import { useEffect, useState } from 'react'

// Dados públicos do GitHub e do npm, buscados no navegador e guardados em cache local
// (a API do GitHub sem autenticação permite 60 requisições/hora por IP).

export interface RepoStats {
  stars: number
  forks: number
  openIssues: number
  watchers: number
  license: string | null
  pushedAt: string
  createdAt: string
  description: string | null
  release?: { tag: string; date: string; url: string }
  npmWeekly?: number
  fetchedAt: number
}

const TTL = 6 * 60 * 60 * 1000
const key = (repo: string) => `geolab-gh:${repo}`

function readCache(repo: string): RepoStats | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(repo)) ?? 'null') as RepoStats | null
    return v
  } catch {
    return null
  }
}

async function fetchStats(repo: string, npm?: string): Promise<RepoStats> {
  const r = await fetch(`https://api.github.com/repos/${repo}`, { headers: { Accept: 'application/vnd.github+json' } })
  if (!r.ok) {
    const reset = r.headers.get('x-ratelimit-reset')
    throw new Error(
      r.status === 403 && reset
        ? `limite da API do GitHub atingido; tente após ${new Date(Number(reset) * 1000).toLocaleTimeString('pt-BR')}`
        : `GitHub respondeu ${r.status}`,
    )
  }
  const d = await r.json()
  const [rel, dl] = await Promise.all([
    // releases só para bibliotecas (repos de mapas base geralmente não publicam releases → 404)
    npm ? fetch(`https://api.github.com/repos/${repo}/releases/latest`).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null,
    npm ? fetch(`https://api.npmjs.org/downloads/point/last-week/${npm}`).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null,
  ])
  const stats: RepoStats = {
    stars: d.stargazers_count,
    forks: d.forks_count,
    openIssues: d.open_issues_count,
    watchers: d.subscribers_count ?? d.watchers_count,
    license: d.license?.spdx_id && d.license.spdx_id !== 'NOASSERTION' ? d.license.spdx_id : null,
    pushedAt: d.pushed_at,
    createdAt: d.created_at,
    description: d.description,
    release: rel?.tag_name ? { tag: rel.tag_name, date: rel.published_at, url: rel.html_url } : undefined,
    npmWeekly: dl?.downloads,
    fetchedAt: Date.now(),
  }
  try {
    localStorage.setItem(key(repo), JSON.stringify(stats))
  } catch {
    /* sem armazenamento: só não fica em cache */
  }
  return stats
}

export interface RepoState {
  stats: RepoStats | null
  error: string | null
  loading: boolean
}

/** Estatísticas de vários repositórios; `refresh` força nova busca ignorando o cache */
export function useRepoStats(items: { repo: string; npm?: string }[], refreshToken = 0) {
  const [state, setState] = useState<Record<string, RepoState>>(() =>
    Object.fromEntries(items.map((i) => [i.repo, { stats: readCache(i.repo), error: null, loading: true }])),
  )
  const sig = items.map((i) => i.repo + (i.npm ?? '')).join('|')

  useEffect(() => {
    let cancel = false
    for (const { repo, npm } of items) {
      const cached = readCache(repo)
      if (refreshToken === 0 && cached && Date.now() - cached.fetchedAt < TTL) {
        Promise.resolve().then(() => !cancel && setState((s) => ({ ...s, [repo]: { stats: cached, error: null, loading: false } })))
        continue
      }
      fetchStats(repo, npm)
        .then((stats) => !cancel && setState((s) => ({ ...s, [repo]: { stats, error: null, loading: false } })))
        .catch(
          (e) =>
            !cancel &&
            setState((s) => ({ ...s, [repo]: { stats: s[repo]?.stats ?? cached, error: String(e?.message ?? e), loading: false } })),
        )
    }
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, refreshToken])

  return state
}

export const fmtCompact = (n: number | undefined) =>
  n == null ? '—' : new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }).format(n)

export function timeAgo(iso: string | undefined) {
  if (!iso) return '—'
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000)
  const rtf = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
  if (Math.abs(days) < 1) return 'hoje'
  if (days < 30) return rtf.format(-days, 'day')
  if (days < 365) return rtf.format(-Math.round(days / 30), 'month')
  return rtf.format(-Math.round(days / 365), 'year')
}
