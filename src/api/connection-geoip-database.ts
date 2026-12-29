import type { IPInfo } from '@/api/geoip'
import { LANG } from '@/constant'
import { geoIPChunkStore, type GeoIPFileManifest } from '@/helper/geoip-chunk-store'
import { AsyncMMDBReader } from '@/helper/mmdb'
import { geoipASNDatabaseURL, geoipCountryDatabaseURL, language } from '@/store/settings'
import { backendSignal } from '@/store/setup'
import { watchDebounced } from '@vueuse/core'
import * as ipaddr from 'ipaddr.js'
import type { AsnResponse, CountryResponse } from 'mmdb-lib'
import { reactive, ref, shallowRef, watch } from 'vue'

const GEOIP_DATABASE_TTL = 30 * 24 * 60 * 60 * 1000

type GeoIPResponse = CountryResponse | AsnResponse

const openReader = async (key: string, manifest: GeoIPFileManifest) => ({
  generation: manifest.generation,
  reader: await AsyncMMDBReader.open<GeoIPResponse>(geoIPChunkStore.createSource(key, manifest)),
})
type Reader = Awaited<ReturnType<typeof openReader>>

let databaseSession = new AbortController()

const loadReader = async (url: string, signal: AbortSignal): Promise<Reader> => {
  const cached = await geoIPChunkStore.getManifest(url).catch(() => undefined)
  let staleReader: Reader | undefined

  if (cached) {
    try {
      staleReader = await openReader(url, cached)

      if (Date.now() - cached.updatedAt <= GEOIP_DATABASE_TTL) return staleReader
    } catch {
      // Leave the current file intact until a replacement is ready.
    }
  }

  try {
    const response = await fetch(url, { signal })

    if (!response.ok || !response.body) {
      throw new Error(`Failed to stream GeoIP database: ${response.status}`)
    }

    const staged = await geoIPChunkStore.stageStream(url, response.body)
    let nextReader: Reader

    try {
      nextReader = await openReader(url, staged)
      await geoIPChunkStore.activate(url, staged, { retainPrevious: true, signal })
    } catch (error) {
      await geoIPChunkStore.discard(url, staged.generation).catch(() => {})
      throw error
    }

    return nextReader
  } catch (error) {
    if (staleReader) return staleReader
    throw error
  }
}

const GEOIP_READER_CACHE_MAX = 2
const readerCache = new Map<string, Promise<Reader>>()

const getReader = (url: string) => {
  const cached = readerCache.get(url)

  if (cached) {
    readerCache.delete(url)
    readerCache.set(url, cached)

    return cached
  }

  const reader = loadReader(url, databaseSession.signal).catch((error) => {
    if (readerCache.get(url) === reader) readerCache.delete(url)
    throw error
  })

  readerCache.set(url, reader)

  while (readerCache.size > GEOIP_READER_CACHE_MAX) {
    const oldest = readerCache.keys().next().value

    if (oldest === undefined) {
      break
    }

    readerCache.delete(oldest)
  }

  return reader
}

const localizedName = (names?: { en: string; 'zh-CN'?: string }): string => {
  if (!names) {
    return ''
  }

  const preferChinese = language.value === LANG.ZH_CN || language.value === LANG.ZH_TW

  return preferChinese ? (names['zh-CN'] ?? names.en) : names.en
}

const lookup = async <T extends GeoIPResponse>(url: string, ip: string): Promise<T | null> => {
  const pending = getReader(url)
  const current = await pending

  try {
    return (await current.reader.get(ip)) as T | null
  } catch (error) {
    // A suspended tab can outlive the chunks pinned by its reader.
    let replacement = readerCache.get(url)
    if (!replacement) throw error
    if (replacement === pending) {
      replacement = geoIPChunkStore
        .getManifest(url)
        .then((manifest) => {
          if (!manifest || manifest.generation === current.generation) return current
          return openReader(url, manifest)
        })
        .catch(() => current)
      readerCache.set(url, replacement)
    }

    const next = await replacement
    if (next === current) throw error
    return (await next.reader.get(ip)) as T | null
  }
}

const getGeoIPInfo = async (ip: string): Promise<IPInfo> => {
  const [country, asn] = await Promise.all([
    lookup<CountryResponse>(geoipCountryDatabaseURL.value, ip),
    lookup<AsnResponse>(geoipASNDatabaseURL.value, ip),
  ])

  return {
    ip,
    country: localizedName(country?.country?.names) || (country?.country?.iso_code ?? ''),
    region: '',
    city: '',
    asn: asn?.autonomous_system_number?.toString() ?? '',
    organization: asn?.autonomous_system_organization ?? '',
    latitude: null,
    longitude: null,
  }
}

const EMPTY_GEOIP_INFO: IPInfo = {
  ip: '',
  country: '',
  region: '',
  city: '',
  asn: '',
  organization: '',
  latitude: null,
  longitude: null,
}

const GEOIP_INFO_CACHE_MAX = 4096
const geoInfoCache = reactive(new Map<string, IPInfo>())
const geoInfoPending = shallowRef(new Set<string>())
const editingURL = ref(false)

export const getConnectionGeoIPInfoSync = (ip: string): IPInfo => {
  if (editingURL.value || !ip || !ipaddr.isValid(ip)) {
    return EMPTY_GEOIP_INFO
  }

  const cached = geoInfoCache.get(ip)

  if (cached) {
    return cached
  }

  const pending = geoInfoPending.value
  if (!pending.has(ip)) {
    pending.add(ip)
    getGeoIPInfo(ip)
      .then((info) => {
        if (pending !== geoInfoPending.value) return
        geoInfoCache.set(ip, info)

        while (geoInfoCache.size > GEOIP_INFO_CACHE_MAX) {
          const oldest = geoInfoCache.keys().next().value

          if (oldest === undefined) {
            break
          }

          geoInfoCache.delete(oldest)
        }
      })
      .catch(() => {})
      .finally(() => pending.delete(ip))
  }

  return EMPTY_GEOIP_INFO
}

const resetInfo = () => {
  geoInfoPending.value = new Set()
  geoInfoCache.clear()
}

const urls = [geoipCountryDatabaseURL, geoipASNDatabaseURL]
watch([language, backendSignal], resetInfo, { flush: 'sync' })
watch(
  urls,
  () => {
    editingURL.value = true
    databaseSession.abort()
    databaseSession = new AbortController()
    readerCache.clear()
    resetInfo()
  },
  { flush: 'sync' },
)
watchDebounced(
  urls,
  () => {
    editingURL.value = false
  },
  { debounce: 800, flush: 'sync' },
)
