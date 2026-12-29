import {
  animatedOverlayDims,
  dimmedOverlayCount,
  openDialogCount,
  type OverlayDimState,
} from '@/helper/dialog'
import { useMediaQuery } from '@vueuse/core'
import { computed, onUnmounted, ref, shallowReactive, watch, type Ref } from 'vue'

const useCount = (count: Ref<number>, active: Ref<boolean | undefined>) => {
  let held = false

  const acquire = () => {
    if (held) return
    held = true
    count.value++
  }

  const release = () => {
    if (!held) return
    held = false
    count.value--
  }

  watch(active, (val) => (val ? acquire() : release()), { immediate: true })
  onUnmounted(release)
}

export const useDialogOpenState = (isOpen: Ref<boolean | undefined>) => {
  useCount(openDialogCount, isOpen)
  useCount(dimmedOverlayCount, isOpen)
}

export const useOverlayDimState = (
  isDimmed: Ref<boolean | undefined>,
  state?: Ref<OverlayDimState>,
) => {
  if (!state) {
    useCount(dimmedOverlayCount, isDimmed)
    return
  }

  const owner = Symbol()
  watch(
    [isDimmed, state],
    ([active, value]) => {
      if (active) animatedOverlayDims.set(owner, value)
      else animatedOverlayDims.delete(owner)
    },
    { immediate: true, flush: 'sync' },
  )
  onUnmounted(() => animatedOverlayDims.delete(owner))
}

export const isDrawer = useMediaQuery(
  '(width < 48rem), (pointer: coarse) and (orientation: landscape) and (height <= 32rem)',
)

// Keep session-bound dialogs mounted through exit, but start fresh on every open.
export const useDialogMount = (open: Ref<boolean>) => {
  const key = ref<symbol>()
  watch(
    open,
    (visible) => {
      if (visible) key.value = Symbol()
      else if (!isDrawer.value) key.value = undefined
    },
    { immediate: true },
  )
  return key
}

// Keep the dimmer with the top drawer until its leave transition ends.
const drawers = shallowReactive<symbol[]>([])

export const useDrawerLayer = (visible: Ref<boolean>) => {
  const id = Symbol()
  const remove = () => {
    const index = drawers.indexOf(id)
    if (index !== -1) drawers.splice(index, 1)
  }
  watch(
    visible,
    (value) => {
      if (value) drawers.push(id)
      else remove()
    },
    { immediate: true, flush: 'sync' },
  )
  onUnmounted(remove)
  return {
    layer: computed(() => drawers.indexOf(id)),
    top: computed(() => drawers.at(-1) === id),
  }
}
