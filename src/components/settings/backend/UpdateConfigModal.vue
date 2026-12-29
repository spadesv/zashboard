<template>
  <DialogWrapper
    v-if="isReady"
    v-model="modalValue"
    :title="$t('updateConfigs')"
  >
    <div class="flex flex-col gap-4 p-2">
      <div class="flex flex-col gap-2">
        <label class="text-sm">{{ $t('configFilePath') }}</label>
        <input
          class="input input-bordered input-sm w-full"
          type="text"
          v-model="configPath"
          :placeholder="$t('configFilePathPlaceholder')"
        />
      </div>

      <div class="divider my-0">{{ $t('or') }}</div>

      <div class="flex flex-col gap-2">
        <label class="text-sm">{{ $t('configPayload') }}</label>
        <textarea
          class="textarea textarea-bordered w-full font-mono text-xs"
          rows="10"
          v-model="configPayload"
          :placeholder="$t('configPayloadPlaceholder')"
        ></textarea>
      </div>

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
          :disabled="isUpdating || (!configPath && !configPayload)"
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
import { loadConfigs } from '@/assembly/config'
import { notifyActionPending, showNotification } from '@/helper/notification'
import { notifyRequestError } from '@/helper/request-error'
import { fetchConfigs } from '@/assembly/config'
import { fetchProxies } from '@/assembly/proxies'
import { fetchRules } from '@/assembly/rules'
import { onMounted, ref } from 'vue'
import DialogWrapper from '../../common/DialogWrapper.vue'

const signal = backendSignal.value
const modalValue = defineModel<boolean>()

const isReady = ref(false)
onMounted(() => {
  isReady.value = true
})

const configPath = ref('')
const configPayload = ref('')
const forceUpdate = ref(false)
const isUpdating = ref(false)

const reloadAll = () => {
  fetchConfigs().catch(notifyRequestError)
  fetchRules().catch(notifyRequestError)
  fetchProxies().catch(notifyRequestError)
}

const handleUpdateConfigs = async () => {
  if (signal.aborted || isUpdating.value) return
  isUpdating.value = true
  const notifyKey = notifyActionPending('updateConfigs')
  try {
    await loadConfigs({ path: configPath.value, payload: configPayload.value }, forceUpdate.value)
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
