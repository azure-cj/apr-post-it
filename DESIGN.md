# APG Post-It: design system

Post-It follows the **APG standard design**, the one look shared by every Alpha Premier
Group system: warm black, warm white, gold as the only accent, lit glass panels and calm
motion. **`src/theme/tokens.css` is the source of truth.** If a value here disagrees with
tokens.css, tokens.css is right and this file is stale.

Product context is in `PRODUCT.md`. Components live in `src/ui/components/`, and a live
reference of every component and variant is at `#/kit` in development.

---

## 1. The rules

1. **Gold is the only accent.** It marks the brand word, **one filled button per screen**,
   what is selected, keyboard focus, links, kickers and panel edges. Other actions are soft
   fills, gold outlines or gold text. Agreed exceptions are listed in §11.
2. **Warm, not neutral.** The page is a warm black, the text a warm white, and every grey
   leans towards the gold. Dark is the default; a light theme on warm stone swaps the
   colour tokens only.
3. **Glass panels.** A panel is a dark gradient brighter at the top, a gold edge brightest
   on top, a deep soft shadow and a faint gold glow (§6).
4. **Poppins** for all text, **Orbitron** for the product name and the clock only (D52). Both are bundled (OFL), never loaded from the web.
5. **Nothing under 14px.** Sentence case, no spaced capitals, tabular figures for counts.
6. **One easing curve; only opacity and transform animate.** Every duration drops to 0
   when Windows' "Animation effects" is off.
7. **Status is a coloured dot plus a word**, never a capsule pill in a table. Listing
   categories are one colour each, shown as a dot.
8. **Fewer outlines.** Secondary buttons, dropdowns and menus are soft fills or shadowed
   panels with no border; outlines are kept for text boxes, so a place to type still reads
   as one.

## 2. Colour

### Dark (the default)

| Token | Value | Use |
|---|---|---|
| `--bg` | `#090a09` | The page |
| `--surface` | `#121310` | Sidebar, flat panels |
| `--surface-raised` | `#1d1c17` | Raised wells, menus, the open dropdown list |
| `--card-bg` | gradient `#27251e` → `#141512` | Glass panels: lit from the top |
| `--tip-bg` | `#24221b` | Tooltips, toasts |
| `--input-bg` | `#0f100e` | Text boxes: darker than the page, so they read as recessed |
| `--text` | `#f6f2e9` | Body and headings |
| `--text-label` | `#dcd7cb` | Labels, secondary controls |
| `--text-muted` | `#aaa79e` | Hints, metadata, descriptions |
| `--placeholder` | `#9a968c` | Placeholder and disabled text only |
| `--border-soft` / `--border` / `--border-strong` | `#26231b` / `#3a3426` / `#66532d` | Row dividers / borders / strong separators |
| `--pick-edge` | `#8d753e` | Text box edges (WCAG 1.4.11) |
| `--gold` | `#e1c477` | Brand word, selected, focus, links, gold text |
| `--gold-base` / `--gold-quiet` | `#c6a254` / `#8d753e` | The filled button's gradient base / quiet gold marks |
| `--gold-soft` / `--gold-edge` | gold 14% / 62% | Selected wash / selected edge |
| `--on-gold` | `#090a09` | Text on the gold button |
| `--neutral-bg` | white 6% | The soft fill of secondary buttons and dropdowns |

### Status

| Family | Text | Strong | Means |
|---|---|---|---|
| ok | `#98d2a8` | `#6fbf86` | Done, passed, posted |
| warn | `#f3b77c` | | Look again, pending |
| danger (coral) | `#efaa92` | `#e58a6c` | Refused, failed, blocked, missed |
| over cap | `#ff4d5a` | | Over the daily or weekly cap only |
| info | `#d6d1c5` (grey) | | Neutral information |

Success messages are gold with a tick, info is grey, errors are coral. A destructive action
is coral and names what it does.

### Listing categories

`--type-commercial` `#3987e5`, `--type-condo` `#d95926`, `--type-office` `#199e70`,
`--type-warehouse` `#c98500`, `--type-virtual` `#9a7ce0`, `--type-unsorted` `#9a968c`, and
`--type-extra-1…4` for categories outside these (Records only, §11). A category's colour is
a dot beside its name.

### Light theme

`<html data-theme="light">` (set by `src/ui/state/theme.ts`) overrides **every colour token
and nothing else**, so no component knows which theme it is in. The same roles sit on warm
stone: page `#e7e3da`, surface `#dfdacf`, raised `#d8d2c5`, text `#15130e`, and a deep gold
`#7d5f12` for gold text and marks. The filled gold button keeps its gradient. The photo
viewer stays dark in both themes. The choice (dark, light or system) is made in Settings →
App.

## 3. Type

Poppins (`--body-font`, `--heading-font`, `--display-font`), and Orbitron (`--brand-font`) for the
product name and the clock. The sizes are the six every APG app uses: 28, 20, 16, 14, 13 and 12. Weights: 500 label,
600 heading and display.

| Token | Size / line | Use |
|---|---|---|
| `--text-caption` | 14 / 20 | Captions, metadata, badges. **The floor** |
| `--text-meta` | 14 / 21 | Field labels, nav, secondary lines |
| `--text-body` | 14 / 22 | Body text, inputs, buttons |
| `--text-name` | 16 / 22 | A listing's or person's name in a list |
| `--text-title` | 16 / 24 | Card and section titles |
| `--text-heading` | 20 / 28 | The screen's one `h1` |
| `--text-verdict` | 28 / 34 | Big numbers and verdicts |

## 4. Space

A 2px base: `--space-1` 2 · `-2` 4 · `-3` 6 · `-4` 8 · `-5` 10 · `-6` 12 · `-7` 14 ·
`-8` 16 · `-9` 18 · `-10` 20 · `-12` 24 · `-14` 28 · `-20` 40 · `-24` 48.

## 5. Shape

Panels and cards 12px (`--radius-card`); controls, rows and chips 8px (`--radius-input`,
`--radius-row`, `--radius-chip`); switches, tab bars and the poster dots bar are full pills
(`--radius-pill`). What sits inside a control is 4px (`--radius-sm`). The same as Keystone (D51).
Controls are 38px tall (`--control-h`), 32–36px when small.

## 6. Depth

A glass panel is `border: 1px solid transparent; background: var(--card-bg) padding-box,
var(--card-edge) border-box; box-shadow: var(--panel-shadow);`: the gradient is lighter at
the top, the gold edge is brightest on top, and the shadow is deep and soft with a faint
gold glow. Page headers sit on the background, closed by one fading gold hairline. Menus and
the open dropdown list are `--surface-raised` with a soft shadow and no border.

## 7. Motion

One curve, `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`), no bounce, no spring. Only
`opacity` and `transform` animate.

| Token | ms | Use |
|---|---|---|
| `--dur-press` | 80 | A press (`scale(--press-scale)`, 0.98) |
| `--dur-fast` | 120 | Hover |
| `--dur-exit` | 150 | Leaving |
| `--dur-enter` | 220 | Arriving (rise `--rise`, 8px, and fade) |
| `--dur-move` | 260 | Changing place |
| `--dur-scroll` | 300 | Scrolling to something |
| `--stagger` | 40 | Between items arriving together |

Named animations: `rise-in`, `fade-out`, the page switch (36px from below or above),
`sidebar-mark`, `button-nudge` (a gold ring three times), `spinner-turn` / `breathe`,
`mk-in-next` / `mk-in-prev` (the poster carousel), the Marketing hub's poster fans,
`startup-rise` / `sheen`, and the queue row drag (a solid lifted row, the others slide, a
gold dashed gap, Esc cancels, never white). With `prefers-reduced-motion` every duration
is 0 and the spinner breathes instead of turning.

## 8. Layout

- **Fit the window.** Every screen fits 1366×768 and 1920×1080 at 150% text. Admin views
  and the listing page fill the window with no page scroll; long lists scroll inside their
  own card. Nothing scrolls sideways.
- **Zoom.** A "− 100% +" control in the title bar (80–150%, Ctrl +/−/0, Ctrl+wheel) sets CSS
  zoom on `<html>` and a `--zoom` variable; every `100vh`/`100vw` divides by it.
- **Breakpoints** are container widths on the content column: `--bp-compact` 1100 and
  `--bp-stack` 900. Two-pane screens use a side pane of `--pane-regular` 400
  (`--pane-compact` 340).
- **The sidebar** holds the app icon (32px, 10px gap) and "APG Post-It", the nav, then the
  person, Help, Sign out, Collapse (Ctrl+B) and Check for updates. Collapsed it is an icon
  rail with tooltips.
- **The title bar** runs across the content column: back / forward / refresh, the zoom
  control, and the window buttons (Close turns coral on hover and asks first).
- **Page headers**: the title with the page's own controls on the right, closed by
  the gold hairline. No description lines on admin screens unless they say something the
  screen doesn't.
- **Marketing** (hub, Property showcase, Hiring, Company): cards carry no visible titles
  (they are visually hidden for screen readers); the page's choice is a dropdown in the
  header (Hiring uses role tiles under the text instead); the posting text card has its
  options on the left and Copy on the right; Make it new is an even grid of buttons; the
  posters have arrows on their sides and dots in a glass pill, with Copy image as the
  page's one gold button.
- **Properties** rows have a Copy button at the end: it copies the text, then opens a panel
  to copy the photos one at a time, make a flyer and log the post.
- **Post now** is the listing page itself, so the two read the same way. In the flyer maker
  the post bar is one row: the options (closing line, "See the posting text") on the left,
  the step line and Copy on the right.
- **The listing page in one column** (content column under 900px, or big text): the boxes
  stack at their own height and the page scrolls under the title strip, instead of
  squeezing the left column.
- **Check strip and the log step's secondary buttons** have no border: a soft fill that
  warms to gold on hover. The count's colour says pass, warn or fail.
- **Team** (Settings): "My FB details" comes first and the filter chips read Admins,
  Inactive, Agents. A person who is turned off reads "Inactive". An agent's own details
  panel has no Close button, since there is nothing to go back to. Its name sits above the
  box, and only the box's contents scroll.

## 9. Focus

`--focus-ring`: 2px solid gold, `--focus-offset` 3px, on `:focus-visible` only. Dropdowns
show focus as a gold line under the box instead of a ring. After navigation a screen's
`h1` takes focus without a ring. Pop-ups share one design: Esc closes them, focus is
trapped inside and returned to what opened them.

## 10. Components

Import from `src/ui/components` (the index). Every one is presentational: data and
callbacks come in as props.

| Component | Variants and props | The rule it carries |
|---|---|---|
| **Button** | `primary`, `ghost` (default), `quiet`, `link`; `regular`, `small`; `busy`, `disabled`, `icon`, `nudge` | One `primary` per screen. `busy` keeps focus and width and shows a spinner. A disabled primary drops its gold |
| **Icon** | line icons on a 24px grid, 1.75 stroke, 16px beside words and 20px alone, `currentColor`, including `copy`, `edit`, `undo`, `download`, `link`, `requeue` | Always decorative: the words beside it name the thing |
| **Card** | `title`, `actions`, `padding` regular / tight | The glass panel (§6) |
| **TextInput**, **SearchBox** | `label`, `hint`, `error`, `end` | Label always present; edge `--pick-edge` |
| **Dropdowns** (`select.field__input`) | | No border: a soft fill that turns gold-tinted on hover, a thin chevron, and an open list styled with `appearance: base-select` (soft shadow, the chosen option gold) |
| **Chip** | `selected`, `count`, `leading` | A toggle; selected is gold wash, edge and text |
| **Notice** | `tone` danger, warn, info, ok | Problems show inline |
| **Toast** | `tone` | Corner toasts that leave on their own: 4s for ok and info, 8s for warn and danger |
| **Spinner** | `small`, `regular` | Turns at constant speed; breathes with reduced motion |
| **MenuButton** | | A shadowed panel with no border; Esc or a click outside closes it |
| **Sidebar / TitleBar / ZoomControl** | see §8 | |

Loading uses placeholder rows; a failure says "Couldn't load" with Retry.

## 11. Agreed exceptions

Decided on purpose with the owner, so they are not drift:

1. **Make a flyer keeps its gold fill**, beside the screen's own gold button.
2. **Records colours its category bars, ring and legend** by category (with
   `--type-extra-1…4` for categories outside the main ones), not only as dots.
3. **Over the cap is red** (`--over-cap`), the one place a bright red appears.
4. **Marketing posters and printed flyers** use their own fonts (Poppins on the posters;
   Montserrat and Playfair on printed flyers), since they are images for Facebook, not the
   app's interface.
