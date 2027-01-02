import { readonly, ref } from 'vue'

export type ConfirmDialogOptions = {
  signal?: AbortSignal
  title?: string
  message: string
  copyUrl?: string
  informationOnly?: boolean
  link?: {
    text: string
    url: string
  }
  upgrade?: boolean
  confirmText?: string
  cancelText?: string
  confirmButtonClass?: string
  checkboxText?: string
}

export type ConfirmDialogResult = {
  confirmed: boolean
  checked: boolean
  action: ConfirmDialogAction
}

export type ConfirmDialogAction = 'confirm' | 'cancel' | 'dismiss'

type ConfirmDialogRequest = ConfirmDialogOptions & {
  resolve: (value: ConfirmDialogResult) => void
}

const activeConfirmDialog = ref<ConfirmDialogRequest>()
const confirmDialogQueue: ConfirmDialogRequest[] = []

const showNextConfirmDialog = () => {
  if (activeConfirmDialog.value || confirmDialogQueue.length === 0) return

  activeConfirmDialog.value = confirmDialogQueue.shift()
}

export const confirmDialogState = readonly(activeConfirmDialog)

export const showConfirmDialog = (options: ConfirmDialogOptions) => {
  return new Promise<ConfirmDialogResult>((resolve) => {
    const cancel = () => {
      if (
        activeConfirmDialog.value?.signal === options.signal &&
        activeConfirmDialog.value?.resolve === finish
      ) {
        resolveConfirmDialog('dismiss')
        return
      }
      const index = confirmDialogQueue.findIndex((item) => item.resolve === finish)
      if (index >= 0) confirmDialogQueue.splice(index, 1)
      finish({ confirmed: false, checked: false, action: 'dismiss' })
    }
    const finish = (result: ConfirmDialogResult) => {
      options.signal?.removeEventListener('abort', cancel)
      resolve(result)
    }
    if (options.signal?.aborted) return cancel()
    options.signal?.addEventListener('abort', cancel)
    confirmDialogQueue.push({ ...options, resolve: finish })
    showNextConfirmDialog()
  })
}

export const resolveConfirmDialog = (action: ConfirmDialogAction, checked = false) => {
  const currentConfirmDialog = activeConfirmDialog.value
  if (!currentConfirmDialog) return

  activeConfirmDialog.value = undefined
  currentConfirmDialog.resolve({ confirmed: action === 'confirm', checked, action })
  showNextConfirmDialog()
}
