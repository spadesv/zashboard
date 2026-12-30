import { useStorage } from '@/composables/use-storage'
import { showNotification } from '@/helper/notification'
import { customBackgroundURL } from '@/store/settings'
import dayjs from 'dayjs'
import { computed, ref, watch } from 'vue'

const useIndexedDB = (dbKey: string) => {
  const cacheMap = new Map<string, string>()
  const openDatabase = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(dbKey, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(dbKey)) {
          db.createObjectStore(dbKey, { keyPath: 'key' })
        }
      }
      request.onsuccess = () => {
        const db = request.result
        const pending = new Map<string, string>()
        const transaction = db.transaction(dbKey, 'readonly')
        transaction.oncomplete = () => {
          pending.forEach((value, key) => cacheMap.set(key, value))
          resolve(db)
        }
        transaction.onabort = () => {
          db.close()
          reject(transaction.error)
        }
        const store = transaction.objectStore(dbKey)
        const cursorRequest = store.openCursor()

        cursorRequest.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result

          if (cursor) {
            pending.set(cursor.key as string, cursor.value.value)
            cursor.continue()
          }
        }
      }
      request.onerror = () => reject(request.error)
    })

  let dbPromise: Promise<IDBDatabase> | undefined
  const database = () =>
    (dbPromise ??= openDatabase().catch((error) => {
      dbPromise = undefined
      throw error
    }))

  const executeTransaction = async <T>(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest<T>,
  ) => {
    const db = await database()
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(dbKey, mode)
      const store = transaction.objectStore(dbKey)
      const request = operation(store)

      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  }

  const put = async (key: string, value: string) => {
    const result = await executeTransaction('readwrite', (store) => store.put({ key, value }))
    cacheMap.set(key, value)
    return result
  }

  const get = async (key: string) => {
    await database()
    return cacheMap.get(key)
  }

  const clear = async () => {
    const result = await executeTransaction('readwrite', (store) => store.clear())
    cacheMap.clear()
    return result
  }

  const isExists = async (key: string) => {
    await database()
    return cacheMap.has(key)
  }

  const del = async (key: string) => {
    const result = await executeTransaction('readwrite', (store) => store.delete(key))
    cacheMap.delete(key)
    return result
  }

  const getAllKeys = async () => {
    await database()
    return Array.from(cacheMap.keys())
  }

  return {
    put,
    get,
    del,
    getAllKeys,
    isExists,
    clear,
  }
}

const backgroundDB = useIndexedDB('base64')
const backgroundImageKey = 'background-image'

export const saveBase64ToIndexedDB = (val: string) => backgroundDB.put(backgroundImageKey, val)
export const getBase64FromIndexedDB = () => backgroundDB.get(backgroundImageKey)
export const deleteBase64FromIndexedDB = () => backgroundDB.clear()
export const LOCAL_IMAGE = 'local-image'

const date = dayjs().format('YYYY-MM-DD')
const backgroundInDB = ref('')
const getBackgroundInDB = async () => {
  const url = customBackgroundURL.value
  try {
    const image = await getBase64FromIndexedDB()
    if (url !== customBackgroundURL.value) return
    if (!image) throw new Error('Background not found')
    backgroundInDB.value = image
  } catch {
    if (url === customBackgroundURL.value)
      showNotification({ content: 'backgroundReadFailed', type: 'alert-error' })
  }
}

watch(
  () => customBackgroundURL.value,
  () => {
    if (customBackgroundURL.value.includes(LOCAL_IMAGE)) {
      getBackgroundInDB()
    }
  },
  {
    immediate: true,
  },
)

const backgroundImageSource = computed(() => {
  if (!customBackgroundURL.value) {
    return ''
  }

  if (customBackgroundURL.value.includes(LOCAL_IMAGE)) {
    return backgroundInDB.value
  }

  const querySeparator = customBackgroundURL.value.includes('?') ? '&' : '?'
  return `${customBackgroundURL.value}${querySeparator}v=${date}`
})

export const backgroundImageLoaded = ref(false)
type BackgroundLoadCache = Record<string, { date: string }>
const backgroundLoadCache = useStorage<BackgroundLoadCache>(
  'cache/custom-background-image-load-status',
  {},
)

const getCachedBackgroundLoadStatus = (url: string) => {
  const entry = backgroundLoadCache.value[url]
  return entry?.date === date ? true : undefined
}

const cacheBackgroundLoadStatus = (url: string) => {
  backgroundLoadCache.value[url] = { date }
}

let backgroundLoadRequest = 0

watch(
  backgroundImageSource,
  (source) => {
    const request = ++backgroundLoadRequest
    backgroundImageLoaded.value = false

    if (!source) return

    const url = customBackgroundURL.value
    const cachedStatus = getCachedBackgroundLoadStatus(url)
    if (cachedStatus !== undefined) {
      backgroundImageLoaded.value = cachedStatus
      return
    }

    const image = new Image()
    image.onload = () => {
      if (request === backgroundLoadRequest) {
        backgroundImageLoaded.value = true
        cacheBackgroundLoadStatus(url)
      }
    }
    image.onerror = () => {
      if (request === backgroundLoadRequest) {
        backgroundImageLoaded.value = false
      }
    }
    image.src = source
  },
  { immediate: true },
)

export const backgroundImage = computed(() => {
  if (!backgroundImageLoaded.value) {
    return ''
  }

  return `background-image: url('${backgroundImageSource.value}');`
})

export interface ConnectionHistoryData {
  key: string
  download: number
  upload: number
  count: number
}

export enum ConnectionHistoryType {
  SourceIP = 'sourceIP',
  Destination = 'destination',
  Process = 'process',
  Outbound = 'outbound',
  ProxyGroup = 'proxyGroup',
}

// Aggregate records keep their original keys/schema. The history ledger uses
// separate keys in the same store, so clearing and appending are atomic and
// previously saved aggregates remain readable without a migration.
const HISTORY_DB = 'connection-history'
const HISTORY_GENERATION = '__clear-generation__'
const HISTORY_TIMEOUT = 5000
const HISTORY_TYPES = Object.values(ConnectionHistoryType)
const TRIM_THRESHOLD = 2000
const TRIM_KEEP = 1500
export type ConnectionHistorySnapshot = Record<ConnectionHistoryType, ConnectionHistoryData[]>
export interface ConnectionHistoryEvent {
  id: string
  observedAt: number
  keys: Record<ConnectionHistoryType, string>
  download: number
  upload: number
}
type HistoryTotals = Omit<ConnectionHistoryEvent, 'id' | 'observedAt'>
export type HistoryGeneration = { generation: number; clearedAt: number; cleanupAt: number }
type HistoryState = HistoryGeneration & { snapshot: ConnectionHistorySnapshot }
export const historyClock = () => performance.timeOrigin + performance.now()

export const emptyConnectionHistory = (): ConnectionHistorySnapshot => ({
  sourceIP: [],
  destination: [],
  process: [],
  outbound: [],
  proxyGroup: [],
})

export const trimConnectionHistory = (items: ConnectionHistoryData[]) =>
  items.length > TRIM_THRESHOLD
    ? items.sort((a, b) => b.download - a.download).slice(0, TRIM_KEEP)
    : items

export const mergeHistoryEvent = (
  previous: ConnectionHistoryEvent,
  next: ConnectionHistoryEvent,
): ConnectionHistoryEvent => ({
  ...previous,
  download: Math.max(previous.download, next.download),
  upload: Math.max(previous.upload, next.upload),
})

const historyTransaction = <T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore, complete: (value: T) => void) => void,
) =>
  new Promise<T>((resolve, reject) => {
    let db: IDBDatabase | undefined
    let tx: IDBTransaction | undefined
    let finished = false
    let result: T
    const finish = (success: boolean, error?: unknown) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      db?.close()
      if (success) resolve(result)
      else reject(error)
    }
    const timer = setTimeout(() => {
      try {
        tx?.abort()
      } catch {}
      finish(false, new Error('Connection history storage timed out'))
    }, HISTORY_TIMEOUT)
    try {
      const request = indexedDB.open(HISTORY_DB, 1)
      request.onupgradeneeded = () => {
        if (finished) {
          request.transaction?.abort()
          return
        }
        if (!request.result.objectStoreNames.contains(HISTORY_DB)) {
          request.result.createObjectStore(HISTORY_DB, { keyPath: 'key' })
        }
      }
      request.onerror = () => finish(false, request.error)
      request.onsuccess = () => {
        db = request.result
        if (finished) {
          db.close()
          return
        }
        try {
          tx = db.transaction(HISTORY_DB, mode)
          tx.oncomplete = () => finish(true)
          tx.onabort = () => finish(false, tx?.error)
          operation(tx.objectStore(HISTORY_DB), (value) => {
            result = value
          })
        } catch (error) {
          try {
            tx?.abort()
          } catch {}
          finish(false, error)
        }
      }
    } catch (error) {
      finish(false, error)
    }
  })

const generationOf = (entry: { value?: unknown } | undefined): HistoryGeneration => {
  const value = entry?.value
  if (typeof value === 'number') return { generation: value, clearedAt: 0, cleanupAt: 0 }
  if (
    value &&
    typeof value === 'object' &&
    'generation' in value &&
    'clearedAt' in value &&
    typeof value.generation === 'number' &&
    typeof value.clearedAt === 'number'
  ) {
    return {
      generation: value.generation,
      clearedAt: value.clearedAt,
      cleanupAt:
        'cleanupAt' in value && typeof value.cleanupAt === 'number'
          ? value.cleanupAt
          : value.clearedAt,
    }
  }
  return { generation: 0, clearedAt: 0, cleanupAt: 0 }
}

const readHistory = (
  store: IDBObjectStore,
  uuid: string,
  complete: (state: HistoryState) => void,
) => {
  const generation = store.get(HISTORY_GENERATION)
  const snapshot = emptyConnectionHistory()
  let remaining = HISTORY_TYPES.length
  for (const type of HISTORY_TYPES) {
    const request = store.get(`${uuid}-${type}`)
    request.onsuccess = () => {
      try {
        const values = JSON.parse(request.result?.value ?? '[]')
        if (Array.isArray(values)) snapshot[type] = trimConnectionHistory(values)
      } catch {
        // A corrupt aggregation is isolated from the other types.
      }
      if (--remaining === 0) complete({ ...generationOf(generation.result), snapshot })
    }
  }
}

export const loadConnectionHistory = (uuid: string) =>
  historyTransaction<HistoryState>('readonly', (store, complete) =>
    readHistory(store, uuid, complete),
  )

const historyEventKey = (uuid: string, id: string) =>
  `__history-event__:${JSON.stringify([uuid, id])}`

// The only history write path: reconcile closed events against durable IDs,
// then apply just the new contribution to the current aggregates. No page
// writes its own previously loaded snapshot. All reads and writes share the
// same transaction, including the generation check.
export const appendConnectionHistory = (
  uuid: string,
  generation: number,
  events: ConnectionHistoryEvent[],
) =>
  historyTransaction<HistoryState & { accepted: boolean; changed: boolean }>(
    events.length ? 'readwrite' : 'readonly',
    (store, complete) => {
      readHistory(store, uuid, (state) => {
        if (state.generation !== generation) {
          complete({ ...state, accepted: false, changed: false })
          return
        }
        const unique = new Map<string, ConnectionHistoryEvent>()
        for (const event of events) {
          const previous = unique.get(event.id)
          unique.set(event.id, previous ? mergeHistoryEvent(previous, event) : event)
        }
        const maps = new Map(
          HISTORY_TYPES.map((type) => [
            type,
            new Map(state.snapshot[type].map((item) => [item.key, item])),
          ]),
        )
        let remaining = unique.size
        let changed = false
        const finish = () => {
          if (changed) {
            for (const type of HISTORY_TYPES) {
              state.snapshot[type] = trimConnectionHistory(Array.from(maps.get(type)!.values()))
              store.put({ key: `${uuid}-${type}`, value: JSON.stringify(state.snapshot[type]) })
            }
          }
          complete({ ...state, accepted: true, changed })
        }
        if (remaining === 0) {
          finish()
          return
        }
        for (const event of unique.values()) {
          const key = historyEventKey(uuid, event.id)
          const request = store.get(key)
          request.onsuccess = () => {
            const previous = request.result?.value as HistoryTotals | undefined
            const totals: HistoryTotals = {
              keys: previous?.keys ?? event.keys,
              download: Math.max(previous?.download ?? 0, event.download),
              upload: Math.max(previous?.upload ?? 0, event.upload),
            }
            const download = totals.download - (previous?.download ?? 0)
            const upload = totals.upload - (previous?.upload ?? 0)
            const count = previous ? 0 : 1
            if (count || download || upload) {
              // A later observer may have seen more bytes. Apply the difference
              // to the original grouping, without increasing the connection count.
              for (const type of HISTORY_TYPES) {
                const map = maps.get(type)!
                const group = totals.keys[type]
                const item = map.get(group)
                if (item) {
                  item.download += download
                  item.upload += upload
                  item.count += count
                } else if (count) {
                  // Don't reintroduce a previously trimmed group on a duplicate.
                  map.set(group, { key: group, download, upload, count })
                }
              }
              store.put({ key, value: totals })
              changed = true
            }
            if (--remaining === 0) finish()
          }
        }
      })
    },
  )

// The optional deadline is used only for automatic cleanup. Check it inside
// the same transaction so two open tabs cannot clear fresh history twice.
export const clearConnectionHistoryFromIndexedDB = (dueBefore?: number) =>
  historyTransaction<HistoryGeneration & { cleared: boolean }>('readwrite', (store, complete) => {
    const request = store.get(HISTORY_GENERATION)
    request.onsuccess = () => {
      const previous = generationOf(request.result)
      if (dueBefore !== undefined && previous.cleanupAt > dueBefore) {
        complete({ ...previous, cleared: false })
        return
      }
      const marker = {
        generation: previous.generation + 1,
        clearedAt: historyClock(),
        cleanupAt: Date.now(),
      }
      store.clear()
      store.put({ key: HISTORY_GENERATION, value: marker })
      complete({ ...marker, cleared: true })
    }
  })
