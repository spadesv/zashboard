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
      <div
        class="min-h-0 overflow-y-auto overscroll-contain"
        :class="{ 'pr-1': !confirmDialogState.copyUrl }"
      >
        <p
          v-if="!confirmDialogState.copyUrl"
          class="text-sm break-all whitespace-pre-wrap"
        >
          {{ confirmDialogState.message }}
        </p>
        <div
          v-else
          class="bg-base-200 flex min-w-0 items-center gap-2 rounded-[var(--detail-radius,var(--radius-xl))] py-2 pr-1 pl-2"
          dir="ltr"
        >
          <!-- GitHub mark from Primer Octicons. -->
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="size-[20px] shrink-0 fill-[light-dark(black,white)]"
            aria-hidden="true"
            viewBox="0 0 24 24"
          >
            <path
              d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943"
            />
          </svg>
          <span
            class="source-address flex min-w-0 flex-1 whitespace-nowrap"
            :title="confirmDialogState.copyUrl"
          >
            <span
              v-for="(part, index) in sourceParts"
              :key="index"
              :class="index === 0 ? 'min-w-0 truncate' : 'shrink-0'"
              >{{ part }}</span
            >
          </span>
          <button
            class="copy-feedback-button"
            type="button"
            :aria-label="$t(copied ? 'copySuccess' : 'copy')"
            :title="$t(copied ? 'copySuccess' : 'copy')"
            @click="copySource"
          >
            <CopyFeedbackIcon :copied="copied" />
          </button>
          <span
            class="sr-only"
            aria-live="polite"
            >{{ copied ? $t('copySuccess') : '' }}</span
          >
        </div>
        <i18n-t
          v-if="confirmDialogState.copyUrl"
          :keypath="confirmDialogState.message"
          scope="global"
          tag="p"
          class="source-credit mt-3 text-center text-[13px] leading-[20px]"
        >
          <template #github>
            <a
              href="https://github.com/spadesv/zashboard"
              target="_blank"
              rel="noopener noreferrer"
              class="link link-primary text-primary"
              >GitHub</a
            >
          </template>
        </i18n-t>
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
      <div class="confirm-actions flex shrink-0 items-center justify-end gap-2">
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
          v-if="!confirmDialogState.informationOnly"
          class="btn btn-sm"
          @click="handleCancel"
        >
          {{ confirmDialogState.cancelText || $t('cancel') }}
        </button>
        <button
          :class="[
            'btn btn-sm',
            confirmDialogState.confirmButtonClass || 'btn-primary',
            confirmDialogState.copyUrl &&
              (isDrawer ? 'col-span-full w-[144px] justify-self-center' : 'h-[32px] w-[112px]'),
          ]"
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
import { useCopyFeedback } from '@/composables/use-copy-feedback'
import { confirmDialogState, resolveConfirmDialog } from '@/helper/confirm-dialog'
import { computed, onMounted, ref, watch } from 'vue'
import CopyFeedbackIcon from './CopyFeedbackIcon.vue'
import DialogWrapper from './DialogWrapper.vue'

const sourceParts = computed(() => {
  const url = confirmDialogState.value?.copyUrl ?? ''
  const split = url.lastIndexOf('/')
  return split > url.indexOf('://') + 2 ? [url.slice(0, split), url.slice(split)] : [url]
})

const { copied, copy, resetCopy } = useCopyFeedback()
const copySource = () => {
  const url = confirmDialogState.value?.copyUrl
  if (url) return copy(() => url)
}

const mobileUpgrade = computed(() => isDrawer.value && confirmDialogState.value?.upgrade)
const isReady = ref(false)
const checked = ref(false)

onMounted(() => {
  isReady.value = true
})

watch(confirmDialogState, () => {
  checked.value = false
  resetCopy()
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

<style scoped>
.source-credit {
  color: var(--muted-text, color-mix(in srgb, var(--color-base-content) 70%, transparent));
}
.source-address {
  font-family: 'Fira Sans', system-ui, sans-serif;
  font-weight: 400;
  font-size: 14px;
  line-height: 20px;
}
</style>
