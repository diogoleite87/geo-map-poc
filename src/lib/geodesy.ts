// Cálculos geodésicos sobre o elipsoide WGS 84 (≈ SIRGAS 2000 / GRS 80, diferença sub-milimétrica)

export type LngLat = [number, number]

const a = 6378137
const f = 1 / 298.257223563
const b = a * (1 - f)
const R = 6371008.8 // raio médio (fallback esférico)
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI
const norm360 = (d: number) => ((d % 360) + 360) % 360

/** Fórmula inversa de Vincenty: distância (m) e azimute inicial (graus) entre dois pontos */
export function inverse(p1: LngLat, p2: LngLat): { distance: number; azimuth: number } {
  const L = rad(p2[0] - p1[0])
  const U1 = Math.atan((1 - f) * Math.tan(rad(p1[1])))
  const U2 = Math.atan((1 - f) * Math.tan(rad(p2[1])))
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1)
  const sinU2 = Math.sin(U2), cosU2 = Math.cos(U2)

  let lambda = L
  let iter = 0
  let sinSigma: number, cosSigma: number, sigma: number, cos2Alpha: number, cos2SigmaM: number, sinLambda: number, cosLambda: number
  do {
    sinLambda = Math.sin(lambda)
    cosLambda = Math.cos(lambda)
    sinSigma = Math.hypot(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda)
    if (sinSigma === 0) return { distance: 0, azimuth: 0 } // pontos coincidentes
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda
    sigma = Math.atan2(sinSigma, cosSigma)
    const sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma
    cos2Alpha = 1 - sinAlpha * sinAlpha
    cos2SigmaM = cos2Alpha !== 0 ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha : 0
    const C = (f / 16) * cos2Alpha * (4 + f * (4 - 3 * cos2Alpha))
    const prev = lambda
    lambda = L + (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)))
    if (Math.abs(lambda - prev) < 1e-12) break
  } while (++iter < 200)

  if (iter >= 200) {
    // pontos quase antipodais: Vincenty não converge, usa esfera
    return { distance: haversine(p1, p2), azimuth: sphericalBearing(p1, p2) }
  }
  const uSq = (cos2Alpha * (a * a - b * b)) / (b * b)
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)))
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)))
  const dSigma =
    B * sinSigma * (cos2SigmaM + (B / 4) * (cosSigma * (-1 + 2 * cos2SigmaM ** 2) - (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)))
  const distance = b * A * (sigma - dSigma)
  const azimuth = norm360(deg(Math.atan2(cosU2 * sinLambda, cosU1 * sinU2 - sinU1 * cosU2 * cosLambda)))
  return { distance, azimuth }
}

export function haversine(p1: LngLat, p2: LngLat) {
  const dLat = rad(p2[1] - p1[1])
  const dLng = rad(p2[0] - p1[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(p1[1])) * Math.cos(rad(p2[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

function sphericalBearing(p1: LngLat, p2: LngLat) {
  const φ1 = rad(p1[1]), φ2 = rad(p2[1]), Δλ = rad(p2[0] - p1[0])
  return norm360(deg(Math.atan2(Math.sin(Δλ) * Math.cos(φ2), Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ))))
}

/** Pontos intermediários no arco de grande círculo (para desenhar a geodésica) */
export function greatCircle(p1: LngLat, p2: LngLat, maxStepKm = 50): LngLat[] {
  const d = haversine(p1, p2)
  const n = Math.min(256, Math.max(1, Math.ceil(d / 1000 / maxStepKm)))
  if (n <= 1) return [p1, p2]
  const φ1 = rad(p1[1]), λ1 = rad(p1[0]), φ2 = rad(p2[1]), λ2 = rad(p2[0])
  const δ = d / R
  const sinδ = Math.sin(δ)
  const out: LngLat[] = []
  let prevLng = p1[0]
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const A = Math.sin((1 - t) * δ) / sinδ
    const B = Math.sin(t * δ) / sinδ
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2)
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2)
    const z = A * Math.sin(φ1) + B * Math.sin(φ2)
    let lng = deg(Math.atan2(y, x))
    // mantém a linha contínua ao cruzar o antimeridiano
    while (lng - prevLng > 180) lng -= 360
    while (lng - prevLng < -180) lng += 360
    prevLng = lng
    out.push([lng, deg(Math.atan2(z, Math.hypot(x, y)))])
  }
  return out
}

export function fmtDistance(m: number) {
  if (m < 1000) return `${m.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} m`
  return `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: m < 100_000 ? 3 : 1 })} km`
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'L', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO']
export const compass = (az: number) => COMPASS[Math.round(norm360(az) / 22.5) % 16]

export function fmtDMS(v: number, isLat: boolean) {
  const hemi = isLat ? (v >= 0 ? 'N' : 'S') : v >= 0 ? 'L' : 'O'
  const abs = Math.abs(v)
  let d = Math.floor(abs)
  let m = Math.floor((abs - d) * 60)
  let s = (abs - d - m / 60) * 3600
  if (s >= 59.995) { s = 0; m += 1 }
  if (m >= 60) { m = 0; d += 1 }
  return `${d}°${String(m).padStart(2, '0')}′${s.toFixed(2).padStart(5, '0')}″${hemi}`
}

export const fmtDec = (v: number) => v.toFixed(6)
