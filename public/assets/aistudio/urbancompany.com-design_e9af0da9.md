---
version: alpha
name: Urban Company
description: A clean, high-trust home-services system with strong black-and-white contrast and minimal decorative treatment.
colors:
  primary: "#000000"
  secondary: "#545454"
  tertiary: "#e5e7eb"
  neutral: "#ffffff"
  surface: "#f8f9fa"
  on-surface: "#000000"
  error: "#d92d20"
  border: "#e5e7eb"
  muted: "#6b7280"
  accent-warm: "#fdb94e"
typography:
  headline-display:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 40px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: 0px
  headline-lg:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 32px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: 0px
  headline-md:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 28px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: 0px
  headline-sm:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 24px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: 0px
  headline-xs:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 21px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 18px
    fontWeight: 400
    lineHeight: 25.92px
    letterSpacing: 0px
  body-md:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  label-md:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-sm:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0px
  nav-link:
    fontFamily: -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica Neue, Oxygen-Sans, Ubuntu, Cantarell, Helvetica, Arial, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
rounded:
  none: 0px
  sm: 4px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
spacing:
  xs: 8px
  sm: 16px
  md: 24px
  lg: 32px
  xl: 90px
  gutter: 24px
  section: 90px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.neutral}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: 8px 16px
    height: 40px
    width: 120px
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.primary}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: 8px 16px
    height: 40px
    width: 120px
  button-link:
    backgroundColor: "transparent"
    textColor: "{colors.secondary}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.none}"
    padding: 0px
  card:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.md}"
    padding: 16px
  input:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: 8px 12px
    height: 40px
  dropdown:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: 8px 12px
    height: 44px
---
# Urban Company

## Overview
Urban Company feels practical, trustworthy, and highly service-oriented, with a premium-but-accessible tone. The UI is intentionally spacious and low-friction, letting the photography and service promise do most of the emotional work. It suits a broad consumer audience looking for quick home services with clear pricing and minimal decision fatigue.

## Colors
- **Primary (#000000):** The dominant ink tone used for the hero background, key headlines, nav text, and primary buttons. It creates a strong, confident, high-contrast system.
- **Neutral (#ffffff):** Used for cards, inputs, and page surfaces to keep the interface open, bright, and easy to scan.
- **Secondary (#545454):** A muted gray for supporting navigation links and secondary body text. It softens the hierarchy without reducing legibility.
- **Tertiary (#e5e7eb):** A light border and divider tone used to separate cards and form controls subtly.
- **Surface (#f8f9fa):** A very light neutral surface that can be used for gentle section differentiation when needed.
- **On-surface (#000000):** Primary text color on white surfaces; matches the brand’s strong monochrome feel.
- **Muted (#6b7280):** Reserved for descriptive helper text and quieter metadata.
- **Accent-warm (#fdb94e):** A service-illustration accent that adds warmth and friendliness in iconography without becoming a brand primary.
- **Error (#d92d20):** Use sparingly for validation and critical states; it should remain functional, not decorative.

## Typography
The system uses the native system sans stack, led by `-apple-system` with familiar fallbacks such as Segoe UI and Roboto. Headings are bold and compact, with strong vertical rhythm: `headline-lg` and `headline-md` carry the main marketing message, while `headline-sm` and `headline-xs` are used for cards and section labels. Body text is restrained and readable, with `body-lg` for intro copy, `body-md` for standard UI text, and `body-sm` for secondary navigation and helper content.

Labels and controls should use `label-md` or `label-lg` when emphasis is needed, but the overall convention stays sentence case rather than uppercase. Letter spacing is essentially neutral across the system; the only noticeable tracking treatment is the light, spaced-out eyebrow style used in the hero preheading, which should be treated as a special-case editorial label rather than a global rule.

## Layout & Spacing
The composition is built around a wide, two-column hero with strong asymmetry: imagery occupies the left side and content sits on the right. Sections use generous breathing room, with a large `section` gap and a compact interior rhythm based on `xs`, `sm`, `md`, and `lg`. Content blocks should remain aligned to a clean grid, with cards and forms padded enough to feel calm but not oversized.

Use 90px-scale section spacing for major vertical separation and 24px gutters for internal relationships. Cards and form containers should feel inset and organized rather than dense. The system favors straightforward fixed-width content areas over highly fluid, intricate layouts, which supports clarity and conversion-focused reading.

## Elevation & Depth
Depth is minimal and mostly structural, not theatrical. Cards rely on white backgrounds, subtle 1px borders, and very light shadow treatment rather than dramatic elevation. The hero and feature blocks feel layered through contrast and image treatment, not through heavy drop shadows.

If a component needs emphasis, use tonal separation and spacing before introducing shadow. The design reads as crisp and flat overall, with borders and whitespace doing most of the hierarchy work.

## Shapes
The shape language is restrained and approachable. Interactive elements use small radii, especially `rounded.sm` on buttons and inputs, while cards use `rounded.md` to soften larger containers. The result is a pragmatic, slightly rounded feel that avoids both sharp austerity and playful softness.

Avoid pill shapes except where a compact badge or chip truly benefits from them. The system should feel tidy, dependable, and utilitarian.

## Components
**Buttons:** Primary buttons use `button-primary` with a black fill, white text, 40px height, and 8px/16px padding. Secondary buttons use `button-secondary` with a transparent background and black border for less-prominent actions. Link-style controls use `button-link` for top navigation and lightweight inline actions. Keep button text medium-sized, sentence case, and unadorned; no uppercase labels or heavy letter spacing.

**Cards:** `card` is a white container with a subtle border, 8px radius, and 16px padding. Use it for forms, reassurance panels, and compact content clusters. Cards should stay visually calm; do not add heavy shadows or decorative gradients.

**Inputs:** Inputs and dropdowns should match the card language with white fill, subtle border, and `rounded.sm`. Maintain a consistent 40px control height for standard form fields, with enough horizontal padding for comfortable touch targets. Place labels clearly above inputs and keep helper text muted.

**Navigation:** Top navigation is minimal and text-based. Use `button-link` for items like “Help” and “Login / Sign Up,” keeping spacing generous and visual noise low. Active or emphasized links can remain black and underlined, but should still feel lightweight.

**Feature blocks:** Reassurance and benefit sections pair icon illustrations with bold headings and short supporting copy. Icons may introduce a warm accent, but surrounding text and containers should remain monochrome and restrained.

## Do's and Don'ts
- Do keep the interface high-contrast and readable, with black text and white surfaces as the default.
- Do use whitespace as a primary design tool; let content breathe.
- Do keep buttons and form controls compact, consistent, and utility-driven.
- Do preserve the minimal border-and-card language instead of adding heavy shadows.
- Don't introduce bright brand colors across the whole UI; reserve accents for illustrations and small highlights.
- Don't use ornate typography, decorative scripts, or exaggerated tracking.
- Don't make controls overly pill-shaped or overly rounded.
- Don't crowd sections with dense grids or tightly packed content; the system should feel calm and easy to scan.