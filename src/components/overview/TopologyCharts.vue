<template>
  <div class="base-container p-4">
    <Teleport
      to="body"
      :disabled="!isFullScreen"
    >
      <div
        :class="
          isFullScreen
            ? [
                'bg-base-100 fixed inset-0 z-[9999] flex h-screen w-screen flex-col bg-cover bg-center p-4',
                backgroundImage && 'custom-background',
              ]
            : undefined
        "
        :style="isFullScreen ? backgroundImage : undefined"
      >
        <div class="flex items-center justify-between gap-2">
          <div class="text-base-content/60 text-xs font-semibold tracking-wider uppercase">
            {{ $t('connectionTopology') }}
          </div>
          <div class="flex items-center gap-1">
            <label
              class="text-base-content/60 flex cursor-pointer items-center gap-2 text-xs"
              :title="t('applyConnectionFilter')"
            >
              <span class="hidden sm:inline">{{ $t('applyConnectionFilter') }}</span>
              <input
                v-model="topologyApplyConnectionFilter"
                type="checkbox"
                class="toggle"
                :aria-label="t('applyConnectionFilter')"
              />
            </label>
            <button
              class="btn btn-ghost btn-sm btn-square"
              :aria-label="t(isManuallyPaused ? 'topologyResume' : 'topologyPause')"
              :title="t(isManuallyPaused ? 'topologyResume' : 'topologyPause')"
              :aria-pressed="isManuallyPaused"
              @click="isManuallyPaused = !isManuallyPaused"
            >
              <PlayIcon
                v-if="isManuallyPaused"
                class="h-4 w-4"
              />
              <PauseIcon
                v-else
                class="h-4 w-4"
              />
            </button>
            <button
              class="btn btn-ghost btn-sm btn-square"
              :aria-label="t(isFullScreen ? 'topologyCollapse' : 'topologyExpand')"
              :title="t(isFullScreen ? 'topologyCollapse' : 'topologyExpand')"
              :aria-pressed="isFullScreen"
              @click="isFullScreen = !isFullScreen"
            >
              <ArrowsPointingInIcon
                v-if="isFullScreen"
                class="h-4 w-4"
              />
              <ArrowsPointingOutIcon
                v-else
                class="h-4 w-4"
              />
            </button>
          </div>
        </div>
        <div
          class="bg-base-200/30 relative w-full overflow-hidden rounded-xl"
          :class="isFullScreen ? 'mt-2 min-h-0 flex-1' : 'mt-4 h-96'"
          data-page-swipe-ignore
          @mousemove.stop
        >
          <div
            class="relative"
            :class="isFullScreen ? 'bg-base-100' : 'h-full w-full'"
            :style="chartSurfaceStyle"
          >
            <div
              ref="chartRef"
              class="h-full w-full"
            />
            <div
              v-if="isEmpty"
              class="text-base-content/50 absolute inset-0 flex items-center justify-center"
            >
              {{ t('noData') }}
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { activeConnections } from '@/assembly/connections'
import { escapeChartHtml } from '@/components/charts/chart-tooltip'
import { useChartTheme, useEChart, type EChartOption } from '@/composables/use-echart'
import { getConnectionChains, getConnectionRule, getConnectionSourceIP } from '@/helper'
import { backgroundImage } from '@/helper/indexeddb'
import { getIPLabelFromMap } from '@/helper/source-ip'
import { isMiddleScreen } from '@/helper/utils'
import { filteredActiveConnections } from '@/store/connections'
import { backendSignal } from '@/store/setup'
import { theme, topologyApplyConnectionFilter } from '@/store/settings'
import {
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  PauseIcon,
  PlayIcon,
} from '@heroicons/vue/24/outline'
import { useWindowSize } from '@vueuse/core'
import type { CSSProperties } from 'vue'
import { computed, nextTick, ref, shallowRef, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildTopologyData, topologyColors, type TopologyData } from './topology'

const { t } = useI18n()
const chartRef = ref<HTMLElement>()
const isFullScreen = ref(false)
const isManuallyPaused = ref(false)
const isTooltipVisible = ref(false)
const { width: windowWidth, height: windowHeight } = useWindowSize()
const { colors, fontFamily } = useChartTheme(chartRef)

const isPaused = computed(() => isManuallyPaused.value || isTooltipVisible.value)
const shouldRotate = computed(
  () => isFullScreen.value && isMiddleScreen.value && windowHeight.value > windowWidth.value,
)

const chartSurfaceStyle = computed<CSSProperties>(() => {
  if (!isFullScreen.value) return {}

  const style: CSSProperties = {
    backdropFilter: 'var(--app-glass, none)',
    WebkitBackdropFilter: 'var(--app-glass, none)',
    height: '100%',
    width: '100%',
  }

  if (!shouldRotate.value) return style

  return {
    ...style,
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: '100vh',
    height: '100vw',
    marginTop: '-50vw',
    marginLeft: '-50vh',
    transform: 'rotate(90deg)',
  }
})

const topologyData = shallowRef<TopologyData>({ nodes: [], links: [] })
watchEffect(() => {
  if (isPaused.value) return
  topologyData.value = buildTopologyData(
    (topologyApplyConnectionFilter.value
      ? filteredActiveConnections.value
      : activeConnections.value
    ).map((connection) => ({
      source: getIPLabelFromMap(getConnectionSourceIP(connection)),
      rule: getConnectionRule(connection),
      chains: getConnectionChains(connection),
    })),
    {
      sourceIPAddress: t('sourceIPAddress'),
      ruleMatch: t('ruleMatch'),
      proxyChainEntry: t('proxyChainEntry'),
      proxyChainExit: t('proxyChainExit'),
      unknown: t('unknown'),
    },
  )
})
const isEmpty = computed(() => topologyData.value.nodes.length === 0)

// Pause the data snapshot, not theme and layout updates.
const nodes = computed(() => {
  const palette = topologyColors(theme.value)
  return topologyData.value.nodes.map((node) => ({
    ...node,
    itemStyle: { color: palette[node.layer] },
  }))
})

const options = computed<EChartOption>(() => ({
  backgroundColor: 'transparent',
  textStyle: {
    fontFamily: fontFamily.value || 'inherit',
    color: colors.text,
  },
  tooltip: {
    trigger: 'item',
    triggerOn: 'mousemove',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    textStyle: {
      color: colors.text,
    },
    formatter: (params: unknown) => {
      const { dataType, data } = params as {
        dataType: 'node' | 'edge'
        data: {
          name: string
          nodeType?: string
          source: number
          target: number
          value: number
          originalValue?: number
        }
      }

      if (dataType === 'node') {
        return `${escapeChartHtml(data.name)}<br/>${escapeChartHtml(t('nodeType'))}: ${escapeChartHtml(
          data.nodeType || t('unknown'),
        )}`
      }

      if (dataType === 'edge') {
        const sourceNode = topologyData.value.nodes.find((node) => node.id === data.source)
        const targetNode = topologyData.value.nodes.find((node) => node.id === data.target)
        const count = data.originalValue ?? data.value

        if (sourceNode && targetNode) {
          return `${escapeChartHtml(sourceNode.name)} → ${escapeChartHtml(
            targetNode.name,
          )}<br/>${escapeChartHtml(t('connectionCount'))}: ${escapeChartHtml(count)}`
        }

        return `${escapeChartHtml(t('connectionCount'))}: ${escapeChartHtml(count)}`
      }

      return ''
    },
  },
  series: [
    {
      id: 'sankey',
      type: 'sankey',
      layout: 'none',
      data: nodes.value,
      links: topologyData.value.links,
      emphasis: {
        focus: 'trajectory',
      },
      lineStyle: {
        color: 'gradient',
        opacity: 0.43,
        curveness: 0.5,
      },
      itemStyle: {
        borderWidth: 0,
      },
      label: {
        color: colors.text,
        fontSize: isMiddleScreen.value ? 10 : 12,
        formatter: (params: { name: string }) => {
          const maxLength = isFullScreen.value ? 45 : isMiddleScreen.value ? 20 : 30
          return params.name.length > maxLength
            ? `${params.name.substring(0, maxLength)}...`
            : params.name
        },
      },
      nodeGap: 4,
      nodeWidth: 15,
      nodeAlign: 'left',
      animation: true,
      animationDuration: 1000,
      animationEasing: 'cubicOut',
      animationDelay: (index: number) => index * 50,
    },
  ],
}))

const { chart, resize } = useEChart(chartRef, options, {
  isEmpty,
  onInit: (chart) => {
    const showTooltip = () => {
      isTooltipVisible.value = true
    }
    const hideTooltip = () => {
      isTooltipVisible.value = false
    }

    chart.on('showTip', showTooltip)
    chart.on('hideTip', hideTooltip)

    return () => {
      chart.off('showTip', showTooltip)
      chart.off('hideTip', hideTooltip)
    }
  },
})

watch(
  backendSignal,
  () => {
    isTooltipVisible.value = false
    topologyData.value = { nodes: [], links: [] }
    chart.value?.dispatchAction({ type: 'hideTip' })
    chart.value?.clear()
  },
  { flush: 'sync' },
)

watch([isFullScreen, shouldRotate, windowWidth, windowHeight], () => {
  nextTick(resize)
})
</script>
