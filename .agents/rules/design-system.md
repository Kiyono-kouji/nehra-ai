# Nehra AI Design System & Anti-Slop Rules

Always read `D:\nehra-ai\design.md` before creating or editing UI components.

## Mandatory Rules

1. **Use CSS Custom Properties Only**: All surfaces, borders, text, and accents must reference `--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--border-hairline`, `--ink-primary`, `--ink-secondary`, `--ink-muted`, `--accent-jade`, `--signal-amber`, `--status-danger`.
2. **Both Themes Verified**: Every UI change must stay crisp and WCAG AA readable (>= 4.5:1 normal text) in both `[data-theme="light"]` (Study Paper) and `[data-theme="dark"]` (Late-Night Study).
3. **Bilingual Copy Only**: User-facing labels, buttons, empty states, loading states, error messages, and modal copy must come from `lib/i18n/dictionaries.ts` (`id` default, `en` alternate). Never hardcode single-language copy inside JSX.
4. **Zero Slop**:
   - Zero em-dash (`—`) characters in any UI copy.
   - Zero decorative emoji in headings, nav items, buttons, badges, or empty states.
   - Zero AI buzzwords ("AI Powered", "Next Generation", "Revolutionary", "Seamless", "Cutting Edge", "Effortless").
   - Zero blue-purple gradients, zero glow shadows, zero glassmorphism on cards/sidebar/topbar.
   - Zero nested bordered card-inside-card stacks where spacing or tone step suffices.
   - Zero KPI tiles with icons in colored circles.
   - Zero fake stats, fake testimonials, or unverified claims.
5. **Interactive Completeness**: Every button, filter, tab, form, and modal must perform real work. Modals must close on `Escape`. Disabled controls use `cursor: not-allowed`; enabled controls use `cursor: pointer`.
6. **Honest Fallback Badges**: When Supabase, Gemini, or Midtrans env keys are missing, surface a clear `Mode Simulasi Lokal` / `Local Simulator` label instead of implying live backend execution.
7. **Complete Data States**: Every screen displaying data must handle Loading, Empty (explaining why + next action), and Error (explaining what failed + retry action).
