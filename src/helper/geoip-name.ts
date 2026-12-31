let traditionalRegions: Intl.DisplayNames | undefined

export const geoIPName = (names: unknown, locale: string, countryCode?: string) => {
  const values = (names ?? {}) as Record<string, string | undefined>
  if (locale === 'zh-TW') {
    const traditional = values['zh-TW'] || values['zh-Hant'] || values['zh-Hant-TW']
    if (traditional) return traditional

    // MMDB often has only simplified Chinese. Use the region code where available.
    if (countryCode && /^[a-z]{2}$/i.test(countryCode) && typeof Intl.DisplayNames === 'function') {
      traditionalRegions ??= new Intl.DisplayNames('zh-TW', { type: 'region', fallback: 'none' })
      return traditionalRegions.of(countryCode.toUpperCase()) || values.en || ''
    }
    return values.en || ''
  }

  const language = locale.split('-')[0]
  return values[locale] || values[language] || values.en || ''
}
