---
version: "1.0"
name: CargoPlan-3D-IBM-Orange
basePreset: IBM (Carbon Design System, voltagent/awesome-design-md)
description: "An enterprise TMS design system for CargoPlan 3D combining IBM Carbon's flat-square, high-contrast neutral architecture (white canvas, #f4f4f4 surface, #161616 charcoal ink, 0-2px radius, thin 1px hairlines, IBM Plex typography) with CargoPlan's safety orange (#c2410c) as the single chromatic brand and action accent. Built for dual audiences: data-dense analyst views and bright-lighting warehouse tablets."

colors:
  primary: "#c2410c"
  primary-hover: "#9a3412"
  primary-pressed: "#7c2d12"
  primary-soft: "#fff7ed"
  primary-border: "#fdba74"
  on-primary: "#ffffff"
  ink: "#161616"
  ink-muted: "#525252"
  ink-subtle: "#6f6f6f"
  canvas: "#ffffff"
  surface-1: "#f4f4f4"
  surface-2: "#e0e0e0"
  inverse-canvas: "#161616"
  inverse-surface-1: "#262626"
  inverse-ink: "#ffffff"
  inverse-ink-muted: "#c6c6c6"
  hairline: "#e0e0e0"
  hairline-strong: "#161616"
  control-border: "#8d8d8d"
  semantic-success: "#198038"
  semantic-success-bg: "#defbe6"
  semantic-warning: "#9a3412"
  semantic-warning-bg: "#fff7ed"
  semantic-error: "#da1e28"
  semantic-error-bg: "#fff1f1"
  semantic-info: "#0f62fe"
  semantic-info-bg: "#edf5ff"

typography:
  page-title:
    fontFamily: IBM Plex Sans
    fontSize: 32px
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: 0
  section-title:
    fontFamily: IBM Plex Sans
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: 0
  card-title:
    fontFamily: IBM Plex Sans
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.40
    letterSpacing: 0.16px
  body:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: 0.16px
  body-emphasis:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.43
    letterSpacing: 0.16px
  caption:
    fontFamily: IBM Plex Sans
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.33
    letterSpacing: 0.32px
  button:
    fontFamily: IBM Plex Sans
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.29
    letterSpacing: 0.16px
  mono-metric:
    fontFamily: IBM Plex Mono
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.29
    fontVariantNumeric: tabular-nums
  mono-kpi:
    fontFamily: IBM Plex Mono
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.15
    fontVariantNumeric: tabular-nums

rounded:
  none: 0px
  xs: 2px
  sm: 4px
  pill: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px

components:
  top-nav:
    backgroundColor: "{colors.inverse-canvas}"
    textColor: "{colors.inverse-ink}"
    borderBottom: "2px solid {colors.primary}"
    rounded: "{rounded.none}"
    height: 48px
  top-nav-link-active:
    backgroundColor: "{colors.inverse-surface-1}"
    textColor: "{colors.inverse-ink}"
    borderBottom: "2px solid {colors.primary}"
    rounded: "{rounded.none}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 12px 16px
    minHeight: 44px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.none}"
  button-primary-pressed:
    backgroundColor: "{colors.primary-pressed}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.none}"
  button-secondary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.inverse-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 12px 16px
    minHeight: 44px
  button-tertiary:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    border: "1px solid {colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 12px 16px
    minHeight: 44px
  button-danger:
    backgroundColor: "{colors.semantic-error}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: 12px 16px
    minHeight: 44px
  panel:
    backgroundColor: "{colors.canvas}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.none}"
    padding: 20px
  panel-muted:
    backgroundColor: "{colors.surface-1}"
    border: "1px solid {colors.hairline}"
    rounded: "{rounded.none}"
    padding: 16px
  text-input:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    borderBottom: "1px solid {colors.control-border}"
    rounded: "{rounded.none}"
    padding: 11px 16px
    minHeight: 44px
  text-input-focused:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    outline: "2px solid {colors.primary}"
    rounded: "{rounded.none}"
  data-table-header:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink-muted}"
    borderBottom: "1px solid {colors.hairline-strong}"
    typography: "{typography.caption}"
  data-table-row:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    borderBottom: "1px solid {colors.hairline}"
    typography: "{typography.body}"
  data-table-row-hover:
    backgroundColor: "{colors.surface-1}"
  viewer-3d-frame:
    backgroundColor: "{colors.surface-1}"
    border: "1px solid {colors.control-border}"
    rounded: "{rounded.none}"
  footer:
    backgroundColor: "{colors.inverse-canvas}"
    textColor: "{colors.inverse-ink-muted}"
    rounded: "{rounded.none}"
    padding: 16px 24px
---

## Overview

CargoPlan 3D uses **IBM Carbon's neutral flat-square architecture** paired with **Safety Orange (`#c2410c`)** as the sole brand and primary action accent. This replaces Carbon's default IBM Blue (`#0f62fe`) while preserving Carbon's discipline: crisp white/gray/charcoal surfaces, zero drop shadows, 1px hairline separation, and `IBM Plex Sans` + `IBM Plex Mono` typography.

This serves both CargoPlan 3D user groups:
- **Analysts**: Dense, scannable tables with right-aligned `tabular-nums` figures (mm/cm, kg, m3, utilization %).
- **Warehouse operators**: High-contrast light canvas readable under bright bay lighting, square 44-48px tap targets, unambiguous checklist states, and a neutral 3D viewport where colored cargo boxes stand out cleanly.

## Color & Contrast Rules

- **Primary action accent (`#c2410c`)**: Primary CTAs (`Hitung & Optimasi Muatan`, `Masuk ke Aplikasi`), active nav underline, focus ring, container door edge indicator in 3D viewer, and step playback slider. White text on `#c2410c` meets WCAG AA (~5.2:1); `#9a3412` hover meets AAA (~7.0:1).
- **Neutral canvas (95% of UI)**: `#ffffff` main canvas and panels, `#f4f4f4` alternating rows / inputs / 3D backdrop, `#e0e0e0` hairlines, `#161616` header / footer / primary ink.
- **No decorative green/blue competing with orange**: Reserve green (`#198038`), blue (`#0f62fe`), and red (`#da1e28`) strictly for semantic statuses (`COMPLETED` / `OPTIMIZED` / `INFO` / `FAILED` / `Unplaced`).
- **3D Viewer neutrality**: Keep the WebGL background cool neutral light gray (`#f4f4f4` or `#eceff1`) and container shell charcoal (`#161616`) with rear door highlighted in `#c2410c` so arbitrary SKU colors remain easy to distinguish.

## Typography Rules

- Load **`IBM_Plex_Sans`** (weights 300, 400, 500, 600) and **`IBM_Plex_Mono`** (weights 400, 500, 600) via `next/font/google`.
- Apply `letter-spacing: 0.16px` on body text (14px) and `0.32px` on captions (12px).
- Render all SKU codes, coordinates `(X, Y, Z)`, dimensions, weights, volumes, percentages, and plan IDs in `IBM Plex Mono` with `font-variant-numeric: tabular-nums`.
- Keep headings in sentence case — avoid all-caps tracked eyebrows except compact table badges or step indices (`01`, `02`, `03`).

## Geometry, Elevation & Layout

- **Corners**: `0px` (`rounded-none`) on cards, panels, buttons, inputs, tables, nav bars, and modals. Rare `2px` (`rounded-xs`) allowed only for status tags or SKU color swatches.
- **Depth**: Flat only — separate panels using `1px solid #e0e0e0` hairlines and surface alternation (`#ffffff` vs `#f4f4f4`). No soft drop shadows.
- **Spacing**: Strict 4px grid (`4 / 8 / 12 / 16 / 24 / 32 / 48`).
- **Touch targets**: Minimum `44px` height for all interactive controls (`48px` recommended on tablet/mobile warehouse screens).
- **Breakpoints**: Desktop `1440px` max content container; Tablet `768px` collapses side-by-side planning panels to single column; Mobile `320px` keeps tables horizontally scrollable (`overflow-x-auto`).

## Do's and Don'ts

### Do
- Keep primary orange (`#c2410c`) scarce: primary button, active underline, focus ring, progress/slider accent, and rear-door marker in 3D.
- Use charcoal (`#161616`) for top navigation, footer, secondary buttons, and primary text.
- Align numeric columns to the right in `IBM Plex Mono` (`tabular-nums`).
- Keep login view minimal and centered on `#f4f4f4` canvas with a sharp `1px solid #e0e0e0` container (no header/footer while unauthenticated).

### Don't
- Don't reintroduce soft rounded cards (`10-12px`), pills, gradients, or heavy drop shadows.
- Don't use orange as a large full-page or card background.
- Don't use dark mode as the default canvas for warehouse screens.
- Don't mix other accent hues (purple/teal/forest green) into navigation or buttons.
