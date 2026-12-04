export interface Env {
  DB: D1Database
  INGEST_SECRET?: string
  AUTO_PUBLISH?: string                // set to "off" to stop all automatic publishing
  AUTO_PUBLISH_SINGLE_SOURCE?: string  // set to "off" to require 2+ publications or a filing
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'public, max-age=60',
      ...extra,
    },
  })
}

export function fail(message: string, status = 400): Response {
  return json({ error: message }, status, { 'cache-control': 'no-store' })
}

export function intParam(v: string | null, def: number, min: number, max: number): number {
  const n = v === null ? NaN : parseInt(v, 10)
  if (Number.isNaN(n)) return def
  return Math.min(max, Math.max(min, n))
}

// Constant-time string compare to avoid timing leaks on the secret.
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder()
  const x = enc.encode(a)
  const y = enc.encode(b)
  if (x.length !== y.length) return false
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]
  return diff === 0
}

export function isAuthorised(request: Request, env: Env): boolean {
  const secret = env.INGEST_SECRET
  if (!secret || secret.length < 16) return false
  const header = request.headers.get('authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  return safeEqual(token, secret)
}
