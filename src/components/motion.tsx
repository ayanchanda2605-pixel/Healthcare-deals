import { ReactNode, useEffect, useRef, useState } from 'react'

export const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** True once the element has been on screen. Fires once, so charts and counters play a single time. */
export function useInView<T extends Element>(margin = '0px 0px -10% 0px') {
  const ref = useRef<T | null>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect() } }, { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [seen, margin])
  return [ref, seen] as const
}

export function Reveal({ children, delay = 0, className = '', as: Tag = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: any }) {
  const [ref, seen] = useInView<HTMLElement>()
  return <Tag ref={ref} className={`reveal ${seen ? 'in' : ''} ${className}`} style={{ ['--d' as any]: `${delay}ms` }}>{children}</Tag>
}

/** Counts up to the real figure once visible. The final text is always the exact value from the data. */
export function CountUp({ value, format }: { value: number; format?: (n: number) => string }) {
  const [ref, seen] = useInView<HTMLSpanElement>()
  const [n, setN] = useState(0)
  const fmt = format ?? ((x: number) => new Intl.NumberFormat('en-IN').format(Math.round(x)))
  useEffect(() => {
    if (!seen) return
    if (reducedMotion()) { setN(value); return }
    let raf = 0
    const t0 = performance.now(), dur = 1100
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur)
      setN(value * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [seen, value])
  return <span ref={ref} className="num">{fmt(seen ? n : 0)}</span>
}

/** Scroll position in px, throttled with rAF. Used for the hero parallax/exit. */
export function useScrollY() {
  const [y, setY] = useState(0)
  useEffect(() => {
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setY(window.scrollY)) }
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf) }
  }, [])
  return y
}

/**
 * 0 -> 1 over the first `distance` px of scroll. This is what drives the hero's
 * depth-of-field exit (scale/blur/fade tied to scroll position, not a one-shot
 * animation) without hijacking the scroll itself - the page still scrolls at
 * the normal rate, only a few CSS variables change as it does.
 */
export function useScrollProgress(distance = 700) {
  const y = useScrollY()
  if (reducedMotion()) return 0
  return Math.min(1, y / distance)
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}
export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="lift divide-y divide-rule overflow-hidden rounded-sm bg-white" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-6 px-4 py-4">
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
          <Skeleton className="h-4 w-24" />
        </div>
      ))}
    </div>
  )
}

/**
 * Headline that masks each line open from behind an overflow-hidden band,
 * instead of fading/sliding the whole block up. This is the one deliberately
 * choreographed entrance on the page - used once, in the hero, not repeated
 * on every section.
 */
export function MaskReveal({ lines, delayStep = 110, startDelay = 0, className = '' }:
  { lines: string[]; delayStep?: number; startDelay?: number; className?: string }) {
  return (
    <>
      {lines.map((line, i) => (
        <span key={i} className={`mask-line ${className}`}>
          <span style={{ ['--d' as any]: `${startDelay + i * delayStep}ms` }}>{line}</span>
        </span>
      ))}
    </>
  )
}
