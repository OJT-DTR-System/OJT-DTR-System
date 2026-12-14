---
name: DSWD OJT DTR System
description: Modern, minimal Philippine government portal for OJT intern QR attendance, hour tracking, and official DTR recordkeeping.
colors:
  primary: "#003da5"
  navy: "#172554"
  accent-red: "#ce1126"
  accent-yellow: "#fcd116"
  background: "#eef2f8"
  surface: "#ffffff"
  muted: "#f1f3f6"
  text-secondary: "#526075"
  sidebar-text: "#334155"
  border: "#dce3ee"
  active-bg: "#e8f0ff"
  status-success: "#16a34a"
  status-warning: "#f59e0b"
  status-danger: "#dc2626"
  status-info: "#2563eb"
  status-holiday: "#ce1126"
typography:
  headline:
    fontFamily: "Inter Variable, Inter, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter Variable, Inter, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter Variable, Inter, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Inter Variable, Inter, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0.01em"
rounded:
  sm: "4.32px"
  md: "5.76px"
  lg: "7.2px"
  xl: "10.08px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  button-destructive:
    backgroundColor: "{colors.status-danger}"
    textColor: "{colors.surface}"
    rounded: "{rounded.md}"
    padding: "8px 16px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.navy}"
    rounded: "{rounded.lg}"
    padding: "20px"
  sidebar-item-active:
    backgroundColor: "{colors.active-bg}"
    textColor: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
---

# Design System: DSWD OJT DTR System

## Overview

**Creative North Star: "The Civic Ledger"**

The DSWD OJT DTR System is a calm, authoritative Philippine government operational portal built for daily attendance kiosks, intern progress tracking, and official Daily Time Record (DTR) reporting. Every surface prioritizes scannability, high-contrast legibility, and institutional trust over decorative flair. White surfaces rest on a cool blue-gray canvas, separated by crisp hairline borders and anchored by official DSWD Blue, Deep Navy, and restrained Philippine flag accents.

This is an Operate-mode tool: administrators scan dozens of interns per morning on a laptop kiosk and audit DTR tables for hours at a time, while interns check their remaining hours and daily logs on mobile. Visual craft shows up in aligned tabular timestamps, unmistakable scanner state feedback, clean spacing rhythm, and complete loading/empty/error states — never in SaaS marketing gradients, glassmorphism, or decorative clutter.

**Key Characteristics:**
- Light-theme-first civic portal with a white sidebar and cool blue-gray page canvas.
- Crisp hairline borders (`1px`) and restrained card radius (`10–14px`) instead of heavy shadows or nested cards.
- Strictly official DSWD palette sourced from `frontend/src/styles/tokens.css`, with red and yellow accents kept rare and meaningful.
- `Inter Variable` typography with `tabular-nums` on every timestamp, hour total, count, and intern ID.
- Lucide icons only (`lucide-react`), zero UI-chrome emojis.

## Colors

Official DSWD institutional colors paired with cool slate neutrals and high-clarity semantic status tones, defined in `frontend/src/styles/tokens.css`.

### Primary
- **DSWD Royal Blue** (`colors.primary` / `--dswd-primary`): Primary buttons, active navigation icons and labels, links, progress bars, and keyboard focus rings.
- **DSWD Deep Navy** (`colors.navy` / `--dswd-navy`): Page titles, section headings, table headers, KPI figures, and primary body text.

### Secondary
- **DSWD Flag Red** (`colors.accent-red` / `--dswd-red`): Official DSWD branding marks, holiday calendar markers, and critical institutional alerts.
- **DSWD Sun Yellow** (`colors.accent-yellow` / `--dswd-yellow`): Holiday highlights and rare focal accents. Always paired with DSWD Deep Navy text — never white text.

### Tertiary (Semantic Status)
- **Present Green** (`colors.status-success` / `--status-success`): Present attendance, approved accounts, and completed OJT status.
- **Late Amber** (`colors.status-warning` / `--status-warning`): Late arrival indicators, pending approvals, and incomplete session warnings.
- **Absent Crimson** (`colors.status-danger` / `--status-danger`): Absent status, rejected accounts, destructive actions, and scanner error states.
- **Portal Info Blue** (`colors.status-info` / `--status-info`): Informational notices, schedules, and non-critical system feedback.
- **Holiday Red** (`colors.status-holiday` / `--status-holiday`): Confirmed holidays and office suspensions on DTR calendars.

### Neutral
- **Civic Mist Canvas** (`colors.background` / `--dswd-bg`): Main application backdrop behind white cards and panels.
- **Paper White** (`colors.surface` / `--dswd-surface`): Cards, modals, top header, and the left navigation sidebar.
- **Cool Tinted Muted** (`colors.muted` / `--muted`): Subtle table header fills, skeleton loaders, and inactive pill surfaces.
- **Active Nav Wash** (`colors.active-bg` / `--dswd-active-bg`): Soft blue highlight behind the active sidebar item.
- **Slate Hairline** (`colors.border` / `--dswd-border`): `1px` borders on cards, inputs, sidebar edge, and table dividers.
- **Slate Label** (`colors.sidebar-text` / `--dswd-sidebar-text`): Default sidebar navigation labels and secondary table values.
- **Muted Slate** (`colors.text-secondary` / `--dswd-text-secondary`): Timestamps metadata, subtitles, helper copy, and table captions.

### Named Rules
**The White Sidebar Rule.** The sidebar is always Paper White (`colors.surface`) with a `1px` Slate Hairline right border — never blue or dark-filled. The DSWD logo sits directly at the top with no colored box behind it.

**The Civic Restraint Rule.** DSWD Flag Red and DSWD Sun Yellow together occupy less than 5% of any viewport. Semantic status colors communicate state only — never decorative card backgrounds or rainbow KPI grids.

**The Token Authority Rule.** Every color in UI components must reference semantic Tailwind tokens (`bg-background`, `bg-card`, `text-foreground`, `text-primary`, `border-border`) or `--dswd-*` / `--status-*` variables from `frontend/src/styles/tokens.css`. Never invent arbitrary purple, indigo, cyan, or dark-slate hex codes.

## Typography

**Display / Heading Font:** Inter Variable (fallback: Inter, sans-serif)
**Body Font:** Inter Variable (fallback: Inter, sans-serif)

**Character:** Clean, neutral geometric-humanist sans-serif built for high-legibility government forms, dense DTR tables, and arm's-length kiosk confirmation screens.

### Hierarchy
- **Headline** (600, 24px / `1.5rem`, 1.25 line-height, `-0.02em`): Page titles in the top content area and kiosk confirmation names.
- **Title** (600, 16px / `1rem`, 1.4 line-height, `-0.01em`): Card headings, modal titles, and section headers.
- **Body** (400, 14px / `0.875rem`, 1.5 line-height): Form labels, table cells, audit reasons, and general copy (cap prose at 65–75ch).
- **Label** (500, 12px / `0.75rem`, 1.4 line-height, `+0.01em`): Table column headers, status badges, timestamps metadata, and helper text.

### Named Rules
**The Tabular Alignment Rule.** Apply `tabular-nums` to all timestamps (`08:02 AM`), rendered hours (`7.50 hrs`), OJT progress percentages (`84%`), intern IDs, and summary counts so vertical columns align cleanly.

## Layout

- **Shared App Shell:** Fixed-width white left sidebar (collapsible drawer on mobile) paired with a white top header bar containing the system title, page subtitle, notifications, and profile dropdown. Navigation items adapt by role (Admin vs Intern) without changing the shell visual language.
- **Main Content Canvas:** Cool Civic Mist background (`colors.background`) with disciplined `16px–24px` gutters and `20px–24px` card padding.
- **Viewport Priorities:**
  - **Admin QR Scanner Kiosk:** Optimized for laptop screens (`1280px–1440px`), single-focus split or centered layout readable from arm's length.
  - **Admin DTR & Management Tables:** Scannable horizontal density with clear column alignment, inline search/filter bar, and pagination.
  - **Intern Dashboard:** Responsive down to mobile (`375px`) with zero horizontal page overflow; KPI progress card first, today's 4-session status second, scrollable/adaptive DTR history below.

## Elevation & Depth

Surfaces are **flat by default**. Depth is communicated through crisp contrast between Paper White cards (`colors.surface`) resting on the Civic Mist canvas (`colors.background`) and `1px` Slate Hairline borders (`colors.border`). Shadows are reserved strictly for floating overlays (dropdown menus, popovers, dialogs, and toast notifications).

### Named Rules
**The Flat-By-Default Rule.** Cards, sidebars, headers, and table containers use `1px` borders with zero resting drop shadows and zero glassmorphism or colored glows.

## Shapes

- **Corner Radius:** Softly structured civic geometry anchored at `--radius: 0.75rem` (`12px`, within the `10–14px` project guideline). Cards use `12px` (`rounded.lg`), buttons and inputs use `9.6px` (`rounded.md`), and compact badges/chips use `7.2px` (`rounded.sm`) or full pill only for compact status dots.
- **Borders:** Uniform `1px solid` Slate Hairline (`colors.border`). Avoid double borders or card-inside-card nesting; separate sections inside a card with whitespace or a single `1px` divider.
- **Icons:** Exclusively `lucide-react` at `16px` (`size-4`) inside buttons, nav items, and table cells, and `20px` (`size-5`) in page headers, with consistent `1.75` stroke weight.

## Components

Refined, restrained, and immediately legible — every interactive control communicates its state clearly without visual noise.

### Buttons
- **Shape:** Moderately rounded (`9.6px` / `rounded.md`), `36–40px` height for comfortable desktop and touch clicking.
- **Primary:** DSWD Royal Blue fill (`colors.primary`) with Paper White text (`colors.surface`). One primary action per view or modal.
- **Secondary:** Paper White surface (`colors.surface`) with `1px` Slate Hairline border (`colors.border`) and DSWD Deep Navy text (`colors.navy`).
- **Destructive:** Absent Crimson fill (`colors.status-danger`) with white text, reserved for reject, revoke, and delete confirmations.
- **Hover / Focus:** Fast `150ms` background/border shift and a `2px` DSWD Royal Blue focus ring (`--ring`).

### Cards / Containers
- **Corner Style:** `12px` (`rounded.lg`).
- **Background:** Paper White (`colors.surface`).
- **Shadow Strategy:** Flat at rest (see Elevation & Depth).
- **Border:** `1px solid` Slate Hairline (`colors.border`).
- **Internal Padding:** `20px–24px` (`spacing.md`–`spacing.lg`); compact `16px` for KPI stat cards.

### Inputs / Fields
- **Style:** Paper White background, `1px` Slate Hairline border, `9.6px` radius, clear label above input.
- **Focus:** Border shifts to DSWD Royal Blue with visible focus ring.
- **Error / Disabled:** Absent Crimson border + concise inline error message directly beneath the field; muted surface and reduced contrast when disabled.

### Navigation
- **Sidebar:** Paper White surface, unboxed DSWD logo at top, `14px` Slate Label items (`colors.sidebar-text`) with `16px` Lucide icons. Active item uses Active Nav Wash (`colors.active-bg`) with DSWD Royal Blue icon and medium-weight text.
- **Top Header:** Paper White bar with `1px` bottom border, system title, contextual page subtitle, notification trigger, and profile dropdown.

### Status Badges
- **Style:** Soft tinted background paired with high-contrast dark semantic text (WCAG AA), compact `12px` medium label, no pulsing or bouncing animations.

### QR Attendance Scanner Panel (Signature Component)
- **Behavior:** High-clarity kiosk focal panel displaying live camera viewport alongside unmistakable full-width status feedback for all 7 server-driven states (`Ready`, `Success`, `Invalid QR`, `Pending`, `Duplicate`, `Invalid Time`, `Completed`).
- **Success State:** Prominent Present Green confirmation showing intern full name, resolved action (`Morning Time In`, etc.), actual `Asia/Manila` timestamp in `tabular-nums`, and session before auto-resetting to `Ready`.

## Do's and Don'ts

### Do:
- **Do** keep the sidebar Paper White (`#FFFFFF`) with the DSWD logo placed directly at the top without a colored container.
- **Do** use semantic CSS tokens from `frontend/src/styles/tokens.css` for every color, surface, border, and status state.
- **Do** apply `tabular-nums` to all timestamps, rendered hours, OJT progress percentages, intern IDs, and KPI figures.
- **Do** provide complete loading skeletons, concise empty states, and clear error fallbacks on every data-driven view.
- **Do** display official rendered hours, late flags, and scanner decisions strictly as returned by the Laravel API.

### Don't:
- **Don't** use blue/dark sidebars, decorative SaaS gradients, glassmorphism (`backdrop-blur`), neon glow shadows, or floating blobs.
- **Don't** place emojis in headings, buttons, navigation, badges, or empty states — use `lucide-react` icons exclusively.
- **Don't** pair white text with DSWD Sun Yellow (`#FCD116`) or low-contrast amber backgrounds.
- **Don't** nest cards inside cards inside cards or add generic marketing hero banners ("Welcome back, Admin!") inside operational dashboards.
- **Don't** add `animate-bounce`, `animate-pulse` on static status badges, or fake/hardcoded sparklines not backed by API data.
- **Don't** compute official OJT hours or attendance actions in frontend code.
