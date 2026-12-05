---
name: PipReader
colors:
  background: "#F7F2E7"
  surface: "#FAF6EE"
  surface-raised: "#EFE9DC"
  text: "#2D3130"
  text-muted: "#6B6862"
  border: "#DDD5C6"
  primary: "#0C7F73"
  on-primary: "#FFFFFF"
  accent: "#E65C4F"
  sage: "#A3C9C4"
  charcoal: "#2D3130"
  paper: "#FFFFFF"
  ink: "#232726"
  success: "#0C7F73"
  warning: "#E65C4F"
  danger: "#D94A3D"
typography:
  body-md: {fontFamily: "'DM Sans', Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 16px, fontWeight: 400, lineHeight: 1.5}
  label-md: {fontFamily: "'DM Sans', Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 14px, fontWeight: 600, lineHeight: 1.4}
  heading-lg: {fontFamily: "'Manrope', Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 28px, fontWeight: 800, lineHeight: 1.2}
  display: {fontFamily: "'Manrope', Inter, ui-sans-serif, system-ui, sans-serif", fontSize: 40px, fontWeight: 800, lineHeight: 1.15}
spacing: {xs: 4px, sm: 8px, md: 16px, lg: 24px, xl: 32px}
rounded: {sm: 10px, md: 16px, lg: 22px}
motion:
  feedback: {duration: 140ms, timingFunction: ease-out}
  state: {duration: 220ms, timingFunction: ease-out}
components:
  button-primary: {backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", rounded: "{rounded.sm}"}
  button-accent: {backgroundColor: "{colors.accent}", textColor: "{colors.on-primary}", rounded: "{rounded.md}"}
  button-quiet: {backgroundColor: "{colors.surface-raised}", textColor: "{colors.text}", rounded: "{rounded.sm}"}
---

## Direction
A warm, inviting editorial reading studio inspired by the PipReader reference screens: warm cream background (`#F7F2E7`), crisp paper cards (`#FAF6EE`), deep teal actions (`#0C7F73`), soft sage (`#A3C9C4`), warm coral accents (`#E65C4F`), and a dark charcoal (`#2D3130`) reading header and Recent Reads tray. The friendly Pip cat mascot holds a small page with coral lines or shines a coral flashlight onto a book.

## Layout
Top header bar with **PIP**READER wordmark, search button, and deep teal `Open PDF ->` button. Left library drawer/rail with `Search recent` field, Pip mascot divider, and `LIBRARY / Recent Documents` cards showing PDF badge, page count, and status. Main empty state centers the Pip cat mascot holding a document above `Ask your PDF anything.`, a framed `Upload` drop card (`Tap or Drag to Upload PDF.`) with coral corner accents, a teal citation note (`Every answer points to its source page so you can check it. (Contracts, papers, manuals...)`), and a dark charcoal `Recent Reads` card at the bottom. Active document view features a dark charcoal (`#2D3130`) reader bar with document title, `P. X` teal page badge, and `Ask Pip` button with Pip avatar.

## Controls and states
44px minimum touch targets, 2px teal focus rings, explicit disabled controls, labelled fields. Import has idle, dragging, loading, success and error states. Search has empty, result and no-result states. Reduced motion removes transitions and animation.

## Review
390px, 820px and 1280px widths. No horizontal page scrolling, clipped controls, overlapping copy or low-contrast labels.
