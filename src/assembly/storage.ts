import { isDashboardSettings } from '@/helper/dashboard-settings'
import { i18n } from '@/i18n'
import { backendSignal } from '@/store/setup'
import axios from 'axios'
import { isEqual } from 'lodash'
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

  if (!can('syncSettings') || !isDashboardSettings(value)) {
    throw new Error(i18n.global.t('invalidDashboardSettings'))
  }
  const { system } = driver()
  await system.setStorage(value)
  if (signal.aborted) throw new axios.CanceledError()
  const stored = await system.getStorage()
  if (signal.aborted) throw new axios.CanceledError()
  if (!isEqual(stored, value)) throw new Error(i18n.global.t('settingsVerificationFailed'))
}

export const deleteSyncedSettings = async () => {
  const signal = backendSignal.value
  await coreReady()
  if (signal.aborted) throw new axios.CanceledError()

  return can('syncSettings') ? driver().system.deleteStorage() : undefined
}
