export const DEFAULT_SPEEDTEST_TIMEOUT = 5000

// Mihomo parses single-node timeouts as signed 16-bit milliseconds.
export const normalizeSpeedtestTimeout = (value: unknown) => {
  const ms = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  return typeof ms === 'number' && Number.isInteger(ms) && ms >= 1 && ms <= 32767
    ? ms
    : DEFAULT_SPEEDTEST_TIMEOUT
}
