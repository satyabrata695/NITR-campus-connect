# UI Redesign Report — Warm Caramel Theme, Typography & Liquid Pour Scroll

**Status: LOCALLY COMPLETED & VERIFIED — AWAITING VISUAL APPROVAL BEFORE COMMIT / PUSH / DEPLOYMENT**

*(UI/UX enhancement task separate from the 49-step roadmap. All 68/68 existing unit tests, TypeScript, ESLint, production build, client-bundle & repository secret scans, and interactive Chrome desktop/tablet/mobile light & dark visual + scroll checks passed with zero functional regressions. Changes remain local-only until approved.)*

---

## 1. Central Colour Token System (`src/styles/tokens.css`, `src/app/globals.css`)

Removed the previous Forest Green and Burgundy/Plum themes completely and applied the Warm Caramel & Espresso visual identity centrally across the entire application (public homepage, shop directory, individual shop pages, authentication pages, student account, shopkeeper portal, administrator dashboard, catalogue management, and `/design-system`). Zero leftover burgundy, forest green, or purple interface tokens remain anywhere in `src/`.

| Token | Light Mode (Warm Cream) | Dark Mode (Deep Coffee) | Verified Contrast |
| --- | --- | --- | --- |
| `--background` | `#F3E9D7` (Warm Cream) | `#20140E` (Deep Coffee) | — |
| `--card` | `#FFFCF5` (Warm White) | `#2C190E` (Dark Espresso) | — |
| `--foreground` | `#2C190E` (Dark Espresso) | `#F3E9D7` (Warm Cream) | `13.93:1` light / `14.94:1` dark |
| `--primary` | `#92501F` (Burnt Amber) | `#E6AE60` (Honey Gold) | `6.05:1` light / `9.07:1` dark |
| `--primary-foreground` | `#FFFCF5` | `#20140E` | `6.05:1` light / `9.07:1` dark |
| `--accent` | `#E6AE60` (Honey Gold) | `#C47B32` (Golden Caramel) | `8.45:1` light / `5.33:1` dark |
| `--secondary` | `#EADAC0` (Toasted Cream) | `#3A2417` (Roasted Coffee) | High AAA contrast |
| `--muted-foreground` | `#634A38` | `#C8B5A0` | `6.80:1` light / `8.44:1` dark |
| `--status-open` / `--success` | `#1B7A4E` | `#4EA77C` | Preserved conventional green |
| `--status-unavailable` / `--warning` | `#A15C07` | `#E5A342` | Preserved conventional amber |
| `--status-live` / `--destructive` | `#B42318` | `#E5645B` | Preserved conventional red |

- Added coordinated Golden Caramel → Burnt Amber → Dark Espresso liquid gradients (`.bg-caramel-liquid`, `.bg-caramel-cta`) with masked soft diagonal caustics for seamless transitions across the liquid boundary.
- Mounted `<ThemeToggle />` across `SiteHeader`, `AuthLayout`, `AdminDashboardShell`, and `ShopkeeperDashboardShell` sharing a single persisted theme preference (`nitr-cc-theme`).

---

## 2. Typography (`src/app/layout.tsx`, `src/components/layout/section-heading.tsx`)

- **Manrope ExtraBold (`--font-manrope` → `font-heading`):** Heavy, tight-tracked (`-0.04em`) display headlines (*"Discover campus, connected"*) and crisp dashboard headings.
- **Bodoni Moda Italic (`--font-bodoni` → `font-editorial`):** High-contrast expressive italic serif accent words (*"your way."*, *"Campus"*, *"before you walk over"*, *"Favourites"*, *"on Campus?"*) creating editorial contrast against heavy sans-serif typography.
- **Inter (`--font-inter` → `font-sans`):** Clean body copy, navigation, forms, menus, tables, and dashboards.
- **JetBrains Mono (`--font-jetbrains-mono` → `font-mono`):** Tabular INR prices, hours, and metric counters.

---

## 3. Multi-Layer Caramel Liquid Pour Scroll (`src/components/motion/pour-scroll.tsx`)

Built with **zero heavy animation libraries** using native `IntersectionObserver`, passive `requestAnimationFrame` scroll listeners, GPU-composited `translate3d`/`scaleY`, and multi-layered organic SVG curves (zero scroll hijacking, zero layout shift):

- **`HeroCaramelLiquidCrest`:** Three irregular translucent wave layers (Honey Gold foam back wave, Golden Caramel mid swell, and foreground Caramel gradient body matching `.bg-caramel-liquid` seamlessly via `--pour-crest-base`) topped with a luminous cream specular meniscus rim. As users scroll down the hero, the liquid rises smoothly while the 3 layers counter-glide horizontally for realistic liquid depth.
- **`CaramelLiquidBubbles`:** Subtle translucent floating micro-bubbles inside the caramel liquid hero band and shopkeeper CTA banner (pure CSS GPU transforms, paused cleanly under `prefers-reduced-motion`).
- **`PourWaveDivider`:** Five multi-layered organic liquid transitions pouring smoothly across Warm Cream, Soft Cream-Caramel (`--pour-surface-soft`), and Deep Espresso sections.
- **`PourReveal` & `PourParallax`:** Staggered card/section entrances (`28` animated blocks on homepage, fast mobile delay cap) and gentle parallax depth on the NITR crest watermark. Management dashboards, tables, and operational forms remain clean and free of decorative liquid animations.

---

## 4. NIT Rourkela Emblem Watermark (`public/images/nitr-emblem-watermark.webp`, `src/components/shared/nitr-watermark.tsx`)

- Reuses the authorized, `sharp`-optimized WebP asset (`960×925`, `102 KB`, exact original aspect ratio `1.036:1` preserved with zero stretching, rotation, distortion, or recoloring).
- Integrated at subtle low opacity behind the Warm Cream / Deep Coffee hero typography canvas (`opacity-[0.085]` light / `opacity-[0.075]` dark), authentication pages (`opacity-[0.065]` light / `opacity-[0.055]` dark), and shopkeeper CTA banner (`opacity-[0.095]`).
- Preserves the independent-platform disclaimer clearly in `SiteFooter` and `AuthLayout`.

---

## 5. Verification, Performance & Accessibility Results

| Check | Result | Details |
| --- | --- | --- |
| Existing unit test suite (`node --test`) | **PASS (68/68)** | Zero regressions across Steps 8–21 unit suites |
| TypeScript (`npm run typecheck`) | **PASS** | `tsc --noEmit` — 0 errors |
| ESLint (`npm run lint`) | **PASS** | `next lint` — 0 warnings, 0 errors |
| Production build (`npm run build`) | **PASS** | Clean build; shared First Load JS unchanged (`103 kB`); homepage `/` First Load JS `128 kB` (zero external animation packages added) |
| Secret & bundle scans | **PASS (0 hits)** | `345` repo files (`0` hits) and `111` `.next/static` bundles (`0` hits); `.env.local` gitignored |
| Chrome Visual, Scroll & Theme Audit (`next start`) | **PASS** | Verified desktop (`1440×900` light & dark), tablet (`768×1024` light `/shops` & `/login`), mobile (`390×844` dark `/` & `/login`), and `/design-system`: `0` console/runtime errors, `0` horizontal overflow, exact `#F3E9D7` light & `#20140E` dark surfaces, watermark ratio `1.036` vs `1.037` (0 distortion), all 3 hero caramel liquid wave layers verified animating on scroll (`translate3d` rise + counter-slosh), `16` floating liquid bubbles, `5` `PourWaveDivider` transitions (`10` animated layers), `28` `PourReveal` blocks, and `prefers-reduced-motion: reduce` verified forcing `opacity: 1` immediately |
| Functional & backend preservation | **INTACT** | Zero changes to Supabase migrations, RLS policies, API routes, Storage logic, authentication, authorization, or Steps 1–21 workflows |

---

## 6. Files Created & Modified

### Created
- `public/images/nitr-emblem-watermark.webp`
- `src/components/motion/pour-scroll.tsx`
- `src/components/shared/nitr-watermark.tsx`
- `docs/UI_REDESIGN_REPORT.md`

### Modified
- `src/styles/tokens.css`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/(auth)/layout.tsx`
- `src/app/(public)/shops/page.tsx`
- `src/app/(public)/categories/page.tsx`
- `src/app/design-system/design-system-showcase.tsx`
- `src/components/layout/section-heading.tsx`
- `src/components/layout/site-header.tsx`
- `src/components/layout/site-footer.tsx`
- `src/components/shared/campus-cards.tsx`
- `src/components/ui/button.tsx`
- `src/components/ui/dialog.tsx`
- `src/features/home/components/hero-section.tsx`
- `src/features/home/components/hero-search-form.tsx`
- `src/features/home/components/categories-section.tsx`
- `src/features/home/components/campus-live-section.tsx`
- `src/features/home/components/featured-shops-section.tsx`
- `src/features/home/components/services-preview-section.tsx`
- `src/features/home/components/events-announcements-section.tsx`
- `src/features/home/components/value-proposition-section.tsx`
- `src/features/home/components/shopkeeper-cta-section.tsx`
