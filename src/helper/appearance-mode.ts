export const APPEARANCE_MODES = ['auto', 'light', 'dark'] as const
export type AppearanceMode = (typeof APPEARANCE_MODES)[number]

export const APPEARANCE_MODE_KEY = 'config/appearance-mode'
export const LEGACY_AUTO_THEME_KEY = 'config/auto-theme'

export const resolveAppearanceMode = (
  mode: string | null | undefined,
  legacy: string | null | undefined,
): AppearanceMode => {
  if (mode === 'auto' || mode === 'light' || mode === 'dark') return mode
  return legacy === 'false' ? 'light' : 'auto'
}

// Old backups describe the default slot when automatic switching was disabled.
// A new explicit mode takes precedence, including when both keys are present.
export const normalizeAppearanceSettings = (settings: Record<string, string>) => {
  if (!(APPEARANCE_MODE_KEY in settings) && !(LEGACY_AUTO_THEME_KEY in settings)) return settings
  const normalized = { ...settings }
  normalized[APPEARANCE_MODE_KEY] = resolveAppearanceMode(
    settings[APPEARANCE_MODE_KEY],
    settings[LEGACY_AUTO_THEME_KEY],
  )
  delete normalized[LEGACY_AUTO_THEME_KEY]
  return normalized
}
