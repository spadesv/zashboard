import { FONTS } from '@/constant'

export const fontOptions = [
  { mode: 'misans', value: FONTS.MI_SANS, label: 'MiSans' },
  { mode: 'harmonyos', value: FONTS.HARMONY_OS, label: 'HarmonyOS Sans' },
  { mode: 'pingfang', value: FONTS.PING_FANG, label: 'PingFang SC' },
  { mode: 'inter', value: FONTS.INTER, label: 'Inter' },
  { mode: 'firasans', value: FONTS.FIRA_SANS, label: 'Fira Sans' },
  { mode: 'none', value: FONTS.SYSTEM_UI, label: 'System UI' },
].filter(({ mode }) => __FONT__ === 'all' || __FONT__ === mode)

export const loadFonts = () => {
  if (__FONT__ === 'all' || __FONT__ === 'misans') import('./fonts/misans/index.css')
  if (__FONT__ === 'all' || __FONT__ === 'harmonyos') import('./fonts/harmonyos/index.css')
  if (__FONT__ === 'all' || __FONT__ === 'pingfang') import('./fonts/pingfang/index.css')
  if (__FONT__ === 'all' || __FONT__ === 'inter') import('./fonts/inter/index.css')
  if (__FONT__ === 'all' || __FONT__ === 'firasans') import('@fontsource/fira-sans/index.css')
}
