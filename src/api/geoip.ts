import { IP_INFO_API } from '@/constant'
import { IPInfoAPI } from '@/store/settings'
import { backendSignal } from '@/store/setup'
import * as ipaddr from 'ipaddr.js'

export interface IPInfo {
  ip: string
  country: string
  region: string
  city: string
  asn: string
  organization: string
  latitude: number | null
  longitude: number | null
}

const coordinate = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const backoff = 350
const maxRetryAfter = 3000

class TransientError extends Error {
  constructor(
    message: string,
    readonly delay = backoff,
  ) {
    super(message)
  }
}

const retryAfter = (header: string | null) => {
  if (!header) return backoff
  const value = header.trim()
  if (/^\d+$/.test(value)) return Math.max(backoff, Number(value) * 1000)
  // Date.parse also accepts numeric strings that are not HTTP dates.
  if (!/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*[, ].*\d{2}:\d{2}:\d{2}/i.test(value)) return backoff
  const date = Date.parse(value)
  return Number.isFinite(date) ? Math.max(backoff, date - Date.now()) : backoff
}

const ensureResponseOK = (response: Response, service: string) => {
  if (!response.ok) {
    if (response.status === 429) {
      const delay = retryAfter(response.headers.get('Retry-After'))
      if (delay <= maxRetryAfter) throw new TransientError(response.statusText, delay)
    }
    if (
      (service === IP_INFO_API.IPIP && response.status === 400) ||
      [408, 500, 502, 503, 504].includes(response.status)
    )
      throw new TransientError(response.statusText)
    throw new Error(`${service} lookup failed: ${response.status}`)
  }
}

export const getIPFromIpipnetAPI = async (signal?: AbortSignal) => {
  const response = await fetch('https://myip.ipip.net/json', { signal, cache: 'no-store' })
  ensureResponseOK(response, IP_INFO_API.IPIP)

  return (await response.json()) as {
    ret: string
    data: {
      ip: string
      location: string[]
    }
  }
}

export const getIPFromIpsbAPI = async (ip = '', signal?: AbortSignal) => {
  const response = await fetch('https://api.ip.sb/geoip' + (ip ? `/${ip}` : ''), {
    signal,
    cache: 'no-store',
  })
  ensureResponseOK(response, IP_INFO_API.IPSB)

  return (await response.json()) as {
    ip: string
    organization?: string
    asn_organization?: string
    asn?: number
    country?: string
    region?: string
    city?: string
    latitude?: number
    longitude?: number
  }
}

const getIPFromIPWhoisAPI = async (ip = '', signal?: AbortSignal) => {
  const response = await fetch('https://ipwho.is' + (ip ? `/${ip}` : ''), {
    signal,
    cache: 'no-store',
  })
  ensureResponseOK(response, IP_INFO_API.IPWHOIS)

  return (await response.json()) as
    | {
        ip: string
        success: true
        country?: string
        region?: string
        city?: string
        latitude?: number
        longitude?: number
        connection?: {
          asn?: number
          org?: string
        }
      }
    | {
        ip?: string
        success: false
        message: string
      }
}

const getIPFromIPapiisAPI = async (ip = '', signal?: AbortSignal) => {
  const response = await fetch('https://api.ipapi.is' + (ip ? `/?q=${ip}` : ''), {
    signal,
    cache: 'no-store',
  })
  ensureResponseOK(response, IP_INFO_API.IPAPI)

  return (await response.json()) as
    | {
        ip: string
        company_name: string | null
        asn_num: number | null
        asn_org: string | null
        cc: string | null
        lat: number | null
        lon: number | null
      }
    | {
        error: string
      }
}

export const getIPInfo = async (
  ip = '',
  api: IP_INFO_API = IPInfoAPI.value,
  signal?: AbortSignal,
): Promise<IPInfo> => {
  switch (api) {
    case IP_INFO_API.IPIP:
      if (ip) {
        throw new Error('IPIP.net only supports public IP detection')
      }

      const ipip = await getIPFromIpipnetAPI(signal)

      if (ipip.ret !== 'ok' || !ipaddr.isValid(ipip.data?.ip)) {
        throw new Error('IPIP.net lookup failed')
      }

      const [country = '', region = '', city = '', ...organizationParts] = ipip.data.location ?? []

      return {
        ip: ipip.data.ip,
        country,
        region,
        city,
        asn: '',
        organization: organizationParts.filter(Boolean).join(' '),
        latitude: null,
        longitude: null,
      }
    case IP_INFO_API.IPAPI:
      const ipapi = await getIPFromIPapiisAPI(ip, signal)

      if ('error' in ipapi) {
        throw new Error(`ipapi.is lookup failed: ${ipapi.error}`)
      }

      return {
        ip: ipapi.ip,
        country: ipapi.cc ?? '',
        region: '',
        city: '',
        asn: ipapi.asn_num?.toString() ?? '',
        organization: ipapi.asn_org ?? ipapi.company_name ?? '',
        latitude: coordinate(ipapi.lat),
        longitude: coordinate(ipapi.lon),
      }
    case IP_INFO_API.IPWHOIS:
      const ipwhois = await getIPFromIPWhoisAPI(ip, signal)

      if (!ipwhois.success) {
        throw new Error(`IPWhois lookup failed: ${ipwhois.message}`)
      }

      return {
        ip: ipwhois.ip,
        region: ipwhois.region ?? '',
        country: ipwhois.country ?? '',
        city: ipwhois.city ?? '',
        asn: ipwhois.connection?.asn?.toString() ?? '',
        organization: ipwhois.connection?.org ?? '',
        latitude: coordinate(ipwhois.latitude),
        longitude: coordinate(ipwhois.longitude),
      }
    case IP_INFO_API.IPSB:
    default:
      const ipsb = await getIPFromIpsbAPI(ip, signal)

      return {
        ip: ipsb.ip,
        country: ipsb.country ?? '',
        region: ipsb.region ?? '',
        city: ipsb.city ?? '',
        asn: ipsb.asn?.toString() ?? '',
        organization: ipsb.organization ?? ipsb.asn_organization ?? '',
        latitude: coordinate(ipsb.latitude),
        longitude: coordinate(ipsb.longitude),
      }
  }
}

const probe = async (api: IP_INFO_API, signal: AbortSignal): Promise<IPInfo> => {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    const controller = new AbortController()
    const cancel = () => controller.abort()
    signal.addEventListener('abort', cancel, { once: true })
    let delay = backoff
    const timer = setTimeout(cancel, 6000)
    try {
      const info = await getIPInfo('', api, controller.signal)
      controller.signal.throwIfAborted()
      if (!ipaddr.isValid(info.ip)) throw new Error(`${api} returned an invalid public IP`)
      return info
    } catch (error) {
      const transient =
        controller.signal.aborted || error instanceof TypeError || error instanceof TransientError
      if (signal.aborted || attempt || !transient) throw error
      if (error instanceof TransientError) delay = error.delay
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}

type Probe = { controller: AbortController; promise: Promise<IPInfo>; users: number }
const pending = new Map<IP_INFO_API, Probe>()

// The network card and globe can share a probe until the last consumer leaves.
export const getPublicIPInfo = async (api: IP_INFO_API, signal?: AbortSignal) => {
  signal?.throwIfAborted()
  let request = pending.get(api)
  if (!request || request.controller.signal.aborted) {
    const session = backendSignal.value
    const controller = new AbortController()
    const cancel = () => controller.abort()
    session.addEventListener('abort', cancel, { once: true })
    const promise = probe(api, controller.signal).finally(() => {
      session.removeEventListener('abort', cancel)
      if (pending.get(api)?.controller === controller) pending.delete(api)
    })
    request = { controller, promise, users: 0 }
    pending.set(api, request)
  }
  const current = request
  current.users++
  const release = () => {
    if (--current.users === 0) current.controller.abort()
  }
  signal?.addEventListener('abort', release, { once: true })
  try {
    const info = await current.promise
    signal?.throwIfAborted()
    current.controller.signal.throwIfAborted()
    return info
  } finally {
    signal?.removeEventListener('abort', release)
    if (!signal?.aborted) release()
  }
}
