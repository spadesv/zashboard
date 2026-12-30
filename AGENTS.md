# Zashboard Development Guidelines

## Product and scope

- This is a maintained fork of Zashboard for Clash-compatible APIs, primarily Mihomo. Preserve upstream attribution and the MIT license.
- Prioritize correctness, stability, responsiveness and maintainability. Prefer a small, coherent solution to layered patches, duplicate implementations, speculative refactors or feature creep.
- Preserve working behavior outside the requested scope. Do not change dependencies, network behavior, backend settings, fonts or data formats without a demonstrated need.
- Review related entry points and failure paths proactively; distinguish confirmed defects from optional improvements. Do not expand implementation scope without approval.

## UI and behavior

- Aim for a refined, consistent Apple-inspired experience across phones, tablets and desktops. Preserve information density, readability and accessibility; do not mechanically apply identical sizes to every layout.
- Preserve the original Light/Dark themes, Glacier's capsule controls and Carbon's original control shapes. Keep theme colors and charts reactive without duplicating renderers. Preserve custom themes and user settings.
- Maintain all four locales: Simplified Chinese, Traditional Chinese, English and Russian. Keep wording natural, terminology consistent, and translation keys and placeholders aligned.
- Check alignment, overflow, text scaling, touch targets, safe areas, portrait/landscape, soft keyboards, keyboard navigation and focus restoration.
- Render global overlays and modals in the app root layer, outside local stacking contexts. Keep nested layers, hit testing, backdrop handoffs, entry/exit animations and reduced-motion behavior consistent.
- Reuse existing components and design tokens. Avoid unnecessary animations, competing blur layers and redundant style overrides.

## Engineering workflow

- Check the current Git revision and working tree before editing. Preserve unrelated and uncommitted work; integrate concurrent upstream changes without discarding either side.
- Reproduce reported defects first, identify the root cause, fix the underlying logic and remove obsolete paths made redundant by the fix. Add focused regression coverage.
- Keep asynchronous results, timers, subscriptions and caches scoped to the current task and backend. Handle cancellation, reconnects, storage failures and concurrent tabs without stale updates or unbounded resource growth.
- Use isolated mock backends for automated checks. Never write to a real backend or user configuration without explicit authorization. UI state must reflect confirmed backend state, including failed writes.
- Use the pinned Node and pnpm versions and frozen lockfile. Modify source files, not generated build artifacts; rebuild through the established workflow.
- Do not weaken test assertions or mask failures with arbitrary delays. Verify the user's actual entry point, not just isolated functions.

## Acceptance and release

- Check the affected paths at cold start, on refresh, after repeated operations, and under relevant failure conditions. For UI changes, test narrow screens, landscape, tablet and desktop, light/dark modes, enlarged text and nested interactions as applicable. Inspect actual rendered results and transitions, not just CSS declarations.
- Distinguish source review, browser emulation and physical-device testing. Report untested environments and long-running behavior honestly. Never claim a test passed unless it was actually run.
- Run focused tests during development. For a finalized release candidate, run `pnpm type-check`, `pnpm exec eslint .`, `pnpm build` and all checks required by the existing release workflow; run additional affected regression suites. Reuse valid evidence for unchanged checks rather than repeating tests pointlessly.
- Verify the generated release archive, resource integrity, installation path and upgrade/persistence behavior. Match the published artifact to the verified candidate or explain any differences.
- Keep commits focused and use the maintainer-approved Git author identity. Do not change credentials or global Git settings. Push only when requested; never tag, publish a release or rewrite history without explicit approval.
- Use the existing GitHub Actions release workflow. Keep the English changelog and release notes concise, accurate and user-facing. Report the exact commit, changes, test outcomes and remaining limitations.

## Session handoff

- Before pausing, record the current revision, completed changes, passed tests and remaining tasks in the handoff message, not in temporary repository documents.
- Resume from that checkpoint; avoid repeating completed, unaffected work. After a completed batch is pushed, a new session can start from the latest main.
- Communicate with the maintainer in Chinese; use English for public release notes.
- The maintainer owns these guidelines. Do not rewrite them or add repository-wide agent rules unless explicitly requested.
