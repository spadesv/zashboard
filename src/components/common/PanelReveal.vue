<template>
  <!-- Keep the overlay outside the proxy grid's local stacking context. -->
  <Teleport to="#app-content">
    <template v-if="active">
      <div
        class="panel-reveal-backdrop fixed inset-0 z-40"
        :class="!ready && 'invisible'"
        ref="backdropRef"
        @click.stop="open = !open"
      />
      <div
        class="panel-reveal-panel group fixed z-50 flex flex-col rounded-xl shadow-xs"
        :class="[!ready && 'invisible', animating && 'panel-reveal-moving']"
        :style="panelStyle"
        ref="panelRef"
        @click.stop="open = !open"
      >
        <div
          class="base-container overlay-glass pointer-events-none absolute inset-0 rounded-[inherit] shadow-none"
        />
        <div
          class="panel-reveal-content relative flex min-h-0 flex-1 flex-col gap-2 p-2"
          ref="contentRef"
        >
          <div
            v-if="$slots.header"
            class="panel-reveal-header relative z-10 shrink-0"
          >
            <slot name="header" />
          </div>
          <div class="panel-reveal-body flex min-h-0 flex-col">
            <slot />
          </div>
        </div>
      </div>
    </template>
  </Teleport>
</template>

<script setup lang="ts">
import { useOverlayBack } from '@/composables/use-overlay-back'
import { provideCollapseTransition } from '@/composables/use-collapse-transition'
import { useOverlayDimState } from '@/composables/use-dialog-state'
import type { OverlayDimState } from '@/helper/dialog'
import { animationTime, createPanelMotion } from '@/helper/panel-motion'
import { useEventListener } from '@vueuse/core'
import { nextTick, onBeforeUnmount, ref, shallowRef, watch, type CSSProperties } from 'vue'

const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  source?: HTMLElement
  getPanelStyle: (source: DOMRect) => CSSProperties
}>()
const emit = defineEmits<{ 'active-change': [active: boolean] }>()

const active = ref(false)
const ready = ref(false)
const animating = ref(false)
const dimState = shallowRef<OverlayDimState>(0)
const backdropRef = ref<HTMLElement>()
const panelRef = ref<HTMLElement>()
const contentRef = ref<HTMLElement>()
const panelStyle = ref<CSSProperties>({})

const isTop = useOverlayBack(open)
const handleEscape = (event: KeyboardEvent) => {
  if (
    event.key === 'Escape' &&
    !event.defaultPrevented &&
    !event.isComposing &&
    isTop() &&
    !(event.target instanceof Element && event.target.closest('[role="dialog"], input'))
  )
    open.value = false
}
useEventListener(() => (open.value ? window : null), 'keydown', handleEscape)
useOverlayDimState(active, dimState)
provideCollapseTransition(animating)
watch(active, (value) => emit('active-change', value), { flush: 'sync' })

let sourceElement: HTMLElement | undefined
let sourceStyle = { opacity: '', pointerEvents: '' }
let sourceOpacity = 1
let operation = 0

const cancelMotion = () => {
  const state = dimState.value
  if (typeof state !== 'number') state.motion.cancel()
}

const reset = () => {
  operation++
  cancelMotion()
  if (sourceElement) Object.assign(sourceElement.style, sourceStyle)
  sourceElement = undefined
  dimState.value = 0
  ready.value = false
  animating.value = false
  active.value = false
}

const animateTo = (target: number) => {
  const start = animationTime()
  const current = dimState.value
  const from = typeof current === 'number' ? current : current.motion.sample(start - current.start)
  const settle = () => {
    if (!target) return reset()
    // Preserve the cross-fade's endpoint when its filled animation is released.
    if (sourceElement) sourceElement.style.opacity = '0'
    cancelMotion()
    dimState.value = 1
    animating.value = false
  }
  if (from === target || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    settle()
    return
  }

  cancelMotion()
  animating.value = true
  const motion = createPanelMotion(
    panelRef.value!,
    backdropRef.value!,
    { element: sourceElement!, opacity: sourceOpacity },
    from,
    target,
    start,
    settle,
  )
  dimState.value = { motion, start }
}

const prepare = async (source: HTMLElement) => {
  const token = ++operation
  sourceElement = source
  const { opacity, pointerEvents } = source.style
  sourceStyle = { opacity, pointerEvents }
  sourceOpacity = Number(getComputedStyle(source).opacity)
  panelStyle.value = props.getPanelStyle(source.getBoundingClientRect())
  source.style.pointerEvents = 'none'
  active.value = true
  animating.value = true
  await nextTick()

  let previousSize = ''
  let stable = 0
  for (let i = 0; i < 12; i++) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    if (token !== operation) return
    const size = `${panelRef.value!.offsetHeight}:${contentRef.value!.scrollHeight}`
    stable = size === previousSize ? stable + 1 : 0
    previousSize = size
    if (stable >= 2) break
  }
  if (!open.value) {
    reset()
    return
  }
  ready.value = true
  animateTo(1)
}

watch(
  [open, () => props.source],
  ([opened, source]) => {
    if (sourceElement && sourceElement !== source) reset()
    if (opened && !active.value && source) {
      void prepare(source)
    } else if (ready.value) {
      animateTo(opened ? 1 : 0)
    }
  },
  { immediate: true, flush: 'post' },
)

onBeforeUnmount(reset)
</script>

<style scoped>
.panel-reveal-backdrop {
  background-color: rgb(0 0 0 / 40%);
}

@supports (backdrop-filter: blur(16px)) or (-webkit-backdrop-filter: blur(16px)) {
  .panel-reveal-backdrop {
    background-color: rgb(0 0 0 / 30%);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
  }
}
</style>
