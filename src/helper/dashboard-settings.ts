import { IP_INFO_API, themeLabels, type THEME } from '@/constant'
import { normalizeAppearanceSettings } from './appearance-mode'
import { normalizeSpeedtestTimeout } from './speedtest-timeout'

type Settings = Record<string, string>

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isString = (value: unknown) => typeof value === 'string'
const isBoolean = (value: unknown) => typeof value === 'boolean'
const strings = (value: unknown) => Array.isArray(value) && value.every(isString)
const records = (valid: (item: Record<string, unknown>) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.every((item) => isObject(item) && valid(item))
const dictionary = (valid: (item: unknown) => boolean) => (value: unknown) =>
  isObject(value) && Object.values(value).every(valid)
const sorting = records(({ id, desc }) => isString(id) && isBoolean(desc))
const folderRules = records((rule) =>
  rule.type === 'auto'
    ? ['nodeOnly', 'hasGroup'].includes(String(rule.value))
    : (rule.type === 'regex' || rule.type === 'excludeRegex') && isString(rule.pattern),
)
const folders = records(
  (item) =>
    isString(item.id) &&
    isString(item.name) &&
    Number.isFinite(item.order) &&
    folderRules(item.rules) &&
    strings(item.manualIncludes),
)

// Backups contain localStorage strings, including serialized collections.
const structures: Record<string, (value: unknown) => boolean> = {
  'overview-card-order': records(({ card, visible }) => isString(card) && isBoolean(visible)),
  'custom-themes': records(
    (theme) =>
      isString(theme.name) &&
      Object.entries(theme).every(
        ([key, value]) =>
          isString(value) || ((key === 'default' || key === 'prefersdark') && isBoolean(value)),
      ),
  ),
  'source-ip-label-list': records(
    ({ key, label, scope }) =>
      isString(key) && isString(label) && (scope === undefined || strings(scope)),
  ),
  'icon-reflect-list': records(({ name, icon }) => isString(name) && isString(icon)),
  'group-test-urls': records(({ name, url }) => isString(name) && isString(url)),
  'proxy-folders': (value) =>
    isObject(value) &&
    folders(value.folders) &&
    (value.activeId === undefined || isString(value.activeId)) &&
    (value.seeded === undefined || isBoolean(value.seeded)),
  'settings-menu-order': strings,
  'keyboard-shortcuts': dictionary(isString),
  'hidden-settings-items': dictionary(isBoolean),
  'hidden-group-map': dictionary(isBoolean),
  'connection-table-columns': strings,
  'connection-card-lines': (value) => Array.isArray(value) && value.every(strings),
  'table-column-width': dictionary(Number.isFinite),
  'table-column-pinning': dictionary(strings),
  'table-expanded': (value) => value === true || dictionary(isBoolean)(value),
  'table-grouping': strings,
  'table-sorting': sorting,
  'rules-table-sorting': sorting,
  'rule-providers-table-sorting': sorting,
  'logs-table-sorting': sorting,
}

export const isDashboardSettings = (data: unknown): data is Settings => {
  if (!isObject(data) || !Object.keys(data).length) return false
  return Object.entries(data).every(([key, value]) => {
    if (!/^config\/[^/]+$/.test(key) || !isString(value)) return false
    const name = key.slice(7)
    if (!Object.hasOwn(structures, name)) return true
    try {
      return structures[name](JSON.parse(value))
    } catch {
      return false
    }
  })
}

export const ipSourceDefaults = {
  'config/ip-check-primary-api': IP_INFO_API.MYIP,
  'config/ip-check-secondary-api': IP_INFO_API.I5P,
  'config/earth-ip-info-api': IP_INFO_API.MYIP,
  'config/geoip-info-api': IP_INFO_API.I5P,
}

export type IPSourceKey = keyof typeof ipSourceDefaults

export const normalizeIPSource = (key: IPSourceKey, value: string): IP_INFO_API => {
  if (value === 'ip.sb' || (key === 'config/earth-ip-info-api' && value === 'global'))
    return IP_INFO_API.IPINFO
  if (value === 'ipapi.is') return IP_INFO_API.I5P
  const source = value === 'ipip.net' ? IP_INFO_API.MYIP : value
  if (key === 'config/geoip-info-api' && source === IP_INFO_API.MYIP) return IP_INFO_API.I5P
  return Object.values(IP_INFO_API).find((api) => api === source) ?? ipSourceDefaults[key]
}

const legacyDark = new Set([
  'dark-apple',
  'dark-neutral',
  'dark-monet',
  'dark-daisyui5',
  'halloween',
  'forest',
  'dracula',
  'night',
  'dim',
  'sunset',
  'abyss',
  'black',
  'business',
])
const legacyLight = new Set([
  'light-neutral',
  'light-monet',
  'lofi',
  'wireframe',
  'nord',
  'cupcake',
])

// Keep existing names in backups. Only a conflicting built-in needs an explicit choice.
export const availableCustomThemes = (themes: THEME[]) => {
  if (!Array.isArray(themes)) return []
  const valid = themes.filter((t) => typeof t?.name === 'string' && t.name.trim())
  const names = new Set(valid.map((t) => t.name))
  const unique = (key: string) => {
    while (names.has(key)) key = '_' + key
    names.add(key)
    return key
  }
  return valid.map((definition) => {
    const { name } = definition
    const conflict = Object.hasOwn(themeLabels, name)
    return {
      definition,
      value: conflict ? unique('custom:' + name) : name,
      builtin: conflict ? unique('builtin:' + name) : undefined,
    }
  })
}

type CustomOptions = ReturnType<typeof availableCustomThemes>

const parseStoredCustomThemes = (raw: string | null): CustomOptions => {
  try {
    return availableCustomThemes(JSON.parse(raw || '[]'))
  } catch {
    // A damaged local theme collection must not block an otherwise valid import.
    return []
  }
}

export const isLegacyTheme = (value: string) => legacyDark.has(value) || legacyLight.has(value)

export const normalizeTheme = (
  value: string,
  fallback: 'light' | 'dark',
  themes: CustomOptions,
) => {
  const custom = themes.find((t) => t.definition.name === value)
  if (custom) return custom.value
  const explicit = themes.find((t) => t.builtin === value)
  if (explicit) return explicit.definition.name
  if (Object.hasOwn(themeLabels, value)) return value
  if (legacyDark.has(value)) return 'dark'
  if (legacyLight.has(value)) return 'light'
  return fallback
}

export const themeStorageValue = (value: string, themes: CustomOptions) =>
  themes.find((t) => t.value === value)?.definition.name ??
  themes.find((t) => t.definition.name === value)?.builtin ??
  value

const normalizeSetting = (key: string, value: string) => {
  if (key === 'config/speedtest-timeout') return String(normalizeSpeedtestTimeout(value))
  if (Object.hasOwn(ipSourceDefaults, key)) return normalizeIPSource(key as IPSourceKey, value)
  return value
}

export const applyDashboardSettingsToStorage = (settings: unknown) => {
  if (!isDashboardSettings(settings)) throw new Error('Invalid dashboard settings')
  const previous = new Map<string, string | null>()
  try {
    // Publish custom definitions before their selections in other tabs.
    const custom = 'config/custom-themes'
    const entries = Object.entries(normalizeAppearanceSettings(settings))
    const index = entries.findIndex(([key]) => key === custom)
    if (index > 0) entries.unshift(...entries.splice(index, 1))
    for (const [key, raw] of entries) {
      let value = normalizeSetting(key, raw)
      if (key === 'config/default-theme' || key === 'config/dark-theme') {
        const themes = parseStoredCustomThemes(localStorage.getItem(custom))
        value = themeStorageValue(
          normalizeTheme(raw, key === 'config/default-theme' ? 'light' : 'dark', themes),
          themes,
        )
      }
      const old = localStorage.getItem(key)
      if (old === value) continue
      localStorage.setItem(key, value)
      previous.set(key, old)
    }
  } catch (error) {
    // Undo a partial import if storage fills up.
    for (const [key, value] of [...previous].reverse()) {
      if (value === null) localStorage.removeItem(key)
      else localStorage.setItem(key, value)
    }
    throw error
  }
}
