<template>
  <DialogWrapper
    v-model="model"
    :title="$t('customTheme')"
  >
    <div class="divider">{{ $t('themeEditor.color') }}</div>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div
        v-for="color in colors"
        :key="color"
      >
        <label class="flex cursor-pointer flex-col items-center gap-1">
          <div class="flex min-h-8 items-center justify-center text-center text-xs wrap-anywhere">
            {{ parameterLabel(color) }}
          </div>
          <div
            class="border-base-content h-6 w-6 rounded border-2"
            :style="{ backgroundColor: customTheme[color] }"
          ></div>
          <input
            class="h-1 w-1 opacity-0"
            :key="color"
            type="color"
            v-model="customTheme[color as keyof typeof customTheme]"
          />
        </label>
      </div>
    </div>
    <div class="divider">{{ $t('themeEditor.radius') }}</div>
    <div class="grid grid-cols-1 gap-2 lg:grid-cols-3">
      <div
        v-for="radius in radiusKey"
        :key="radius"
        class="flex items-center gap-2"
      >
        {{ parameterLabel(radius) }}
        <TextInput
          class="w-20"
          v-model="customTheme[radius as keyof typeof customTheme] as string"
        />
      </div>
    </div>
    <div class="divider">{{ $t('themeEditor.size') }}</div>
    <div class="grid grid-cols-1 gap-2 lg:grid-cols-3">
      <div
        v-for="size in sizeKey"
        :key="size"
        class="flex items-center gap-2"
      >
        {{ parameterLabel(size) }}
        <TextInput
          class="w-20"
          v-model="customTheme[size as keyof typeof customTheme] as string"
        />
      </div>
      <div class="flex items-center gap-2">
        {{ $t('themeEditor.border') }}
        <TextInput
          class="w-20"
          v-model="customTheme['--border']"
        />
      </div>
    </div>
    <div class="divider">{{ $t('themeEditor.effect') }}</div>
    <div class="grid grid-cols-1 gap-2 lg:grid-cols-3">
      <div>
        {{ $t('themeEditor.depth') }}
        <input
          class="toggle"
          v-model="depth"
          type="checkbox"
        />
      </div>
      <div>
        {{ $t('themeEditor.noise') }}
        <input
          class="toggle"
          v-model="noise"
          type="checkbox"
        />
      </div>
      <div>
        {{ $t('themeEditor.dark') }}
        <input
          class="toggle"
          v-model="dark"
          type="checkbox"
        />
      </div>
    </div>
    <template #footer>
      <div
        class="dialog-footer bg-base-100 border-base-200 overlay-glass grid shrink-0 grid-cols-2 gap-2 border-t p-2 pt-2 sm:flex sm:flex-wrap"
      >
        <SelectInput
          class="select select-sm w-full! min-w-0 sm:w-38!"
          v-model="applyFrom"
          :options="themeOptions"
        />
        <button
          class="btn btn-sm"
          @click="resetCustomTheme"
        >
          {{ $t('reset') }}
        </button>
        <div class="hidden flex-1 sm:block"></div>
        <a
          class="btn btn-sm"
          href="https://daisyui.com/theme-generator/"
          target="_blank"
        >
          {{ $t('moreDetails') }}
        </a>
        <button
          class="btn btn-sm btn-primary"
          @click="handlerCustomThemeSave"
        >
          {{ $t('save') }}
        </button>
      </div>
    </template>
  </DialogWrapper>
</template>

<script setup lang="ts">
import { themeOptions, DEFAULT_THEME, type THEME } from '@/constant'
import {
  customThemes,
  selectableThemes,
  activeCustomTheme,
  darkTheme,
  defaultTheme,
} from '@/store/settings'
import { useI18n } from 'vue-i18n'
import { v4 as uuid } from 'uuid'
import { computed, ref, watch } from 'vue'
import DialogWrapper from '../../common/DialogWrapper.vue'
import SelectInput from '../../common/SelectInput.vue'
import TextInput from '../../common/TextInput.vue'

const model = defineModel<boolean>('value', {
  default: false,
})

const { t, te } = useI18n()
const parameterLabel = (key: string) => {
  const label = 'themeEditor.' + key.slice(2)
  return te(label) ? t(label) : key
}
const applyFrom = ref('light')
const customTheme = ref<THEME>({})
watch(
  model,
  (open) => {
    if (open)
      customTheme.value = {
        ...(activeCustomTheme.value ?? selectableThemes.value[0]?.definition ?? DEFAULT_THEME),
      } as THEME
  },
  { immediate: true },
)
const colors = computed(() => {
  return Object.keys(customTheme.value).filter((key) => key.startsWith('--color-'))
})
const radiusKey = computed(() => {
  return Object.keys(customTheme.value).filter((key) => key.startsWith('--radius-'))
})
const sizeKey = computed(() => {
  return Object.keys(customTheme.value).filter((key) => key.startsWith('--size-'))
})

const depth = computed({
  get: () => customTheme.value['--depth'] === '1',
  set: (value) => {
    customTheme.value['--depth'] = value ? '1' : '0'
  },
})

const noise = computed({
  get: () => customTheme.value['--noise'] === '1',
  set: (value) => {
    customTheme.value['--noise'] = value ? '1' : '0'
  },
})

const dark = computed({
  get: () => customTheme.value['color-scheme'] === 'dark',
  set: (value) => {
    customTheme.value['color-scheme'] = value ? 'dark' : 'light'
  },
})

const handlerCustomThemeSave = () => {
  const updated: THEME = { ...customTheme.value, id: uuid() }
  const themes = [...customThemes.value]
  const index = themes.findIndex((t) => t?.name === updated.name)
  if (index < 0) themes.push(updated)
  else themes[index] = updated
  customThemes.value = themes
  const saved = selectableThemes.value.find((t) => t.definition.name === updated.name)
  if (!saved) return
  defaultTheme.value = saved.value
  darkTheme.value = saved.value
}

const resetCustomTheme = () => {
  const themeElement = document.createElement('div')

  themeElement.dataset.theme = applyFrom.value
  themeElement.style.display = 'none'
  document.body.appendChild(themeElement)
  const styles = getComputedStyle(themeElement)

  Object.keys(DEFAULT_THEME).forEach((key) => {
    const value = styles.getPropertyValue(key).trim()

    if (value) {
      customTheme.value[key] = value
    }
  })
  themeElement.remove()
  handlerCustomThemeSave()
}
</script>
