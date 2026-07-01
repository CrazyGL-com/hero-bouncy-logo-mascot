<sub>*Hero made by [@ybouane](https://x.com/ybouane).*</sub>
<p align="center">
  <img src="https://crazygl.com/heroes/hero-bouncy-logo-mascot/banner-full.png" alt="Bouncy Logo Mascot" width="640">
</p>

# @crazygl/hero-bouncy-logo-mascot

The uploaded logo becomes a soft mascot-like 3D toy that drops in with snappy spring physics, reacts to the cursor like a squashy character, and pops into a colorful confetti burst when clicked — then drops in again.

## Demo
[Bouncy Logo Mascot](https://crazygl.com/hero/bouncy-logo-mascot)

## Install

```bash
npm install @crazygl/hero-bouncy-logo-mascot
```

## Usage

```tsx
import BouncyLogoMascot from '@crazygl/hero-bouncy-logo-mascot';

export default function Page() {
  return (
    <BouncyLogoMascot
      logo="https://example.com/logo.svg"
      logoColor="#ff6ba6"
      squashAmount={0.6}
    />
  );
}
```

## Customise

- **Logo** — `logo` (transparent SVG/PNG silhouette, extruded with depth; or a GLB/GLTF used directly), `useGlbMaterials` toggle, `logoColor` (glossy body color).
- **Bounce & physics** — `bounceStrength`, `bounceSpeed`, `squashAmount`, `cursorLean`, `pointerParallax`.
- **Confetti** — `confettiCount` plus the four-color palette `confettiColor1`…`confettiColor4`.
- **Background** — `bgTop`, `bgBottom` pastel gradient, or `transparentBackground`.

## Best for

- Consumer apps and friendly brand sites
- Creator tools and platforms
- Education and kids' products
- Any playful identity that should feel alive, not corporate



This hero is part of [CrazyGL](https://crazygl.com), a collection of production-ready WebGL, canvas, 3D, and typography effects. Every CrazyGL hero ships with an agent-ready `SKILL.md` file that helps developers and coding agents adapt the effect into custom landing pages and interactive experiences.
