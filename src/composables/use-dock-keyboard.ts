import { isMiddleScreen } from '@/helper/utils'
import { useEventListener } from '@vueuse/core'
import { onScopeDispose, ref } from 'vue'

const isEditing = (field: Element | null) => {
  if (!(field instanceof HTMLElement) || field.inputMode === 'none') return false
  if (field.isContentEditable) return true
  if (field instanceof HTMLTextAreaElement) return !field.readOnly && !field.disabled
  return (
    field instanceof HTMLInputElement &&
    !field.readOnly &&
    !field.disabled &&
    /^(text|search|tel|url|email|password|number)$/.test(field.type)
  )
}

export const useDockKeyboard = () => {
  const keyboardOpen = ref(false)
  const dockOffset = ref(0)
  const viewport = window.visualViewport
  let width = window.innerWidth
  let fullHeight = window.innerHeight
  let screenHeight = screen.height
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const restore = () => {
    keyboardOpen.value = false
    dockOffset.value = 0
    fullHeight = window.innerHeight
  }

  const update = () => {
    clearTimeout(restoreTimer)
    const { innerWidth, innerHeight } = window
    const editing = isEditing(document.activeElement)
    const active = keyboardOpen.value

    if (width !== innerWidth || screenHeight !== screen.height) {
      // A rotated phone can still have the keyboard open.
      fullHeight = active && screen.height === width ? width : innerHeight
      screenHeight = screen.height
      width = innerWidth
    }
    if (!isMiddleScreen.value || (!active && !editing)) return restore()

    // Chrome can resize the layout itself. Safari usually shrinks only the visual viewport.
    fullHeight = Math.max(fullHeight, innerHeight)
    const visibleHeight = viewport ? viewport.height * viewport.scale : innerHeight
    const threshold = Math.min(150, Math.max(100, fullHeight * 0.18))
    const layoutLoss =
      navigator.maxTouchPoints && window.matchMedia('(pointer: coarse)').matches
        ? fullHeight - innerHeight
        : 0
    const visualLoss = innerHeight - visibleHeight
    if (editing && layoutLoss + Math.max(0, visualLoss) > threshold) {
      keyboardOpen.value = true
    } else if (active || layoutLoss) {
      // Wait for focus transfers and the last resize before fading back in.
      restoreTimer = setTimeout(restore, 100)
    }
    dockOffset.value = keyboardOpen.value ? layoutLoss : 0
  }

  useEventListener(document, ['focusin', 'focusout'], update)
  useEventListener(window, ['resize', 'pageshow'], update)
  useEventListener(viewport, 'resize', update)
  onScopeDispose(() => clearTimeout(restoreTimer))

  return { keyboardOpen, dockOffset }
}
