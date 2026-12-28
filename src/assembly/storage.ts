import { backendSignal } from '@/store/setup'
import axios from 'axios'
import { can } from './backend'
import { driver } from './driver'
import { coreReady } from './version'

export const getSyncedSettings = async () => {
  const signal = backendSignal.value
  await coreReady()
  if (signal.aborted) throw new axios.CanceledError()

  if (!can('syncSettings')) return Promise.reject<Record<string, unknown>>('unsupported')

  return driver().system.getStorage()
}

export const setSyncedSettings = async (value: Record<string, string>) => {
  const signal = backendSignal.value
  await coreReady()
  if (signal.aborted) throw new axios.CanceledError()

  return can('syncSettings') ? driver().system.setStorage(value) : undefined
}

export const deleteSyncedSettings = async () => {
  const signal = backendSignal.value
  await coreReady()
  if (signal.aborted) throw new axios.CanceledError()

  return can('syncSettings') ? driver().system.deleteStorage() : undefined
}
