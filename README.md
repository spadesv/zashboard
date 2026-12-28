<div align="center">
  <h1>Zashboard</h1>
  <p><em>一块面板，查看家中网络的实时流量、连接与分流规则。</em></p>
  <p>
    <a href="https://github.com/spadesv/zashboard/releases/latest/download/dist.zip"><strong>下载 dist.zip</strong></a>
    &nbsp; · &nbsp; <a href="#接入-mihomo">接入 Mihomo</a>
    &nbsp; · &nbsp; <a href="./CHANGELOG.md">更新记录</a>
  </p>
  <br>
  <a href="./readme/pc.png"><img src="./readme/pc.png" width="74%" alt="Zashboard 桌面端界面"></a>
  &nbsp;
  <a href="./readme/mobile.png"><img src="./readme/mobile.png" width="21.5%" alt="Zashboard 手机端界面"></a>
</div>

<br>

### 关于这个 Fork

基于上游[尚未发布的 3.31.0](https://github.com/Zephyruso/zashboard/pull/824)，保留原有界面，专注于 Mihomo。个人修订按 `-r1`、`-r2` 递增。

### 接入 Mihomo

1. **找到面板目录。** 查看 Mihomo 配置中的 `external-ui`。如果填的是 `ui`，通常对应 Mihomo 工作目录下的 `ui/`。已有面板请先备份。
2. **放入文件。** 解压 `dist.zip`，将 `dist/` **里面的内容**放入面板目录。以 Nikki 为例，入口文件应位于 `/etc/nikki/run/ui/index.html`。
3. **打开面板。** 在控制器地址后加上 `/ui/`，例如 `http://192.168.1.1:9090/ui/`。首次打开会尝试连接同一地址的后端，按提示输入 API 密钥即可。

> 面板更新包由 Mihomo 的 `external-ui-url` 指定。若仍指向上游，点击更新可能会覆盖当前版本。
> 本分支下载地址为 `https://github.com/spadesv/zashboard/releases/latest/download/dist.zip`。若控制器未返回下载地址，面板会跳过自动更新，手动操作前请在 Mihomo 配置中核对。由 Nikki 或 APK 管理的内核应通过包管理器更新。每个后端默认禁止手动和自动升级内核。独立安装的内核可在编辑后端时勾选「允许面板升级内核」，自动升级仍由单独的开关控制。

### 日常使用

| 想做什么 | 怎么操作 |
| --- | --- |
| 添加第二台设备 | 设置 → 后端 → 当前后端 → 点击设备名称 → 管理后端 → 添加后端 |
| 在设备间切换 | 在侧边栏选择后端，或用 `P` / `N` 切到上一台或下一台 |
| 测试延迟 | 右键点击代理组或单个节点 |
| 调整连接表格 | 拖动表头调整列顺序，右键点击单元格复制内容 |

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
  <p><sup>♠ &nbsp; SpadesV 的个人自用版本 &nbsp; · &nbsp; 非官方发布 &nbsp; · &nbsp; <a href="./LICENSE">MIT License</a></sup></p>
</div>
