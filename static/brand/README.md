# LineFlow brand

**Official logo:** an "L" drawn as a path that ends in a dot: the line reaching your turn.
This is the agreed brand mark. Please don't replace it or add alternative marks to the app;
if the logo should change, discuss it with the team first.

| File | Use |
|---|---|
| `lineflow-mark.svg` | Icon on light backgrounds (also the favicon) |
| `lineflow-mark-dark.svg` | Icon on dark or brand-green backgrounds |
| `lineflow-logo.svg` | Icon + `lineflow` wordmark |

In the app, use `src/lib/components/Logo.svelte` (`<Logo />`, `<Logo wordmark={false} />`, `<Logo variant="light" />`).

Colors: green `#244e3b`, ink `#243e32`, sage `#eef3e9`. The wordmark is always lowercase.

In the app, `<Logo />` takes its colors from the theme, so for a business with a brand color
(its staff pages and its customers' join pages) the same mark is drawn in that color.
The static SVG files above always stay green.
