import { ROUTE_ICON_MAP, ROUTE_NAME, SETTINGS_MENU_KEY } from '@/constant'
import { HomeIcon, ServerIcon } from '@heroicons/vue/24/outline'
import type { Component } from 'vue'

export type SettingsCategoryItem = {
  key: string
  label: string
  section: string
  keywords?: string[]
  searchEntries?: Array<{ anchorKey: string; label: string }>
}

export type SettingsCategory = {
  key: SETTINGS_MENU_KEY
  label: string
  description: string
  icon: Component
  items: SettingsCategoryItem[]
}

export const DEFAULT_SETTINGS_MENU_ORDER = [
  SETTINGS_MENU_KEY.backend,
  SETTINGS_MENU_KEY.general,
  SETTINGS_MENU_KEY.overview,
  SETTINGS_MENU_KEY.proxies,
  SETTINGS_MENU_KEY.connections,
]

export const SETTINGS_MENU_LABELS: Record<SETTINGS_MENU_KEY, string> = {
  [SETTINGS_MENU_KEY.general]: 'settingsMenuGeneral',
  [SETTINGS_MENU_KEY.backend]: 'settingsMenuBackend',
  [SETTINGS_MENU_KEY.proxies]: 'settingsMenuProxies',
  [SETTINGS_MENU_KEY.connections]: 'settingsMenuConnections',
  [SETTINGS_MENU_KEY.overview]: 'settingsMenuOverview',
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    key: SETTINGS_MENU_KEY.backend,
    label: 'backendSettings',
    description: 'settingsDescriptionBackend',
    icon: ServerIcon,
    items: [
      {
        key: `${SETTINGS_MENU_KEY.backend}.backendSwitch`,
        label: 'backend',
        section: 'settingsSectionCurrentBackend',
        keywords: [
          '后端 API 服务器 控制器',
          '後端 伺服器 控制介面',
          'backend API controller server',
          'бэкенд сервер контроллер',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.coreVersion`,
        label: 'coreVersion',
        section: 'settingsSectionCoreOperations',
        keywords: ['内核版本', '核心版本', 'core version Mihomo Clash', 'версия ядра'],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.upgradeCore`,
        label: 'upgradeCore',
        section: 'settingsSectionCoreOperations',
        keywords: [
          '内核升级 更新内核 版本',
          '核心升級 更新核心 版本',
          'core upgrade update kernel version',
          'обновление ядра версия',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.restartCore`,
        label: 'restartCore',
        section: 'settingsSectionCoreOperations',
        keywords: [
          '重启内核 重启服务',
          '重新啟動核心 重新啟動服務',
          'restart core reboot',
          'перезапуск ядра',
          '重啟核心',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.reloadConfigs`,
        label: 'reloadConfigs',
        section: 'settingsSectionCoreOperations',
        keywords: [
          '重载配置 重新加载',
          '重新載入設定 重載設定',
          'reload config',
          'перезагрузка конфигурации',
          '重載配置',
          'Reload configs',
          'Перезагрузить конфигурации',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.updateConfigs`,
        label: 'updateConfigs',
        section: 'settingsSectionCoreOperations',
        keywords: [
          '更新配置 YAML 配置文件',
          '更新設定 設定檔 YAML',
          'update config YAML configuration',
          'обновление конфигурации YAML',
          '更新配置',
          'Update configs',
          'Обновить конфигурации',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.updateGeoDatabase`,
        label: 'updateGeoDatabase',
        section: 'settingsSectionCoreOperations',
        keywords: [
          'GeoIP Geosite GEO 数据库',
          'GeoIP Geosite 資料庫',
          'geo database geosite geoip',
          'база Geo GeoIP Geosite',
          '更新GEO',
          'Update GEO database',
          'Обновить GEO',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.flushDNSCache`,
        label: 'flushDNSCache',
        section: 'settingsSectionCoreOperations',
        keywords: [
          'DNS 清理缓存',
          'DNS 清除快取',
          'DNS cache clear flush',
          'очистить кэш DNS',
          '清空DNS缓存',
          '清空DNS快取',
          'Flush DNS cache',
          'Очистить DNS кэш',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.flushFakeIP`,
        label: 'flushFakeIP',
        section: 'settingsSectionCoreOperations',
        keywords: [
          'Fake IP fake-ip 清空',
          'Fake IP fake-ip 清除',
          'fake IP cache clear flush',
          'очистка Fake IP',
          '清空Fake IP',
          'Flush fake IP',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.flushSmartWeights`,
        label: 'flushSmartWeights',
        section: 'settingsSectionCoreOperations',
        keywords: [
          'Smart 权重 重置',
          'Smart 權重 重置',
          'Smart weights reset clear',
          'сброс весов Smart',
          '清空Smart权重',
          '清空Smart權重',
          'Clear smart weights',
          'Очистить Smart веса',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.dnsQuery`,
        label: 'DNSQuery',
        section: 'settingsSectionDiagnostics',
        keywords: [
          'dns',
          'DNS 域名解析 查询',
          'DNS 網域解析 查詢',
          'DNS lookup query resolve',
          'запрос DNS разрешение домена',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.ports`,
        label: 'ports',
        section: 'settingsSectionNetworkListening',
        keywords: [
          '端口 SOCKS HTTP Redir Mixed',
          '連接埠 SOCKS HTTP',
          'ports listening port',
          'порты порт прослушивания',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.tunMode`,
        label: 'tunMode',
        section: 'settingsSectionNetworkListening',
        keywords: [
          'TUN 虚拟网卡 透明代理',
          'TUN 虛擬網路介面',
          'TUN mode virtual interface',
          'режим TUN виртуальный интерфейс',
          'Tun 模式',
          'Режим Tun',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.tunStack`,
        label: 'tunStack',
        section: 'settingsSectionNetworkListening',
        keywords: [
          'tun',
          'stack',
          'gvisor',
          'system',
          'mixed',
          'mips',
          '协议栈 TUN Mips Mixed System gVisor',
          '協定堆疊 TUN',
          'TUN stack protocol stack',
          'стек TUN',
          'Tun 堆栈',
          'Tun 堆疊',
          'Стек Tun',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.allowLan`,
        label: 'allowLan',
        section: 'settingsSectionNetworkListening',
        keywords: [
          '局域网 LAN 本地网络',
          '區域網路 LAN',
          'LAN local network',
          'локальная сеть LAN',
          'Разрешить локальную сеть',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.checkCoreUpgrade`,
        label: 'checkCoreUpgrade',
        section: 'settingsSectionCoreUpdates',
        keywords: [
          '检查内核更新 检测升级',
          '檢查核心更新',
          'check core updates',
          'проверка обновлений ядра',
          'Проверить доступность обновления ядра',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.backend}.autoUpgradeCore`,
        label: 'autoUpgradeCore',
        section: 'settingsSectionCoreUpdates',
        keywords: [
          '自动升级内核 自动更新',
          '自動更新核心',
          'automatic core update',
          'автообновление ядра',
          'Автоматически обновлять ядро до новой версии',
        ],
      },
    ],
  },
  {
    key: SETTINGS_MENU_KEY.general,
    label: 'zashboardSettings',
    description: 'settingsDescriptionGeneral',
    icon: HomeIcon,
    items: [
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.actions`,
        label: 'actions',
        section: 'settingsSectionApplication',
        keywords: [
          '面板管理 设置备份',
          '面板管理 設定備份',
          'dashboard management settings backup',
          'настройки панели резервная копия',
        ],
        searchEntries: [
          {
            anchorKey: `${SETTINGS_MENU_KEY.general}.zashboardSettings.actions.dashboardVersion`,
            label: 'dashboardVersion',
          },
          {
            anchorKey: `${SETTINGS_MENU_KEY.general}.zashboardSettings.actions.upgradeDashboard`,
            label: 'upgradeDashboard',
          },
          {
            anchorKey: `${SETTINGS_MENU_KEY.general}.zashboardSettings.actions`,
            label: 'dashboardSettings',
          },
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.autoSwitchTheme`,
        label: 'autoSwitchTheme',
        section: 'appearance',
        keywords: [
          '外观模式 自动切换主题 自动主题 跟随系统 深浅色',
          '外觀模式 自動切換主題 自動主題 跟隨系統',
          'auto theme appearance system',
          'автотема системная тема',
          'Auto-switch theme',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.defaultTheme`,
        label: 'defaultTheme',
        section: 'appearance',
        keywords: [
          '默认主题 浅色',
          '預設主題 淺色',
          'default light theme',
          'светлая тема по умолчанию',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.darkTheme`,
        label: 'darkTheme',
        section: 'appearance',
        keywords: [
          '深色主题 暗黑 夜间',
          '深色主題 夜間',
          'dark theme night mode',
          'тёмная тема ночной режим',
          'Темная тема',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.customBackgroundURL`,
        label: 'customBackgroundURL',
        section: 'appearance',
        keywords: ['背景图 壁纸', '背景圖片 桌布', 'background wallpaper', 'фон обои', 'URL фона'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.transparent`,
        label: 'transparent',
        section: 'appearance',
        keywords: ['透明度 不透明度', 'opacity transparency', 'прозрачность непрозрачность'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.blurIntensity`,
        label: 'blurIntensity',
        section: 'appearance',
        keywords: ['虚化 模糊 毛玻璃', '模糊 毛玻璃', 'blur glass', 'размытие'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.fonts`,
        label: 'fonts',
        section: 'appearance',
        keywords: ['字体 字号', '字體 字型', 'font typography', 'шрифт'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.emoji`,
        label: 'emoji',
        section: 'appearance',
        keywords: ['表情 表情符号', '表情符號', 'emoji emoticon', 'эмодзи', 'Emoji'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.customCSS`,
        label: 'customCSS',
        section: 'appearance',
        keywords: ['css', 'style', 'CSS 样式', 'CSS 樣式', 'CSS style', 'CSS стили'],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.language`,
        label: 'language',
        section: 'settingsSectionApplication',
        keywords: [
          '语言 简体 繁体 英语 俄语',
          '語言 簡體 繁體 英文 俄文',
          'language locale',
          'язык',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.zashboardSettings.autoUpgradeDashboard`,
        label: 'autoUpgradeDashboard',
        section: 'settingsSectionApplication',
        keywords: [
          '面板自动更新',
          '面板自動更新',
          'automatic dashboard update',
          'автообновление панели',
          'Автоматически обновлять панель до новой версии',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.autoDisconnectIdleUDP`,
        label: 'autoDisconnectIdleUDP',
        section: 'settingsSectionNetworkData',
        keywords: [
          'UDP 自动关闭 启动',
          'UDP 自動關閉',
          'UDP disconnect startup',
          'закрытие UDP при запуске',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.autoDisconnectIdleUDPTime`,
        label: 'autoDisconnectIdleUDPTime',
        section: 'settingsSectionNetworkData',
        keywords: [
          'UDP 时长 超时',
          'UDP 時間 逾時',
          'UDP age limit',
          'возраст UDP время',
          'Лимит времени UDP-соединения',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.IPInfoAPI`,
        label: 'IPInfoAPI',
        section: 'settingsSectionNetworkData',
        keywords: [
          'IP 归属 查询 数据源',
          'IP 歸屬 查詢 資料來源',
          'IP lookup data source',
          'сведения IP источник',
          'IP信息API',
          'IP資訊API',
          'IP info API',
          'API информации о IP',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.geoipCountryDatabaseURL`,
        label: 'geoipCountryDatabaseURL',
        section: 'settingsSectionNetworkData',
        keywords: [
          'GeoIP 国家库 MMDB',
          'GeoIP 國家資料庫 MMDB',
          'GeoIP country MMDB',
          'GeoIP база стран',
          'GeoIP 國家庫地址',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.geoipASNDatabaseURL`,
        label: 'geoipASNDatabaseURL',
        section: 'settingsSectionNetworkData',
        keywords: [
          'GeoIP ASN 运营商 数据库',
          'GeoIP ASN 電信業者 資料庫',
          'GeoIP ASN database',
          'GeoIP база ASN',
          'GeoIP ASN 庫地址',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.scrollAnimationEffect`,
        label: 'scrollAnimationEffect',
        section: 'settingsSectionInteraction',
        keywords: [
          '滚动 动画',
          '捲動 動畫',
          'scroll animation',
          'анимация прокрутки',
          '滚动动画效果',
          '滾動動畫效果',
          'Scroll animation effect',
          'Эффект анимации прокрутки',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.swipeInPages`,
        label: 'swipeInPages',
        section: 'settingsSectionInteraction',
        keywords: [
          '滑屏 左右切页 手势',
          '滑動 切換頁面',
          'swipe pages gesture',
          'смахивание страницы',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.swipeInTabs`,
        label: 'swipeInTabs',
        section: 'settingsSectionInteraction',
        keywords: [
          '左右滑动 标签',
          '滑動 分頁 標籤',
          'swipe tabs',
          'смахивание вкладки',
          '滑动切换页面二级标签',
          '滑動切換頁面二級標籤',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.disablePullToRefresh`,
        label: 'disablePullToRefresh',
        section: 'settingsSectionInteraction',
        keywords: [
          '下拉刷新',
          '下拉重新整理',
          'pull to refresh',
          'обновление смахиванием',
          '禁用下拉重新整理',
          'Отключить свойство обновления',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.general}.shortcuts`,
        label: 'keyboardShortcuts',
        section: 'settingsSectionInteraction',
        keywords: [
          '快捷键 键盘',
          '快速鍵 鍵盤',
          'keyboard shortcut hotkey',
          'сочетание клавиш',
          '快捷键设置',
          '快捷鍵設定',
          'Горячие клавиши',
        ],
      },
    ],
  },
  {
    key: SETTINGS_MENU_KEY.overview,
    label: 'overviewSettings',
    description: 'settingsDescriptionOverview',
    icon: ROUTE_ICON_MAP[ROUTE_NAME.overview],
    items: [
      {
        key: `${SETTINGS_MENU_KEY.overview}.overviewCardSettings`,
        label: 'overviewCardSettings',
        section: 'settingsSectionCardsLayout',
        keywords: [
          '概览卡片 排序 显示 隐藏 布局',
          '概覽卡片 排序 顯示 隱藏 版面配置',
          'overview cards reorder sort show hide layout visibility',
          'карточки обзора порядок сортировка показать скрыть расположение',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.overview}.splitOverviewPage`,
        label: 'splitOverviewPage',
        section: 'settingsSectionCardsLayout',
        keywords: [
          '概览 首页 独立页面',
          '概覽 首頁',
          'overview separate page',
          'обзор отдельная страница',
          '分离概览页',
          '分離概覽頁',
          'Split overview page',
          'Разделить страницу с обзором',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.overview}.autoIPCheckWhenStart`,
        label: 'autoIPCheckWhenStart',
        section: 'settingsSectionStartupChecks',
        keywords: [
          '开机 启动 自动检测 IP',
          '啟動 IP 偵測',
          'startup IP check',
          'проверка IP при запуске',
          'Auto-check IP on startup',
          'Автоматическая проверка IP при запуске',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.overview}.autoConnectionCheckWhenStart`,
        label: 'autoConnectionCheckWhenStart',
        section: 'settingsSectionStartupChecks',
        keywords: [
          '启动 检查连接',
          '啟動 連線檢查',
          'startup connection check',
          'проверка соединений',
          'Auto-check connections on startup',
          'Автоматическая проверка соединений при запуске',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.overview}.showStatisticsWhenSidebarCollapsed`,
        label: 'showStatisticsWhenSidebarCollapsed',
        section: 'settingsSectionDesktopSidebar',
        keywords: [
          '侧栏 折叠 统计',
          '側邊欄 收合 統計',
          'collapsed sidebar statistics',
          'свёрнутая боковая панель',
          '側邊欄摺疊時顯示統計',
          'Show statistics when the sidebar is collapsed',
          'Показать статистику при сворачивании панели',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.overview}.numberOfChartsInSidebar`,
        label: 'numberOfChartsInSidebar',
        section: 'settingsSectionDesktopSidebar',
        keywords: ['侧栏 图表 数量', '側邊欄 圖表', 'sidebar charts', 'графики боковой панели'],
      },
    ],
  },
  {
    key: SETTINGS_MENU_KEY.proxies,
    label: 'proxySettings',
    description: 'settingsDescriptionProxies',
    icon: ROUTE_ICON_MAP[ROUTE_NAME.proxies],
    items: [
      {
        key: `${SETTINGS_MENU_KEY.proxies}.speedtestMode`,
        label: 'speedtestMode',
        section: 'latency',
        keywords: [
          '测速 延迟测试 测速方式',
          '測速 延遲測試',
          'speedtest latency test mode',
          'тест задержки',
          '測速方式',
          'Speedtest mode',
          'Режим теста скорости',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.speedtestUrl`,
        label: 'speedtestUrl',
        section: 'latency',
        keywords: [
          '测速地址 延迟 URL',
          '測速網址 延遲測試',
          'speedtest URL latency URL',
          'URL теста задержки',
          '測速地址',
          'Speedtest URL',
          'URL теста скорости',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.speedtestTimeout`,
        label: 'speedtestTimeout',
        section: 'latency',
        keywords: [
          '测速超时 延迟',
          '測速逾時',
          'speedtest timeout',
          'тайм-аут теста',
          '測速超時',
          'Speedtest timeout',
          'Таймаут теста скорости',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.lowLatency`,
        label: 'lowLatencyDesc',
        section: 'latency',
        keywords: [
          '黄色 延迟 阈值',
          '黃色 延遲 臨界值',
          'yellow latency threshold',
          'жёлтый порог задержки',
          '黄色的阈值',
          '黃色的閾值',
          'Yellow threshold',
          'Желтый порог',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.mediumLatency`,
        label: 'mediumLatencyDesc',
        section: 'latency',
        keywords: [
          '红色 延迟 阈值',
          '紅色 延遲 臨界值',
          'red latency threshold',
          'красный порог задержки',
          '红色的阈值',
          '紅色的閾值',
          'Red threshold',
          'Красный порог',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.ipv6Test`,
        label: 'ipv6Test',
        section: 'latency',
        keywords: ['IPv6 测试', 'IPv6 測試', 'IPv6 test', 'тест IPv6'],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.independentLatencyTest`,
        label: 'independentLatencyTest',
        section: 'latency',
        keywords: [
          '独立测速 延迟',
          '獨立延遲測試',
          'independent latency test',
          'независимый тест задержки',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.groupTestUrls`,
        label: 'groupTestUrls',
        section: 'latency',
        keywords: [
          '策略组 代理组 测速链接',
          '策略群組 測試網址',
          'group speedtest URL',
          'URL теста группы',
          '组测试链接',
          '組測試連結',
          'Group test URLs',
          'Группа тестовых URL',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.proxyFolderMode`,
        label: 'proxyFolderMode',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          '文件夹 代理组 分组',
          '資料夾 策略群組',
          'proxy folders groups',
          'папки группы прокси',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.twoColumnProxyGroup`,
        label: 'twoColumnProxyGroup',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          '双列 代理组 卡片',
          '雙欄 策略群組',
          'two column proxy groups',
          'два столбца группы',
          '双列显示代理组',
          '雙列顯示代理組',
          'Группа прокси в два столбца',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.truncateProxyName`,
        label: 'truncateProxyName',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          '节点 名称 截断',
          '節點 名稱 縮短',
          'truncate node name',
          'сократить имя узла',
          '截斷節點名稱',
          'Truncate proxy name',
          'Усечение имени прокси',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.displayGlobalByMode`,
        label: 'displayGlobalByMode',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          'GLOBAL 全局 模式',
          'GLOBAL 全域 模式',
          'global group mode',
          'GLOBAL режим',
          '根据模式显示 GLOBAL',
          '根據模式顯示 GLOBAL',
          'Show GLOBAL based on mode',
          'Отображать GLOBAL по режиму',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.proxyPreviewType`,
        label: 'proxyPreviewType',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          '代理节点 预览',
          '節點 預覽',
          'node preview',
          'предпросмотр узлов',
          'Proxy preview type',
          'Тип предварительного просмотра прокси',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.proxyCardSize`,
        label: 'proxyCardSize',
        section: 'settingsSectionProxyDisplay',
        keywords: [
          '节点 卡片 大小',
          '節點 卡片 大小',
          'node card size',
          'размер карточки узла',
          'Proxy card size',
          'Размер карточки прокси',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.proxyGroupIconSize`,
        label: 'proxyGroupIconSize',
        section: 'settingsSectionProxyAdvanced',
        keywords: [
          '策略组 图标 尺寸',
          '策略群組 圖示 大小',
          'proxy group icon size',
          'размер значка группы',
          '策略組圖示尺寸',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.proxyGroupIconMargin`,
        label: 'proxyGroupIconMargin',
        section: 'settingsSectionProxyAdvanced',
        keywords: [
          '策略组 图标 间距',
          '策略群組 圖示 間距',
          'group icon spacing margin',
          'интервал значков',
          '策略組圖示間距',
          'Proxy group icon margin',
          'Отступ иконки группы прокси',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.proxies}.iconSettings`,
        label: 'icon',
        section: 'settingsSectionProxyAdvanced',
        keywords: ['图标 自定义图标', '圖示 自訂圖示', 'icon custom icon', 'значок иконка'],
      },
    ],
  },
  {
    key: SETTINGS_MENU_KEY.connections,
    label: 'connectionSettings',
    description: 'settingsDescriptionConnections',
    icon: ROUTE_ICON_MAP[ROUTE_NAME.connections],
    items: [
      {
        key: `${SETTINGS_MENU_KEY.connections}.connectionStyle`,
        label: 'connectionStyle',
        section: 'settingsSectionConnectionDisplay',
        keywords: [
          '连接 卡片 表格',
          '連線 卡片 表格',
          'connection card table',
          'соединения карточка таблица',
          'Стиль подключения',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.connections}.proxyChainDirection`,
        label: 'proxyChainDirection',
        section: 'settingsSectionConnectionDisplay',
        keywords: ['代理链 方向', '代理鏈 方向', 'proxy chain direction', 'направление цепочки'],
      },
      {
        key: `${SETTINGS_MENU_KEY.connections}.tableWidthMode`,
        label: 'tableWidthMode',
        section: 'settingsSectionConnectionDisplay',
        keywords: [
          '表格 宽度',
          '表格 寬度',
          'table width',
          'ширина таблицы',
          '表格宽度模式',
          '表格寬度模式',
          'Table width mode',
          'Режим ширины таблицы',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.connections}.tableSize`,
        label: 'tableSize',
        section: 'settingsSectionConnectionDisplay',
        keywords: ['表格 大小 尺寸', '表格 大小', 'table size', 'размер таблицы'],
      },
      {
        key: `${SETTINGS_MENU_KEY.connections}.resolveClientHostname`,
        label: 'resolveClientHostname',
        section: 'settingsSectionClientIdentity',
        keywords: [
          '主机名 反向 DNS 解析',
          '主機名稱 反向 DNS',
          'reverse DNS hostname client',
          'имя хоста обратный DNS',
          '反向解析源 IP 主机名',
          '反向解析來源 IP 主機名稱',
          'Resolve source IP hostnames',
          'Разрешать имена исходных IP',
        ],
      },
      {
        key: `${SETTINGS_MENU_KEY.connections}.sourceIPLabels`,
        label: 'sourceIPLabels',
        section: 'settingsSectionClientIdentity',
        keywords: [
          '源 IP 客户端 标签',
          '來源 IP 用戶端 標籤',
          'source IP label client',
          'метка IP источника',
          '源IP标签',
          '源IP標籤',
          'Метки исходного IP',
        ],
      },
    ],
  },
]

export function getAllKeysForCategory(categoryKey: SETTINGS_MENU_KEY): string[] {
  const category = SETTINGS_CATEGORIES.find((c) => c.key === categoryKey)
  if (!category) return []
  return [category.key, ...category.items.map((item) => item.key)]
}

export function getAllSettingKeys(): string[] {
  return SETTINGS_CATEGORIES.flatMap((c) => getAllKeysForCategory(c.key))
}

export const GENERAL_ITEM_KEYS = keyMapByLabel(SETTINGS_MENU_KEY.general)
export const OVERVIEW_ITEM_KEYS = keyMapByLabel(SETTINGS_MENU_KEY.overview)
export const BACKEND_ITEM_KEYS = keyMapByLabel(SETTINGS_MENU_KEY.backend)
export const PROXIES_ITEM_KEYS = keyMapByLabel(SETTINGS_MENU_KEY.proxies)
export const CONNECTIONS_ITEM_KEYS = keyMapByLabel(SETTINGS_MENU_KEY.connections)

function keyMapByLabel(categoryKey: SETTINGS_MENU_KEY): Record<string, string> {
  const category = SETTINGS_CATEGORIES.find((c) => c.key === categoryKey)
  return Object.fromEntries((category?.items ?? []).map((i) => [i.label, i.key]))
}
