# Nehra AI Design System (Quiet Ink Adaptive)

## 1. Design Read

Reading this as: academic scheduling and study workspace for Indonesian and bilingual university students, in a Quiet Ink Adaptive editorial-functional language, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

**One-line identity reason (R-31):** Students spend hours reading timetables, RPS syllabi, and exam notes across bright daytime libraries and dark late-night desks. Quiet Ink Adaptive feels like a calm, bound study notebook printed on warm uncoated stone paper, with an honest late-night dark surface toggle so eye strain stays low during exam week.

## 2. Color Palette & Adaptive Tokens

Capped at two neutral families (warm stone paper and deep charcoal ink), one deliberate functional accent (Jade Ink), and semantic state colors (Amber Signal for pending/warning/rescheduled, Red Ink for destructive/error/clash). Zero blue-purple gradients, zero neon accents, zero glassmorphism stacks.

### Light Theme: Study Paper (`[data-theme="light"]`, default)

| Token | Hex | Role |
| --- | --- | --- |
| `--bg-canvas` | `#F6F4EF` | Outer L-frame background (warm uncoated paper) |
| `--bg-surface` | `#FDFCF9` | Primary inset workspace sheet and panels |
| `--bg-subtle` | `#EDEAE2` | Secondary controls, active nav tint, subtle table headers |
| `--border-hairline` | `#DFDBD2` | 1px structural borders and dividers |
| `--border-strong` | `#C7C1B5` | Input focus-hover and active structural outlines |
| `--ink-primary` | `#171614` | Headings, body copy, key metrics (contrast > 16:1 on surface) |
| `--ink-secondary` | `#5A564E` | Secondary descriptions, nav labels (contrast > 6.5:1 on surface) |
| `--ink-muted` | `#6E6960` | Metadata, helper notes, units (contrast > 5.0:1 on surface) |
| `--accent-jade` | `#1B6B57` | Primary CTA, active progress, key data series (contrast > 6.0:1 on white) |
| `--accent-jade-hover` | `#145343` | Hover/active state for jade controls |
| `--accent-jade-soft` | `#E6F2EE` | Soft fill for selected state or verified status |
| `--accent-jade-ink` | `#134E40` | Text on `--accent-jade-soft` (contrast > 8.1:1) |
| `--signal-amber` | `#9A5508` | Pending, warning, rescheduled signal text (contrast > 5.1:1 on surface) |
| `--signal-amber-soft` | `#FDF3E3` | Soft warning / holiday / rescheduled wash |
| `--status-danger` | `#B42318` | Conflict, missed, validation error, destructive text (contrast > 5.9:1) |
| `--status-danger-soft` | `#FEF2F2` | Soft error surface |

### Dark Theme: Late-Night Study (`[data-theme="dark"]`)

| Token | Hex | Role |
| --- | --- | --- |
| `--bg-canvas` | `#121110` | Outer frame background (warm charcoal, not pure harsh black) |
| `--bg-surface` | `#1A1917` | Primary inset workspace sheet and panels |
| `--bg-subtle` | `#24221F` | Secondary controls, active nav tint, subtle table headers |
| `--border-hairline` | `#2E2B27` | 1px structural borders and dividers |
| `--border-strong` | `#46413B` | Input focus-hover and active outlines |
| `--ink-primary` | `#F2EFE9` | Headings, body copy, key metrics (contrast > 14:1 on surface) |
| `--ink-secondary` | `#B8B2A7` | Secondary descriptions, nav labels (contrast > 7.8:1 on surface) |
| `--ink-muted` | `#969085` | Metadata, helper notes, units (contrast > 5.2:1 on surface) |
| `--accent-jade` | `#3FB694` | Primary CTA accent, active progress, key data series |
| `--accent-jade-hover` | `#53C6A5` | Hover state for dark jade controls |
| `--accent-jade-soft` | `#142B24` | Soft fill for selected state or verified status |
| `--accent-jade-ink` | `#7ADBC0` | Text on `--accent-jade-soft` (contrast > 7.5:1) |
| `--signal-amber` | `#E59A3C` | Pending, warning, rescheduled signal text |
| `--signal-amber-soft` | `#2D2111` | Soft warning / holiday / rescheduled wash |
| `--status-danger` | `#F06A60` | Conflict, missed, validation error text |
| `--status-danger-soft` | `#2D1716` | Soft error surface |

**Theme Contract (R-34):** Every component uses CSS custom properties only. Hardcoded slate/white/black utility classes for surfaces or text are forbidden except inside deliberate ink-on-accent buttons where `--ink-on-accent` guarantees >= 4.5:1 contrast. Both Light and Dark themes must be initialized before first paint via inline script in `app/layout.tsx` (zero FOUC) and kept in sync with `useLayoutEffect`.

## 3. Typography

Loaded strictly through `next/font/google` in `app/layout.tsx`:

| Role | Font Family | Weights | Why This Face (R-06 / R-31) |
| --- | --- | --- | --- |
| Display / Page Titles | `Newsreader` | `400, 500, 600` | Optical scholarly serif evoking academic syllabi and bound notebooks; distinguishes Nehra AI from generic Inter/Geist SaaS dashboards |
| UI & Body Copy | `Plus Jakarta Sans` | `400, 500, 600, 700` | Crisp, Indonesian-born neo-grotesque with open apertures for effortless reading of dense timetables and bilingual prose |
| Data / Times / Codes | `IBM Plex Mono` | `400, 500, 600` | Used strictly with `tabular-nums` for `HH:MM` slots, ISO dates, course codes (`PPIC`, `K3`), SKS weights, rupiah calculations, and JSON payloads. Never used for large headings |

Scale:
- Page H1: `Newsreader`, `28px` to `32px`, `font-weight: 500`, `line-height: 1.15`, `letter-spacing: -0.02em`.
- Section H2: `Newsreader` or `Plus Jakarta Sans`, `18px` to `20px`, `font-weight: 600`, `line-height: 1.25`.
- KPI Lead Value: `Plus Jakarta Sans`, `28px` to `32px`, `font-weight: 600`, `tabular-nums`. Secondary KPI Values: `22px` to `24px`.
- Body & Controls: `Plus Jakarta Sans`, `14px` (`15px` in long AI assistant prose), `line-height: 1.55`.
- Captions / Metadata: `12px` (never smaller than `11px`).

## 4. Layout & Shell Archetype

- **Archetype**: Tinted Frame (`--bg-canvas`) with Inset Sheet (`--bg-surface`, `1px solid var(--border-hairline)`, `border-radius: 12px` on desktop, flush full-width on mobile). Zero drop shadow at rest.
- **Sidebar**: `244px` expanded labelled rail on desktop, collapsible to `64px` icon rail (`aria-expanded`, tooltips and `aria-label` on every icon). Mobile (`<1024px`) folds into a slide-over drawer with backdrop, `Escape` closes, focus returns to trigger.
- **Navigation Groups** (sentence-case quiet labels, never uppercase wide-tracked):
  - **Belajar / Study**: Dashboard (`/`), Setup Semester (`/semester`), Jadwal Kuliah (`/schedule`), Rencana Belajar (`/study-plan`), Asisten AI (`/assistant`)
  - **Akademik / Academics**: Materi Kuliah (`/materials`), Tenggat & Ujian (`/deadlines`), Lokasi Belajar (`/locations`)
  - **Akun & Lab / Account & Lab**: Paket & Pembayaran (`/billing`), Lab Kualitas Data (`/lab/quality`), Perbandingan Model (`/lab/models`), Kalkulator Bisnis (`/lab/economics`)
- **Topbar (`52px`)**: Mobile menu button, Semester Switcher dropdown (with Create Semester action), `ID` / `EN` language toggle, Light / Dark theme toggle, Active Plan pill linking to `/billing`, Sign Out control.
- **Content Grid**: One fluid grid capped at `1240px`, consistent `20px` gutter (`16px` mobile), balanced row heights, no orphan KPI tiles, no nested bordered boxes inside bordered boxes.

## 5. Components & Anti-Slop Rules

### Surface & Elevation (R-10, R-11, R-12, R-13)
- **Resting surfaces**: Flat (`box-shadow: none`), separated by `1px solid var(--border-hairline)` or a tone step (`--bg-subtle`).
- **Floating overlays only** (modals, drawers, popovers, toasts): `box-shadow: 0 12px 32px rgba(23, 22, 20, 0.14)`.
- **Border radius scale**: `6px` small chips/inputs, `8px` buttons/nav items/inner controls, `12px` inset workspace sheet and primary panels. Do NOT make every element pill-shaped.
- **Glassmorphism**: Zero `backdrop-filter` blur on cards, sidebar, or topbar. Subtle dim backdrop only behind modal/drawer overlays.
- **Glows**: Zero glow shadows anywhere.

### Icons & Brand Mark (R-04, R-23)
- Custom geometric SVG monogram (`NehraMark`): minimal open notebook spine + vertical jade bookmark rule.
- Custom 1.5px stroke geometric icon set (`components/icons/NehraIcons.tsx`). Zero sparkle, robot, magic wand, or lightning AI cliche icons.

### Copywriting & Honesty (R-02, R-15, R-16, R-17, R-18, R-38)
- **Zero em-dash (`—`)** anywhere in UI copy or bilingual dictionaries. Use comma, colon, period, or parentheses.
- **Zero decorative emoji** in headings, navigation, buttons, badges, or empty states.
- **Zero AI buzzwords**: banned words include "AI Powered", "Next Generation", "Revolutionary", "Seamless", "Cutting Edge", "Effortless", "Intelligent". State concrete capabilities instead ("Ekstrak jadwal dari foto KRS", "Susun ulang sesi bentrok otomatis").
- **Honest states**: when Gemini, Supabase, or Midtrans env keys are unset, show a crisp `Mode Simulasi Lokal` / `Local Simulator` status badge instead of pretending live APIs ran. Never fabricate testimonials, fake stats, or fake student quotes.

### Course Identity Accents
Keep timetable blocks distinguishable with quiet, low-saturation tinted fills (matching Light & Dark mode) paired with a crisp course-code mono tag rather than harsh neon or rainbow pills. Max 1px solid hairline border per class block.

### States & Accessibility (R-03, R-25, R-26, R-27, R-32, R-39)
- Every data screen implements explicit **Loading**, **Empty** (names cause + single primary action), and **Error** (names what failed + retry action) states.
- Base CSS sets `cursor: pointer` on all enabled interactive controls, `cursor: not-allowed` on disabled controls.
- Clear `:focus-visible` outline (`2px solid var(--accent-jade)`, `outline-offset: 2px`).
- Mobile touch targets at least `40px` to `44px` tall with zero horizontal overflow at `390px` width.
- Every modal closes on `Escape`.
- Non-essential transitions stop under `@media (prefers-reduced-motion: reduce)`.
