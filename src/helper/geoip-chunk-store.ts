import type { MMDBByteSource } from '@/helper/mmdb'

const DATABASE_NAME = 'zashboard-geoip'
const DATABASE_VERSION = 2
const MANIFEST_STORE = 'manifests'
const CHUNK_STORE = 'chunks'

export const GEOIP_CHUNK_SIZE = 256 * 1024
const WRITE_BATCH_SIZE = 8
const DEFAULT_MEMORY_CHUNK_CACHE_MAX = 8
let databasePromise: Promise<IDBDatabase> | undefined

export interface GeoIPFileManifest {
  chunkCount: number
  chunkSize: number
  generation: string
  previousGeneration?: string
  size: number
  updatedAt: number
}

export class GeoIPChunkStoreError extends Error {
  constructor(
    readonly code: 'storage' | 'stream' | 'incomplete',
    options?: ErrorOptions,
  ) {
    super(`GeoIP chunk store ${code} error`, options)
  }
}

class SchemaError extends Error {
  constructor(readonly version: number) {
    super('Invalid GeoIP database schema')
  }
}

const stores = [MANIFEST_STORE, CHUNK_STORE]
const hasValidSchema = (db: IDBDatabase) => {
  if (!stores.every((name) => db.objectStoreNames.contains(name))) return false
  const tx = db.transaction(stores)
  return stores.every((name) => tx.objectStore(name).keyPath === null)
}

const connect = (version?: number, repair?: AbortSignal): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, version)
    let expired = false
    let timeout: ReturnType<typeof setTimeout> | undefined

    request.onupgradeneeded = () => {
      const db = request.result
      const tx = request.transaction!
      // A blocked request can still run after its caller has given up.
      clearTimeout(timeout)
      if (expired || repair?.aborted) return tx.abort()
      if (!repair && db.objectStoreNames.contains('mmdb')) db.deleteObjectStore('mmdb')
      for (const name of stores) {
        if (db.objectStoreNames.contains(name)) {
          if (!repair || tx.objectStore(name).keyPath === null) continue
          db.deleteObjectStore(name)
        }
        db.createObjectStore(name)
      }
    }
    request.onsuccess = () => {
      clearTimeout(timeout)
      const db = request.result
      try {
        if (expired || !hasValidSchema(db)) throw new SchemaError(db.version)
        resolve(db)
      } catch (error) {
        db.close()
        reject(error)
      }
    }
    request.onerror = () => {
      clearTimeout(timeout)
      if (expired) return
      // Another tab may already have upgraded the schema.
      if (version && request.error?.name === 'VersionError') resolve(connect())
      else reject(request.error)
    }
    request.onblocked = () => {
      // Other tabs may still be closing their schema checks.
      timeout = setTimeout(() => {
        expired = true
        reject(new GeoIPChunkStoreError('storage'))
      }, 1500)
    }
  })

const openDatabase = (version = DATABASE_VERSION, repair?: AbortSignal) => {
  if (databasePromise) return databasePromise

  const clear = () => {
    if (databasePromise === opening) databasePromise = undefined
  }
  const opening = connect(version, repair).then((db) => {
    db.onversionchange = () => {
      db.close()
      clear()
    }
    db.onclose = clear
    return db
  })
  databasePromise = opening
  void opening.catch(clear)
  return opening
}

const isManifest = (value: unknown): value is GeoIPFileManifest => {
  if (!value || typeof value !== 'object') return false

  const manifest = value as GeoIPFileManifest

  return (
    Number.isSafeInteger(manifest.chunkCount) &&
    manifest.chunkCount > 0 &&
    manifest.chunkSize === GEOIP_CHUNK_SIZE &&
    typeof manifest.generation === 'string' &&
    manifest.generation.length > 0 &&
    Number.isSafeInteger(manifest.size) &&
    manifest.size > 0 &&
    Math.ceil(manifest.size / manifest.chunkSize) === manifest.chunkCount &&
    Number.isFinite(manifest.updatedAt)
  )
}

// Compound manifest keys are shared by tabs and workers, including on HTTP.
const STAGE_TTL = 24 * 60 * 60 * 1000
const READER_TTL = 5 * 60 * 1000
const chunkRange = (key: string, generation: string) =>
  IDBKeyRange.bound([key, generation, 0], [key, generation, Number.MAX_SAFE_INTEGER])

const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new GeoIPChunkStoreError('storage'))
  })

const onSuccess = <T>(
  transaction: IDBTransaction,
  request: IDBRequest<T>,
  handle: (result: T) => void,
) => {
  request.onsuccess = () => {
    try {
      handle(request.result)
    } catch {
      transaction.abort()
    }
  }
}

const sweptKeys = new Set<string>()

const getManifest = async (key: string): Promise<GeoIPFileManifest | undefined> => {
  const database = await openDatabase()
  const manifest = await new Promise<GeoIPFileManifest | undefined>((resolve, reject) => {
    const tx = database.transaction([MANIFEST_STORE, CHUNK_STORE], 'readonly')
    tx.onabort = () => reject(tx.error)
    onSuccess(tx, tx.objectStore(MANIFEST_STORE).get(key), (current) => {
      if (!current) return resolve(undefined)
      if (!isManifest(current)) return reject(new GeoIPChunkStoreError('incomplete'))
      onSuccess(
        tx,
        tx.objectStore(CHUNK_STORE).count(chunkRange(key, current.generation)),
        (count) => {
          if (count === current.chunkCount) resolve(current)
          else reject(new GeoIPChunkStoreError('incomplete'))
        },
      )
    })
  })

  if (!sweptKeys.has(key)) {
    sweptKeys.add(key)
    void deleteInactiveGenerations(key).catch(() => sweptKeys.delete(key))
  }

  return manifest
}

const writeChunks = async (
  key: string,
  generation: string,
  firstIndex: number,
  chunks: Uint8Array[],
) => {
  const database = await openDatabase()

  const transaction = database.transaction([MANIFEST_STORE, CHUNK_STORE], 'readwrite')
  const store = transaction.objectStore(CHUNK_STORE)
  const manifests = transaction.objectStore(MANIFEST_STORE)
  manifests.put({ generation, expires: Date.now() + STAGE_TTL }, [key, generation])
  chunks.forEach((chunk, index) => {
    store.put(chunk.buffer, [key, generation, firstIndex + index])
  })
  return finished(transaction)
}

const readChunk = async (key: string, generation: string, index: number) => {
  const database = await openDatabase()

  return new Promise<Uint8Array>((resolve, reject) => {
    const request = database
      .transaction(CHUNK_STORE, 'readonly')
      .objectStore(CHUNK_STORE)
      .get([key, generation, index])

    request.onsuccess = () => {
      const value = request.result

      if (!(value instanceof ArrayBuffer)) {
        reject(new Error(`Missing GeoIP database chunk ${index}`))
        return
      }

      resolve(new Uint8Array(value))
    }
    request.onerror = () => reject(request.error)
  })
}

const deleteGeneration = async (key: string, generation: string) => {
  const database = await openDatabase()
  const transaction = database.transaction([MANIFEST_STORE, CHUNK_STORE], 'readwrite')
  const manifests = transaction.objectStore(MANIFEST_STORE)
  onSuccess(transaction, manifests.get(key), (current) => {
    if (current?.generation === generation || current?.previousGeneration === generation) return
    manifests.delete([key, generation])
    transaction.objectStore(CHUNK_STORE).delete(chunkRange(key, generation))
  })
  return finished(transaction)
}

// Read the live manifest and reservations in the same transaction as deletion.
const deleteInactiveGenerations = async (key: string) => {
  const database = await openDatabase()
  const transaction = database.transaction([MANIFEST_STORE, CHUNK_STORE], 'readwrite')
  const manifests = transaction.objectStore(MANIFEST_STORE)
  const chunks = transaction.objectStore(CHUNK_STORE)
  const keep = new Set<string>()
  const range = IDBKeyRange.bound([key], [key, []])
  onSuccess(transaction, manifests.get(key), (current) => {
    if (isManifest(current)) {
      keep.add(current.generation)
      if (current.previousGeneration) keep.add(current.previousGeneration)
    }
  })
  onSuccess(transaction, manifests.getAll(range), (reservations) => {
    for (const { generation, expires } of reservations) {
      if (expires > Date.now()) keep.add(generation)
      else manifests.delete([key, generation])
    }
  })
  onSuccess(transaction, chunks.getAllKeys(range), (keys) => {
    for (const id of keys) {
      const generation = (id as [string, string, number])[1]
      if (keep.has(generation)) continue
      chunks.delete(chunkRange(key, generation))
      keep.add(generation)
    }
  })
  return finished(transaction)
}

class IndexedDBMMDBSource implements MMDBByteSource {
  readonly size: number
  private renewAt = 0
  private readonly chunks = new Map<number, Promise<Uint8Array>>()

  constructor(
    private readonly key: string,
    private readonly manifest: GeoIPFileManifest,
    private readonly memoryChunkCacheMax: number,
  ) {
    this.size = manifest.size
  }

  async read(offset: number, length: number): Promise<Uint8Array> {
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(length) ||
      offset < 0 ||
      length < 0
    ) {
      throw new Error('Invalid GeoIP database byte range')
    }
    if (offset + length > this.size) throw new Error('GeoIP database byte range is out of bounds')
    if (length === 0) return new Uint8Array()

    const firstIndex = Math.floor(offset / this.manifest.chunkSize)
    const lastIndex = Math.floor((offset + length - 1) / this.manifest.chunkSize)

    if (firstIndex === lastIndex) {
      const chunk = await this.loadChunk(firstIndex)
      const chunkOffset = offset - firstIndex * this.manifest.chunkSize

      return chunk.subarray(chunkOffset, chunkOffset + length)
    }

    const result = new Uint8Array(length)
    let resultOffset = 0

    for (let index = firstIndex; index <= lastIndex; index++) {
      const chunk = await this.loadChunk(index)
      const chunkStart = index * this.manifest.chunkSize
      const from = Math.max(offset, chunkStart) - chunkStart
      const to = Math.min(offset + length, chunkStart + chunk.length) - chunkStart

      result.set(chunk.subarray(from, to), resultOffset)
      resultOffset += to - from
    }

    if (resultOffset !== length) throw new Error('Incomplete GeoIP database byte range')

    return result
  }

  // Renew only on use. An abandoned tab needs no timer or unload handler.
  private async protectReader() {
    const database = await openDatabase()
    const transaction = database.transaction(MANIFEST_STORE, 'readwrite')
    const store = transaction.objectStore(MANIFEST_STORE)
    const generation = this.manifest.generation
    const id = [this.key, generation]
    onSuccess(transaction, store.get(id), (reservation) => {
      const expires = Date.now() + READER_TTL
      if (!(reservation?.expires >= expires)) store.put({ generation, expires }, id)
    })
    return finished(transaction)
  }

  private loadChunk(index: number) {
    if (Date.now() >= this.renewAt) {
      this.renewAt = Date.now() + READER_TTL / 2
      void this.protectReader().catch(() => {})
    }

    if (index < 0 || index >= this.manifest.chunkCount) {
      return Promise.reject(new Error(`Invalid GeoIP database chunk ${index}`))
    }

    const cached = this.chunks.get(index)

    if (cached) {
      this.chunks.delete(index)
      this.chunks.set(index, cached)
      return cached
    }

    const chunk = readChunk(this.key, this.manifest.generation, index).catch((error) => {
      this.chunks.delete(index)
      throw error
    })

    this.chunks.set(index, chunk)
    while (this.chunks.size > this.memoryChunkCacheMax) {
      const oldest = this.chunks.keys().next().value

      if (oldest === undefined) break
      this.chunks.delete(oldest)
    }

    return chunk
  }
}

export interface StageGeoIPStreamOptions {
  updatedAt?: number
}

export interface ActivateGeoIPFileOptions {
  signal?: AbortSignal
  retainPrevious?: boolean
}

export const geoIPChunkStore = {
  getManifest,

  async prepareDownload(signal: AbortSignal) {
    try {
      await openDatabase()
    } catch (error) {
      if (!(error instanceof SchemaError)) throw error
      signal.throwIfAborted()
      await openDatabase(error.version + 1, signal)
    }
  },

  createSource(
    key: string,
    manifest: GeoIPFileManifest,
    memoryChunkCacheMax = DEFAULT_MEMORY_CHUNK_CACHE_MAX,
  ): MMDBByteSource {
    return new IndexedDBMMDBSource(key, manifest, memoryChunkCacheMax)
  },

  async stageStream(
    key: string,
    stream: ReadableStream<Uint8Array>,
    options: StageGeoIPStreamOptions = {},
  ): Promise<GeoIPFileManifest> {
    const generation =
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`

    const reader = stream.getReader()
    let current = new Uint8Array(GEOIP_CHUNK_SIZE)
    let currentLength = 0
    let chunkCount = 0
    let size = 0
    let batch: Uint8Array[] = []
    let batchStart = 0

    const flush = async () => {
      if (batch.length === 0) return

      try {
        await writeChunks(key, generation, batchStart, batch)
      } catch (error) {
        throw new GeoIPChunkStoreError('storage', { cause: error })
      }

      batch = []
    }

    const appendChunk = async (chunk: Uint8Array) => {
      if (batch.length === 0) batchStart = chunkCount
      batch.push(chunk)
      chunkCount++

      if (batch.length >= WRITE_BATCH_SIZE) await flush()
    }

    try {
      while (true) {
        let part: ReadableStreamReadResult<Uint8Array>

        try {
          part = await reader.read()
        } catch (error) {
          throw new GeoIPChunkStoreError('stream', { cause: error })
        }

        if (part.done) break
        size += part.value.byteLength

        let sourceOffset = 0

        while (sourceOffset < part.value.byteLength) {
          const copied = Math.min(
            current.byteLength - currentLength,
            part.value.byteLength - sourceOffset,
          )

          current.set(part.value.subarray(sourceOffset, sourceOffset + copied), currentLength)
          currentLength += copied
          sourceOffset += copied

          if (currentLength === current.byteLength) {
            await appendChunk(current)
            current = new Uint8Array(GEOIP_CHUNK_SIZE)
            currentLength = 0
          }
        }
      }

      if (currentLength > 0) await appendChunk(current.slice(0, currentLength))
      await flush()

      if (size === 0 || chunkCount === 0) throw new GeoIPChunkStoreError('stream')

      return {
        chunkCount,
        chunkSize: GEOIP_CHUNK_SIZE,
        generation,
        size,
        updatedAt: options.updatedAt ?? Date.now(),
      }
    } catch (error) {
      await reader.cancel().catch(() => {})
      await deleteGeneration(key, generation).catch(() => {})
      throw error
    }
  },

  async activate(
    key: string,
    staged: GeoIPFileManifest,
    options: ActivateGeoIPFileOptions = {},
  ): Promise<GeoIPFileManifest> {
    const database = await openDatabase()
    let committed: GeoIPFileManifest | undefined

    try {
      const signal = options.signal
      signal?.throwIfAborted()
      if (!isManifest(staged)) throw new GeoIPChunkStoreError('storage')
      const transaction = database.transaction([MANIFEST_STORE, CHUNK_STORE], 'readwrite')
      const cancel = () => {
        try {
          transaction.abort()
        } catch {
          /* Already committed. */
        }
      }
      signal?.addEventListener('abort', cancel, { once: true })
      const store = transaction.objectStore(MANIFEST_STORE)
      const chunks = transaction.objectStore(CHUNK_STORE)
      const id = [key, staged.generation]
      onSuccess(transaction, store.get(key), (current) => {
        let index = 0
        // Check each stored buffer without materializing the whole file in memory.
        onSuccess(transaction, chunks.openCursor(chunkRange(key, staged.generation)), (cursor) => {
          if (cursor) {
            const expected = Math.min(staged.chunkSize, staged.size - index * staged.chunkSize)
            if (
              (cursor.primaryKey as IDBValidKey[])[2] !== index ||
              !(cursor.value instanceof ArrayBuffer) ||
              cursor.value.byteLength !== expected
            ) {
              transaction.abort()
              return
            }
            index++
            cursor.continue()
            return
          }
          if (index !== staged.chunkCount || signal?.aborted) {
            transaction.abort()
            return
          }
          committed = {
            ...staged,
            previousGeneration:
              options.retainPrevious && isManifest(current) ? current.generation : undefined,
          }
          store.put(committed, key)
          store.put({ generation: staged.generation, expires: Date.now() + READER_TTL }, id)
        })
      })
      await finished(transaction).finally(() => signal?.removeEventListener('abort', cancel))
    } catch (error) {
      throw new GeoIPChunkStoreError('storage', { cause: error })
    }

    if (!committed) throw new GeoIPChunkStoreError('storage')

    sweptKeys.add(key)
    void deleteInactiveGenerations(key).catch(() => sweptKeys.delete(key))
    return committed
  },

  discard: deleteGeneration,
}
