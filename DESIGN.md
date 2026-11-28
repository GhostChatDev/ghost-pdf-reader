---
name: Ghost Reader
colors:
  background: "#101412"
  surface: "#191F1C"
  surface-raised: "#232B26"
  text: "#F2F4ED"
  text-muted: "#ADB7AE"
  border: "#364139"
  primary: "#B8D8B0"
  on-primary: "#152219"
  paper: "#FAFAF6"
  ink: "#29322C"
  success: "#B8D8B0"
  warning: "#F0CC8C"
  danger: "#F1ADA7"
typography:
  body-md: {fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 16px, fontWeight: 400, lineHeight: 1.5}
  label-md: {fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 14px, fontWeight: 500, lineHeight: 1.4}
  heading-lg: {fontFamily: "Georgia, Cambria, serif", fontSize: 28px, fontWeight: 400, lineHeight: 1.2}
  display: {fontFamily: "Georgia, Cambria, serif", fontSize: 40px, fontWeight: 400, lineHeight: 1.15}
spacing: {xs: 4px, sm: 8px, md: 16px, lg: 24px, xl: 32px}
rounded: {sm: 8px, md: 14px}
motion:
  feedback: {duration: 140ms, timingFunction: ease-out}
  state: {duration: 220ms, timingFunction: ease-out}
components:
  button-primary: {backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.sm}"}
  button-quiet: {backgroundColor: "{colors.surface-raised}", textColor: "{colors.text}", rounded: "{rounded.sm}"}
---

## Direction
A quiet, nocturnal reading room: charcoal workspace, softly luminous green accents, and paper pages. The document is the visual priority. The friendly Ghost identity is one original line-drawn ghost, not a decorative mascot collection.

## Layout
A 72px brand rail, a 248px library and a flexible reader. On phones the rail becomes a top bar and the library becomes a drawer. No empty dashboard or unrelated menu items. Empty space belongs to the reading canvas.

## Controls and states
44px touch targets, 2px mint focus rings, explicit disabled controls, labelled fields. Import has idle, dragging, loading, success and error states. Search has empty, result and no-result states. Opening a document shows a lightweight reveal, 220ms ease-out; no bounce or parallax. Reduced motion removes transitions and animation.

## Review
390px, 820px and 1280px widths. No horizontal page scrolling, clipped controls, overlapping copy or low-contrast labels. UI icons are consistent 1.75-stroke Lucide icons; the ghost logo is original inline SVG.

## Do not
No neon gradients, glass, glow effects, all-caps eyebrow labels, decorative statistics or fake document content. No body text below 14px. Keep the paper readable and the workspace uncluttered.

## Motion brief
- Screen: opening a document; feeling: quiet, present, deliberate, warm, focused.
- One motion idea: the newly opened page settles from 8px lower with a gentle opacity reveal.
- Clock: 220ms ease-out, once per selected document or page; 140ms controls.
- Reduced motion: immediate changes. Loading: labelled progress. Empty: import action. Error: cause and dismissal.
