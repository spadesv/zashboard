import { backendSession } from '@/store/setup'
import type { Config, DNSQuery } from '@/types'
import { ref } from 'vue'
import { driver, type ConfigDriver } from './driver'

export const defaultConfig: Config = {
  port: 0,
  'socks-port': 0,
  'redir-port': 0,
  'tproxy-port': 0,
  'mixed-port': 0,
  'allow-lan': false,
  'bind-address': '',
  mode: '',
  'mode-list': [],
  modes: [],
  'log-level': '',
  ipv6: false,
  tun: {
    enable: false,
    stack: '',
  },
}

export const configs = ref<Config>({ ...defaultConfig })

let latest: { session: number; promise: Promise<void> } | undefined

export const fetchConfigs = () => {
  const session = backendSession
  const promise = driver()
    .config.fetch()
    .then((result) => {
      if (latest?.promise === promise && session === backendSession) configs.value = result
    })
  latest = { session, promise }
  return promise
}

export const waitForConfigs = async () => {
  const session = backendSession
  while (session === backendSession) {
    const promise = latest?.session === session ? latest.promise : fetchConfigs()
    try {
      await promise
    } catch {
      if (latest?.promise !== promise) continue
      latest = undefined
      return false
    }
    if (latest?.promise === promise) return true
  }
  return false
}

type ConfigPatch = Parameters<ConfigDriver['patch']>[0]
let pendingWrite: { session: number; done: Promise<void> } | undefined

// Serialize writes and readbacks within a session, without blocking a new backend.
export const updateConfigs = (patch: ConfigPatch) => {
  const session = backendSession
  const write = async () => {
    if (session !== backendSession) return
    const tun = patch.tun
    if (typeof tun === 'object' && 'stack' in tun) {
      // Mihomo treats a missing tun.enable as false.
      const { tun: current } = await driver().config.fetch()
      if (session !== backendSession) return
      if (typeof current?.enable !== 'boolean') throw new Error('Missing tun.enable')
      patch = { ...patch, tun: { ...tun, enable: current.enable } }
    }
    try {
      await driver().config.patch(patch)
    } finally {
      // A timed-out write may have reached the core.
      if (session === backendSession) await fetchConfigs()
    }
  }
  const previous = pendingWrite?.session === session ? pendingWrite.done : Promise.resolve()
  const done = previous.then(write).catch((error) => {
    if (session === backendSession) throw error
  })
  pendingWrite = { session, done: done.catch(() => {}) }
  return done
}

export const reloadConfigs = () => driver().config.reload()

export const loadConfigs = (config: { path?: string; payload?: string }, force?: boolean) =>
  driver().config.load(config, force)

export const updateGeoData = () => driver().config.updateGeoData()

export const flushFakeIP = () => driver().config.flushFakeIP()

export const flushDNSCache = () => driver().config.flushDNSCache()

export const queryDNS = (params: { name: string; type: string }): Promise<DNSQuery> =>
  driver().config.queryDNS(params)
