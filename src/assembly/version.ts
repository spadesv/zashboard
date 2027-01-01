import { MIHOMO, MIHOMO_CHANNEL } from '@/constant'
import { fetchWithLocalCache } from '@/helper/cache'
import { showConfirmDialog } from '@/helper/confirm-dialog'
import { showNotification } from '@/helper/notification'
import { getRequestErrorMessage, notifyRequestError } from '@/helper/request-error'
import { isNewerRevision, isNewerStableCore } from '@/helper/revision'
import { i18n } from '@/i18n'
import { autoUpgradeCore, autoUpgradeDashboard, checkUpgradeCore } from '@/store/settings'
import { activeBackend, backendSession, backendSignal } from '@/store/setup'
import type { Backend, BackendVersionInfo } from '@/types'
import { computed, nextTick, ref } from 'vue'
import { can, core, Core, coreUpgradeAllowed, resetCore } from './backend'
import { configs, waitForConfigs } from './config'
import { driver } from './driver'

const versionInfo = ref<BackendVersionInfo>()
export const version = computed(() => {
  const raw = versionInfo.value?.version
  return typeof raw === 'string' ? raw : ''
})
export const isCoreUpdateAvailable = ref(false)
export const isUIUpdateAvailable = ref(false)
export const zashboardVersion = ref('v' + __APP_VERSION__)

export type BackendProbe = {
  uuid: string
  status: 'probing' | 'connected' | 'failed'
  latency: number
  message: string
}

export const backendProbe = ref<BackendProbe | undefined>()

const detectCore = (versionString: string): Core => {
  if (!versionString) return Core.Unknown
  return Core.Mihomo
}

export const mihomo = computed<[MIHOMO, string] | undefined>(() => {
  if (core.value !== Core.Mihomo) return undefined

  const match = /(alpha-smart|alpha|beta|meta)-?(\w+)/.exec(version.value)
  switch (match?.[1]) {
    case 'alpha':
      return [MIHOMO.Alpha, match[2] ?? version.value]
    case 'alpha-smart':
      return [MIHOMO.Smart, match[2] ?? version.value]
    case 'meta':
      return [MIHOMO.Meta, match[2] ?? version.value]
    default:
      return [MIHOMO.Meta, version.value]
  }
})

// API compatibility alone does not identify the running core.
export const versionBadge = computed(() => {
  const info = versionInfo.value
  const raw = version.value
  if (!info || !raw) return { label: raw, compactLabel: raw }

  const prefix = /^(mihomo|clash[ .-]meta|clash)\b[ :/-]*/i.exec(raw)
  const identity = info.core || info.name || info.implementation || prefix?.[1]
  const number = raw.slice(prefix?.[0].length ?? 0)
  const clash = identity
    ? /^clash$/i.test(identity)
    : !info.meta && typeof info.premium === 'boolean'
  if (clash) return { label: `Clash ${number}`, compactLabel: number || raw }

  const isMihomo = identity
    ? /^(mihomo|clash[ .-]meta)$/i.test(identity)
    : info.meta === true && /^(?:v?\d|alpha\b|beta\b|meta\b|smart\b)/i.test(raw)
  if (!isMihomo) return { label: raw, compactLabel: raw }

  const channel = /^(?:alpha-)?smart\b/i.test(number) ? MIHOMO.Smart : MIHOMO.Meta
  return {
    label: `Mihomo ${number}`,
    compactLabel: number || raw,
    url: MIHOMO_CHANNEL[channel].url,
  }
})

export const restartCore = () => driver().system.restartCore()

export const upgradeCore = (channel: 'release' | 'alpha' | 'auto') => {
  if (!coreUpgradeAllowed.value) throw new Error(i18n.global.t('standaloneOnly'))
  return driver().system.upgradeCore(channel)
}

const source = 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip'
export const upgradeUI = async (automatic = false, onStart?: () => void) => {
  const signal = backendSignal.value
  const backend = activeBackend.value
  const current = () =>
    !signal.aborted && backend === activeBackend.value && can('dashboardUpgrade')
  if (!backend) return false
  await coreReady()
  if (!current()) return false

  let confirmed = false
  while (current()) {
    const loaded = await waitForConfigs()
    if (!current()) return false
    if (
      !loaded ||
      !configs.value ||
      typeof configs.value !== 'object' ||
      Array.isArray(configs.value)
    ) {
      showNotification({ content: 'uiConfigFailed', type: 'alert-error' })
      return false
    }
    const configured = configs.value['external-ui-url']
    if (configured === source || (configured == null && confirmed)) {
      onStart?.()
      await driver().system.upgradeUI()
      return !signal.aborted
    }
    if (configured != null || automatic) {
      showNotification({
        content:
          configured != null
            ? i18n.global.t('uiSourceMismatch', { actual: configured, expected: source })
            : i18n.global.t('unknownUISource') + '\n' + source,
        literal: true,
        type: 'alert-warning',
        timeout: 9000,
      })
      return false
    }
    const result = await showConfirmDialog({
      signal,
      title: i18n.global.t('upgradeDashboard'),
      message: i18n.global.t('verifyUISource'),
      copyUrl: source,
      upgrade: true,
      confirmText: i18n.global.t('confirmUpgrade'),
    })
    if (!result.confirmed) return false
    // The source may have changed while the dialog was open.
    confirmed = true
  }
  return false
}

const probeBackendVersion = async (backend: Backend, allowUpgrade: boolean) => {
  const session = backendSession
  const startAt = Date.now()
  let info: BackendVersionInfo

  try {
    info = await driver().system.fetchVersion()
  } catch (e) {
    if (session === backendSession && activeBackend.value === backend) {
      backendProbe.value = {
        uuid: backend.uuid,
        status: 'failed',
        latency: 0,
        message: getRequestErrorMessage(e),
      }
    }
    throw e
  }

  if (session !== backendSession || activeBackend.value !== backend) return

  versionInfo.value = info
  core.value = detectCore(version.value)

  backendProbe.value = {
    uuid: backend.uuid,
    status: 'connected',
    latency: Date.now() - startAt,
    message: '',
  }

  if (!can('coreUpdateCheck') || !checkUpgradeCore.value || backend.disableUpgradeCore) return

  // Local streams must not wait for GitHub.
  void checkCoreUpdate(backend, session, allowUpgrade).catch(() => {})
}

const checkCoreUpdate = async (backend: Backend, session: number, allowUpgrade: boolean) => {
  const available = await fetchIsCoreUpdateAvailable()
  if (
    session !== backendSession ||
    activeBackend.value !== backend ||
    !checkUpgradeCore.value ||
    backend.disableUpgradeCore
  )
    return
  isCoreUpdateAvailable.value = available

  if (
    allowUpgrade &&
    coreUpgradeAllowed.value &&
    isCoreUpdateAvailable.value &&
    autoUpgradeCore.value
  ) {
    upgradeCore('auto').catch(notifyRequestError)
  }
}

let probe: Promise<void> = Promise.resolve()

export const coreReady = async () => {
  await nextTick()
  await probe
}

export const probeActiveBackend = (allowUpgrade = true) => {
  const backend = activeBackend.value

  resetCore()
  versionInfo.value = undefined
  isCoreUpdateAvailable.value = false
  backendProbe.value = backend
    ? { uuid: backend.uuid, status: 'probing', latency: 0, message: '' }
    : undefined

  probe = backend ? probeBackendVersion(backend, allowUpgrade).catch(() => {}) : Promise.resolve()
  return probe
}

const fetchIsCoreUpdateAvailable = async () => {
  const versionNumber = mihomo.value?.[1] ?? version.value
  const channel = mihomo.value?.[0] ?? MIHOMO.Meta
  const { assets, tag_name } = await fetchWithLocalCache<{
    tag_name: string
    assets: { name: string }[]
  }>(MIHOMO_CHANNEL[channel].check_update_url, versionNumber)

  if (
    !Array.isArray(assets) ||
    !assets.length ||
    !assets.every((asset) => typeof asset?.name === 'string')
  )
    return false
  if (channel === MIHOMO.Meta) {
    return (
      isNewerStableCore(versionNumber, tag_name) &&
      assets.some(({ name }) => name.includes(tag_name))
    )
  }
  return (
    assets.some(({ name }) => name.includes('mihomo')) &&
    !assets.some(({ name }) => name.includes(versionNumber))
  )
}

export const checkUIUpdate = async () => {
  const backend = activeBackend.value
  const session = backendSession
  const release = await fetchWithLocalCache<{ tag_name: string }>(
    'https://api.github.com/repos/spadesv/zashboard/releases/latest',
    zashboardVersion.value,
  ).catch(() => null)

  if (session !== backendSession || activeBackend.value !== backend) return
  isUIUpdateAvailable.value = isNewerRevision(zashboardVersion.value, release?.tag_name)

  if (backend && isUIUpdateAvailable.value && autoUpgradeDashboard.value) {
    upgradeUI(true).catch(notifyRequestError)
  }
}
