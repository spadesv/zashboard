// Run all groups locally. CI gives each independent group its own browser runner.
const groups = {
  navigation: async () => {
    // Guard mobile overlay ownership and settings search positioning.
    await import('./panel-layer.mjs')
    await import('./overlay-back.mjs')
    await import('./settings-mobile.mjs')
  },
  desktop: async () => {
    // Check desktop geometry and keyboard focus across normal and small windows.
    await import('./desktop-ui.mjs')

    // Keep desktop dialog geometry fixed while preserving the mobile sheet motion.
    await import('./dialog-motion.mjs')
  },
  visual: async () => {
    // Keep mobile rule lists responsive and preserve expanded state when rows recycle.
    await import('./rules-virtualization.mjs')

    // Ensure unsupported GPU initialization falls back without an unhandled rejection.
    await import('./earth-fallback.mjs')

    // Verify the production theme controls and footer geometry.
    await import('./r11-visual.mjs')

    // Verify the shared appearance mode control, accessibility and legacy first paint.
    await import('./appearance-mode.mjs')

    // Guard pending version badges and the shared hover design.
    await import('./overview-polish.mjs')

    // Keep folder management on the shared overlay without resizing the proxy grid.
    await import('./folder-dialog.mjs')

    // Check real page-tool and card outlines, including narrow and enlarged layouts.
    await import('./page-tools-polish.mjs')
  },
}

const group = import.meta.main && process.argv[2]
if (group) {
  await groups[group]()
} else {
  for (const run of Object.values(groups)) await run()
}
