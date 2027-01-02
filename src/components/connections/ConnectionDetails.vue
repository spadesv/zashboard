<template>
  <DialogWrapper
    v-model="connectionDetailModalShow"
    :title="$t('connectionDetails')"
    :no-padding="true"
    box-class="max-w-160"
  >
    <template #title-right>
      <button
        v-if="sourceIP"
        type="button"
        class="btn btn-ghost btn-xs absolute top-2 right-10"
        :title="$t('sourceIPLabels')"
        :aria-label="$t('sourceIPLabels')"
        @click="sourceIPDialogVisible = true"
      >
        <PencilSquareIcon class="h-4 w-4" />
        <span>{{ $t('sourceIPLabelsShort') }}</span>
      </button>
    </template>

    <div class="flex h-[70dvh] max-h-[70dvh] flex-col overflow-hidden">
      <div class="m-2 mb-0 shrink-0">
        <SegmentedControl
          block
          :model-value="activeTab"
          :options="tabOptions"
          @update:model-value="activeTab = $event as TabType"
        />
      </div>

      <div
        v-if="activeTab === 'overview'"
        class="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
      >
        <template
          v-for="section in sections"
          :key="section.id"
        >
          <div
            class="border-base-content/8 bg-base-200/40 rounded-[var(--detail-radius,var(--radius-lg))] border p-3"
          >
            <div class="text-primary mb-2 text-sm font-semibold">{{ section.title }}</div>
            <div class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <template
                v-for="row in section.rows"
                :key="row.label"
              >
                <div class="text-base-content/60">{{ row.label }}</div>
                <div class="min-w-0 break-all">{{ row.value }}</div>
              </template>
            </div>
          </div>

          <div
            v-if="section.id === 'sourceAndDestination' && showGeoInfo"
            class="border-base-content/8 bg-base-200/40 rounded-[var(--detail-radius,var(--radius-lg))] border p-3 text-sm"
          >
            <div class="text-primary mb-2 font-semibold">{{ $t('geoInfo') }}</div>
            <div class="flex flex-wrap items-center gap-1">
              <ArrowRightCircleIcon class="h-4 w-4 shrink-0" />
              <div>{{ details?.ip }}</div>
              <div>( AS{{ details?.asn }} )</div>
            </div>
            <div class="mt-1 flex flex-wrap">
              <div
                class="mr-3 flex items-center gap-1"
                v-if="details?.country"
              >
                <MapPinIcon class="h-4 w-4 shrink-0" />
                <template v-if="details?.city && details?.city !== details?.country">
                  {{ details?.city }},
                </template>
                <template v-else-if="details?.region && details?.region !== details?.country">
                  {{ details?.region }},
                </template>
                {{ details?.country }}
              </div>
              <div class="flex items-center gap-1">
                <ServerIcon class="h-4 w-4 shrink-0" />
                {{ details?.organization }}
              </div>
            </div>
          </div>
        </template>
      </div>

      <div
        v-if="activeTab === 'raw'"
        class="border-base-content/8 bg-base-200 mx-3 mt-3 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--detail-radius,var(--radius-xl))] border"
      >
        <div class="flex h-[2.875rem] shrink-0 items-center justify-end px-2">
          <button
            type="button"
            class="border-base-content/10 bg-base-content/[0.04] text-base-content/85 hover:text-primary focus-visible:outline-primary inline-grid h-8 w-[2.125rem] shrink-0 place-items-center rounded-[var(--control-radius,var(--radius-selector))] border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
            :aria-label="copyLabel"
            :title="copyLabel"
            :disabled="!infoConn"
            @click="copyRawJson"
          >
            <CheckIcon
              v-if="copied"
              class="text-success size-[1.0625rem]"
              aria-hidden="true"
            />
            <svg
              v-else
              class="size-[1.0625rem]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.65"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <rect
                x="8"
                y="8"
                width="12"
                height="13"
                rx="2"
              />
              <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3" />
            </svg>
          </button>
        </div>
        <div class="min-h-0 flex-1 overflow-auto overscroll-contain px-3 pb-4">
          <VueJsonPretty :data="infoConn">
            <template #renderNodeValue="{ node, defaultValue }">
              <template
                v-if="
                  (node.path.startsWith('root.chains') || node.path.startsWith('root.chainList')) &&
                  proxyMap[node.content]?.icon
                "
              >
                <span
                  >"<ProxyIcon
                    :icon="proxyMap[node.content].icon"
                    class="inline-block"
                    :margin="0"
                  />
                  {{ node.content }}"
                </span>
              </template>
              <template v-else>
                {{ defaultValue }}
              </template>
            </template>
          </VueJsonPretty>
        </div>
      </div>

      <div
        v-if="proxyChainStart && activeTab === 'proxies'"
        class="flex flex-1 flex-col overflow-y-auto"
        :class="PROXIES_PARENT_CLASS"
      >
        <div class="shrink-0 p-3 pb-0">
          <ProxyChainPath
            :proxy="proxyChainStart"
            :selected="selectedProxy"
            :show-now-node="true"
            :show-latency="true"
            @update:selected="selectedProxy = $event"
          />
        </div>
        <ProxyGroupPanel :name="selectedProxy || proxyChainStart" />
      </div>
    </div>
  </DialogWrapper>

  <SourceIPLabels
    v-model="sourceIPDialogVisible"
    :show-trigger="false"
    :default-key="sourceIP"
  />
</template>

<script setup lang="ts">
import { getIPInfo, type IPInfo } from '@/api/geoip'
import { getConnectionDisplayValue } from '@/assembly/connections'
import { proxyMap } from '@/assembly/proxies'
import DialogWrapper from '@/components/common/DialogWrapper.vue'
import ProxyChainPath from '@/components/common/ProxyChainPath.vue'
import SegmentedControl, { type SegmentOption } from '@/components/common/SegmentedControl.vue'
import ProxyGroupPanel from '@/components/proxies/ProxyGroupPanel.vue'
import SourceIPLabels from '@/components/settings/connections/SourceIPLabels.vue'
import { useConnections } from '@/composables/use-connections'
import { CONNECTIONS_TABLE_ACCESSOR_KEY } from '@/constant'
import { getConnectionChains, getConnectionSourceIP, getDestinationFromConnection } from '@/helper'
import { copyToClipboard } from '@/helper/clipboard'
import { showNotification } from '@/helper/notification'
import { PROXIES_PARENT_CLASS } from '@/helper/utils'
import { backendSignal } from '@/store/setup'
import { IPInfoAPI, proxyChainDirection } from '@/store/settings'
import {
  ArrowRightCircleIcon,
  CheckIcon,
  MapPinIcon,
  PencilSquareIcon,
  ServerIcon,
} from '@heroicons/vue/24/outline'
import * as ipaddr from 'ipaddr.js'
import { last } from 'lodash'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import VueJsonPretty from 'vue-json-pretty'
import 'vue-json-pretty/lib/styles.css'
import ProxyIcon from '../proxies/ProxyIcon.vue'

const KEY = CONNECTIONS_TABLE_ACCESSOR_KEY

const { infoConn, connectionDetailModalShow } = useConnections()
const { t } = useI18n()
const details = ref<IPInfo | null>(null)
const selectedProxy = ref('')
const sourceIPDialogVisible = ref(false)
type TabType = 'overview' | 'raw' | 'proxies'
const tabLabel: Record<TabType, string> = {
  overview: 'connectionSummary',
  raw: 'rawData',
  proxies: 'proxies',
}
const activeTab = ref<TabType>('overview')

const copied = ref(false)
const copyLabel = computed(() => t(copied.value ? 'copySuccess' : 'copyRawJson'))
let copyTimer: ReturnType<typeof setTimeout> | undefined
let copyRequest = 0

const resetCopy = () => {
  copyRequest++
  clearTimeout(copyTimer)
  copied.value = false
}

watch([activeTab, connectionDetailModalShow, infoConn], resetCopy)
onUnmounted(resetCopy)

const copyRawJson = async () => {
  if (!infoConn.value) return
  const request = ++copyRequest
  try {
    await copyToClipboard(JSON.stringify(infoConn.value, null, 2))
    if (request !== copyRequest) return
    clearTimeout(copyTimer)
    copied.value = true
    copyTimer = setTimeout(() => {
      copied.value = false
    }, 1500)
  } catch {
    if (request !== copyRequest) return
    resetCopy()
    showNotification({ content: 'copyFailed', type: 'alert-error' })
  }
}

const destinationIP = computed(() =>
  infoConn.value ? getDestinationFromConnection(infoConn.value) : undefined,
)
const sourceIP = computed(() => (infoConn.value ? getConnectionSourceIP(infoConn.value) : ''))
const isValidDestinationIP = computed(
  () => !!destinationIP.value && ipaddr.isValid(destinationIP.value),
)
const isPrivateIP = computed(() => {
  if (!isValidDestinationIP.value) {
    return false
  }

  const addr = ipaddr.parse(destinationIP.value!)
  const range = addr.range()

  return ['private', 'uniqueLocal', 'loopback', 'linkLocal'].includes(range)
})
const showGeoInfo = computed(
  () => isValidDestinationIP.value && !isPrivateIP.value && !!details.value,
)

const proxyChainStart = computed(() => {
  if (!infoConn.value || !getConnectionChains(infoConn.value).length) {
    return null
  }

  return last(getConnectionChains(infoConn.value))
})

const availableTabs = computed<TabType[]>(() => {
  const tabs: TabType[] = ['overview', 'raw']

  if (proxyChainStart.value) tabs.push('proxies')

  return tabs
})
const tabOptions = computed<SegmentOption[]>(() =>
  availableTabs.value.map((tab) => ({
    value: tab,
    label: t(tabLabel[tab]),
  })),
)

const sectionDefs: { id: string; keys: CONNECTIONS_TABLE_ACCESSOR_KEY[] }[] = [
  {
    id: 'basic',
    keys: [KEY.Type, KEY.ConnectTime, KEY.Rule, KEY.Process, KEY.InboundUser],
  },
  {
    id: 'sourceAndDestination',
    keys: [
      KEY.SourceIP,
      KEY.SourcePort,
      KEY.Host,
      KEY.SniffHost,
      KEY.Destination,
      KEY.DestinationType,
      KEY.RemoteAddress,
    ],
  },
  { id: 'traffic', keys: [KEY.Download, KEY.Upload, KEY.DlSpeed, KEY.UlSpeed] },
  { id: 'outbound', keys: [KEY.Chains, KEY.Outbound] },
]

const sections = computed(() => {
  const conn = infoConn.value
  if (!conn) return []

  const options = {
    mode: 'table' as const,
    proxyChainDirection: proxyChainDirection.value,
    showFullProxyChain: true,
  }
  const rowsOf = (keys: CONNECTIONS_TABLE_ACCESSOR_KEY[]) =>
    keys
      .map((key) => ({
        label: t(key),
        value: String(getConnectionDisplayValue(conn, key, options) ?? ''),
      }))
      .filter((row) => row.value && row.value !== '-')

  return sectionDefs
    .map((def) => {
      const rows = rowsOf(def.keys)
      if (def.id === 'basic') {
        rows.unshift({ label: 'ID', value: conn.id })
      }
      return { id: def.id, title: t(def.id), rows }
    })
    .filter((section) => section.rows.length)
})

watch(
  () => proxyChainStart.value,
  (name) => {
    selectedProxy.value = name || ''
    if (!name && activeTab.value === 'proxies') {
      activeTab.value = 'overview'
    }
  },
  { immediate: true },
)

watch(
  () => connectionDetailModalShow.value,
  (show) => {
    if (show) {
      activeTab.value = 'overview'
    }
  },
)

watch(backendSignal, () => {
  details.value = null
})
watch([destinationIP, IPInfoAPI], ([newIP, api], _, onCleanup) => {
  const signal = backendSignal.value
  details.value = null
  if (!newIP || !isValidDestinationIP.value || isPrivateIP.value) return
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  getIPInfo(newIP, api, controller.signal)
    .then((res) => {
      if (!controller.signal.aborted && !signal.aborted) details.value = res
    })
    .catch(() => {})
})
</script>
