<template>
  <div
    class="mobile-topbar bg-base-100 overlay-glass fixed top-0 right-0 left-0 z-30 pt-[env(safe-area-inset-top,0px)] shadow-xs backdrop-blur-xl"
    :class="[
      isMiddleScreen ? 'fixed' : 'sticky',
      { 'md:bg-base-100/50': !solid, 'mobile-topbar-joined': solid },
    ]"
    ref="ctrlsBarRef"
  >
    <slot></slot>
  </div>
</template>
<script lang="ts" setup>
import { ctrlsBottom } from '@/helper/padding-views'
import { isMiddleScreen } from '@/helper/utils'
import { useElementBounding } from '@vueuse/core'
import { onUnmounted, ref, watch } from 'vue'

defineProps<{
  solid?: boolean
}>()

const ctrlsBarRef = ref<HTMLDivElement | null>(null)
const { bottom: ctrlsBarBottom } = useElementBounding(ctrlsBarRef, { updateTiming: 'next-frame' })

watch(
  ctrlsBarBottom,
  () => {
    ctrlsBottom.value = ctrlsBarBottom.value
  },
  { immediate: true },
)

onUnmounted(() => {
  ctrlsBottom.value = 0
})
</script>

<style>
.filter-grid {
  display: grid;
  grid-template-columns: minmax(0, 10rem) var(--sort-width, 0px) minmax(max-content, 1fr);
  row-gap: 0.5rem;
}

.filter-grid .join {
  display: grid;
  grid-template-columns: subgrid;
}

.filter-grid:has(.filter-sort) {
  --sort-width: 2.5rem;
}

.filter-sort {
  grid-column: 1 / 3;
}

.filter-sort .btn {
  width: var(--sort-width);
}

.filter-sort .select {
  width: 100%;
}

.filter-search {
  grid-column: 1 / -1;
}

.filter-search > :last-child {
  grid-column: 2 / -1;
}

.page-tools .filter-join {
  border-radius: var(--control-radius, var(--radius-field));
}

.page-tools .filter-join > :first-child {
  border-radius: inherit;
  border-start-end-radius: 0;
  border-end-end-radius: 0;
}

.page-tools .filter-join :is(.input, .btn.join-item) {
  border-radius: 0 var(--control-radius, var(--radius-field))
    var(--control-radius, var(--radius-field)) 0;
}

.page-tools .filter-join:focus-within {
  outline: 1px solid var(--color-primary);
  outline-offset: -1px;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 16%, transparent);
}

.page-tools .filter-join :is(.input, .select):focus-within {
  box-shadow: none;
  z-index: 1;
}

.page-tools:has(> .filter-grid) {
  container-type: inline-size;
}

/* Keep the two selects on the same grid when enlarged text needs another row. */
@container (width < 20rem) {
  .filter-grid {
    grid-template-columns: 38% var(--sort-width, 0px) minmax(0, 1fr);
  }

  .filter-grid > .filter-actions {
    grid-column: 1 / -1;
    margin-inline-start: 0;
  }
}

@media (width < 360px) {
  .filter-grid .select {
    padding-inline: 8px 22px;
    background-position:
      calc(100% - 13px) 52%,
      calc(100% - 9px) 52%;
  }
}

@media (width >= 360px), (pointer: coarse) and (orientation: landscape) and (height <= 32rem) {
  .page-tools > :is(.flex, .filter-grid) {
    padding-inline: 12px;
  }

  .page-tools :is(.btn-sm, .input-sm, .select-sm) {
    height: 36px;
  }

  .page-tools .btn-sm.btn-circle {
    width: 36px;
  }

  .page-tools .nav-menu-horizontal .nav-item {
    min-height: 30px;
  }
}
</style>
