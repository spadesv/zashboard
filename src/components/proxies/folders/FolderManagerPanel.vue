<template>
  <DialogWrapper
    v-model="folderManagerOpen"
    :title="$t('folder_manage')"
    no-padding
    box-class="max-w-xl"
  >
    <FolderManagerContent />
  </DialogWrapper>
</template>

<script setup lang="ts">
import { folderManagerOpen } from '@/store/proxy-folders'
import { onBeforeUnmount } from 'vue'
import DialogWrapper from '../../common/DialogWrapper.vue'
import FolderManagerContent from './FolderManagerContent.vue'

onBeforeUnmount(() => {
  folderManagerOpen.value = false
})
</script>
