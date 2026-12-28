# Dashboard fonts

The build uses local WOFF2 files. Source SHA-256 values refer to the extracted files.

- [MiSans VF 4.009](https://hyperos.mi.com/font-download/MiSans.zip) · `MiSans/可变字体/MiSansVF.ttf`
  `0ddef90648998900175cfdca9a6f087a2544c182f130b0ad4f7e94a03a115e79`
- [HarmonyOS Sans SC 2.040](https://alliance-communityfile-drcn.dbankcdn.com/FileServer/getFile/cmtyManage/011/111/111/0000000000011111111.20260611171743.77886644144213121813005934094365:50001231000000:2800:0CCF575ADA0FCAD85EE25909C15C402A40FA94ABCCFEFC5BD37061A6B94239FF.zip) · `HarmonyOS Sans/HarmonyOS_Sans_SC.ttf`
  `8978e05044e7089ad6a9de38c505c8148305607983487435a916d2610700a7ca`
- [PingFang SC Regular 21.0d1e1](https://mesu.apple.com/assets/macos/com_apple_MobileAsset_Font8/com_apple_MobileAsset_Font8.xml) · Build `10M11177`, `AssetData/PingFang.ttc`
  `9ff3ce9439fe285cdabb46f9ceb46b1ac58f1ca07e6f4a764e8286db621a0af9`
- [Inter 4.1](https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip) · `web/InterVariable.woff2` (unchanged)
  `693b77d4f32ee9b8bfc995589b5fad5e99adf2832738661f5402f9978429a8e3`
- Fira Sans Regular uses the locked `@fontsource/fira-sans` package.

Start with the R2 Unicode ranges and intersect them with the source cmap.
Include any remaining supported characters from `src/i18n`. Subset with
HarfBuzz 15.0.0 and encode with fontTools 4.69.1. Check each WOFF2 cmap
against its CSS range and verify the weight axis after compression.

MiSans keeps its full 150–700 axis. HarmonyOS Sans uses separate families
for printable ASCII (200–700) and other characters (400–700) so light text
can still use Chinese glyphs. Each font has 97 subsets.
For PingFang, verify the PostScript name `PingFangSC-Regular` and version
at face index 3. Keep the static Regular face in 98 subsets.

Font licenses are separate from the application license.
