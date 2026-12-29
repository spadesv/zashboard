import { closedBatch } from '@/assembly/connections'
import {
  getConnectionChains,
  getConnectionDownload,
  getConnectionHostname,
  getConnectionSourceIP,
  getConnectionUpload,
  getProcessFromConnection,
} from '@/helper'
import {
  clearConnectionHistoryFromIndexedDB,
  ConnectionHistoryType,
  loadConnectionHistory,
  saveConnectionHistorySnapshot,
  type ConnectionHistoryData,
} from '@/helper/indexeddb'
import { dismissNotification, showNotification } from '@/helper/notification'
import type { Connection } from '@/types'
import ipaddr from 'ipaddr.js'
import { getDomain } from 'tldts'
import { shallowRef, watch } from 'vue'
import { activeBackend } from './setup'

const uuid = () => activeBackend.value?.uuid || ''
const allHistoryTypes: ConnectionHistoryType[] = [
  ConnectionHistoryType.SourceIP,
  ConnectionHistoryType.Destination,
  ConnectionHistoryType.Process,
  ConnectionHistoryType.Outbound,
  ConnectionHistoryType.ProxyGroup,
]

type AggregationMaps = Record<ConnectionHistoryType, Map<string, ConnectionHistoryData>>

const createAggregationMaps = (): AggregationMaps => ({
  [ConnectionHistoryType.SourceIP]: new Map<string, ConnectionHistoryData>(),
  [ConnectionHistoryType.Destination]: new Map<string, ConnectionHistoryData>(),
  [ConnectionHistoryType.Process]: new Map<string, ConnectionHistoryData>(),
  [ConnectionHistoryType.Outbound]: new Map<string, ConnectionHistoryData>(),
  [ConnectionHistoryType.ProxyGroup]: new Map<string, ConnectionHistoryData>(),
})

const emptyView = (): Record<ConnectionHistoryType, ConnectionHistoryData[]> => ({
  [ConnectionHistoryType.SourceIP]: [],
  [ConnectionHistoryType.Destination]: [],
  [ConnectionHistoryType.Process]: [],
  [ConnectionHistoryType.Outbound]: [],
  [ConnectionHistoryType.ProxyGroup]: [],
})

export const aggregatedDataMap = shallowRef(emptyView())

const VIEW_REFRESH_MS = 5_000
const FLUSH_DELAY_MS = 30_000
const TRIM_THRESHOLD = 2000
const TRIM_KEEP = 1500

interface Session {
  uuid: string
  maps: AggregationMaps
  generation?: number
  ready: boolean
  dirty: boolean
  disposed: boolean
}

let session: Session | undefined
let viewDirty = false
let flushTimer: ReturnType<typeof setTimeout> | undefined
let persistenceQueue: Promise<void> = Promise.resolve()

const enqueuePersistence = <T>(operation: () => Promise<T>) => {
  const result = persistenceQueue.then(operation)

  persistenceQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

const refreshView = () => {
  if (!viewDirty || !session?.ready) {
    return
  }
  const next = emptyView()

  for (const type of allHistoryTypes) {
    next[type] = Array.from(session.maps[type].values())
  }
  viewDirty = false
  aggregatedDataMap.value = next
}

const trimMap = (map: Map<string, ConnectionHistoryData>) => {
  if (map.size <= TRIM_THRESHOLD) {
    return
  }
  const kept = Array.from(map.values())
    .sort((a, b) => b.download - a.download)
    .slice(0, TRIM_KEEP)

  map.clear()
  for (const item of kept) {
    map.set(item.key, item)
  }
}

const snapshotMaps = (
  maps: AggregationMaps,
): Record<ConnectionHistoryType, ConnectionHistoryData[]> =>
  Object.fromEntries(
    allHistoryTypes.map((type) => [type, Array.from(maps[type].values(), (item) => ({ ...item }))]),
  ) as Record<ConnectionHistoryType, ConnectionHistoryData[]>

const warnStorage = () =>
  showNotification({ content: 'historyStorageUnavailable', type: 'alert-warning' })

const flush = (target = session) => {
  clearTimeout(flushTimer)
  flushTimer = undefined
  if (!target?.ready || !target.dirty || target.generation === undefined) return

  const snapshot = snapshotMaps(target.maps)
  const generation = target.generation
  target.dirty = false
  enqueuePersistence(async () => {
    try {
      const saved = await saveConnectionHistorySnapshot(target.uuid, generation, snapshot)
      if (!saved && target === session && !target.disposed) {
        // Another page cleared the history. Never resurrect an old snapshot.
        void startSession(target.uuid, false)
      }
    } catch (error) {
      console.error('Failed to save connection history:', error)
      if (target === session && !target.disposed) {
        markDirty(target)
        warnStorage()
      }
    }
  })
}

const markDirty = (target: Session) => {
  target.dirty = true
  if (target.ready && target.generation !== undefined) {
    flushTimer ??= setTimeout(() => flush(), FLUSH_DELAY_MS)
  }
}

const accumulate = (target: Session, connections: Connection[]) => {
  for (const type of allHistoryTypes) {
    const map = target.maps[type]

    for (const item of aggregateConnections(connections, type)) {
      const existing = map.get(item.key)

      if (existing) {
        existing.download += item.download
        existing.upload += item.upload
        existing.count += item.count
      } else {
        map.set(item.key, item)
      }
    }
    trimMap(map)
  }
  viewDirty = true
  markDirty(target)
}

const startSession = async (targetUuid: string, flushPrevious: boolean) => {
  const prev = session
  const next: Session = {
    uuid: targetUuid,
    maps: createAggregationMaps(),
    ready: false,
    dirty: false,
    disposed: false,
  }
  if (prev) {
    if (flushPrevious && !prev.ready && prev.uuid === targetUuid) {
      next.maps = prev.maps
      next.dirty = prev.dirty
    }
    if (flushPrevious) flush(prev)
    else {
      clearTimeout(flushTimer)
      flushTimer = undefined
    }
    prev.disposed = true
  }
  session = next
  viewDirty = false
  aggregatedDataMap.value = emptyView()

  try {
    const { generation, snapshot } = await enqueuePersistence(() =>
      loadConnectionHistory(targetUuid),
    )
    if (next.disposed) return
    // Closed events arriving during the read have already been aggregated into
    // bounded maps. Merge only once with the durable baseline.
    for (const type of allHistoryTypes) {
      const old = snapshot[type]
      const pending = Array.from(next.maps[type].values())
      const merged = mergeAggregatedData(old, pending)
      next.maps[type] = new Map(merged.map((item) => [item.key, item]))
      if (next.maps[type].size > TRIM_THRESHOLD) next.dirty = true
      trimMap(next.maps[type])
    }
    next.generation = generation
    dismissNotification('historyStorageUnavailable')
  } catch (error) {
    if (next.disposed) return
    // Keep bounded in-memory statistics, but do not overwrite a database
    // whose baseline/generation could not be read.
    console.error('Failed to load connection history:', error)
    warnStorage()
  }
  next.ready = true
  if (next.dirty) markDirty(next)
  viewDirty = true
  refreshView()
}

const historyChannel = (() => {
  try {
    return new BroadcastChannel('zashboard-connection-history')
  } catch {
    return undefined
  }
})()

historyChannel?.addEventListener('message', (event) => {
  if (
    event.data?.type === 'cleared' &&
    Number.isSafeInteger(event.data.generation) &&
    session &&
    (session.generation === undefined || session.generation < event.data.generation)
  ) {
    void startSession(session.uuid, false)
  }
})

setInterval(() => {
  if (!document.hidden) refreshView()
}, VIEW_REFRESH_MS)

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flush()
  } else if (session?.ready && session.generation === undefined) {
    // Retry a failed initialization on return; never write an unknown baseline.
    void startSession(session.uuid, false)
  } else {
    refreshView()
  }
})

export const initAggregatedDataMap = () => startSession(uuid(), true)

export const clearConnectionHistory = async () => {
  // If clearing fails, retain the current session and its history.
  const generation = await enqueuePersistence(clearConnectionHistoryFromIndexedDB)
  historyChannel?.postMessage({ type: 'cleared', generation })
  if (session) await startSession(session.uuid, false)
}

export const aggregateConnections = (
  connections: Connection[],
  type: ConnectionHistoryType,
): ConnectionHistoryData[] => {
  const map = new Map<string, ConnectionHistoryData>()

  connections.forEach((connection) => {
    let key: string = ''

    if (type === ConnectionHistoryType.SourceIP) {
      key = getConnectionSourceIP(connection)
    } else if (type === ConnectionHistoryType.Destination) {
      const hostkey = getConnectionHostname(connection)
      if (ipaddr.IPv4.isValid(hostkey) || ipaddr.IPv6.isValid(hostkey)) {
        key = hostkey
      } else {
        key = getDomain(hostkey, { allowPrivateDomains: true }) || hostkey
      }
    } else if (type === ConnectionHistoryType.Process) {
      key = getProcessFromConnection(connection)
    } else if (type === ConnectionHistoryType.Outbound) {
      key = getConnectionChains(connection)[0] || '-'
    } else if (type === ConnectionHistoryType.ProxyGroup) {
      const chains = getConnectionChains(connection)
      key = chains[chains.length - 1] || '-'
    }

    if (map.has(key)) {
      const existing = map.get(key)!
      existing.download += getConnectionDownload(connection)
      existing.upload += getConnectionUpload(connection)
      existing.count += 1
    } else {
      map.set(key, {
        key,
        download: getConnectionDownload(connection),
        upload: getConnectionUpload(connection),
        count: 1,
      })
    }
  })

  return Array.from(map.values())
}

export const mergeAggregatedData = (
  historical: ConnectionHistoryData[],
  newData: ConnectionHistoryData[],
): ConnectionHistoryData[] => {
  const map = new Map<string, ConnectionHistoryData>()

  for (const item of historical) {
    map.set(item.key, item)
  }

  for (const item of newData) {
    const existing = map.get(item.key)

    if (existing) {
      map.set(item.key, {
        key: existing.key,
        download: existing.download + item.download,
        upload: existing.upload + item.upload,
        count: existing.count + item.count,
      })
    } else {
      map.set(item.key, { ...item })
    }
  }

  return Array.from(map.values())
}

export const saveConnectionHistory = (newClosedConnections: Connection[]) => {
  if (!newClosedConnections.length || !session || session.uuid !== uuid()) {
    return
  }

  accumulate(session, newClosedConnections)
}

watch(
  activeBackend,
  (backend) => {
    if (backend) initAggregatedDataMap()
  },
  { immediate: true },
)

watch(closedBatch, (batch) => saveConnectionHistory(batch), { flush: 'sync' })
