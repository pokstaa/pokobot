# POKOBOT Product Design System

## Product intent
POKOBOT is a Solana market-intelligence terminal for traders and wallet researchers. The interface prioritizes fast token discovery, explainable risk findings, wallet-behaviour context, and source/freshness transparency. The terminal is the product; the marketing layer must lead directly into it.

## Experience principles
1. Evidence before assertion: important risk findings expose source, observation time, calculation, and missing-data caveats.
2. Unknown is not safe: missing coverage is labelled unknown or insufficient data.
3. Density without compression: prioritize high-value metrics, keep labels legible, and progressively disclose secondary detail.
4. Preserve workflow continuity: visual changes must not change feed, chart, wallet, trade, or intelligence behaviour.
5. Mobile is a real layout: collapse secondary panels rather than scaling the desktop grid down.

## Visual tokens
| Role | Token | Value |
|---|---|---|
| Base | `--bg` | `#090B10` |
| Surface | `--panel` | `#10141C` |
| Elevated surface | `--panel2` | `#151B25` |
| Raised surface | `--panel3` | `#1B2330` |
| Border | `--line` | `#252E3B` |
| Primary text | `--text` | `#F3F5F9` |
| Secondary text | `--muted` | `#A0AABA` |
| Brand accent | `--accent` | `#987CFF` |
| Positive | `--green` | `#31C48D` |
| Warning | `--amber` | `#F5B84B` |
| Risk | `--red` | `#F06472` |

Typography uses Inter/system sans for interface text and Geist Mono/DM Mono/system monospace for addresses and numeric data. Marketing measure is 65–72 characters. Data values use tabular numerals. Use 4px spacing increments, 6px/10px/14px radii, subtle borders, and restrained shadows.

## Layout behaviour
- Desktop (>=1181px): 196px discovery rail, flexible central workspace, 300px trade/intelligence rail.
- Tablet (761–1180px): compact discovery rail; trade rail moves below the main workspace; token board uses two columns.
- Mobile (<=760px): one-column workspace, discovery rail hidden in favour of compact/mobile navigation, secondary panels stacked, token cards in a two-column grid where space permits.
- Narrow mobile (<=390px): token cards stack to one column and header controls compress.
- Long addresses wrap; tables scroll inside their own containers; flexible grid children use min-width:0. Never allow page-level horizontal overflow.

## Accessibility
- Semantic header/nav/main/aside landmarks and a skip-to-main link.
- Visible focus-visible outlines on interactive controls.
- Keyboard-operable controls; modal implementations must trap and restore focus correctly.
- Persistent labels and inline text errors for forms.
- Risk and market states must use text/icons as well as colour.
- Reduced-motion preference disables nonessential transitions and animations.
- Aim for WCAG 2.2 AA; verify contrast for rendered component pairs and test keyboard/screen-reader behaviour manually.

## Data integrity and trust
- Never invent testimonials, ratings, performance, token metrics, prices, customer logos, or guarantees.
- Distinguish live, delayed, cached, sample, and unavailable data.
- Every material risk finding should explain its evidence and confidence. Do not call a token safe because no signal was detected.
- Do not expose private keys, seed phrases, or signing material in UI, logs, or support forms.

## Implementation boundaries
`design-system.css` is a presentation layer. Existing app IDs, event handlers, provider integrations, and token-intelligence calculations remain the source of behaviour. Changes to those systems require separate tests and review. The service worker precaches the stylesheet under cache `pokobot-v152`.

## Release checklist
- [ ] Chromium browser smoke tests pass.
- [ ] Check at 320px, 375px, 768px, and 1440px for horizontal overflow.
- [ ] iOS Safari and desktop browser visual checks.
- [ ] Keyboard-only navigation and focus order.
- [ ] Contrast and screen-reader review.
- [ ] Verify live, delayed, cached, empty, and failed data states.
