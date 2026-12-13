---
name: "LabelLens Editorial"
description: "Warm, food-journal-inspired design system for LabelLens, a camera-first food packaging intelligence platform for Indian consumers."
---

## Overview

LabelLens blends the tactile warmth of a curated culinary journal with the clarity of a modern consumer food-intelligence platform. Built around warm parchment tones, expressive editorial serif typography, and restrained botanical accents, the interface invites curiosity without clinical coldness or alarmist color coding.

- **Brand Personality:** Curious, trustworthy, intelligent, approachable, visually expressive.
- **Target Audience:** Everyday Indian consumers reading packaged food labels across supermarkets, kirana stores, and home kitchens.
- **Design Style:** Warm Editorial Minimalism — generous negative space, dramatic typographic scale contrast (italic serif headlines paired with crisp humanist sans-serif data), and softly elevated off-white information cards over warm cream grounds.

## Colors

Warm neutrals dominate every viewport so food photography and label evidence take center stage. Forest green and terracotta are reserved strictly for primary actions, active states, and key verification signals.

- **Warm Cream (`#F4EBDD`):** Primary page canvas (`surface`).
- **Off-White (`#FFFDF8`):** Elevated floating cards and modal surfaces (`surface-container-lowest`).
- **Soft Beige (`#E7D7C3`):** Secondary containers, subtle dividers, and inactive pill tracks (`surface-container`).
- **Deep Espresso (`#29211D`):** Primary ink for headlines, body copy, and data values (`on-surface`).
- **Forest Green (`#244B38`):** Primary brand action color (`primary`), used for the Scan CTA and active navigation indicators.
- **Terracotta (`#C76E45`):** Warm editorial accent (`terracotta`) for highlights, verification callouts, and secondary emphasis.
- **Muted Olive (`#69734E`):** Botanical supporting tone (`tertiary`) for neutral-positive botanical tags and secondary badges.

```yaml
colors:
  warm-cream: "#F4EBDD"
  deep-espresso: "#29211D"
  muted-olive: "#69734E"
  forest-green: "#244B38"
  terracotta: "#C76E45"
  soft-beige: "#E7D7C3"
  off-white: "#FFFDF8"
  primary-30: "#274E3B"
  primary-90: "#C1EDD2"
  primary-95: "#CFFBE0"
  secondary-30: "#78310C"
  secondary-90: "#FFDBCD"
  secondary-95: "#FFEDE7"
  tertiary-90: "#DDE8BA"
  tertiary-95: "#EBF6C8"
  neutral-30: "#4F4540"
  neutral-40: "#675C57"
  neutral-50: "#80756F"
  neutral-80: "#D2C4BD"
  light:
    primary: "#244B38"
    on-primary: "#FFFDF8"
    primary-container: "#C1EDD2"
    on-primary-container: "#002113"
    secondary: "#C76E45"
    on-secondary: "#251D1A"
    secondary-container: "#FFDBCD"
    on-secondary-container: "#360F00"
    tertiary: "#69734E"
    on-tertiary: "#FFFDF8"
    tertiary-container: "#DDE8BA"
    on-tertiary-container: "#161E03"
    surface: "#F4EBDD"
    surface-dim: "#E7D7C3"
    surface-bright: "#FFFDF8"
    surface-container-lowest: "#FFFDF8"
    surface-container-low: "#F9F3E8"
    surface-container: "#E7D7C3"
    surface-container-high: "#DFCBB3"
    on-surface: "#29211D"
    surface-variant: "#E7D7C3"
    on-surface-variant: "#4F4540"
    outline: "#80756F"
    outline-variant: "#D2C4BD"
    error: "#BA1A1A"
    on-error: "#FFFDF8"
    error-container: "#FFDAD6"
    on-error-container: "#410002"
```

## Typography

Expressive editorial serif (**Cormorant Garamond**, including italic weights for pull-quotes and hero emphasis) establishes a culinary-journal voice, paired with **PT Sans** for high-legibility UI controls, ingredient lists, and nutrition tables, and **Spline Sans Mono** for INS codes, OCR confidence percentages, and tabular nutrition numbers.

```yaml
typography:
  display-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 64px
    fontWeight: 600
    lineHeight: 68px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  display-md:
    fontFamily: "Cormorant Garamond"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 54px
    letterSpacing: -0.25px
  display-md-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "Cormorant Garamond"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Cormorant Garamond"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Cormorant Garamond"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: 0px
  title-lg:
    fontFamily: "PT Sans"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "PT Sans"
    fontSize: 16px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "PT Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "PT Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  label-lg:
    fontFamily: "PT Sans"
    fontSize: 14px
    fontWeight: 700
    lineHeight: 20px
    letterSpacing: 0.25px
  label-md:
    fontFamily: "PT Sans"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 16px
    letterSpacing: 0.4px
  label-sm:
    fontFamily: "PT Sans"
    fontSize: 11px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.5px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Desktop screens use a spacious 12-column fixed-max-width grid (`max-w-7xl`, 1280px) with generous 24px–32px gutters and asymmetrical editorial splits. Mobile screens (especially the camera-first Scan Experience) collapse to a single fluid column with 16px side margins and thumb-friendly bottom docks. A strict 4px/8px base unit governs all spacing.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on tonal layering (`surface` -> `surface-container-low` -> `surface-container-lowest`) and ultra-soft, warm-tinted ambient shadows (`rgba(41, 33, 29, 0.08)`) paired with whisper-thin `1px` `outline-variant` borders. Avoid heavy drop shadows or harsh dark outlines. Floating insight cards over food photography use crisp off-white surfaces (`#FFFDF8`) with gentle elevation rather than muddy blurs.

## Shapes

Softly rounded editorial corners keep the interface approachable and tactile without feeling cartoonish. Cards use `16px` (`lg`) or `24px` (`xl`), buttons and pills use `9999px` (`full`), and data inputs/chips use `12px` (`md`) or `8px` (`DEFAULT`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are unhurried and organic—like turning a page in a well-bound journal. Interactive hovers settle in `150ms`; tab switches and floating card reveals decelerate smoothly over `280ms`. Honor `prefers-reduced-motion` and animate only `transform`, `opacity`, and color.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Informed, calm, and transparent—like a knowledgeable food editor helping a friend read a packet. Never alarmist ("toxic", "dangerous") and never promotional.
- **Capitalisation:** Sentence case for headings, tab labels, and body copy; uppercase only for compact `11px` mono/label category tags.
- **Evidence & Uncertainty:** Clearly separate verified label facts from claims needing verification. Preserve original ingredient names, INS numbers, and exact nutrition units (`g`, `mg`, `kcal`, `% RDA`) verbatim—never invent missing values.
- **Button & Action Labels:** Action-oriented verb phrases (`Scan a Product`, `Compare Products`, `Ask LabelLens`, `Retake Photo`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
