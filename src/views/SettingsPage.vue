<template>
  <div
    ref="scrollContainerRef"
    class="relative h-full overflow-x-hidden overflow-y-scroll"
    :style="[padding, showMobileIndex && { scrollPaddingBottom: padding.paddingBottom }]"
  >
    <CtrlsBar v-if="!showSideNavigation">
      <div
        ref="toolbarRef"
        class="mx-auto w-full max-w-4xl"
      >
        <div class="settings-heading flex w-full items-center gap-2 p-2">
          <button
            v-if="!showMobileIndex"
            type="button"
            class="btn btn-circle btn-ghost btn-sm shrink-0"
            :aria-label="$t('back')"
            @click="backToCategories"
          >
            <ChevronLeftIcon class="h-5 w-5" />
          </button>

          <div class="flex min-w-0 flex-1 items-center gap-2">
            <h1
              v-if="showMobileIndex || !activeCategory"
              class="settings-heading-name max-w-[65%] min-w-0 shrink-0 truncate text-base font-semibold"
            >
              {{ $t('settings') }}
            </h1>
            <SelectInput
              v-else
              v-model="mobileCategoryKey"
              class="select-sm w-auto max-w-[65%] min-w-0 shrink-0 font-semibold"
              :aria-label="$t('settingsCategory')"
              :options="categorySelectOptions"
            />
          </div>

          <button
            type="button"
            class="btn btn-circle btn-sm shrink-0"
            :aria-expanded="mobileSearchOpen"
            :class="mobileSearchOpen && 'btn-active'"
            :aria-label="$t('searchSettings')"
            @click="mobileSearchOpen = !mobileSearchOpen"
          >
            <MagnifyingGlassIcon class="h-4 w-4" />
          </button>
          <button
            v-if="isPWA"
            type="button"
            class="btn btn-circle btn-sm shrink-0"
            :title="$t('refresh')"
            @click="refreshPages"
          >
            <ArrowPathIcon class="h-4 w-4" />
          </button>
          <button
            type="button"
            class="btn btn-circle btn-sm shrink-0"
            :title="$t('customizeSettingsPage')"
            @click="customizationOpen = true"
          >
            <AdjustmentsHorizontalIcon class="h-4 w-4" />
          </button>
        </div>
        <SettingsSearch
          v-if="mobileSearchOpen"
          class="settings-search-row pb-2"
          :class="showMobileIndex ? 'px-[12px]' : 'px-[28px]'"
          @select="openSetting"
          @customize="customizationOpen = true"
        />
      </div>
    </CtrlsBar>

    <main
      v-if="showMobileIndex"
      class="mx-auto flex min-h-full w-full max-w-2xl flex-col px-3 pt-4 pb-[14px]"
      :class="settingsPaneTransition === 'pop' && 'settings-pane-pop'"
      @animationend.self="clearPaneAnimation"
    >
      <div class="settings-grid">
        <button
          v-for="category in menuItems"
          :key="category.key"
          type="button"
          class="setting-item hover:bg-base-200/60 w-full text-left transition-colors"
          @click="selectSection(category.key)"
        >
          <span class="bg-base-200 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
            <component
              :is="category.icon"
              class="h-5 w-5"
            />
          </span>
          <span class="min-w-0 flex-1 py-2">
            <span class="block text-sm font-medium">
              {{ $t(SETTINGS_MENU_LABELS[category.key]) }}
            </span>
            <span class="settings-description text-base-content/50 mt-0.5 block text-xs leading-5">
              {{ $t(category.description) }}
            </span>
          </span>
          <ChevronRightIcon class="h-4 w-4 shrink-0 opacity-35" />
        </button>
      </div>

      <div
        v-if="!menuItems.length"
        class="text-base-content/50 p-8 text-center text-sm"
      >
        {{ $t('noVisibleSettingsCategories') }}
      </div>
      <SettingsFooter class="mt-auto pt-6" />
    </main>

    <Teleport
      v-if="showSideNavigation"
      defer
      to="#desktop-sidebar"
    >
      <aside
        ref="settingsSidebar"
        class="sidebar bg-base-200 text-base-content scrollbar-hidden relative flex h-full flex-col overflow-y-auto px-[var(--sidebar-padding,8px)] py-[8px]"
      >
        <h1 class="mb-3 flex items-center gap-2 text-xl font-semibold tracking-tight">
          <button
            type="button"
            class="btn btn-circle btn-ghost btn-sm"
            :aria-label="$t('back')"
            @click="leaveSettings"
          >
            <ChevronLeftIcon class="size-5" />
          </button>
          {{ $t('settings') }}
        </h1>

        <SettingsSearch
          class="mx-[12px] mb-3"
          @select="openSetting"
          @customize="customizationOpen = true"
        />

        <NavMenu
          class="scrollbar-hidden min-h-12 flex-1 overflow-y-auto"
          :items="navItems"
          :active-key="activeCategory?.key"
          :aria-label="$t('settingsCategory')"
          @select="selectNavCategory"
        />

        <div class="mt-3 flex justify-center gap-2">
          <button
            type="button"
            class="btn btn-sm h-8 min-w-29 shrink-0 whitespace-nowrap"
            @click="customizationOpen = true"
          >
            <AdjustmentsHorizontalIcon class="h-4 w-4" />
            {{ $t('customize') }}
          </button>
          <button
            v-if="isPWA"
            type="button"
            class="btn btn-circle btn-sm"
            :title="$t('refresh')"
            @click="refreshPages"
          >
            <ArrowPathIcon class="h-4 w-4" />
          </button>
        </div>
        <SettingsFooter class="mt-4" />
      </aside>
    </Teleport>

    <div
      v-show="!showMobileIndex"
      ref="sectionPaneRef"
      class="mx-auto w-full"
      :class="[
        showSideNavigation ? 'max-w-[51rem] p-6' : 'max-w-3xl p-3 md:p-6',
        settingsPaneTransition === 'push' && 'settings-pane-push',
      ]"
      @animationend.self="clearPaneAnimation"
    >
      <main class="bg-base-200 min-w-0 rounded-2xl p-4">
        <header
          v-if="activeCategory"
          class="mb-5"
        >
          <div class="flex items-center gap-3">
            <span
              class="bg-base-100 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl shadow-xs"
            >
              <component
                :is="activeCategory.icon"
                class="h-6 w-6"
              />
            </span>
            <div class="min-w-0">
              <h2 class="text-xl font-semibold tracking-tight">
                {{ $t(SETTINGS_MENU_LABELS[activeCategory.key]) }}
              </h2>
              <p class="settings-description text-base-content/50 mt-0.5 text-sm">
                {{ $t(activeCategory.description) }}
              </p>
            </div>
          </div>
        </header>

        <div
          v-if="!activeCategory"
          class="text-base-content/50 p-8 text-center text-sm"
        >
          {{ $t('noVisibleSettingsCategories') }}
        </div>

        <div
          v-for="category in allCategoryComponents"
          v-show="activeCategory?.key === category.key"
          :key="category.key"
          :data-category-key="category.key"
        >
          <component :is="category.component" />
        </div>
      </main>
    </div>

    <SettingsCustomizationDialog v-model="customizationOpen" />
  </div>
</template>

<script setup lang="ts">
import CtrlsBar from '@/components/common/CtrlsBar.vue'
import SelectInput from '@/components/common/SelectInput.vue'
import BackendSettings from '@/components/settings/backend/BackendSettings.vue'
import ConnectionsSettings from '@/components/settings/connections/ConnectionsSettings.vue'
import ZashboardSettings from '@/components/settings/general/ZashboardSettings.vue'
import OverviewSettings from '@/components/settings/overview/OverviewSettings.vue'
import ProxiesSettings from '@/components/settings/proxies/ProxiesSettings.vue'
import SettingsCustomizationDialog from '@/components/settings/SettingsCustomizationDialog.vue'
import SettingsFooter from '@/components/settings/SettingsFooter.vue'
import SettingsSearch from '@/components/settings/SettingsSearch.vue'
import NavMenu, { type NavMenuItem } from '@/components/common/NavMenu.vue'
import { usePaddingForViews } from '@/composables/use-padding-for-views'
import { settingsPaneTransition } from '@/helper/page-transition'
import { isDrawer } from '@/composables/use-dialog-state'
import { settingsSidebar, useSettingsSection } from '@/composables/use-settings-section'
import { visibleSectionKeys } from '@/helper/settings-section'
import { SETTINGS_CATEGORIES, SETTINGS_MENU_LABELS } from '@/config/settings-items'
import { renderRoutes } from '@/helper'
import { isSidebarCollapsed, theme } from '@/store/settings'
import { ROUTE_NAME, SETTINGS_MENU_KEY } from '@/constant'
import { isMiddleScreen, isPWA } from '@/helper/utils'
import {
  AdjustmentsHorizontalIcon,
  ArrowPathIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
} from '@heroicons/vue/24/outline'
import { useMediaQuery } from '@vueuse/core'
import type { Component } from 'vue'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

type CategoryView = {
  key: SETTINGS_MENU_KEY
  label: string
  description: string
  icon: Component
  component: Component
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const scrollContainerRef = ref<HTMLDivElement>()
const toolbarRef = ref<HTMLDivElement>()
const sectionPaneRef = ref<HTMLDivElement>()
const { padding } = usePaddingForViews({ offsetTop: 0, offsetBottom: 8 })

const customizationOpen = ref(false)
const mobileSearchOpen = ref(false)
// Use the saved preference, not the expanded Settings sidebar.
const showSideNavigation = useMediaQuery(() => {
  const floating = !isDrawer.value && /^(carbon|glacier)-(light|dark)$/.test(theme.value)
  const width = isSidebarCollapsed.value
    ? floating
      ? '88px'
      : '4.5rem'
    : floating
      ? '276px'
      : '256px'
  return `(min-width: calc(900px + ${width}))`
})
const {
  sectionKey: routeSection,
  repeatSearch,
  enterSection,
  exitSection,
  enteredFromMobileIndex,
} = useSettingsSection()

const clearPaneAnimation = () => {
  settingsPaneTransition.value = ''
}

const categoryComponents: Record<SETTINGS_MENU_KEY, Component> = {
  [SETTINGS_MENU_KEY.general]: ZashboardSettings,
  [SETTINGS_MENU_KEY.overview]: OverviewSettings,
  [SETTINGS_MENU_KEY.backend]: BackendSettings,
  [SETTINGS_MENU_KEY.proxies]: ProxiesSettings,
  [SETTINGS_MENU_KEY.connections]: ConnectionsSettings,
}
const allCategoryComponents: CategoryView[] = SETTINGS_CATEGORIES.map((category) => ({
  ...category,
  component: categoryComponents[category.key],
}))

const menuItems = computed(() => {
  return visibleSectionKeys.value.flatMap((key) => {
    const category = allCategoryComponents.find((item) => item.key === key)
    return category ? [category] : []
  })
})

const activeCategory = computed(() => {
  const key = routeSection.value ?? (showSideNavigation.value ? menuItems.value[0]?.key : undefined)
  return menuItems.value.find((item) => item.key === key)
})

const showMobileIndex = computed(() => !showSideNavigation.value && !routeSection.value)
const navItems = computed<NavMenuItem[]>(() =>
  menuItems.value.map((category) => ({
    key: category.key,
    label: t(SETTINGS_MENU_LABELS[category.key]),
    icon: category.icon,
  })),
)
const categorySelectOptions = computed(() =>
  menuItems.value.map((item) => ({
    value: item.key,
    label: t(SETTINGS_MENU_LABELS[item.key]),
  })),
)
const mobileCategoryKey = computed({
  get: () => activeCategory.value?.key ?? menuItems.value[0]?.key ?? SETTINGS_MENU_KEY.general,
  set: (key: SETTINGS_MENU_KEY) => selectSection(key),
})

const normalizeQuery = async () => {
  const legacy = route.query.scrollTo
  if (typeof legacy !== 'string') return
  if (!SETTINGS_CATEGORIES.some((category) => category.key === legacy)) return

  const query: Record<string, string | string[] | null | undefined> = {
    ...route.query,
    section: legacy,
  }
  delete query.scrollTo
  await router.replace({ query })
}

const selectSection = async (key: SETTINGS_MENU_KEY, settingKey?: string) => {
  await enterSection(key, settingKey)
  if (!settingKey) scrollContainerRef.value?.scrollTo({ top: 0, behavior: 'smooth' })
}

const selectNavCategory = (key: string) => selectSection(key as SETTINGS_MENU_KEY)

const leaveSettings = () => {
  const back = router.options.history.state.back
  const previous = typeof back === 'string' ? router.resolve(back).name : undefined
  if (previous !== ROUTE_NAME.settings && renderRoutes.value.some((name) => name === previous)) {
    router.back()
  } else {
    router.replace({ name: ROUTE_NAME.proxies })
  }
}

const backToCategories = async () => {
  mobileSearchOpen.value = false
  await exitSection()
  scrollContainerRef.value?.scrollTo({ top: 0 })
}

// Wait for the new pane and the measured toolbar padding before locating an anchor.
let revealSequence = 0
const revealSetting = async (settingKey: string, behavior: ScrollBehavior = 'smooth') => {
  const sequence = ++revealSequence
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  await Promise.allSettled(
    sectionPaneRef.value?.getAnimations().map((animation) => animation.finished) ?? [],
  )
  await nextTick()
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  if (sequence !== revealSequence || route.query.setting !== settingKey) return

  const element = document.getElementById(`setting-${settingKey}`)
  const container = scrollContainerRef.value
  if (!element || !container || !container.contains(element) || !element.getClientRects().length)
    return
  const containerTop = container.getBoundingClientRect().top
  const toolbarBottom = toolbarRef.value?.getBoundingClientRect().bottom ?? containerTop
  // Mobile content already reserves the toolbar height as padding. Subtract the
  // applied padding, not the just-resized toolbar, so a pending resize cannot
  // shift the anchor underneath the header.
  const inset = isMiddleScreen.value
    ? Number.parseFloat(getComputedStyle(container).paddingTop) || 0
    : Math.max(0, toolbarBottom - containerTop)
  const top = container.scrollTop + element.getBoundingClientRect().top - containerTop - inset - 16
  element.focus({ preventScroll: true })
  container.scrollTo({ top, behavior })
  element.classList.remove('highlight-flash')
  element.classList.add('highlight-flash')
  element.addEventListener('animationend', () => element.classList.remove('highlight-flash'), {
    once: true,
  })
}

const openSetting = async (category: SETTINGS_MENU_KEY, settingKey: string) => {
  mobileSearchOpen.value = false
  await selectSection(category, settingKey)
}

const refreshPages = async () => {
  try {
    const scope = new URL('./', document.baseURI).href
    const registration = await navigator.serviceWorker?.getRegistration(scope)
    if (registration?.scope === scope) await registration.unregister()
  } catch {
    // Refresh even when the browser denies service worker access.
  }
  window.location.reload()
}

watch(
  () => [routeSection.value, route.query.setting, route.query.scrollTo, repeatSearch.value],
  async (_, previous) => {
    revealSequence++
    if (route.query.scrollTo) {
      await normalizeQuery()
      return
    }
    const settingKey = route.query.setting
    if (typeof settingKey === 'string' && routeSection.value) {
      // Let scroll anchoring follow layout shifts on initial load without a competing animation.
      await revealSetting(settingKey, previous ? 'smooth' : 'instant')
    }
  },
  { immediate: true, flush: 'post' },
)

watch(routeSection, () => {
  mobileSearchOpen.value = false
  if (!routeSection.value) enteredFromMobileIndex.value = false
})

watch(
  () => [showSideNavigation.value, routeSection.value, route.query.scrollTo, menuItems.value],
  async () => {
    if (
      route.name !== ROUTE_NAME.settings ||
      !showSideNavigation.value ||
      routeSection.value ||
      route.query.scrollTo
    )
      return
    const firstCategory = menuItems.value[0]
    if (!firstCategory) return
    await router.replace({
      query: { ...route.query, section: firstCategory.key },
    })
  },
  { deep: true, immediate: true },
)
</script>

<style>
.settings-heading {
  min-height: 52px;
  padding-inline: 12px;
}

.settings-heading-name {
  font-size: 16px;
  font-weight: 600;
}

.settings-heading .btn-circle {
  width: 36px;
  height: 36px;
}

.settings-search-row .input-sm {
  height: 36px;
}

@media (width < 48rem), (pointer: coarse) and (orientation: landscape) and (height <= 32rem) {
  .settings-heading {
    min-height: 56px;
  }
  .settings-heading-name {
    font-size: 20px;
  }
}

@keyframes highlightFlash {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary) 100%, transparent);
  }
  50% {
    box-shadow: 0 0 0 4px color-mix(in srgb, var(--color-primary) 30%, transparent);
  }
  100% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--color-primary) 0%, transparent);
  }
}

.highlight-flash {
  animation: highlightFlash 0.6s ease-out 2;
}

@keyframes settingsPanePush {
  from {
    transform: translateX(100%);
  }
  to {
    transform: translateX(0);
  }
}

@keyframes settingsPanePop {
  from {
    opacity: 0;
    transform: translateX(-25%);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes settingsPanePopWithoutFade {
  from {
    transform: translateX(-25%);
  }
  to {
    transform: translateX(0);
  }
}

.settings-pane-push {
  animation: settingsPanePush var(--page-transition-duration) var(--page-transition-ease);
}

.settings-pane-pop {
  animation: settingsPanePop var(--page-transition-duration) var(--page-transition-ease);
}

.custom-background .settings-pane-pop {
  animation-name: settingsPanePopWithoutFade;
}

@media (prefers-reduced-motion: reduce) {
  .settings-pane-push,
  .settings-pane-pop {
    animation-duration: 0.01ms;
  }
}
</style>
