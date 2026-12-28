import { useStorage } from '@/composables/use-storage'
import type { Backend } from '@/types'
import { isEqual, omit } from 'lodash'
import { v4 as uuid } from 'uuid'
import { computed, ref, shallowRef } from 'vue'
import { sourceIPLabelList } from './settings'

const savedBackends = useStorage<Backend[]>('setup/api-list', [])

// Older Mihomo profiles predate the backend type field.
for (const backend of savedBackends.value) {
  if (backend.type == null) backend.type = 'clash'
}

// Keep unsupported profiles intact when editing or reordering the visible list.
export const backendList = computed({
  get: () => savedBackends.value.filter((backend) => backend.type === 'clash'),
  set: (items: Backend[]) => {
    savedBackends.value = [
      ...items,
      ...savedBackends.value.filter((backend) => backend.type !== 'clash'),
    ]
  },
})

export const activeUuid = useStorage<string>('setup/active-uuid', '')

if (activeUuid.value && !backendList.value.some((item) => item.uuid === activeUuid.value)) {
  activeUuid.value = ''
}
export const activeBackend = computed(() =>
  backendList.value.find((backend) => backend.uuid === activeUuid.value),
)

// A retry or A → B → A switch invalidates work even if the UUID matches again.
export let backendSession = 0
let controller = new AbortController()
export const backendSignal = shallowRef(controller.signal)
export const beginBackendSession = () => {
  backendSession++
  controller.abort()
  controller = new AbortController()
  backendSignal.value = controller.signal
  return backendSession
}

export const setActiveBackend = (uuid: string) => {
  activeUuid.value = uuid
}

export type BackendManagerView =
  { mode: 'list' } | { mode: 'create' } | { mode: 'edit'; uuid: string }

export const backendManagerView = ref<BackendManagerView | null>(null)

export const openBackendManager = (view: BackendManagerView = { mode: 'list' }) => {
  backendManagerView.value = view
}

export const closeBackendManager = () => {
  backendManagerView.value = null
}

export const switchActiveBackend = (direction: 1 | -1) => {
  if (backendList.value.length < 2) {
    return null
  }

  const currentIndex = backendList.value.findIndex((backend) => backend.uuid === activeUuid.value)
  const startIndex = currentIndex >= 0 ? currentIndex : 0
  const nextIndex = (startIndex + direction + backendList.value.length) % backendList.value.length

  const nextBackend = backendList.value[nextIndex]

  if (!nextBackend) {
    return null
  }

  setActiveBackend(nextBackend.uuid)
  return nextBackend
}

export const addBackend = (backend: Omit<Backend, 'uuid'>) => {
  const currentEnd = backendList.value.find((end) => {
    return isEqual(omit(end, 'uuid'), backend)
  })

  if (currentEnd) {
    setActiveBackend(currentEnd.uuid)
    return currentEnd.uuid
  }

  const id = uuid()

  savedBackends.value.push({
    ...backend,
    uuid: id,
  })
  setActiveBackend(id)
  return id
}

export const updateBackend = (uuid: string, backend: Omit<Backend, 'uuid'>) => {
  const index = savedBackends.value.findIndex((end) => end.uuid === uuid)
  if (index !== -1) {
    savedBackends.value[index] = {
      ...backend,
      uuid,
    }
  }
}

export const removeBackend = (uuid: string) => {
  const wasActive = activeUuid.value === uuid

  backendList.value = backendList.value.filter((end) => end.uuid !== uuid)

  if (wasActive) {
    setActiveBackend(backendList.value[0]?.uuid ?? '')
  }

  sourceIPLabelList.value.forEach((label) => {
    if (label.scope && label.scope.includes(uuid)) {
      label.scope = label.scope.filter((scope) => scope !== uuid)
      if (!label.scope.length) {
        delete label.scope
      }
    }
  })
}
