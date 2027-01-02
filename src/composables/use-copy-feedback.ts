import { copyToClipboard } from '@/helper/clipboard'
import { showNotification } from '@/helper/notification'
import { onUnmounted, ref } from 'vue'

export const useCopyFeedback = () => {
  const copied = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let request = 0
  const resetCopy = () => {
    request++
    clearTimeout(timer)
    copied.value = false
  }

  const copy = async (getText: () => string) => {
    const current = ++request
    try {
      await copyToClipboard(getText())
      if (current !== request) return
      clearTimeout(timer)
      copied.value = true
      timer = setTimeout(() => {
        copied.value = false
      }, 1500)
    } catch {
      if (current !== request) return
      resetCopy()
      showNotification({ content: 'copyFailed', type: 'alert-error' })
    }
  }

  onUnmounted(resetCopy)
  return { copied, copy, resetCopy }
}
