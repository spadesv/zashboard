import { onBeforeUnmount, watch, type Ref } from 'vue'

// Track open models, not leaving elements: a second Back can arrive during the fade.
const stack: Ref<boolean | undefined>[] = []
const marker = 'zashboardOverlay'
let guarded = history.state?.[marker] ? location.href : undefined
let returning: Promise<void> | undefined
let finish: (() => void) | undefined
let restore = 0

function dismiss() {
  const model = stack.pop()
  if (model) model.value = false
}

function traverse(delta: number) {
  returning = new Promise<void>((resolve) => {
    finish = resolve
  })
  history.go(delta)
}

function syncHistory() {
  if (returning) return
  if (!stack.length) {
    if (guarded) traverse(-1)
    return
  }
  // A direct link (or a browser without Navigation API) needs a same-URL stop.
  if (guarded) return
  const nav = window.navigation
  const previous = nav?.entries()[(nav.currentEntry?.index ?? 0) - 1]
  if (!previous?.sameDocument) {
    history.pushState({ ...history.state, [marker]: true }, '')
    guarded = location.href
  }
}

export function useOverlayBack(model: Ref<boolean | undefined>) {
  const remove = () => {
    const index = stack.indexOf(model)
    if (index < 0) return
    stack.splice(index, 1)
    syncHistory()
  }
  watch(
    model,
    (open) => {
      if (!open) return remove()
      stack.push(model)
      syncHistory()
    },
    { immediate: true, flush: 'sync' },
  )
  onBeforeUnmount(remove)
  return () => stack.at(-1) === model
}

export function installOverlayBack() {
  window.navigation?.addEventListener('navigate', (event) => {
    if (
      !stack.length ||
      guarded ||
      returning ||
      event.navigationType !== 'traverse' ||
      !event.destination.sameDocument
    )
      return
    const delta = (window.navigation.currentEntry?.index ?? 0) - event.destination.index
    if (delta <= 0) return
    if (event.cancelable) {
      event.preventDefault()
      dismiss()
    } else {
      // Browsers may disallow cancelling a second Back without fresh user activation.
      restore = delta
    }
  })

  // Consume overlay-only traversals before the hash router sees them.
  window.addEventListener(
    'popstate',
    (event) => {
      const marked = !!event.state?.[marker]
      if (guarded && guarded !== location.href && !returning) {
        guarded = undefined
        return
      }
      if (!guarded && !marked && !returning && !restore) return
      event.stopImmediatePropagation()
      guarded = marked ? location.href : undefined
      if (returning) {
        finish?.()
        finish = returning = undefined
      } else if (restore) {
        traverse(restore)
        restore = 0
        dismiss()
      } else if (!marked) {
        dismiss()
      }
      syncHistory()
    },
    true,
  )

  // A dialog action may close and push a real route in the same turn.
  return () => {
    while (stack.length) dismiss()
    syncHistory()
    return returning
  }
}
