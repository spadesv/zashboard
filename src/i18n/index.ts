import { LANG } from '@/constant'
import { language } from '@/store/settings'
import { watch } from 'vue'
import { createI18n } from 'vue-i18n'
import en from './en'
import ru from './ru'
import zh from './zh'
import zhTW from './zh-tw'

export const i18n = createI18n({
  legacy: false,
  fallbackLocale: LANG.EN_US,
  messages: {
    [LANG.EN_US]: en,
    [LANG.ZH_CN]: zh,
    [LANG.ZH_TW]: zhTW,
    [LANG.RU_RU]: ru,
  },
})

watch(
  language,
  (value) => {
    const locale = Object.values(LANG).includes(value) ? value : LANG.EN_US
    i18n.global.locale.value = locale
    document.documentElement.lang = locale
  },
  { immediate: true, flush: 'sync' },
)
