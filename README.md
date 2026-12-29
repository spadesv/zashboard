<div align="center">
  <h1>Zashboard</h1>
  <p><em>一款简洁、精致的 Mihomo 网络监控与管理面板。</em></p>
  <p>
    <a href="https://github.com/spadesv/zashboard/releases/latest/download/dist.zip"><strong>下载 dist.zip</strong></a>
    &nbsp; · &nbsp; <a href="./CHANGELOG.md">更新记录</a>
  </p>
  <br>
  <a href="./readme/pc.png"><img src="https://github.com/spadesv/zashboard/raw/1613f47525cce5351b3ee258f09136e192716779/readme/pc.png" width="74%" alt="Zashboard 桌面端界面"></a>
  &nbsp;
  <a href="./readme/mobile.png"><img src="https://github.com/spadesv/zashboard/raw/1613f47525cce5351b3ee258f09136e192716779/readme/mobile.png" width="21.5%" alt="Zashboard 手机端界面"></a>
</div>

<br>

### 关于这个 Fork

基于上游[尚未发布的 3.31.0](https://github.com/Zephyruso/zashboard/pull/824)，保留原有设计与使用体验，专注于 Mihomo 的兼容性、稳定性与长期维护。修订版本按 `-r1`、`-r2`、`-r3` 递增。

### 更新说明

- **面板更新**：请将 Mihomo 的 `external-ui-url` 指向本分支的 [dist.zip](https://github.com/spadesv/zashboard/releases/latest/download/dist.zip)，避免更新时覆盖为其他面板。无法核实下载地址时，面板会跳过自动更新，手动更新前请核对配置。
- **内核更新**：默认禁止面板升级内核，「升级内核」按钮显示锁形图标。独立安装的 Mihomo 可通过「设置 → 后端 → 当前后端 → 管理后端 → 编辑后端」启用「允许面板升级内核」；若需自动更新，还须开启「自动升级内核」。使用 Nikki 或由包管理器维护内核时，建议保持关闭，按原方式升级。

### 使用技巧

| 想做什么 | 怎么操作 |
| --- | --- |
| 切换后端 | 使用后端选择器，或按默认快捷键 `P` / `N` 切换 |
| 测试延迟 | 右键点击代理组或单个节点 |
| 调整连接表格 | 拖动表头调整列顺序，右键点击单元格复制内容 |
| 添加到主屏幕 | 通过支持 PWA 的浏览器安装面板，获得类似原生应用的体验 |

<details>
<summary>通过链接指定后端</summary>

下面的链接演示了如何指定另一台设备。

```text
http://192.168.1.1:9090/ui/#/setup?hostname=192.168.1.2&port=9090
```

这里从第一台设备打开面板，连接第二台设备的 API。跨设备访问时，目标后端需要允许面板所在的来源。建议在面板中输入密钥，避免密钥随链接进入浏览器历史记录。

| 参数 | 用途 |
| --- | --- |
| `hostname`、`port` | 后端地址和 API 端口 |
| `protocol` | `http` 或 `https`，默认沿用面板协议 |
| `secondaryPath` | 反向代理使用的额外路径 |
| `secret` | 后端认证密钥 |
| `disableUpgradeCore`、`disableTunMode` | 设为 `1`，分别隐藏内核升级按钮和 TUN 开关 |

</details>

<details>
<summary>本地构建与测试</summary>

使用 Node.js 24 和项目指定的 pnpm。在仓库根目录运行以下命令。

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

默认构建在本地打包 MiSans、HarmonyOS Sans、PingFang SC、Inter 和 Fira Sans，也可选择 System UI。字体文件随面板提供，无需连接字体 CDN。[字体来源与版本](./src/assets/fonts/README.md)

如只需一种字体，可用 `corepack pnpm build:misans-only`，将 `misans` 换成 `harmonyos`、`pingfang`、`inter` 或 `firasans` 即可切换构建。使用 `corepack pnpm build:no-fonts` 时仅提供 System UI，保留旗帜字体。

发布前先检查类型并构建。浏览器测试需要 Chrome 或 Chromium，具体用法见[测试说明](./test/README.md)。本地构建的文件位于 `dist/`。

```sh
corepack pnpm type-check
corepack pnpm build
corepack pnpm test:setup
corepack pnpm test:verify
corepack pnpm test:revision
corepack pnpm test:switch
corepack pnpm test:collapse
corepack pnpm test:isolation
corepack pnpm test:measurements
```

</details>

---

<div align="center">
  <p>感谢 <a href="https://github.com/Zephyruso/zashboard">Zephyruso</a> 多年来对 Zashboard 的用心开发与维护，也感谢所有为这个项目付出过的贡献者。</p>
  <p><sup>♠ &nbsp; SpadesV 的个人维护版本 &nbsp; · &nbsp; 非官方发布 &nbsp; · &nbsp; <a href="./LICENSE">MIT License</a></sup></p>
</div>
