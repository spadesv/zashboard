<template>
  <DialogWrapper
    v-if="isReady"
    v-model="modalValue"
    :title="$t('updateConfigs')"
  >
    <div class="flex flex-col gap-4 p-2">
      <SegmentedControl
        v-model="source"
        class="config-source"
        block
        :aria-label="$t('updateConfigs')"
        :options="[
          { value: 'path', label: $t('configFilePath') },
          { value: 'payload', label: $t('configPayload') },
        ]"
      />

      <input
        v-if="source === 'path'"
        v-model="configPath"
        class="input input-bordered input-sm w-full"
        type="text"
        :aria-label="$t('configFilePath')"
        :placeholder="$t('configFilePathPlaceholder')"
      />
      <textarea
        v-else
        v-model="configPayload"
        class="textarea textarea-bordered w-full font-mono text-xs"
        rows="10"
        :aria-label="$t('configPayload')"
        :placeholder="$t('configPayloadPlaceholder')"
      ></textarea>

      <div class="setting-item">
        <label class="label cursor-pointer gap-2">
          <span class="text-sm">{{ $t('forceUpdate') }}</span>
          <input
            class="toggle"
            type="checkbox"
            v-model="forceUpdate"
          />
        </label>
      </div>

      <div class="dialog-actions contents">
        <button
          class="btn btn-primary btn-sm w-full"
          :disabled="!canSubmit"
          @click="handleUpdateConfigs"
        >
          <span
            v-if="isUpdating"
            class="loading loading-spinner loading-md"
          ></span>
          {{ $t('updateConfigs') }}
        </button>
      </div>
    </div>
  </DialogWrapper>
</template>

<script setup lang="ts">
import { backendSignal } from '@/store/setup'
import { fetchConfigs, loadConfigs } from '@/assembly/config'
import { notifyActionPending, showNotification } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { fetchProxies } from '@/assembly/proxies'
import { fetchRules } from '@/assembly/rules'
import { computed, onMounted, ref } from 'vue'
import DialogWrapper from '../../common/DialogWrapper.vue'
import SegmentedControl from '../../common/SegmentedControl.vue'

const signal = backendSignal.value
const modalValue = defineModel<boolean>()

const isReady = ref(false)
onMounted(() => {
  isReady.value = true
})

const source = ref('path')
const configPath = ref('')
const configPayload = ref('')
const activeDraft = computed(() =>
  source.value === 'path' ? configPath.value : configPayload.value,
)
const forceUpdate = ref(false)
const isUpdating = ref(false)
const canSubmit = computed(() => !isUpdating.value && activeDraft.value.trim().length > 0)

const reloadAll = () => {
  fetchConfigs().catch(notifyRequestError)
  fetchRules().catch(notifyRequestError)
  fetchProxies().catch(notifyRequestError)
}

const handleUpdateConfigs = async () => {
  if (signal.aborted || !canSubmit.value) return
  isUpdating.value = true
  const notifyKey = notifyActionPending('updateConfigs')
  try {
    await loadConfigs({ [source.value]: activeDraft.value }, forceUpdate.value)
    if (signal.aborted) return
    reloadAll()
    modalValue.value = false
    showNotification({
      key: notifyKey,
      content: 'updateConfigsSuccess',
      type: 'alert-success',
    })
  } catch (e) {
    if (!signal.aborted) notifyRequestError(e, notifyKey)
  } finally {
    isUpdating.value = false
  }
}
</script>

<style scoped>
@media (width < 380px) {
  .config-source :deep([role='tab']) {
    padding-inline: 0.25rem;
  }
}
</style>
