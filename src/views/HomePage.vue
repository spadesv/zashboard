<template>
  <div
    class="home-page bg-base-200 flex size-full"
    :class="collapsed ? 'sidebar-collapsed' : 'sidebar-expanded'"
  >
    <div
      v-if="!isMiddleScreen"
      id="desktop-sidebar"
      class="relative z-40 flex-none overflow-visible transition-none"
    >
      <SideBar
        v-if="!settingsSidebar"
        class="absolute inset-y-0 left-0"
        @transitionend="syncSidebarLayoutState"
      />
    </div>
    <RouterView v-slot="{ Component, route }">
      <div
        class="relative flex-1 overflow-hidden"
        ref="swiperRef"
      >
        <div
          ref="pageRef"
          class="absolute flex h-full w-full flex-col overflow-x-hidden overflow-y-auto"
        >
          <Transition
            :name="pageTransitionName"
            :mode="pageTransitionMode"
            @before-leave="onPageBeforeLeave"
          >
            <Component :is="Component" />
          </Transition>
        </div>

        <template v-if="isMiddleScreen">
          <nav
            class="tab-bar absolute z-30"
            :inert="keyboardOpen"
            :class="{ 'tab-bar-dark': themeColorScheme === 'dark' }"
            :style="{
              bottom: 'calc(var(--spacing) * 2 + env(safe-area-inset-bottom))',
              marginBottom: dockOffset ? `-${dockOffset}px` : undefined,
              '--tab-count': renderRoutes.length,
              '--tab-index': Math.max(renderRoutes.indexOf(route.name as ROUTE_NAME), 0),
            }"
            ref="dockRef"
          >
            <span
              v-if="renderRoutes.includes(route.name as ROUTE_NAME)"
              class="tab-bar-indicator"
            />
            <button
              v-for="r in renderRoutes"
              :key="r"
              @click="router.push({ name: r, replace: true })"
              class="tab-bar-item"
              :aria-current="r === route.name ? 'page' : undefined"
            >
              <component
                :is="ROUTE_ICON_MAP[r]"
                class="tab-bar-icon"
              />
              <span class="tab-bar-label">
                {{ $t(r) }}
              </span>
            </button>
          </nav>
          <div
            ref="dockShadeRef"
            class="dock-shade pointer-events-none fixed bottom-0 z-10 w-full"
            style="
              background: linear-gradient(
                to top,
                rgba(0, 0, 0, 0.18) 0%,
                rgba(0, 0, 0, 0.1) 30%,
                rgba(0, 0, 0, 0.04) 60%,
                rgba(0, 0, 0, 0.01) 85%,
                rgba(0, 0, 0, 0) 100%
              );
              height: env(safe-area-inset-bottom);
            "
          ></div>
        </template>
      </div>
    </RouterView>
  </div>
</template>

<script setup lang="ts">
import { notifyRequestError } from '@/helper/request-error'
import { isBackendAvailable } from '@/assembly/probe'
import { startBackendSession } from '@/assembly/session'
import SideBar from '@/components/sidebar/SideBar.vue'
import { themeColorScheme } from '@/helper/theme'
import { dockTop } from '@/helper/padding-views'
import { checkUIUpdate } from '@/assembly/version'
import { pageTransitionMode, pageTransitionName } from '@/helper/page-transition'
import { useDockKeyboard } from '@/composables/use-dock-keyboard'
import { settingsSidebar } from '@/composables/use-settings-section'
import { useSwipeRouter } from '@/composables/use-swipe-router'
import { ROUTE_ICON_MAP, ROUTE_NAME } from '@/constant'
import { renderRoutes } from '@/helper'
import { isMiddleScreen } from '@/helper/utils'
import { fetchProxies } from '@/assembly/proxies'
import { isSidebarCollapsed } from '@/store/settings'
import { activeBackend, backendSignal } from '@/store/setup'
import { useDocumentVisibility, useElementBounding, useResizeObserver } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import { RouterView, useRouter } from 'vue-router'

const router = useRouter()
const { swiperRef, pageRef, onPageBeforeLeave } = useSwipeRouter()
const sidebarLayoutCollapsed = ref(isSidebarCollapsed.value)
const collapsed = computed(() => !settingsSidebar.value && sidebarLayoutCollapsed.value)

const { keyboardOpen, dockOffset } = useDockKeyboard()
const dockRef = ref<HTMLDivElement>()
const dockShadeRef = ref<HTMLDivElement>()
const { top: dockRefTop, update } = useElementBounding(dockRef)
useResizeObserver(dockShadeRef, update)

const syncSidebarLayoutState = () => {
  sidebarLayoutCollapsed.value = isSidebarCollapsed.value
}

watch(isSidebarCollapsed, (value) => {
  if (value) {
    sidebarLayoutCollapsed.value = true
  }
})

watch([isMiddleScreen, settingsSidebar], syncSidebarLayoutState)

watch(
  settingsSidebar,
  (sidebar) => {
    if (isMiddleScreen.value || document.activeElement !== document.body) return
    const target = sidebar
      ? sidebar.querySelector('h1 button')
      : document.querySelector('#desktop-sidebar [data-nav-key="settings"]')
    if (target instanceof HTMLElement) target.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

watch(
  [dockRefTop, keyboardOpen, dockOffset],
  () => {
    const top = dockRef.value?.getBoundingClientRect().top ?? window.innerHeight
    dockTop.value = keyboardOpen.value ? 0 : Math.max(0, window.innerHeight - top)
  },
  { immediate: true, flush: 'post' },
)

const documentVisible = useDocumentVisibility()

watch(
  documentVisible,
  async () => {
    if (!activeBackend.value || documentVisible.value !== 'visible') return

    const signal = backendSignal.value

    if (await isBackendAvailable(activeBackend.value)) return
    if (!signal.aborted) startBackendSession()
  },
  {
    immediate: true,
  },
)

watch(documentVisible, () => {
  if (documentVisible.value !== 'visible') return
  fetchProxies().catch(notifyRequestError)
})

checkUIUpdate()
</script>

<style>
#desktop-sidebar {
  width: var(--sidebar-width, 256px);
  margin: var(--sidebar-gap, 0) 0 var(--sidebar-gap, 0) var(--sidebar-gap, 0);
}

.sidebar-collapsed #desktop-sidebar {
  width: var(--sidebar-mini-width, 4.5rem);
}

.tab-bar,
.dock-shade {
  transition: opacity 120ms ease;
}

.tab-bar[inert],
.tab-bar[inert] + .dock-shade {
  opacity: 0;
  pointer-events: none;
}

.tab-bar {
  display: flex;
  height: 3.875rem;
  padding: 0.25rem;
  border-radius: 9999px;
  inset-inline: 18px;
  -webkit-backdrop-filter: blur(11px) saturate(150%);
  backdrop-filter: blur(11px) saturate(150%);
  background: linear-gradient(180deg, #ffffff35, #ffffff05), #ffffff12;
  border: 1px solid #d7d7db80;
  box-shadow:
    0 5px 16px #10101013,
    inset 0 1px 0 #fffffff0,
    inset 0 -1px 0 #ffffff9c;
}

@media (width < 360px) {
  .tab-bar {
    inset-inline: 12px;
  }
}

.tab-bar-dark {
  background:
    linear-gradient(180deg, #ffffff0e, #ffffff03 38%, #0000000b),
    color-mix(in oklab, var(--color-base-100) 14%, transparent);
  border-color: #ffffff26;
  box-shadow:
    0 6px 18px #00000032,
    inset 0 1px 0 #ffffff66,
    inset 0 -1px 0 #ffffff1c;
}

.tab-bar-indicator {
  position: absolute;
  top: 0.25rem;
  bottom: 0.25rem;
  left: 0.25rem;
  width: calc((100% - 0.5rem) / var(--tab-count));
  border-radius: 9999px;
  background-color: color-mix(in srgb, var(--color-base-content) 9%, transparent);
  transform: translateX(calc(100% * var(--tab-index)));
  transition: transform 0.45s cubic-bezier(0.32, 0.72, 0, 1);
  pointer-events: none;
}

.tab-bar-dark .tab-bar-indicator {
  background: var(--dock-selection, linear-gradient(160deg, #ffffff30, #ffffff13 65%, #ffffff1a));
  border: var(--dock-border, 1px solid #ffffff17);
  box-shadow: var(--dock-highlight, inset 0 1px 0 #ffffff24);
}

.tab-bar-item {
  position: relative;
  display: flex;
  min-width: 0;
  flex: 1 1 0;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.125rem;
  border-radius: 9999px;
  color: color-mix(in srgb, var(--color-base-content) 86%, transparent);
  outline: none;
  cursor: pointer;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    color 0.2s ease,
    transform 0.2s cubic-bezier(0.32, 0.72, 0, 1);
}

.tab-bar-item:active {
  transform: scale(0.92);
}

.tab-bar-item[aria-current='page'] {
  color: var(--dock-active-color, var(--color-primary));
}

.tab-bar-item:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}

.tab-bar-icon {
  width: 1.3rem;
  height: 1.3rem;
  flex-shrink: 0;
}

.tab-bar-label {
  max-width: 100%;
  overflow: hidden;
  font-size: 0.625rem;
  font-weight: var(--font-weight-medium, 500);
  line-height: 0.75rem;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tab-bar-item[aria-current='page'] .tab-bar-label {
  font-weight: var(--font-weight-semibold, 600);
}

@media (prefers-reduced-motion: reduce) {
  .tab-bar,
  .dock-shade,
  .tab-bar-indicator,
  .tab-bar-item {
    transition: none;
  }
}

.slide-right-enter-active,
.slide-right-leave-active,
.slide-left-enter-active,
.slide-left-leave-active {
  transition: transform var(--page-transition-duration) var(--page-transition-ease);
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  will-change: transform;
  backface-visibility: hidden;
}

.slide-left-enter-from {
  transform: translateX(calc(100% + var(--swipe-offset, 0px)));
}
.slide-left-enter-to {
  transform: translateX(0);
}
.slide-left-leave-from {
  transform: translateX(var(--swipe-offset, 0px));
}
.slide-left-leave-to {
  transform: translateX(-100%);
}

.slide-right-enter-from {
  transform: translateX(calc(-100% + var(--swipe-offset, 0px)));
}
.slide-right-enter-to {
  transform: translateX(0);
}
.slide-right-leave-from {
  transform: translateX(var(--swipe-offset, 0px));
}
.slide-right-leave-to {
  transform: translateX(100%);
}

.page-enter-active,
.page-leave-active {
  transition: opacity 0.2s ease-in-out;
  will-change: opacity;
}
.page-enter-from,
.page-leave-to {
  opacity: 0;
}

.custom-background :is(.page-enter-active, .page-leave-active) {
  transition: none;
  will-change: auto;
}
.custom-background :is(.page-enter-from, .page-leave-to) {
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .slide-right-enter-active,
  .slide-right-leave-active,
  .slide-left-enter-active,
  .slide-left-leave-active,
  .page-enter-active,
  .page-leave-active {
    transition-duration: 0.01ms;
  }
}
</style>
