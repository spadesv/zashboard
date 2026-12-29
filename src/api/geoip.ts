import { IP_INFO_API, LANG } from '@/constant'
import { IPInfoAPI, language } from '@/store/settings'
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

const isAddress = (ip: string) =>
  ip.includes(':')
    ? !ip.includes('%') && ipaddr.IPv6.isValid(ip)
    : ipaddr.IPv4.isValidFourPartDecimal(ip)

const coordinate = (value: unknown, limit: number) => {
  if (typeof value === 'string' && /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()))
    value = Number(value)
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit
    ? value
    : null
}
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const asn = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : text(value)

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
    if ([408, 500, 502, 503, 504].includes(response.status))
      throw new TransientError(response.statusText)
    throw new Error(`${service} lookup failed: ${response.status}`)
  }
}

export const myIPLanguage = () => ([LANG.ZH_CN, LANG.ZH_TW].includes(language.value) ? 'cn' : 'en')

const lookup = async (ip: string, api: IP_INFO_API, signal: AbortSignal): Promise<IPInfo> => {
  let url: string
  switch (api) {
    case IP_INFO_API.MYIP:
      if (ip) throw new Error('MyIP.la only supports public IP detection')
      url = `https://api.myip.la/${myIPLanguage()}?json`
      break
    case IP_INFO_API.I5P:
      url = ip
        ? `https://www.i5p.com/api/ip?ip=${encodeURIComponent(ip)}`
        : 'https://www.i5p.com/api/myip'
      break
    case IP_INFO_API.IPWHOIS:
      url = 'https://ipwho.is' + (ip ? `/${ip}` : '')
      break
    case IP_INFO_API.IPINFO:
      url = 'https://ip-info.com/json' + (ip ? `?ip=${encodeURIComponent(ip)}` : '')
      break
    default:
      throw new Error('Unknown IP service')
  }

  const response = await fetch(url, { signal, cache: 'no-store' })
  ensureResponseOK(response, api)
  const body = await response.json()
  signal.throwIfAborted()
  if (api === IP_INFO_API.I5P && body?.code !== 0) throw new Error('I5P lookup failed')
  if (api === IP_INFO_API.IPWHOIS && body?.success !== true)
    throw new Error(text(body?.message) || 'ipwho.is lookup failed')
  const data = api === IP_INFO_API.I5P ? body.data : body
  const address = text(data?.ip)
  if (
    !isAddress(address) ||
    (ip && ipaddr.parse(ip).toNormalizedString() !== ipaddr.parse(address).toNormalizedString())
  ) {
    throw new Error(`${api} returned an invalid or unexpected IP`)
  }
  const location = api === IP_INFO_API.MYIP ? data.location : data
  return {
    ip: address,
    country:
      text(location?.country_name) ||
      text(location?.country) ||
      text(location?.ip_country_code) ||
      text(location?.country_code),
    region: text(location?.province) || text(location?.region),
    city: text(location?.city),
    asn: asn(data.connection?.asn ?? data.asn ?? location?.asn),
    organization:
      api === IP_INFO_API.IPINFO
        ? text(data.isp) || text(data.as_name) || text(data.org)
        : text(data.connection?.org) ||
          text(data.organization) ||
          text(data.asn_organization) ||
          text(location?.isp) ||
          text(data.isp),
    latitude: coordinate(location?.latitude ?? location?.lat, 90),
    longitude: coordinate(location?.longitude ?? location?.lng ?? location?.lon, 180),
  }
}

// Never turn a missing or invalid destination into a public IP probe.
export const getIPInfo = async (
  ip: string,
  api: IP_INFO_API = IPInfoAPI.value,
  signal: AbortSignal = backendSignal.value,
) => {
  if (!ip || !isAddress(ip)) throw new Error('Invalid destination IP')
  const controller = new AbortController()
  const cancel = () => controller.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(cancel, 6000)
  try {
    return await lookup(ip, api, controller.signal)
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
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
      const info = await lookup('', api, controller.signal)
      controller.signal.throwIfAborted()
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
const pending = new Map<string, Probe>()

// The network card and globe can share a probe until the last consumer leaves.
export const getPublicIPInfo = async (api: IP_INFO_API, signal?: AbortSignal) => {
  signal?.throwIfAborted()
  const key = api === IP_INFO_API.MYIP ? api + myIPLanguage() : api
  let request = pending.get(key)
  if (!request || request.controller.signal.aborted) {
    const session = backendSignal.value
    const controller = new AbortController()
    const cancel = () => controller.abort()
    session.addEventListener('abort', cancel, { once: true })
    const promise = probe(api, controller.signal).finally(() => {
      session.removeEventListener('abort', cancel)
      if (pending.get(key)?.controller === controller) pending.delete(key)
    })
    request = { controller, promise, users: 0 }
    pending.set(key, request)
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
