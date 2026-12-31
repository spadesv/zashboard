export const copyToClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Plain HTTP on a LAN may not expose the Clipboard API.
    const input = document.createElement('textarea')
    input.value = text
    input.readOnly = true
    input.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    const previous = document.activeElement
    document.body.appendChild(input)
    try {
      input.select()
      input.setSelectionRange(0, text.length)
      if (!document.execCommand('copy')) throw new Error('Copy failed')
    } finally {
      input.remove()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }
}
