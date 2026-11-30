// Utilitários para exibir feições

// ordem de preferência para o "nome" de uma feição
const LABEL_PRIORITY = [/^nome$/i, /^name$/i, /^nome_/i, /^nom/i, /^nm_/i, /^(bacia|campo|bloco|setor)/i, /^projeto/i, /^empresa/i, /^operador/i, /^sigla/i, /^cod/i]

const rank = (f: string) => {
  const i = LABEL_PRIORITY.findIndex((re) => re.test(f))
  return i < 0 ? LABEL_PRIORITY.length : i
}

/** Atributo mais "legível" para usar como título de uma feição */
export function featureLabel(fields: string[], props: Record<string, unknown>): { field: string; value: string } | null {
  const candidates = [...fields].sort((a, b) => rank(a) - rank(b))
  for (const f of candidates) {
    const v = props[f]
    if (v != null && v !== '' && typeof v !== 'object') return { field: f, value: String(v) }
  }
  return null
}
