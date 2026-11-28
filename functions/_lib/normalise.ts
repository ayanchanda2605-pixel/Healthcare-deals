const SUFFIXES = /\b(private|pvt|limited|ltd|inc|llc|llp|corp|corporation|company|co|plc|the)\b\.?/g

export function normaliseName(name: string): string {
  return name.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9\s]/g, ' ')
    .replace(SUFFIXES, ' ').replace(/\s+/g, ' ').trim()
}

export function slugify(name: string): string {
  return normaliseName(name).replace(/\s+/g, '-').slice(0, 100) || 'unknown'
}
