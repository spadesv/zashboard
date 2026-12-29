const getLatencyFromUrlAPI = (url: string, signal?: AbortSignal) => {
  return new Promise<number>((resolve) => {
    if (signal?.aborted) {
      resolve(0)
      return
    }
    const startTime = performance.now()
    const img = document.createElement('img')
    let done = false
    const finish = (value: number) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      img.onload = img.onerror = null
      img.removeAttribute('src')
      img.remove()
      resolve(value)
    }
    const abort = () => finish(0)
    const timer = setTimeout(abort, 8000)
    signal?.addEventListener('abort', abort, { once: true })
    img.style.display = 'none'
    img.onload = () => finish(performance.now() - startTime)
    img.onerror = abort
    img.src = url + '?_=' + Date.now()
    document.body.appendChild(img)
  })
}

export const getCloudflareLatencyAPI = (signal?: AbortSignal) => {
  return getLatencyFromUrlAPI('https://www.cloudflare.com/favicon.ico', signal)
}

export const getYouTubeLatencyAPI = (signal?: AbortSignal) => {
  return getLatencyFromUrlAPI('https://yt3.ggpht.com/favicon.ico', signal)
}

export const getGithubLatencyAPI = (signal?: AbortSignal) => {
  return getLatencyFromUrlAPI('https://github.githubassets.com/favicon.ico', signal)
}

export const getBaiduLatencyAPI = (signal?: AbortSignal) => {
  return getLatencyFromUrlAPI('https://www.baidu.com/favicon.ico', signal)
}
