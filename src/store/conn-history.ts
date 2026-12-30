import { closedBatch } from '@/assembly/connections'
import { useStorage } from '@/composables/use-storage'
import {
  getConnectionChains,
  getConnectionDownload,
  getConnectionHostname,
  getConnectionSourceIP,
  getConnectionUpload,
  getProcessFromConnection,
} from '@/helper'
import {
  appendConnectionHistory,
  clearConnectionHistoryFromIndexedDB,
  ConnectionHistoryType,
  emptyConnectionHistory,
  historyClock,
  loadConnectionHistory,
  mergeHistoryEvent,
  trimConnectionHistory,
  type ConnectionHistoryData,
  type ConnectionHistoryEvent,
  type ConnectionHistorySnapshot,
  type HistoryGeneration,
} from '@/helper/indexeddb'
import { dismissNotification, showNotification } from '@/helper/notification'
import type { Connection } from '@/types'
import ipaddr from 'ipaddr.js'
import { getDomain } from 'tldts'
import { shallowRef, watch } from 'vue'
import { activeBackend } from './setup'

const uuid = () => activeBackend.value?.uuid || ''
const historyTypes = Object.values(ConnectionHistoryType)
const VIEW_REFRESH_MS = 5_000
const BACKGROUND_FLUSH_MS = 30_000
const BATCH_SIZE = 1000
const MAX_PENDING = 20_000

export enum AutoCleanupInterval {
  Never = 'never',
  Week = 'week',
  Month = 'month',
  Quarter = 'quarter',
}

export const autoCleanupInterval = useStorage<AutoCleanupInterval>(
  'config/connection-history-auto-cleanup-interval',
  AutoCleanupInterval.Month,
)
export const historyStartTime = useStorage<number>(
  'cache/connection-history-stats-start-time',
  Date.now(),
  undefined,
  { writeDefaults: true },
)

const cleanupIntervalMs = () => {
  const days =
    {
      [AutoCleanupInterval.Never]: 0,
      [AutoCleanupInterval.Week]: 7,
      [AutoCleanupInterval.Month]: 30,
      [AutoCleanupInterval.Quarter]: 90,
    }[autoCleanupInterval.value] ?? 0
  return days * 86400000
}
const syncHistoryStartTime = (marker: HistoryGeneration) => {
  if (marker.cleanupAt > historyStartTime.value || !Number.isFinite(historyStartTime.value)) {
    historyStartTime.value = Math.floor(marker.cleanupAt)
  }
}

export const aggregatedDataMap = shallowRef(emptyConnectionHistory())

const groupKey = (connection: Connection, type: ConnectionHistoryType) => {
  switch (type) {
    case ConnectionHistoryType.SourceIP:
      return getConnectionSourceIP(connection)
    case ConnectionHistoryType.Destination: {
      const host = getConnectionHostname(connection)
      return ipaddr.isValid(host) ? host : getDomain(host, { allowPrivateDomains: true }) || host
    }
    case ConnectionHistoryType.Process:
      return getProcessFromConnection(connection)
    case ConnectionHistoryType.Outbound:
      return getConnectionChains(connection)[0] || '-'
    case ConnectionHistoryType.ProxyGroup:
      return getConnectionChains(connection).at(-1) || '-'
  }
}

const toEvent = (connection: Connection): ConnectionHistoryEvent => ({
  id: connection.id,
  observedAt: historyClock(),
  keys: Object.fromEntries(
    historyTypes.map((type) => [type, groupKey(connection, type)]),
  ) as ConnectionHistoryEvent['keys'],
  download: getConnectionDownload(connection),
  upload: getConnectionUpload(connection),
})

export const aggregateConnections = (
  connections: Connection[],
  type: ConnectionHistoryType,
): ConnectionHistoryData[] => {
  const map = new Map<string, ConnectionHistoryData>()
  for (const connection of connections) {
    const key = groupKey(connection, type)
    const item = map.get(key) ?? { key, download: 0, upload: 0, count: 0 }
    item.download += getConnectionDownload(connection)
    item.upload += getConnectionUpload(connection)
    item.count++
    map.set(key, item)
  }
  return Array.from(map.values())
}

export const mergeAggregatedData = (
  historical: ConnectionHistoryData[],
  newData: ConnectionHistoryData[],
): ConnectionHistoryData[] => {
  const map = new Map(historical.map((item) => [item.key, { ...item }]))
  for (const item of newData) {
    const existing = map.get(item.key)
    if (existing) {
      existing.download += item.download
      existing.upload += item.upload
      existing.count += item.count
    } else {
      map.set(item.key, { ...item })
    }
  }
  return Array.from(map.values())
}

interface Session {
  uuid: string
  generation?: number
  snapshot: ConnectionHistorySnapshot
  pending: Map<string, ConnectionHistoryEvent>
  ready: boolean
  saving: boolean
  invalidated: boolean
  flushRequested: boolean
  refreshRequested: boolean
  lastFlush: number
  overflowed: boolean
}

let session: Session | undefined
let persistenceQueue: Promise<void> = Promise.resolve()
const enqueuePersistence = <T>(operation: () => Promise<T>) => {
  const result = persistenceQueue.then(operation)
  persistenceQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

const historyChannel = (() => {
  try {
    return new BroadcastChannel('zashboard-connection-history')
  } catch {
    return undefined
  }
})()

const warnStorage = () =>
  showNotification({ content: 'historyStorageUnavailable', type: 'alert-warning' })

const publish = (target: Session) => {
  if (target === session && !target.invalidated) aggregatedDataMap.value = target.snapshot
}

const queueEvent = (target: Session, event: ConnectionHistoryEvent) => {
  const previous = target.pending.get(event.id)
  if (previous) {
    target.pending.set(event.id, mergeHistoryEvent(previous, event))
  } else if (target.pending.size < MAX_PENDING) {
    target.pending.set(event.id, event)
  } else {
    // An unavailable or severely delayed database must not grow an unlimited
    // in-memory queue. The user is notified; durable history is never replaced.
    if (target === session && !target.overflowed) {
      target.overflowed = true
      warnStorage()
    }
  }
}

// Used only if the durable baseline cannot be loaded. Keep the old bounded
// in-memory view, without claiming that temporary records have been saved.
const accumulateTemporary = (target: Session, events: Iterable<ConnectionHistoryEvent>) => {
  const next = emptyConnectionHistory()
  const list = Array.from(events)
  for (const type of historyTypes) {
    const additions = list.map((event) => ({
      key: event.keys[type],
      download: event.download,
      upload: event.upload,
      count: 1,
    }))
    next[type] = trimConnectionHistory(mergeAggregatedData(target.snapshot[type], additions))
  }
  target.snapshot = next
  publish(target)
}

const flush = async (target = session, refresh = false) => {
  if (!target || target.invalidated) return
  // Remember an immediate flush request even before the initial read resolves
  // or while another transaction is in progress.
  target.flushRequested = true
  target.refreshRequested ||= refresh
  if (!target.ready || target.saving || target.generation === undefined) return

  target.saving = true
  try {
    while (target.flushRequested && !target.invalidated) {
      target.flushRequested = false
      const refreshView = target.refreshRequested
      target.refreshRequested = false
      const events = Array.from(target.pending.values()).slice(0, BATCH_SIZE)
      for (const event of events) target.pending.delete(event.id)
      if (!events.length && !refreshView) break

      const generation: number = target.generation
      try {
        const result = await enqueuePersistence(() =>
          appendConnectionHistory(target.uuid, generation, events),
        )
        if (target.invalidated) {
          // A clear notification can retire this session before its write finishes.
          // Preserve only events observed after that clear, not the rejected old batch.
          if (
            !result.accepted &&
            session &&
            session.uuid === target.uuid &&
            session.generation === result.generation &&
            result.clearedAt
          ) {
            for (const event of events) {
              if (event.observedAt > result.clearedAt) queueEvent(session, event)
            }
            void flush(session)
          }
          break
        }
        target.lastFlush = Date.now()
        if (!result.accepted) {
          const queued = [...events, ...target.pending.values()]
          target.pending.clear()
          // A delayed tab may learn about a clear from the transaction first.
          for (const event of queued) {
            if (result.clearedAt && event.observedAt > result.clearedAt) queueEvent(target, event)
          }
          if (target.pending.size) target.flushRequested = true
        }
        target.generation = result.generation
        syncHistoryStartTime(result)
        target.snapshot = result.snapshot
        publish(target)
        if (target === session && !target.overflowed)
          dismissNotification('historyStorageUnavailable')
        if (result.changed) {
          historyChannel?.postMessage({
            type: 'updated',
            uuid: target.uuid,
            generation: result.generation,
            clearedAt: result.clearedAt,
            cleanupAt: result.cleanupAt,
          })
          // BroadcastChannel doesn't deliver a message to its own sender.
          if (session !== target && session?.uuid === target.uuid) void flush(session, true)
        }
        // Drain a large batch; new events arriving during a transaction remain queued.
        if (target.pending.size > 0 && (events.length === BATCH_SIZE || target !== session)) {
          target.flushRequested = true
        }
      } catch (error) {
        console.error('Failed to persist connection history:', error)
        if (target === session && !target.invalidated) {
          for (const event of events) queueEvent(target, event)
          warnStorage()
        }
        break
      }
    }
  } finally {
    target.saving = false
  }
}

const startSession = async (
  targetUuid: string,
  preservePrevious: boolean,
  marker?: HistoryGeneration,
) => {
  const previous = session
  const next: Session = {
    uuid: targetUuid,
    generation: marker?.generation,
    snapshot: emptyConnectionHistory(),
    pending: new Map(),
    ready: false,
    saving: false,
    invalidated: false,
    flushRequested: false,
    refreshRequested: false,
    lastFlush: Date.now(),
    overflowed: false,
  }
  if (previous) {
    if (preservePrevious) void flush(previous)
    else {
      previous.invalidated = true
      if (previous.uuid === targetUuid && marker?.clearedAt) {
        for (const event of previous.pending.values()) {
          if (event.observedAt > marker.clearedAt) queueEvent(next, event)
        }
      }
      previous.pending.clear()
    }
  }
  session = next
  publish(next)
  try {
    const state = await enqueuePersistence(() => loadConnectionHistory(targetUuid))
    if (next.invalidated) return
    if (next.generation !== state.generation && state.clearedAt) {
      for (const [id, event] of next.pending) {
        if (event.observedAt <= state.clearedAt) next.pending.delete(id)
      }
    }
    next.generation = state.generation
    syncHistoryStartTime(state)
    next.snapshot = state.snapshot
    if (next === session) dismissNotification('historyStorageUnavailable')
  } catch (error) {
    if (next.invalidated) return
    console.error('Failed to load connection history:', error)
    next.generation = undefined
    if (next === session) warnStorage()
    accumulateTemporary(next, next.pending.values())
    next.pending.clear()
  }
  next.ready = true
  publish(next)
  // In particular, a visibility change during the read must not wait for
  // another periodic save. A retired session can also finish its own backlog.
  if (next.flushRequested || next !== session) await flush(next)
  if (next === session) void checkAndPerformAutoCleanup()
}

historyChannel?.addEventListener('message', (event) => {
  const { type, uuid: targetUuid, generation, clearedAt, cleanupAt } = event.data ?? {}
  if (!session || !Number.isSafeInteger(generation)) return
  const marker = {
    generation,
    clearedAt: typeof clearedAt === 'number' ? clearedAt : 0,
    cleanupAt:
      typeof cleanupAt === 'number' ? cleanupAt : typeof clearedAt === 'number' ? clearedAt : 0,
  }
  syncHistoryStartTime(marker)
  if (
    type === 'cleared' ||
    (type === 'updated' &&
      targetUuid === session.uuid &&
      session.generation !== undefined &&
      generation > session.generation)
  ) {
    if (session.generation === undefined || generation > session.generation) {
      void startSession(session.uuid, false, marker)
    }
  } else if (
    type === 'updated' &&
    targetUuid === session.uuid &&
    (session.generation === undefined || generation === session.generation)
  ) {
    // Ordinary saves must never discard a page's buffer during initialization.
    void flush(session, true)
  }
})

const clearHistory = async (automatic = false) => {
  const result = await enqueuePersistence(() => {
    if (!automatic) return clearConnectionHistoryFromIndexedDB()
    // Recheck the setting and deadline when the queued operation starts.
    const interval = cleanupIntervalMs()
    const deadline = Date.now() - interval
    if (!interval || !Number.isFinite(historyStartTime.value) || historyStartTime.value > deadline)
      return Promise.resolve(null)
    return clearConnectionHistoryFromIndexedDB(deadline)
  })
  if (!result) return
  const { cleared, ...marker } = result
  if (cleared) {
    historyStartTime.value = Math.floor(marker.cleanupAt)
    historyChannel?.postMessage({ type: 'cleared', ...marker })
    if (session) await startSession(session.uuid, false, marker)
  } else {
    syncHistoryStartTime(marker)
    if (session && (session.generation === undefined || marker.generation > session.generation)) {
      await startSession(session.uuid, false, marker)
    }
  }
}

let cleanupInProgress = false
let lastCleanupCheck = 0
const checkAndPerformAutoCleanup = async () => {
  if (
    cleanupInProgress ||
    !session?.ready ||
    session.uuid !== uuid() ||
    session.generation === undefined
  )
    return
  lastCleanupCheck = Date.now()
  const interval = cleanupIntervalMs()
  if (!Number.isFinite(historyStartTime.value) || historyStartTime.value <= 0) {
    historyStartTime.value = lastCleanupCheck
    return
  }
  if (!interval || lastCleanupCheck - historyStartTime.value < interval) return
  cleanupInProgress = true
  try {
    await clearHistory(true)
  } catch (error) {
    console.error('Failed to perform auto cleanup:', error)
  } finally {
    cleanupInProgress = false
  }
}

setInterval(() => {
  if (session && (!document.hidden || Date.now() - session.lastFlush >= BACKGROUND_FLUSH_MS)) {
    void flush()
  }
  // Reuse the existing history heartbeat; check at most once a minute and
  // again on foreground return, without requiring the history card to mount.
  if (Date.now() - lastCleanupCheck >= 60_000) void checkAndPerformAutoCleanup()
}, VIEW_REFRESH_MS)

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && session?.ready && session.generation === undefined) {
    void startSession(session.uuid, false)
  } else {
    void flush(session, !document.hidden)
  }
  if (!document.hidden) void checkAndPerformAutoCleanup()
})

export const initAggregatedDataMap = () => startSession(uuid(), true)
export const clearConnectionHistory = () => clearHistory()

export const saveConnectionHistory = (connections: Connection[]) => {
  const target = session
  if (!connections.length || !target || target.uuid !== uuid() || target.invalidated) return

  if (target.ready && target.generation === undefined) {
    accumulateTemporary(target, connections.map(toEvent))
    return
  }
  for (const connection of connections) queueEvent(target, toEvent(connection))
  if (target.pending.size >= BATCH_SIZE) void flush(target)
}

watch(
  activeBackend,
  (backend) => {
    if (backend) void initAggregatedDataMap()
  },
  { immediate: true },
)

watch(closedBatch, (batch) => saveConnectionHistory(batch), { flush: 'sync' })
