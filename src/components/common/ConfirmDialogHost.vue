<template>
  <DialogWrapper
    v-if="isReady"
    :model-value="!!confirmDialogState"
    :title="confirmDialogState?.title"
    box-class="max-w-lg"
    @update:model-value="handleModelValue"
    @enter="handleConfirm"
  >
    <div
      v-if="confirmDialogState"
      class="dialog-confirm flex max-h-[65dvh] min-h-0 flex-col gap-4 p-2 max-md:max-h-[50dvh]"
    >
      <div class="min-h-0 overflow-y-auto overscroll-contain pr-1">
        <p class="text-sm break-all whitespace-pre-wrap">
          {{ confirmDialogState.message }}
        </p>
        <div
          v-if="confirmDialogState.copyUrl"
          class="bg-base-200 mt-3 flex min-w-0 items-center rounded-lg py-1 pr-1 pl-3"
        >
          <span
            class="flex min-w-0 flex-1 text-sm"
            dir="ltr"
            :title="confirmDialogState.copyUrl"
          >
            <span class="truncate">{{ confirmDialogState.copyUrl.slice(0, -17) }}</span
            ><span class="shrink-0">{{ confirmDialogState.copyUrl.slice(-17) }}</span>
          </span>
          <button
            class="btn btn-ghost btn-circle btn-sm ml-1"
            type="button"
            :aria-label="$t('copy')"
            @click="copyUrl(confirmDialogState.copyUrl)"
          >
            <ClipboardDocumentIcon class="h-4 w-4" />
          </button>
        </div>
        <a
          v-if="confirmDialogState.link"
          class="link link-primary mt-2 inline-block text-sm"
          :href="confirmDialogState.link.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ confirmDialogState.link.text }}
        </a>
      </div>
      <div
        class="flex shrink-0 items-center justify-end gap-2"
        :class="mobileUpgrade && '[&>button]:h-[44px] [&>button]:min-w-0 [&>button]:flex-1'"
      >
        <label
          v-if="confirmDialogState.checkboxText"
          class="mr-auto flex cursor-pointer items-center gap-2 text-sm"
        >
          <input
            v-model="checked"
            type="checkbox"
            class="checkbox checkbox-sm"
          />
          {{ confirmDialogState.checkboxText }}
        </label>
        <button
          class="btn btn-sm"
          @click="handleCancel"
        >
          {{ confirmDialogState.cancelText || $t('cancel') }}
        </button>
        <button
          :class="['btn btn-sm', confirmDialogState.confirmButtonClass || 'btn-primary']"
          @click="handleConfirm"
        >
          {{
            mobileUpgrade ? $t('confirmUpgrade') : confirmDialogState.confirmText || $t('confirm')
          }}
        </button>
      </div>
    </div>
  </DialogWrapper>
</template>

<script setup lang="ts">
import { isDrawer } from '@/composables/use-dialog-state'
import { confirmDialogState, resolveConfirmDialog } from '@/helper/confirm-dialog'
import { showNotification } from '@/helper/notification'
import { ClipboardDocumentIcon } from '@heroicons/vue/24/outline'
import { computed, onMounted, ref, watch } from 'vue'
import DialogWrapper from './DialogWrapper.vue'

const copyUrl = async (url: string) => {
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    // Plain HTTP on a LAN may not expose the Clipboard API.
    const input = document.createElement('textarea')
    input.value = url
    input.readOnly = true
    input.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    const previous = document.activeElement
    document.body.appendChild(input)
    try {
      input.select()
      input.setSelectionRange(0, url.length)
      if (!document.execCommand('copy')) throw new Error('Copy failed')
    } catch {
      showNotification({ content: 'copyFailed', type: 'alert-error' })
      return
    } finally {
      input.remove()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }
  showNotification({ content: 'copySuccess', type: 'alert-success' })
}

const mobileUpgrade = computed(() => isDrawer.value && confirmDialogState.value?.upgrade)
const isReady = ref(false)
const checked = ref(false)

onMounted(() => {
  isReady.value = true
})

watch(confirmDialogState, () => {
  checked.value = false
})

const handleModelValue = (value: boolean | undefined) => {
  if (value) return

  resolveConfirmDialog('dismiss', checked.value)
}

const handleCancel = () => {
  resolveConfirmDialog('cancel', checked.value)
}

const handleConfirm = () => {
  resolveConfirmDialog('confirm', checked.value)
}
</script>
