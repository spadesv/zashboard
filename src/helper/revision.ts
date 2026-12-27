const parseRevision = (value: unknown) => {
  if (typeof value !== 'string') return
  const parts = /^v?(\d+)\.(\d+)\.(\d+)-r(\d+)$/.exec(value)?.slice(1).map(Number)
  return parts?.every(Number.isSafeInteger) ? parts : undefined
}

export const isNewerRevision = (current: string, candidate: unknown) => {
  const local = parseRevision(current)
  const remote = parseRevision(candidate)
  if (!local || !remote) return false
  for (const [i, part] of remote.entries()) {
    if (part !== local[i]) return part > local[i]!
  }
  return false
}

export const isNewerStableCore = (current: string, tag: unknown) => {
  const parse = (value: unknown) =>
    typeof value === 'string'
      ? /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value)?.slice(1).map(Number)
      : undefined
  const local = parse(current)
  const remote = parse(tag)
  if (!local?.every(Number.isSafeInteger) || !remote?.every(Number.isSafeInteger)) return false
  for (const [i, part] of remote.entries()) {
    if (part !== local[i]) return part > local[i]!
  }
  return false
}
