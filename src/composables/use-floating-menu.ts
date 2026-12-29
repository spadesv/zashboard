import { nextTick, onBeforeUnmount, ref, watch, type CSSProperties, type Ref } from 'vue'

type FloatingMenuOptions = {
  gap?: number
  minimumWidth?: number
  minimumVisibleHeight?: number
  maximumHeight?: number
  viewportPadding?: number
}

type FloatingMenuReturn = {
  close: () => void
  panelStyle: Ref<CSSProperties>
  remeasure: () => void
  updatePosition: () => void
}

export const useFloatingMenu = <TAnchor extends HTMLElement, TPanel extends HTMLElement>(
  anchorRef: Ref<TAnchor | undefined>,
  panelRef: Ref<TPanel | undefined>,
  isOpen: Ref<boolean>,
  options: FloatingMenuOptions = {},
): FloatingMenuReturn => {
  const {
    gap = 4,
    minimumWidth = 96,
    minimumVisibleHeight = 80,
    maximumHeight = Number.POSITIVE_INFINITY,
    viewportPadding = 8,
  } = options
  const panelStyle = ref<CSSProperties>({})
  let listening = false

  const updatePosition = () => {
    const anchor = anchorRef.value
    if (!anchor) return

    const rect = anchor.getBoundingClientRect()
    const viewport = window.visualViewport
    const viewportLeft = viewport?.offsetLeft ?? 0
    const viewportTop = viewport?.offsetTop ?? 0
    const viewportWidth = viewport?.width ?? window.innerWidth
    const viewportHeight = viewport?.height ?? window.innerHeight
    const leftLimit = viewportLeft + viewportPadding
    const rightLimit = viewportLeft + viewportWidth - viewportPadding
    const topLimit = viewportTop + viewportPadding
    const bottomLimit = viewportTop + viewportHeight - viewportPadding
    const maxWidth = Math.max(0, rightLimit - leftLimit)
    const minWidth = Math.min(Math.max(rect.width, minimumWidth), maxWidth)
    const measuredWidth = panelRef.value?.getBoundingClientRect().width
    const width = Math.min(Math.max(measuredWidth ?? minWidth, minWidth), maxWidth)
    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))
    const left = clamp(rect.left, leftLimit, rightLimit - width)
    const belowStart = clamp(rect.bottom + gap, topLimit, bottomLimit)
    const aboveEnd = clamp(rect.top - gap, topLimit, bottomLimit)
    const spaceBelow = Math.max(0, bottomLimit - belowStart)
    const spaceAbove = Math.max(0, aboveEnd - topLimit)
    const dropUp = spaceBelow < 160 && spaceAbove > spaceBelow
    const availableHeight = dropUp ? spaceAbove : spaceBelow
    const maxHeight = Math.max(
      0,
      Math.min(
        Math.max(availableHeight, minimumVisibleHeight),
        maximumHeight,
        bottomLimit - topLimit,
      ),
    )

    panelStyle.value = {
      left: `${left}px`,
      width: measuredWidth ? `${width}px` : 'max-content',
      minWidth: `${minWidth}px`,
      maxWidth: `${maxWidth}px`,
      maxHeight: `${maxHeight}px`,
      ...(dropUp
        ? {
            bottom: `${window.innerHeight - Math.max(aboveEnd, topLimit + maxHeight)}px`,
            top: undefined,
          }
        : { top: `${Math.min(belowStart, bottomLimit - maxHeight)}px`, bottom: undefined }),
    }
  }

  const remeasure = () => {
    if (!isOpen.value) return
    panelStyle.value = { ...panelStyle.value, width: 'max-content' }
    nextTick(updatePosition)
  }

  const close = () => {
    isOpen.value = false
  }

  const handleOutsidePointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (!target) return
    if (anchorRef.value?.contains(target) || panelRef.value?.contains(target)) return
    close()
  }

  const handleKeydown = (event: KeyboardEvent) => {
    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      event.isComposing ||
      event.keyCode === 229 ||
      !isOpen.value ||
      anchorRef.value?.closest('[inert]')
    )
      return
    event.preventDefault()
    event.stopPropagation()
    close()
  }

  const setListeners = (enabled: boolean) => {
    if (enabled === listening) return
    listening = enabled
    const method = enabled ? window.addEventListener : window.removeEventListener

    method('scroll', updatePosition, true)
    method('resize', updatePosition)
    const viewport = window.visualViewport
    if (enabled) {
      viewport?.addEventListener('resize', updatePosition)
      viewport?.addEventListener('scroll', updatePosition)
    } else {
      viewport?.removeEventListener('resize', updatePosition)
      viewport?.removeEventListener('scroll', updatePosition)
    }
    method('pointerdown', handleOutsidePointerDown as EventListener, true)
    method('keydown', handleKeydown as EventListener, true)
  }

  watch(
    isOpen,
    (open) => {
      setListeners(open)
      if (!open) return
      updatePosition()
      nextTick(updatePosition)
    },
    { flush: 'sync' },
  )

  onBeforeUnmount(() => setListeners(false))

  return {
    close,
    panelStyle,
    remeasure,
    updatePosition,
  }
}
