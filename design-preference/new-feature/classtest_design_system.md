---
name: "ClassTest — Indigo & Violet EdTech Design System"
description: "A refined, Linear- and Vercel-inspired indigo-and-violet design system with Plus Jakarta Sans typography for school teachers and students."
---

## Overview

ClassTest is a modern, high-craft EdTech assessment platform for classes 6–12 teachers and students. Inspired by Linear, Vercel, Stripe, Notion, and Duolingo, it pairs a calm neutral slate canvas with rich indigo and violet accents, crisp hairline borders, soft layered shadows, and purposeful micro-interactions (150–300ms, honoring `prefers-reduced-motion`). Teachers get a spacious desktop sidebar workspace with bento metrics and charts; students get a focused, mobile-first, distraction-free test-taking experience.

## Colors

Rich indigo (`#4338CA` primary, `#4F46E5` primary container) and violet (`#7C3AED` accent) sit atop crisp white and cool neutral slate surfaces (`#F8FAFC` canvas, `#FFFFFF` cards, `#E2E8F0` hairline borders). Semantic status colors (`success`, `warning`, `error`) are reserved for approval states, live save indicators, timer alerts, and score outcomes.

```yaml
colors:
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  violet-accent: "#7C3AED"
  on-violet-accent: "#FFFFFF"
  violet-tint: "#F5F3FF"
  on-violet-tint: "#4C1D95"
  light:
    primary: "#4338CA"
    on-primary: "#FFFFFF"
    primary-container: "#4F46E5"
    on-primary-container: "#FFFFFF"
    primary-tint: "#EEF2FF"
    on-primary-tint: "#312E81"
    secondary: "#475569"
    on-secondary: "#FFFFFF"
    secondary-container: "#E2E8F0"
    on-secondary-container: "#1E293B"
    tertiary: "#7C3AED"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#EDE9FE"
    on-tertiary-container: "#4C1D95"
    error: "#DC2626"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#991B1B"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    surface-dim: "#F1F5F9"
    surface-bright: "#FFFFFF"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F8FAFC"
    surface-container: "#F1F5F9"
    surface-container-high: "#E2E8F0"
    surface-container-highest: "#CBD5E1"
    on-surface: "#0F172A"
    surface-variant: "#E2E8F0"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#E2E8F0"
    inverse-surface: "#0F172A"
    inverse-on-surface: "#F8FAFC"
    inverse-primary: "#A5B4FC"
  dark:
    primary: "#A5B4FC"
    on-primary: "#1E1B4B"
    primary-container: "#4F46E5"
    on-primary-container: "#FFFFFF"
    primary-tint: "#1E1B4B"
    on-primary-tint: "#E0E7FF"
    secondary: "#94A3B8"
    on-secondary: "#0F172A"
    secondary-container: "#1E293B"
    on-secondary-container: "#E2E8F0"
    tertiary: "#C4B5FD"
    on-tertiary: "#2E1065"
    tertiary-container: "#5B21B6"
    on-tertiary-container: "#EDE9FE"
    error: "#FCA5A5"
    on-error: "#7F1D1D"
    error-container: "#991B1B"
    on-error-container: "#FEE2E2"
    background: "#0B0F19"
    on-background: "#F1F5F9"
    surface: "#0F172A"
    surface-dim: "#0B0F19"
    surface-bright: "#1E293B"
    surface-container-lowest: "#090D16"
    surface-container-low: "#131A2A"
    surface-container: "#1E293B"
    surface-container-high: "#334155"
    surface-container-highest: "#475569"
    on-surface: "#F1F5F9"
    surface-variant: "#334155"
    on-surface-variant: "#9FACBF"
    outline: "#64748B"
    outline-variant: "#1E293B"
    inverse-surface: "#F1F5F9"
    inverse-on-surface: "#0F172A"
    inverse-primary: "#4338CA"
```

## Typography

**Plus Jakarta Sans** unifies display, headline, title, body, and label roles with crisp geometric proportions and strong weight hierarchy. **JetBrains Mono** handles classroom join codes, countdown timers, and tabular score figures. All icons use clean Lucide-style inline SVG outline strokes (`1.75px` stroke width).

Icons: Lucide

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 40px
    fontWeight: 800
    lineHeight: 48px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 30px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.35px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 18px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

Teachers use a spacious desktop shell (`240px` fixed sidebar + fluid main workspace up to `1120px` with bento-grid overview cards) that collapses cleanly to a mobile drawer. Students use a focused, mobile-first single-column layout (`16px` page margins) that scales to centered tablet/desktop containers. Minimum touch target is `44px`.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Crisp `1px` hairline borders (`outline-variant`) paired with subtle, soft layered shadows (`shadow-sm` / `shadow-md`) on elevated cards, modals, and active tabs. Interactive cards lift slightly on hover with a subtle indigo border highlight.

## Shapes

Refined SaaS corner radii: `8px` for buttons and inputs, `12px` for standard cards and MCQ option tiles, `16px` for bento containers and modals, and `9999px` (pill) for status badges and question navigation pills.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Purposeful, restrained transitions between `150ms` and `300ms`: `150ms` ease-out for button hover/press and MCQ option selection, `220ms` cubic-bezier for staggered card entrances and modal transitions, and `300ms` for progress bars and score ring/counter animations. All animations honor `prefers-reduced-motion: reduce` and never block or delay test-taking actions.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, calm, and encouraging—like Linear meets Duolingo's clarity.
- **Capitalisation:** Sentence case for headings, labels, buttons, and sidebar navigation.
- **Terminology:** *Classroom*, *Join code*, *Attempt*, *Test*.
- **Numbers & time:** Always apply `tabular-nums` to timers, scores, percentages, and student counts.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
