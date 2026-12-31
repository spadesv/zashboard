<template>
  <Teleport to="#app-content">
    <Transition
      name="modal"
      :css="!reducedMotion"
      :duration="350"
      appear
      @before-leave="onBeforeLeave"
      @after-leave="onAfterLeave"
    >
      <div
        v-if="isOpen"
        class="modal modal-open"
        :class="{ 'mobile-sheet': isDrawer, 'nested-dialog': layer > 0 }"
        :inert="!top"
        :style="backdropSwipeStyle"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? titleId : undefined"
        @keydown.escape="handleEscape"
        @keydown.tab="trapTab"
      >
        <div
          class="modal-backdrop w-screen"
          aria-hidden="true"
          @click="close"
        />

        <div
          ref="modalBoxRef"
          class="modal-box bg-base-100 relative flex flex-col overflow-hidden p-0 outline-none"
          :class="boxClass"
          :style="boxSwipeStyle"
          tabindex="-1"
          @click.stop
          @keydown.enter.self="enter"
          @touchstart="onTouchStart"
          @touchmove="onTouchMove"
          @touchend="onTouchEnd"
          @touchcancel="onTouchCancel"
          @transitionend.self="onBoxTransitionEnd"
        >
          <div
            v-if="title"
            :id="titleId"
            class="dialog-heading border-base-content/10 relative shrink-0 border-b px-4 py-2 text-base font-bold"
          >
            <span class="dialog-title">{{ title }}</span>
            <slot name="title-right" />
            <button
              type="button"
              class="btn btn-circle btn-ghost btn-xs absolute top-2 right-2"
              :aria-label="$t('close')"
              @click="close"
            >
              <XMarkIcon class="h-4 w-4" />
            </button>
          </div>
          <div
            class="dialog-body min-h-0 overflow-y-auto md:max-h-[90dvh]"
            :class="noPadding ? 'dialog-detail p-0' : 'p-4'"
          >
            <slot />
          </div>
          <slot name="footer" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { isDrawer, useDialogOpenState, useDrawerLayer } from '@/composables/use-dialog-state'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { useMediaQuery } from '@vueuse/core'
import {
  computed,
  ref,
  watch,
  useId,
  onBeforeUnmount,
  onUnmounted,
  nextTick,
  type CSSProperties,
} from 'vue'

const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
const titleId = useId()
const DIRECTION_LOCK_DISTANCE = 10
const VERTICAL_DOMINANCE_RATIO = 1.2
const MIN_FLING_DISTANCE = 48
const CLOSE_VELOCITY = 0.5
const SWIPE_TRANSITION = 'transform 0.35s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.25s ease-out'
const SETTLE_TIMEOUT = 450

type SwipeState = 'idle' | 'pending' | 'dragging' | 'settling' | 'dismissing' | 'rejected'

const isOpen = defineModel<boolean>()
defineProps<{
  noPadding?: boolean
  boxClass?: string
  title?: string
}>()
const emits = defineEmits<{
  (e: 'enter'): void
  (e: 'after-leave'): void
}>()

const modalBoxRef = ref<HTMLDivElement | undefined>(undefined)
const swipeState = ref<SwipeState>('idle')
const swipeOffset = ref(0)
const swipeAnimating = ref(false)

let startX = 0
let startY = 0
let startTime = 0
let endY = 0
let settleTimer: ReturnType<typeof setTimeout> | undefined

const swipeProgress = computed(() => {
  const height = modalBoxRef.value?.offsetHeight || 1
  return Math.min(swipeOffset.value / height, 1)
})

const boxSwipeStyle = computed<CSSProperties | undefined>(() => {
  if (
    swipeState.value !== 'dragging' &&
    swipeState.value !== 'settling' &&
    swipeState.value !== 'dismissing'
  )
    return

  return {
    transform: `translate3d(0, ${swipeOffset.value}px, 0)`,
    transition: swipeAnimating.value ? SWIPE_TRANSITION : 'none',
    willChange: 'transform',
  }
})

const isPresenting = ref(!!isOpen.value)
const { layer, top } = useDrawerLayer(isPresenting)
const viewportHeight = ref(0)
const keyboardInset = ref(0)

watch(
  () => isDrawer.value && isPresenting.value,
  (active, _, cleanup) => {
    const viewport = window.visualViewport
    if (!active || !viewport) return
    const update = () => {
      viewportHeight.value = viewport.height
      keyboardInset.value = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    cleanup(() => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
    })
  },
  { immediate: true },
)

watch(
  [viewportHeight, keyboardInset],
  () => {
    const field = document.activeElement
    if (keyboardInset.value && field && modalBoxRef.value?.contains(field))
      field.scrollIntoView({ block: 'center', inline: 'nearest' })
  },
  { flush: 'post' },
)

const backdropSwipeStyle = computed<CSSProperties>(() => {
  if (isDrawer.value)
    return {
      zIndex: 1000 + layer.value,
      '--sheet-viewport': viewportHeight.value ? `${viewportHeight.value}px` : '100dvh',
      '--sheet-inset': `${keyboardInset.value}px`,
      '--sheet-opacity': layer.value > 0 ? 1 : 1 - swipeProgress.value,
      '--sheet-fade': swipeState.value === 'dragging' ? '0s' : '0.25s',
    }
  return { zIndex: 999 + layer.value }
})

useDialogOpenState(isOpen)

let leaving: Element | undefined
let returnFocus: HTMLElement | undefined
const onBeforeLeave = (element: Element) => {
  leaving = element
  element.querySelector('.modal-box')?.setAttribute('inert', '')
}

// A leaving node no longer receives template updates.
watch(top, (active) => leaving?.toggleAttribute('inert', !active))

const restoreFocus = () => {
  const previous = returnFocus
  returnFocus = undefined
  if (!previous) return
  void nextTick(() => {
    if (
      isDrawer.value ||
      !previous.isConnected ||
      previous.closest('[inert]') ||
      previous.matches(':disabled') ||
      !previous.getClientRects().length
    )
      return
    const dialog = document.querySelector('.modal.modal-open[role="dialog"]:not([inert])')
    if (dialog && !dialog.contains(previous)) return
    const active = document.activeElement
    if (active === document.body || active === dialog?.querySelector('.modal-box'))
      previous.focus({ preventScroll: true })
  })
}

// Session dialogs can unmount without a leave transition.
onUnmounted(restoreFocus)

const onAfterLeave = () => {
  leaving = undefined
  if (isOpen.value) return
  isPresenting.value = false
  resetSwipe()
  restoreFocus()
  emits('after-leave')
}

watch(
  isOpen,
  (value) => {
    if (value) {
      const focused = document.activeElement
      if (
        !isDrawer.value &&
        focused instanceof HTMLElement &&
        focused !== document.body &&
        !modalBoxRef.value?.contains(focused) &&
        // During leave Vue has cleared the template ref, but the browser may
        // still focus the departing box until its inert state takes effect.
        !leaving?.contains(focused)
      ) {
        returnFocus = focused
      }
      isPresenting.value = true
      resetSwipe()
    } else if (swipeState.value !== 'dismissing') {
      resetSwipe()
    }
  },
  { immediate: true },
)

watch(
  () => isOpen.value && top.value,
  (active, _, cleanup) => {
    if (!active) return
    const frame = requestAnimationFrame(() => {
      if (!modalBoxRef.value?.contains(document.activeElement))
        modalBoxRef.value?.focus({ preventScroll: true })
    })
    cleanup(() => cancelAnimationFrame(frame))
  },
  { immediate: true, flush: 'post' },
)
onBeforeUnmount(() => clearTimeout(settleTimer))

function trapTab(event: KeyboardEvent) {
  const box = modalBoxRef.value
  if (!top.value || !box) return
  const controls = Array.from(
    box.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,[tabindex]'),
  ).filter(
    (el) =>
      el.tabIndex >= 0 &&
      !el.matches(':disabled') &&
      !el.closest('[inert]') &&
      el.getClientRects().length &&
      getComputedStyle(el).visibility === 'visible',
  )
  const first = controls[0]
  const last = controls.at(-1)
  if (!first || !last) {
    event.preventDefault()
    return
  }
  if (event.target === box || (event.shiftKey ? event.target === first : event.target === last)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  }
}

function isAtTopOfScrollableAncestors(target: EventTarget | null) {
  const modalBox = modalBoxRef.value
  let element = target instanceof Element ? target : null

  while (element && element !== modalBox) {
    if (element instanceof HTMLElement) {
      const { overflowY } = getComputedStyle(element)
      const isScrollable =
        (overflowY === 'auto' || overflowY === 'scroll') &&
        element.scrollHeight > element.clientHeight

      if (isScrollable && element.scrollTop > 0) return false
    }
    element = element.parentElement
  }

  return true
}

function onTouchStart(event: TouchEvent) {
  if (swipeState.value === 'dragging') {
    settleSwipe()
    return
  }
  if (swipeState.value === 'settling') resetSwipe()
  if (swipeState.value !== 'idle') return

  if (
    !isOpen.value ||
    !isDrawer.value ||
    !top.value ||
    (event.target instanceof Element &&
      event.target.closest('input,select,textarea,.drag-handle,.folder-drag-handle')) ||
    event.touches.length !== 1
  ) {
    swipeState.value = 'rejected'
    return
  }

  const touch = event.touches[0]
  startX = touch.clientX
  startY = touch.clientY
  endY = startY
  startTime = performance.now()
  swipeState.value = isAtTopOfScrollableAncestors(event.target) ? 'pending' : 'rejected'
}

function onTouchMove(event: TouchEvent) {
  if (swipeState.value !== 'pending' && swipeState.value !== 'dragging') return
  if (event.touches.length !== 1) {
    onTouchCancel()
    return
  }

  const touch = event.touches[0]
  const deltaX = touch.clientX - startX
  const deltaY = touch.clientY - startY
  endY = touch.clientY

  if (swipeState.value === 'pending') {
    if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < DIRECTION_LOCK_DISTANCE) return

    if (deltaY > 0 && deltaY >= Math.abs(deltaX) * VERTICAL_DOMINANCE_RATIO) {
      swipeState.value = 'dragging'
    } else if (deltaY < 0 || Math.abs(deltaX) >= Math.abs(deltaY) * VERTICAL_DOMINANCE_RATIO) {
      swipeState.value = 'rejected'
      return
    } else {
      return
    }
  }

  if (swipeState.value !== 'dragging') return

  event.preventDefault()
  swipeOffset.value = Math.max(deltaY, 0)
}

function closeDistance() {
  const height = modalBoxRef.value?.offsetHeight || 0
  return Math.min(120, Math.max(72, height * 0.2))
}

function onTouchEnd(event: TouchEvent) {
  if (swipeState.value === 'settling' || swipeState.value === 'dismissing') return
  if (swipeState.value !== 'dragging') {
    resetSwipe()
    return
  }

  const touch = event.changedTouches[0]
  if (touch) endY = touch.clientY

  const distance = Math.max(endY - startY, 0)
  const duration = Math.max(performance.now() - startTime, 1)
  const isFastFling = distance >= MIN_FLING_DISTANCE && distance / duration >= CLOSE_VELOCITY

  if (distance >= closeDistance() || isFastFling) {
    if (reducedMotion.value) {
      resetSwipe()
      close()
      return
    }

    swipeState.value = 'dismissing'
    swipeAnimating.value = true
    swipeOffset.value = modalBoxRef.value?.offsetHeight || window.innerHeight
    close()
    return
  }

  settleSwipe()
}

function onTouchCancel() {
  if (swipeState.value === 'dragging') {
    settleSwipe()
  } else {
    resetSwipe()
  }
}

function settleSwipe() {
  if (reducedMotion.value || swipeOffset.value === 0) {
    resetSwipe()
    return
  }

  swipeState.value = 'settling'
  swipeAnimating.value = true
  swipeOffset.value = 0
  settleTimer = setTimeout(resetSwipe, SETTLE_TIMEOUT)
}

function onBoxTransitionEnd(event: TransitionEvent) {
  if (event.propertyName === 'transform' && swipeState.value === 'settling') resetSwipe()
}

function resetSwipe() {
  clearTimeout(settleTimer)
  settleTimer = undefined
  swipeState.value = 'idle'
  swipeOffset.value = 0
  swipeAnimating.value = false
  startX = 0
  startY = 0
  startTime = 0
  endY = 0
}

function handleEscape(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  close()
}

function close() {
  if (isDrawer.value && !top.value) return
  isOpen.value = false
}
function enter() {
  emits('enter')
}
</script>

<style scoped>
.modal {
  opacity: 1;
}

.modal-enter-active,
.modal-leave-active {
  transition: background-color 0.25s ease-out;
}
.modal-enter-from,
.modal-leave-to {
  background-color: transparent;
}

.modal-enter-active .modal-box,
.modal-leave-active .modal-box {
  transition:
    transform 0.35s cubic-bezier(0.32, 0.72, 0, 1),
    opacity 0.25s ease-out;
}
.modal-enter-from .modal-box,
.modal-leave-to .modal-box {
  opacity: 0;
  transform: scale(0.95);
}

/* Keep the centered desktop dialog and use a single, lighter backdrop. */
.modal:not(.mobile-sheet)[inert] {
  background-color: transparent;
}
.modal:not(.mobile-sheet) .modal-box {
  border-radius: 16px;
}
.modal:not(.mobile-sheet) .dialog-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 7px 12px 7px 16px;
  font-weight: 600;
}
.modal:not(.mobile-sheet) .dialog-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.modal:not(.mobile-sheet) .dialog-heading :deep(.btn) {
  position: static;
  flex: none;
  min-height: 32px;
}
.modal:not(.mobile-sheet) .dialog-heading .btn-circle {
  width: 32px;
  height: 32px;
}
@supports (backdrop-filter: blur(8px)) or (-webkit-backdrop-filter: blur(8px)) {
  .modal:not(.mobile-sheet) {
    background-color: transparent;
  }
  .modal:not(.mobile-sheet):not([inert]) .modal-backdrop {
    background: rgb(0 0 0 / 30%);
    -webkit-backdrop-filter: blur(8px);
    backdrop-filter: blur(8px);
    transition: opacity 0.25s ease-out;
  }
  /* Only fade the backdrop when entering or leaving the dialog stack. */
  .modal:not(.mobile-sheet, .nested-dialog):is(.modal-enter-from, .modal-leave-to) .modal-backdrop {
    opacity: 0;
  }
  /* Custom backgrounds retain their chosen surface opacity, without a second blur. */
  #app-content .modal:not(.mobile-sheet) .modal-box {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
  }
}

.mobile-sheet.modal {
  --sheet-limit: min(85dvh, calc(var(--sheet-viewport) - env(safe-area-inset-top, 0px) - 8px));
  display: flex;
  align-items: flex-end;
  padding-bottom: var(--sheet-inset);
  background: transparent;
  transition: none;
}
.mobile-sheet .modal-backdrop {
  position: absolute;
  inset: 0;
  background: rgb(0 0 0 / 40%);
  opacity: var(--sheet-opacity);
  transition: opacity var(--sheet-fade) ease-out;
}
@supports (backdrop-filter: blur(16px)) or (-webkit-backdrop-filter: blur(16px)) {
  .mobile-sheet .modal-backdrop {
    background: rgb(0 0 0 / 30%);
    -webkit-backdrop-filter: blur(16px);
    backdrop-filter: blur(16px);
  }
}
.mobile-sheet[inert] .modal-backdrop {
  display: none;
}
.mobile-sheet:not(.nested-dialog):is(.modal-enter-from, .modal-leave-to) .modal-backdrop {
  opacity: 0;
}
.mobile-sheet .modal-box {
  width: 100%;
  max-width: none;
  max-height: var(--sheet-limit);
  padding: 0 env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px)
    env(safe-area-inset-left, 0px);
  border-radius: 20px 20px 0 0;
}
/* Keep the sheet opaque even with a custom background. */
#app-content .mobile-sheet .modal-box,
#app-content .mobile-sheet .modal-box > :deep(.dialog-footer) {
  background-color: var(--color-base-100);
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
}
.mobile-sheet .modal-box::before {
  content: '';
  flex: none;
  width: 32px;
  height: 4px;
  margin: 8px auto 0;
  border-radius: 2px;
  background-color: color-mix(in oklab, var(--color-base-content) 22%, transparent);
}
.mobile-sheet .dialog-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 48px;
  padding: 6px 12px 8px 16px;
}
.mobile-sheet .dialog-title {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
.mobile-sheet .dialog-heading :deep(.btn) {
  position: static;
  flex: none;
  min-height: 32px;
}
.mobile-sheet .dialog-heading .btn-circle {
  width: 32px;
  height: 32px;
}
.mobile-sheet .dialog-heading .btn-circle svg {
  width: 18px;
  height: 18px;
}
.mobile-sheet .dialog-body {
  max-height: none;
  overscroll-behavior: contain;
  scroll-padding-block: 12px 68px;
}
.mobile-sheet .dialog-detail {
  display: flex;
  flex-direction: column;
}
.mobile-sheet .dialog-detail > :deep(div) {
  min-height: 0;
}
.mobile-sheet .dialog-body :deep(.dialog-actions) {
  position: sticky;
  bottom: -1rem;
  z-index: 2;
  flex-shrink: 0;
  padding-block: 12px;
  margin-bottom: -1rem;
  background-color: var(--color-base-100);
}
.mobile-sheet .dialog-body :deep(.dialog-actions.contents) {
  display: block;
}
.mobile-sheet .dialog-body :deep(.dialog-confirm) {
  max-height: calc(var(--sheet-limit) - 100px - env(safe-area-inset-bottom, 0px));
  padding: 0;
}
.mobile-sheet .dialog-body :deep(.confirm-actions) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.mobile-sheet .dialog-body :deep(.confirm-actions > label) {
  grid-column: 1 / -1;
}
.mobile-sheet .dialog-body :deep(.confirm-actions > .btn) {
  min-width: 0;
  height: 44px;
  white-space: normal;
  overflow-wrap: anywhere;
}
.mobile-sheet .dialog-body :deep(.dialog-actions > .btn) {
  min-height: 36px;
}
.mobile-sheet .modal-box > :deep(.dialog-footer) {
  position: static;
  flex-shrink: 0;
  flex-wrap: wrap;
  padding: 12px 16px;
}
@media (width < 23rem) {
  .mobile-sheet .modal-box > :deep(.dialog-footer) {
    gap: 4px;
    padding-inline: 10px;
  }
  .mobile-sheet :deep(.dialog-footer .btn) {
    padding-inline: 7px;
  }
  .mobile-sheet :deep(.dialog-footer .select) {
    width: 5.25rem;
  }
}
.mobile-sheet:is(.modal-enter-from, .modal-leave-to) .modal-box {
  transform: translateY(100%) !important;
}

@media (prefers-reduced-motion: no-preference) {
  .mobile-sheet.modal-leave-active .modal-box {
    transition:
      transform 0.35s cubic-bezier(0.32, 0.72, 0, 1),
      opacity 0.25s ease-out !important;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mobile-sheet .modal-backdrop {
    transition: none;
  }
  .mobile-sheet:is(.modal-enter-from, .modal-leave-to) .modal-box {
    transform: none !important;
  }
  .modal-enter-active .modal-box,
  .modal-leave-active .modal-box {
    transition: none;
  }
  .modal-enter-from .modal-box,
  .modal-leave-to .modal-box {
    transform: none !important;
  }
}
</style>
