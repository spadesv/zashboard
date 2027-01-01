export const animationTime = () => Number(document.timeline.currentTime ?? performance.now())

export type PanelMotion = {
  duration: number
  sample: (elapsed: number) => number
  cancel: () => void
}

export const createPanelMotion = (
  panel: HTMLElement,
  backdrop: HTMLElement,
  from: number,
  target: number,
  start: number,
  onFinish: () => void,
): PanelMotion => {
  const duration = 260 * Math.abs(target - from)
  const timing: KeyframeAnimationOptions = {
    duration,
    easing: 'cubic-bezier(.22,.61,.36,1)',
    fill: 'both',
  }
  const frame = (opacity: number) => ({
    opacity,
    transform: `scale(${0.9 + 0.1 * opacity})`,
  })
  const card = panel.animate([frame(from), frame(target)], timing)
  const shade = backdrop.animate([{ opacity: from }, { opacity: target }], timing)
  card.startTime = shade.startTime = start
  card.onfinish = onFinish

  return {
    duration,
    // Reuse the browser's eased progress for the status bar and interrupted transitions.
    sample: (elapsed) => {
      if (elapsed >= duration) return target
      const progress = card.effect?.getComputedTiming().progress ?? 0
      return from + (target - from) * progress
    },
    cancel: () => {
      card.onfinish = null
      card.cancel()
      shade.cancel()
    },
  }
}
