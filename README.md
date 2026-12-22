# Musical Canvas

An accessible, mobile-friendly Web Audio & **p5.js** musical drawing studio designed for Android and Apple phones, tablets, and desktops.

## Features

- **8 Color-Mapped Instruments**: Marigold (Marimba), Coral (Harp), Sea Teal (Glass Bell), Sage (Soft Flute), Cobalt (Electric Keys), Rose (Singing Strings), Pearl (Celesta), and Deep Slate (Warm Cello) — each with a distinct synthesized Web Audio voice and geometric icon.
- **Speed-Reactive Music**: Drawing slowly plays calm, lyrical phrases; gliding faster accelerates tempo, note density, and dynamic sparkle.
- **100% Scale-Locked**: Choose from 12 root notes × 11 musical scales (Pentatonic, Major, Minor, Dorian, Lydian, Mixolydian, Harmonic Minor, Hirajoshi, Blues, Whole Tone). Every stroke, harmony, blooming object chime, traced guide, and canvas replay plays strictly in the active scale.
- **Blooming & Traceable Objects**: Toggle Flowers, Leaves, Fireworks, Stars, Ripples, Butterflies, and Brush Ribbons — plus optional traceable shape guides (Lotus Flower, Fern Leaf, Star, Heart, Ocean Wave, Golden Spiral) with **Play Guide** auto-tracing.
- **Presets & Dual Themes**: Switch between **Warm Parchment** and **Deep Twilight**, load starter presets, or create, save, duplicate, delete, export, and import your own presets.
- **Accessible & Hideable Menu**: Single high-contrast `58×58px` Show/Hide Menu button, High Contrast mode, Larger Text & Controls, Reduced Motion, Left/Right-Handed placement, optional **Menu Safety Lock** (0.8s press-and-hold to reopen), Gentle Sound Limiter, and full keyboard/switch navigation.

## Running Locally

Musical Canvas is a zero-build static ES-module site with locally vendored `p5.js`:

```bash
python3 -m http.server 4173
```

Then open `http://localhost:4173` in your browser (or deploy directly to GitHub Pages).

## Running Automated Tests

```bash
node --test tests/*.test.js
```