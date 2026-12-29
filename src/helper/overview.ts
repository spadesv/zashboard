import { myIPLanguage, type IPInfo } from '@/api/geoip'
import { IP_INFO_API } from '@/constant'
import { backendSignal } from '@/store/setup'
import { ref, watch } from 'vue'

export type IPCheckResult = {
  api: IP_INFO_API | null
  ip: string[]
  ipWithPrivacy: string[]
  info: IPInfo | null
}

export const emptyIPResult = (): IPCheckResult => ({
  api: null,
  ip: [],
  ipWithPrivacy: [],
  info: null,
})
export const ipCheckPrimaryResult = ref(emptyIPResult())
export const ipCheckSecondaryResult = ref(emptyIPResult())

watch(
  backendSignal,
  () => {
    ipCheckPrimaryResult.value = emptyIPResult()
    ipCheckSecondaryResult.value = emptyIPResult()
  },
  { flush: 'sync' },
)

watch(
  myIPLanguage,
  () => {
    for (const result of [ipCheckPrimaryResult, ipCheckSecondaryResult]) {
      if (result.value.api === IP_INFO_API.MYIP) result.value = emptyIPResult()
    }
  },
  { flush: 'sync' },
)

export const getCachedPublicIPInfo = (api: IP_INFO_API) =>
  [ipCheckPrimaryResult.value, ipCheckSecondaryResult.value].find(
    (result) => result.api === api && result.info,
  )?.info ?? null

export const baiduLatency = ref<number[]>([])
export const githubLatency = ref<number[]>([])
export const youtubeLatency = ref<number[]>([])
export const cloudflareLatency = ref<number[]>([])
