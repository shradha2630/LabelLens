import { useEffect, useRef } from 'react'

/** Reveal below-the-fold content only after the observer confirms it starts off-screen. */
export function useScrollReveal(enabled = true) {
  const elementRef = useRef(null)

  useEffect(() => {
    const element = elementRef.current
    if (!enabled || !element || !('IntersectionObserver' in window)) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        element.classList.remove('scroll-reveal-pending')
        element.classList.add('scroll-reveal-visible')
        observer.disconnect()
      } else {
        element.classList.add('scroll-reveal-pending')
      }
    }, { threshold: 0.08 })

    observer.observe(element)
    return () => observer.disconnect()
  }, [enabled])

  return elementRef
}
