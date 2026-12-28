import { backendSession } from '@/store/setup'
import type { Config, DNSQuery } from '@/types'
import { ref } from 'vue'
import { driver } from './driver'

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

let request = 0
export const fetchConfigs = async () => {
  const id = ++request
  const session = backendSession
  const result = await driver().config.fetch()
  if (id === request && session === backendSession) configs.value = result
}

export const updateConfigs = async (cfg: Record<string, string | boolean | object | number>) => {
  const session = backendSession
  await driver().config.patch(cfg)
  if (session === backendSession) await fetchConfigs()
}

export const reloadConfigs = () => driver().config.reload()

export const loadConfigs = (config: { path?: string; payload?: string }, force?: boolean) =>
  driver().config.load(config, force)

export const updateGeoData = () => driver().config.updateGeoData()

export const flushFakeIP = () => driver().config.flushFakeIP()

export const flushDNSCache = () => driver().config.flushDNSCache()

export const queryDNS = (params: { name: string; type: string }): Promise<DNSQuery> =>
  driver().config.queryDNS(params)
