import { themeColorScheme, type ThemeColorScheme } from '@/helper/theme'
import { isMiddleScreen } from '@/helper/utils'
import { emoji, font, theme } from '@/store/settings'
import { useElementSize } from '@vueuse/core'
import { BarChart, LineChart, SankeyChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import * as echarts from 'echarts/core'
import { LabelLayout } from 'echarts/features'
import { CanvasRenderer } from 'echarts/renderers'
import { debounce } from 'lodash'
import type { ComputedRef, Ref } from 'vue'
import { nextTick, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue'

echarts.use([
  BarChart,
  LineChart,
  SankeyChart,
  GridComponent,
  TooltipComponent,
  CanvasRenderer,
  LabelLayout,
])

export type EChart = echarts.ECharts
export type EChartOption = echarts.EChartsCoreOption

type ChartElementRef = Ref<HTMLElement | null | undefined>

export interface ChartTheme {
  connections?: string
  ruleHitPrimary?: string
  ruleHitMuted?: string
  seriesPrimary: string
  seriesPrimaryMuted: string
  seriesSecondary: string
  seriesSecondaryMuted: string
  grid: string
  border: string
  textMuted: string
  text: string
  surface: string
}

const CHART_COLOR_SCHEMES: Record<ThemeColorScheme, ChartTheme> = {
  light: {
    seriesPrimary: 'rgba(29, 29, 31, 0.6)',
    seriesPrimaryMuted: 'rgba(29, 29, 31, 0.3)',
    seriesSecondary: 'rgba(81, 104, 139, 0.75)',
    seriesSecondaryMuted: 'rgba(71, 85, 105, 0.28)',
    grid: 'rgba(29, 29, 31, 0.1)',
    border: 'rgba(29, 29, 31, 0.3)',
    textMuted: 'rgba(29, 29, 31, 0.6)',
    text: '#1d1d1f',
    surface: 'rgba(255, 255, 255, 0.7)',
  },
  dark: {
    seriesPrimary: 'rgba(245, 245, 247, 0.6)',
    seriesPrimaryMuted: 'rgba(245, 245, 247, 0.3)',
    seriesSecondary: 'rgba(148, 163, 184, 0.78)',
    seriesSecondaryMuted: 'rgba(148, 163, 184, 0.32)',
    grid: 'rgba(245, 245, 247, 0.1)',
    border: 'rgba(245, 245, 247, 0.3)',
    textMuted: 'rgba(245, 245, 247, 0.6)',
    text: '#f5f5f7',
    surface: 'rgba(29, 29, 31, 0.7)',
  },
}

const chartPalette = (): ChartTheme => {
  const base = CHART_COLOR_SCHEMES[themeColorScheme.value]
  const style = getComputedStyle(document.documentElement)
  const token = (key: string) => style.getPropertyValue('--' + key).trim()
  const seriesPrimary = token('chart-download')
  if (!seriesPrimary)
    return { ...base, connections: undefined, ruleHitPrimary: undefined, ruleHitMuted: undefined }

  const seriesSecondary = token('chart-upload')
  const ruleHitPrimary = token('color-primary')
  return {
    seriesPrimary,
    seriesPrimaryMuted: echarts.color.modifyAlpha(seriesPrimary, 0.25),
    seriesSecondary,
    seriesSecondaryMuted: echarts.color.modifyAlpha(seriesSecondary, 0.25),
    connections: token('chart-connections'),
    grid: token('chart-grid') || base.grid,
    border: token('strong-border') || base.border,
    textMuted: token('chart-muted') || base.textMuted,
    text: token('color-base-content'),
    surface: token('panel-surface'),
    ruleHitPrimary,
    ruleHitMuted: echarts.color.modifyAlpha(ruleHitPrimary, 0.25),
  }
}

export const chartArea = (
  line: string,
  muted: string,
  colors: ChartTheme,
): InstanceType<typeof echarts.graphic.LinearGradient> =>
  new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: colors.connections ? echarts.color.modifyAlpha(line, 0.31) : line },
    { offset: 1, color: colors.connections ? echarts.color.modifyAlpha(line, 0) : muted },
  ])

export const useChartColors = () => {
  const colors = reactive<ChartTheme>(chartPalette())
  watch([theme, themeColorScheme], () => Object.assign(colors, chartPalette()), {
    flush: 'post',
  })
  return colors
}

export const useChartTheme = (chartRef: ChartElementRef) => {
  const colors = useChartColors()
  const fontFamily = ref('')

  const updateFont = () => {
    if (!chartRef.value) return
    fontFamily.value = getComputedStyle(chartRef.value).fontFamily
  }

  onMounted(updateFont)
  watch([font, emoji], () => nextTick(updateFont))

  return { colors, fontFamily }
}

interface UseEChartOptions {
  paused?: Readonly<Ref<boolean>>
  isEmpty?: Readonly<Ref<boolean>>
  onInit?: (chart: EChart) => void | (() => void)
}

export const useEChart = (
  chartRef: ChartElementRef,
  options: ComputedRef<EChartOption>,
  { paused, isEmpty, onInit }: UseEChartOptions = {},
) => {
  const chart = shallowRef<EChart>()
  const { width, height } = useElementSize(chartRef)
  let removeInitListeners: (() => void) | undefined
  let touchTarget: HTMLElement | null = null

  const render = () => {
    if (!chart.value || paused?.value) return

    if (isEmpty?.value) {
      chart.value.clear()
      return
    }

    chart.value.setOption(options.value)
  }

  const resize = debounce(() => chart.value?.resize(), 100)

  const removeTouchListener = () => {
    touchTarget?.removeEventListener('touchend', hideTooltip)
    touchTarget = null
  }

  const hideTooltip = () => {
    chart.value?.dispatchAction({ type: 'hideTip' })
  }

  const syncTouchListener = () => {
    removeTouchListener()
    if (!isMiddleScreen.value || !chartRef.value) return

    touchTarget = chartRef.value
    touchTarget.addEventListener('touchend', hideTooltip)
  }

  watch(options, render)
  watch([width, height], resize)
  watch(isMiddleScreen, syncTouchListener)
  if (paused) {
    watch(paused, (value) => {
      if (!value) render()
    })
  }
  if (isEmpty) {
    watch(isEmpty, render)
  }

  onMounted(() => {
    if (!chartRef.value) return

    chart.value = echarts.init(chartRef.value)
    removeInitListeners = onInit?.(chart.value) || undefined
    syncTouchListener()
    render()
  })

  onUnmounted(() => {
    resize.cancel()
    removeTouchListener()
    removeInitListeners?.()
    chart.value?.dispose()
    chart.value = undefined
  })

  return {
    chart,
    render,
    resize: () => {
      resize.cancel()
      chart.value?.resize()
    },
  }
}

export { echarts }
