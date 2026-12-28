const CACHE_DURATION = 1000 * 60 * 60

interface CacheEntry<T> {
  timestamp: number
  version: string
  data: T
}

export const fetchWithLocalCache = async <T extends { tag_name: string }>(
  url: string,
  version: string,
): Promise<T> => {
  const cacheKey = 'cache/' + url
  let raw: string | null = null
  try {
    raw = localStorage.getItem(cacheKey)
  } catch {
    // Storage may be unavailable.
  }
  if (raw !== null) {
    try {
      const cache: CacheEntry<T> = JSON.parse(raw)
      const age = Date.now() - cache.timestamp
      if (
        Number.isFinite(cache.timestamp) &&
        age >= 0 &&
        age < CACHE_DURATION &&
        cache.version === version &&
        typeof cache.data?.tag_name === 'string' &&
        cache.data.tag_name
      )
        return cache.data
    } catch {
      // Discard malformed entries below.
    }
    try {
      localStorage.removeItem(cacheKey)
    } catch {}
  }

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!response.ok) {
    throw new Error(`Fetch failed: ${response.status} ${response.statusText}`)
  }

  const data: T = await response.json()
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({ timestamp: Date.now(), version, data } satisfies CacheEntry<T>),
    )
  } catch {
    // A full cache must not discard a successful update check.
  }
  return data
}
