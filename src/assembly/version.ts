import MetacubexLogo from '@/assets/images/metacubex.jpg'
import { MIHOMO, MIHOMO_CHANNEL } from '@/constant'
import { fetchWithLocalCache } from '@/helper/cache'
import { showConfirmDialog } from '@/helper/confirm-dialog'
import { showNotification } from '@/helper/notification'
import { getRequestErrorMessage, notifyRequestError } from '@/helper/request-error'
import { isNewerRevision, isNewerStableCore } from '@/helper/revision'
import { i18n } from '@/i18n'
import { autoUpgradeCore, autoUpgradeDashboard, checkUpgradeCore } from '@/store/settings'
import { activeBackend, backendSession, backendSignal } from '@/store/setup'
import type { Backend } from '@/types'
import { computed, nextTick, ref } from 'vue'
import { can, core, Core, coreUpgradeAllowed, resetCore } from './backend'
import { configs } from './config'
import { driver } from './driver'

export const version = ref()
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

export const coreBrand = computed(() => {
  return {
    logo: MetacubexLogo,
    url: MIHOMO_CHANNEL[mihomo.value?.[0] ?? MIHOMO.Meta].url,
  }
})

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

export const restartCore = () => driver().system.restartCore()

export const upgradeCore = (channel: 'release' | 'alpha' | 'auto') => {
  if (!coreUpgradeAllowed.value) throw new Error(i18n.global.t('standaloneOnly'))
  return driver().system.upgradeCore(channel)
}

const source = 'https://github.com/spadesv/zashboard/releases/latest/download/dist.zip'
export const upgradeUI = async (automatic = false) => {
  const signal = backendSignal.value
  const backend = activeBackend.value
  if (!backend || !can('dashboardUpgrade')) return false
  const configured = configs.value['external-ui-url']
  if (configured !== source) {
    if (automatic || configured) {
      showNotification({
        content: i18n.global.t('unknownUISource') + '\n' + source,
        literal: true,
        type: 'alert-warning',
        timeout: 9000,
      })
      return false
    }
    const { confirmed } = await showConfirmDialog({
      signal,
      title: i18n.global.t('upgradeDashboard'),
      message: i18n.global.t('verifyUISource') + '\n' + source,
    })
    if (!confirmed || signal.aborted || backend !== activeBackend.value) return false
  }
  await driver().system.upgradeUI()
  return !signal.aborted
}

const probeBackendVersion = async (backend: Backend, allowUpgrade: boolean) => {
  const session = backendSession
  const startAt = Date.now()
  let versionString: string

  try {
    versionString = await driver().system.fetchVersion()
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

  version.value = versionString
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
  version.value = ''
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
