# Snowfall & Winter Scene

A lightweight, theme-agnostic winter overlay plugin for WordPress: fine falling snow, snow caps settling on cards/buttons/inputs, and a tiny animated snowbank scene fixed to the bottom of the viewport.

## Features

- Very fine snowflakes falling across the whole page with gentle wind sway.
- Snow caps settling on the top edge of prominent elements. Auto-detects common cards, products, buttons, search forms and inputs, and always supports `data-snowcap="card|panel|button|input"`.
- A tiny scene pinned to the bottom of the viewport: a snowman plus little people who alternate between a snowball fight, skiing across the snowbank, and flying diamond kites.
- Automatically switches between light and dark palette using a configurable dark-mode selector.
- Optional offset above a sticky mobile bottom navigation bar.
- Performance friendly: initialises after page load in an idle callback, runs at ~30 fps, caps canvas DPR, pauses when the tab is hidden, and renders a single static frame for `prefers-reduced-motion` users.
- Survives AJAX/PJAX navigation (listens to common events and observes DOM changes).
- Settings page under **Settings → Snowfall & Winter Scene** to toggle modules and adjust density, selectors and canvas z-index.

## Installation

1. Upload the `snowfall-winter-scene` folder to `/wp-content/plugins/` or install the ZIP from **Plugins → Add New → Upload Plugin**.
2. Activate the plugin through the **Plugins** menu.
3. Open **Settings → Snowfall & Winter Scene** to configure it.

## Element attribute

Add `data-snowcap` to any element to force a snow cap on it:

```html
<div data-snowcap="card">…</div>
<button data-snowcap="button">…</button>
<div data-snowcap="panel">…</div>
<form data-snowcap="input">…</form>
```

Supported values: `card`, `panel`, `button`, `input`.

## Developer hooks

- `sfws_should_load` — control where the overlay loads.
- `sfws_config` — override the frontend configuration array.

## Requirements

- WordPress 5.8+
- PHP 7.4+
- No external network requests; only one local CSS file and one local JavaScript file are enqueued on the frontend.

## License

GPLv2 or later — see [LICENSE](LICENSE).
