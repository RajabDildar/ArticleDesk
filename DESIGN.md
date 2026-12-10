---
name: ArticleDesk
description: Calm, editorial technical research and publishing monograph interface.
colors:
  paper: "#FAF9F6"
  ledger: "#F3F0EA"
  ledger-hover: "#EAE5DC"
  surface: "#FFFFFF"
  ink: "#1A1918"
  ink-muted: "#57534E"
  ink-subtle: "#78716C"
  rule: "#E5E1D8"
  rule-strong: "#CFC9BC"
  terracotta-accent: "#C25338"
  terracotta-hover: "#A9432B"
  terracotta-soft: "#F9ECE8"
  sage-verified: "#2E6F52"
  sage-soft: "#EBF4EF"
  ochre-amber: "#A65E18"
  ochre-soft: "#FDF3E7"
  crimson-danger: "#B4322B"
  crimson-soft: "#FCECEB"
typography:
  display:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "clamp(2.25rem, 4vw, 3rem)"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.875rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Source Serif 4 Variable, Source Serif 4, Georgia, serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.35
  body:
    fontFamily: "Public Sans Variable, Public Sans, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.75
  code:
    fontFamily: "JetBrains Mono Variable, JetBrains Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "0.375rem"
  md: "0.5rem"
  lg: "0.75rem"
  xl: "1rem"
  pill: "9999px"
spacing:
  xs: "0.5rem"
  sm: "0.75rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2.5rem"
components:
  button-accent:
    backgroundColor: "{colors.terracotta-accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
  button-accent-hover:
    backgroundColor: "{colors.terracotta-hover}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.5rem 1rem"
  card-editorial:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "1.5rem"
---

# Design System: ArticleDesk

## Overview

**Creative North Star: "The Editorial Research Monograph"**

ArticleDesk pairs the unhurried clarity of a technical research monograph with crisp, predictable operational controls. Rather than imitating a conversational chat app or a dense SaaS dashboard, every surface sits on warm alabaster paper with hairline stone rules, high-contrast serif headings, and generous reading margins.

Color is deliberately restrained so prose, diagrams, and code blocks remain the focus. A single terracotta clay accent marks the primary submission action, focus rings, and active generation progress, while semantic sage and ochre tones appear strictly for publication and rate-limit states.

**Key Characteristics:**
- Warm alabaster paper canvas (`#FAF9F6`) with crisp ledger stone secondary surfaces (`#F3F0EA`).
- Editorial serif display and article headings (`Source Serif 4`) paired with clean UI sans (`Public Sans`) and monospace code (`JetBrains Mono`).
- Hairline 1px borders (`#E5E1D8`) and flat-by-default surfaces with minimal ambient elevation.
- Dedicated `68ch` article reading column with sanitized Markdown and horizontally scrollable code blocks.

## Colors

Warm stone neutrals carry 90%+ of every surface, reserving terracotta clay for decisive primary actions.

### Primary
- **Terracotta Clay** (`#C25338`): Primary `Generate` and `Publish` buttons, focus outlines, active stage markers, and prose hyperlinks. Hover state shifts to Deep Terracotta (`#A9432B`).

### Neutral
- **Alabaster Paper** (`#FAF9F6`): Primary viewport and page canvas.
- **Ledger Cream** (`#F3F0EA`): Secondary inset panels, topic suggestion chips, and inline code backgrounds.
- **Pure Surface** (`#FFFFFF`): Article cards, topic composer shell, and status cards.
- **Charcoal Ink** (`#1A1918`): Primary headings, body prose, and default solid buttons.
- **Muted Graphite** (`#57534E`): Supporting descriptions, excerpts, and secondary navigation links.
- **Warm Stone Rule** (`#E5E1D8` / `#CFC9BC`): Structural hairline dividers and input strokes.

### Named Rules
**The Restrained Accent Rule.** Terracotta Clay (`#C25338`) appears only on primary actions, active progress steps, focus outlines, and inline article links—never as large background fills or decorative gradients.

## Typography

**Display & Headings:** `Source Serif 4 Variable` (fallback: `Georgia, serif`)
**UI & Body Copy:** `Public Sans Variable` (fallback: `system-ui, sans-serif`)
**Code & Telemetry:** `JetBrains Mono Variable` (fallback: `ui-monospace, monospace`)

**Character:** Authoritative, readable editorial pairing where serif headings establish publication cadence and geometric-humanist sans keeps forms and stage lists crisp.

### Hierarchy
- **Display** (`600`, `clamp(2.25rem, 4vw, 3rem)`, `1.12`): Homepage hero headline (`-0.02em` tracking).
- **Headline** (`600`, `clamp(1.4rem, 2.5vw, 1.75rem)`, `1.25`): Section titles and article `h2` dividers (`margin-top: 2.75rem`, `margin-bottom: 0.875rem`).
- **Title** (`600`, `1.25rem`, `1.35`): Card titles and `h3` subheadings.
- **Body** (`400`, `1.0625rem`, `1.75`): Article prose constrained to `max-w-[68ch]`.
- **Label / Mono** (`500`, `0.75rem–0.875rem`, `tabular-nums`): Run IDs, character counters, and fenced code blocks.

## Layout

- **Navigation & Grids:** Centered `max-w-6xl` container (`px-4 sm:px-6 lg:px-8`) for homepage sections and 3-column gallery grids (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6`).
- **Focused Workflows:** `max-w-3xl` for `/runs/:runId` state cards and progress timelines; `max-w-[68ch]` for `/articles/:articleId` reading ergonomics.
- **Spacing Rhythm:** More space above section/article headings (`pt-12` / `mt-11`) than below (`mb-3.5`).

## Elevation & Depth

Surfaces are flat by default and rely on hairline `1px` borders (`#E5E1D8`) and subtle tonal contrast (`#FAF9F6` vs `#FFFFFF` vs `#F3F0EA`). Only the homepage composer shell and modal dialogs use a soft ambient shadow (`0 2px 12px rgba(26,25,24,0.05)`).

## Shapes

- **Composer & Dialogs:** `rounded-2xl` (`1rem`).
- **Cards & Alerts:** `rounded-xl` (`0.75rem`).
- **Buttons & Inputs:** `rounded-lg` (`0.5rem`).
- **Topic Chips & Badges:** `rounded-full` pills.

## Components

### Buttons
- **Accent:** `#C25338` fill, `#FFFFFF` label, `#A9432B` hover, `h-10 px-4 rounded-lg` (or `h-8 px-3` compact).
- **Outline:** `#FFFFFF` fill, `1px solid #CFC9BC` border, `#F3F0EA` hover.

### Topic Chips
- **Style:** Pill border `1px solid #E5E1D8`, `#F3F0EA` background, `text-xs font-medium`, shifting to `#EAE5DC` on hover.

### Cards & Index Strips
- **Article Cards:** `#FFFFFF` surface, `1px solid #E5E1D8`, `p-6`, shifting border to `#CFC9BC` on hover.
- **Pipeline Index:** Hairline-divided 3-column strip (`divide-rule border-y border-rule`) avoiding repetitive icon-card boxes.

### Code Blocks
- **Style:** Dark charcoal container (`#1E1D1B`, `#F5F2EB` text) with language header, copy button, and `overflow-x-auto` horizontal scrolling.

## Do's and Don'ts

### Do:
- **Do** keep article prose within `68ch` and sanitize all Markdown via `react-markdown` + `remark-gfm` + `rehype-sanitize`.
- **Do** remove all topic/chat input controls permanently once a run's topic is finalized.
- **Do** preserve `2px solid #C25338` focus outlines across all keyboard-accessible controls.

### Don't:
- **Don't** render chat transcripts, assistant bubbles, or iterative article-editing prompts.
- **Don't** add eyebrow/kicker labels above headings, gradient text, or one-sided colored border bars (`border-l-4`).
- **Don't** expose internal Python exception classes, stack traces, or provider secrets in UI alerts.
