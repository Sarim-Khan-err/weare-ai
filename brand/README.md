# Weare AI — brand & UI guide

Source: the 17 images in `references/`. This is the single source of truth for the app (`app/src/constants/weare.ts`) and the website (`site/style.css`).

## Feeling

Warm, soft, light, calm. **Mostly warm white**, lit from within by **fire**: glowing ember, amber and flame. No purple, pink or blue anywhere. Dark ink is used for contrast and the main actions. Nothing loud: one glow per screen.

## Palette

| Token | Hex | Use | From |
|---|---|---|---|
| `paper` | `#F4F2EF` | App/page background | Unlicensed Records, Tattoo booking |
| `white` | `#FFFFFF` | Cards, inputs | Recharge, fitness picker |
| `mist` | `#E7E3DF` | Hairlines, idle controls | Tactile search |
| `muted` | `#8C817A` | Secondary text | warm greys throughout |
| `ink` | `#1C1510` | Text, primary pills | Recharge, char browns |
| `ember` | `#F26A1B` | Primary accent, links, active states | ON switch, aura |
| `amber` | `#E88E32` | Gradients, highlights | Biological age |
| `flame` | `#FF4A1C` | Recording / live | Recharge |
| `glow` | `#FDDDAD` | Soft halos, selected backgrounds | Aura gradient |
| `char` | `#421D0E` | Deep end of fire gradients | Biological age |

**Fire gradient** (orbs, hero): `glow → amber → ember → flame`, with `char` for depth.

## Signature elements

- **Aura orb** — a frosted glass sphere holding slow, fluid fire (ember, amber, flame, deep red, peach light), with a milky veil, soft edge (no outline), top-left highlight and an ember glow around it. The fire always drifts; while recording it swirls faster, breathes and glows brighter. Used for the app icon, splash and site hero.
- **Pills & soft cards** — everything rounded: pill buttons and chips, cards with 24px+ radius, hairline borders, very soft warm shadows.
- **Dot-matrix numbers** — big stats and timers in dot digits (like "16.2", "25").
- **Glow on focus** — active inputs get a warm orange halo (Tactile search).
- **Ink pill = primary action** — dark warm pill with white text; ember pill for "live".
- **Ruler ticks** — fine tick marks for time and progress (Biological age).

## Type

System sans (SF / Roboto / Segoe), light weights for big text (200–300), regular for body. Mono only for small labels and kickers, in CAPS with letter-spacing.

## Do / don't

- Do keep backgrounds warm white; let colour come from glow, not fills.
- Do use one fire accent per view.
- Don't use pure grey or cool blue; don't use teal (old palette).
- Don't use purple, pink or blue, even inside gradients.
