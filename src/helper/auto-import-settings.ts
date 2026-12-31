import { getSyncedSettings } from '@/assembly/storage'
import { useStorage } from '@/composables/use-storage'
import { showConfirmDialog } from '@/helper/confirm-dialog'
import { showNotification } from '@/helper/notification'
import { i18n } from '@/i18n'
import { backendSignal } from '@/store/setup'
import { isPlainObject } from 'lodash'
import { watch } from 'vue'
import { applyDashboardSettingsToStorage, isDashboardSettings } from './dashboard-settings'
const IMPORT_SETTINGS_URL_KEY = 'config/import-settings-url'

export const DEFAULT_SETTINGS_URL = './zashboard-settings.json'
export const importSettingsUrl = useStorage(IMPORT_SETTINGS_URL_KEY, DEFAULT_SETTINGS_URL)
export const autoImportSettings = useStorage('config/auto-import-settings', false)
export const autoSyncSettings = useStorage('config/auto-sync-settings', false)

export const skipImportSettingsConfirm = useStorage('cache/skip-import-settings-confirm', false)
export const skipSyncSettingsConfirm = useStorage('cache/skip-sync-settings-confirm', false)

const autoImportSettingsHash = useStorage('cache/auto-import-settings-hash', '')
const autoSyncSettingsHash = useStorage('cache/auto-sync-settings-hash', '')
const calculateSettingsHash = async (settings: Record<string, unknown>) => {
  const sortedKeys = Object.keys(settings).sort()
  const hashString = sortedKeys.map((key) => `${key}:${settings[key]}`).join('|')

  let hash = 0
  for (let i = 0; i < hashString.length; i++) {
    const char = hashString.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(16).padStart(8, '0')
}

const confirmSettingsOverride = async (
  overriddenKeys: string[],
  messageKey: 'importSettingsConfirm' | 'syncSettingsConfirm',
  signal: AbortSignal,
) => {
  if (overriddenKeys.length === 0) {
    return false
  }

  const isSync = messageKey === 'syncSettingsConfirm'
  const skipConfirm = isSync ? skipSyncSettingsConfirm : skipImportSettingsConfirm

  if (skipConfirm.value) {
    return true
  }

  const { confirmed, checked } = await showConfirmDialog({
    signal,
    title: i18n.global.t(isSync ? 'syncSettings' : 'importSettings'),
    message: i18n.global.t(messageKey, {
      keys: overriddenKeys.join('\n'),
    }),
    checkboxText: i18n.global.t('dontAskAgainAlwaysApply'),
  })

  if (!signal.aborted && confirmed && checked) {
    skipConfirm.value = true
  }

  return confirmed
}

const getOverriddenSettingKeys = (settings: Record<string, unknown>) => {
  return Object.keys(settings).filter(
    (key) => key.startsWith('config/') && localStorage.getItem(key) !== (settings[key] as string),
  )
}

const themeSyncKeys = [
  'config/default-theme',
  'config/dark-theme',
  'config/auto-theme',
  'config/custom-themes',
] as const

let currentSync: AbortController | undefined

export const syncSettingsFromCore = async ({
  force = false,
  notify = false,
  confirm = true,
  automatic = false,
}: {
  force?: boolean
  notify?: boolean
  confirm?: boolean
  preserveAutoSyncSetting?: boolean
  automatic?: boolean
} = {}) => {
  if (automatic && !autoSyncSettings.value) return false
  currentSync?.abort()
  const task = new AbortController()
  currentSync = task
  const backend = backendSignal.value
  const abort = () => task.abort()
  if (backend.aborted) abort()
  else backend.addEventListener('abort', abort, { once: true })
  const stop = automatic
    ? watch(
        autoSyncSettings,
        (enabled) => {
          if (!enabled) abort()
        },
        { flush: 'sync' },
      )
    : undefined
  try {
    const initialThemes = automatic
      ? new Map(themeSyncKeys.map((key) => [key, localStorage.getItem(key)]))
      : undefined
    return await runSync(task.signal, { force, notify, confirm }, initialThemes)
  } finally {
    stop?.()
    backend.removeEventListener('abort', abort)
    if (currentSync === task) currentSync = undefined
  }
}
const runSync = async (
  signal: AbortSignal,
  { force, notify, confirm }: { force: boolean; notify: boolean; confirm: boolean },
  initialThemes?: ReadonlyMap<string, string | null>,
) => {
  if (signal.aborted) return false
  const data = await getSyncedSettings().catch((error) => {
    if (signal.aborted) return null
    throw error
  })

  if (signal.aborted) return false
  if (data == null || (isPlainObject(data) && !Object.keys(data).length)) {
    if (notify) showNotification({ content: 'noSettingsBackup', type: 'alert-warning' })
    return false
  }
  if (!isDashboardSettings(data)) throw new Error(i18n.global.t('invalidDashboardSettings'))

  data['config/auto-sync-settings'] = JSON.stringify(autoSyncSettings.value)

  const newHash = await calculateSettingsHash(data)

  if (signal.aborted) return false
  if (!force && autoSyncSettingsHash.value === newHash) {
    return false
  }

  // Treat a newer local theme choice during an automatic download as a
  // declined override, just as with the existing confirmation dialog.
  const localThemeChanged = () =>
    initialThemes &&
    [...initialThemes].some(([key, initial]) => {
      const current = localStorage.getItem(key)
      return Object.hasOwn(data, key) && current !== initial && current !== data[key]
    })
  const declineStaleTheme = () => {
    if (!localThemeChanged()) return false
    autoSyncSettingsHash.value = newHash
    return true
  }
  if (declineStaleTheme()) return false

  if (
    confirm &&
    !(await confirmSettingsOverride(getOverriddenSettingKeys(data), 'syncSettingsConfirm', signal))
  ) {
    if (!signal.aborted) autoSyncSettingsHash.value = newHash
    return false
  }

  if (signal.aborted || declineStaleTheme()) return false
  applyDashboardSettingsToStorage(data)
  autoSyncSettingsHash.value = newHash

  if (notify) {
    showNotification({
      content: 'syncSettingsSuccess',
      type: 'alert-success',
    })
  }

  location.reload()
  return true
}
const getImportOverriddenKeys = (settings: Record<string, unknown>) => {
  return Object.keys(settings).filter((key) => {
    if (key === IMPORT_SETTINGS_URL_KEY && !settings[key]) {
      return false
    }
    return localStorage.getItem(key) !== (settings[key] as string)
  })
}

let currentImport: AbortController | undefined

export const importSettingsFromUrl = async ({
  force = false,
  confirm = true,
}: {
  force?: boolean
  confirm?: boolean
} = {}) => {
  if (!force && !autoImportSettings.value) return false
  currentImport?.abort()
  const task = new AbortController()
  currentImport = task
  const stop = watch(
    force ? [importSettingsUrl] : [importSettingsUrl, autoImportSettings],
    () => task.abort(),
    { flush: 'sync' },
  )
  try {
    return await runImport(importSettingsUrl.value, task.signal, force, confirm)
  } finally {
    stop()
    if (currentImport === task) currentImport = undefined
  }
}

const runImport = async (url: string, signal: AbortSignal, force: boolean, confirm: boolean) => {
  const errorHandler = () => {
    showNotification({
      content: 'importFailed',
      params: { url },
      type: 'alert-error',
    })
  }
  let settings: Record<string, string>
  try {
    const res = await fetch(url, { signal })
    if (!res.ok) throw new Error(res.statusText)
    const data: unknown = await res.json()
    if (!isDashboardSettings(data)) throw new Error('Invalid dashboard settings')
    settings = data
  } catch {
    if (!signal.aborted) errorHandler()
    return false
  }

  const newHash = await calculateSettingsHash(settings)
  if (signal.aborted || (newHash === autoImportSettingsHash.value && !force)) {
    return false
  }

  const accepted =
    !confirm ||
    (await confirmSettingsOverride(
      getImportOverriddenKeys(settings),
      'importSettingsConfirm',
      signal,
    ))
  if (signal.aborted) return false
  if (!accepted) {
    autoImportSettingsHash.value = newHash
    return false
  }

  if (!settings[IMPORT_SETTINGS_URL_KEY]) delete settings[IMPORT_SETTINGS_URL_KEY]
  try {
    applyDashboardSettingsToStorage(settings)
  } catch {
    if (!signal.aborted) errorHandler()
    return false
  }
  showNotification({ content: 'importing' })
  autoImportSettingsHash.value = newHash
  location.reload()
  return true
}
