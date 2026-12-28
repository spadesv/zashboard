import * as THREE from 'three/webgpu'
import type { EarthRenderEndpoint, EarthRenderSnapshot } from './renderer-types'
import type { EarthHostTraffic, EarthRoute } from './types'

// Rank only after direct and proxied traffic have reached the same endpoint.
const topHosts = (hosts: EarthHostTraffic[]) => {
  const totals = new Map<string, EarthHostTraffic>()
  for (const item of hosts) {
    const key = item.host.toLowerCase()
    const total = totals.get(key)
    if (total) total.downloaded += item.downloaded
    else totals.set(key, { ...item })
  }
  return [...totals.values()].sort((a, b) => b.downloaded - a.downloaded).slice(0, 5)
}

const cloneRoute = (route: EarthRoute): EarthRoute => ({
  ...route,
  path: route.path.map((point) => ({ ...point })),
  hosts: route.hosts,
})

export const createEarthRenderSnapshot = (incomingRoutes: readonly EarthRoute[]) => {
  const routes = incomingRoutes
    .map(cloneRoute)
    .sort((left, right) => left.key.localeCompare(right.key))
  const signature = routes
    .map(({ direct, key }) => `${key}:${direct ? 'direct' : 'proxy'}`)
    .sort()
    .join('|')
  const endpoints = new Map<string, EarthRenderEndpoint>()

  for (const route of routes) {
    for (const point of route.path) {
      const key = `${point.role}:${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`
      const existing = endpoints.get(key)

      if (existing) {
        existing.direct &&= route.direct
        existing.connections += route.connections
        if (point.role === 'destination') {
          existing.topHosts = existing.topHosts.concat(route.hosts)
        }
      } else {
        endpoints.set(key, {
          key,
          direct: route.direct,
          city: point.city,
          country: point.country,
          role: point.role,
          connections: route.connections,
          topHosts: point.role === 'destination' ? route.hosts : [],
          latitude: point.latitude,
          longitude: point.longitude,
          position: new THREE.Vector3(),
        })
      }
    }
  }

  for (const endpoint of endpoints.values()) endpoint.topHosts = topHosts(endpoint.topHosts)

  return {
    signature,
    routes,
    endpoints: [...endpoints.values()],
  } satisfies EarthRenderSnapshot
}
