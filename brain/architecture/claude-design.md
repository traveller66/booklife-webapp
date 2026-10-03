# Using Claude Design

## What it is

Claude Design is the visual design mode built into the Claude Desktop app. To get to it, look at the left sidebar of the app — it's the tab labeled **Design**, marked with a palette icon (it sits above your account name). Click it and you're on the design canvas. Instead of describing a look in code, you describe it in plain English and Claude produces real, polished page designs on a visual canvas: full layouts, color palettes, typography, imagery, multiple screens side by side. You can then click on individual elements and refine them directly — think of it as a lightweight Figma where Claude is the designer.

## Why it matters for this project

Claude Code is excellent at building functionality, but iterating on *look and feel* through code is slow — you change a stylesheet, reload, squint, repeat. Claude Design is where the biggest UI/UX improvements come from: it explores whole visual directions at once, and a church website lives or dies on feeling warm and welcoming at first glance. Use it when you want the site to *look* meaningfully better, not just work.

## How to use it

1. Open the **Design** tab from the Claude Desktop app's sidebar.
2. Describe what you want, with real content: *"A home page for [church name] — warm and welcoming, mobile-first. Include service times (Sundays 10am), the address, a photo hero section, and a nav for About, Service Times, Location, Sermons, and Give."* The more real text you paste in, the more useful the result.
3. Iterate on the canvas — click elements to tweak them, or ask for revisions ("softer colors, larger service times, less corporate").
4. When you're happy, export the **handoff folder** (see below).

## Watch your token usage

This is the one caution: **Claude Design eats up tokens.** Each design generation and each big revision consumes a lot of your plan's usage — far more than a typical Claude Code request. So limit how often you use it:

- Use it for the **big passes**: the initial look of the site, or a major redesign.
- **Batch your feedback** — one message with five changes costs much less than five messages with one change each.
- Small tweaks ("make the header sticky", "change this button color") belong in Claude Code, not Claude Design.

A good rhythm: design in Claude Design occasionally, build in Claude Code daily.

## Handing off to Claude Code

The best part: Claude Design gives you a **handoff folder** containing the finished design. You can just plop it into your project:

1. Export/save the handoff folder from Claude Design.
2. Drop it into the repo, e.g. `church-webapp/design-handoff/`.
3. In Claude Code, say: *"Implement the design in design-handoff/ across the site. Keep the existing routing and the content config file — only change the look."*

Claude Code will read the design files and rebuild the React components to match, so the polished design becomes the real, deployed site without you translating anything by hand.
