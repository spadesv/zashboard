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

// History uses a fresh transaction rather than the page-local background-image
// cache. A clear and every subsequent snapshot must share one persisted generation.
const HISTORY_DB = 'connection-history'
const HISTORY_GENERATION = '__clear-generation__'
const HISTORY_TIMEOUT = 5000
export type ConnectionHistorySnapshot = Record<ConnectionHistoryType, ConnectionHistoryData[]>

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

const generationOf = (entry: { value?: unknown } | undefined) =>
  typeof entry?.value === 'number' ? entry.value : 0

export const loadConnectionHistory = (uuid: string) =>
  historyTransaction<{ generation: number; snapshot: ConnectionHistorySnapshot }>(
    'readonly',
    (store, complete) => {
      const generation = store.get(HISTORY_GENERATION)
      const snapshot = {} as ConnectionHistorySnapshot
      for (const type of Object.values(ConnectionHistoryType)) {
        const request = store.get(`${uuid}-${type}`)
        request.onsuccess = () => {
          try {
            const value = JSON.parse(request.result?.value ?? '[]')
            snapshot[type] = Array.isArray(value) ? value : []
          } catch {
            snapshot[type] = []
          }
          // Requests execute in order; the last one completes the snapshot.
          complete({ generation: generationOf(generation.result), snapshot })
        }
      }
    },
  )

export const saveConnectionHistorySnapshot = (
  uuid: string,
  generation: number,
  snapshot: ConnectionHistorySnapshot,
) =>
  historyTransaction<boolean>('readwrite', (store, complete) => {
    const request = store.get(HISTORY_GENERATION)
    request.onsuccess = () => {
      if (generationOf(request.result) !== generation) {
        complete(false)
        return
      }
      for (const type of Object.values(ConnectionHistoryType)) {
        store.put({ key: `${uuid}-${type}`, value: JSON.stringify(snapshot[type]) })
      }
      complete(true)
    }
  })

export const clearConnectionHistoryFromIndexedDB = () =>
  historyTransaction<number>('readwrite', (store, complete) => {
    const request = store.get(HISTORY_GENERATION)
    request.onsuccess = () => {
      const generation = generationOf(request.result) + 1
      store.clear()
      store.put({ key: HISTORY_GENERATION, value: generation })
      complete(generation)
    }
  })
