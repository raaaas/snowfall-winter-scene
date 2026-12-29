=== Snowfall & Winter Scene ===
Contributors: raaaas
Tags: snow, winter, snowflakes, christmas, effect
Requires at least: 5.8
Tested up to: 6.9
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Add a lightweight, theme-agnostic winter overlay to any WordPress site: falling snow, snow caps on cards/buttons/inputs, and a tiny animated snowbank scene at the bottom of the viewport.

== Description ==

Snowfall & Winter Scene adds a decorative winter layer drawn on a single fixed canvas. It works with any theme and needs no template changes.

**Features**

* Very fine snowflakes falling across the whole page with gentle wind sway.
* Snow caps settling on the top edge of prominent elements. Works automatically on common cards, products, buttons, search forms and inputs, and always supports the `data-snowcap="card|panel|button|input"` attribute.
* A tiny scene pinned to the bottom of the browser viewport: a snowman plus little people who alternate between a snowball fight, skiing across the snowbank, and flying diamond kites.
* Automatic light/dark palette via a configurable dark-mode selector.
* Optional offset above a sticky mobile bottom navigation bar.
* Performance friendly: initialises only after page load in an idle callback, runs at ~30 fps, caps canvas DPR, pauses when the tab is hidden, and renders a single static frame for `prefers-reduced-motion` users.
* Survives AJAX/PJAX navigation (listens to common events and observes DOM changes).
* Settings page under **Settings → Snowfall & Winter Scene** to toggle modules, adjust snow density, selectors and canvas z-index.

**Element attribute**

Add `data-snowcap` to any element to force a snow cap on it:

`<div data-snowcap="card">…</div>`
`<button data-snowcap="button">…</button>`
`<div data-snowcap="panel">…</div>`
`<form data-snowcap="input">…</form>`

Supported values: `card`, `panel`, `button`, `input`.

== Installation ==

1. Upload the `snowfall-winter-scene` folder to `/wp-content/plugins/` or install the ZIP from **Plugins → Add New → Upload Plugin**.
2. Activate the plugin through the **Plugins** menu.
3. Open **Settings → Snowfall & Winter Scene** to choose modules, fine-tune selectors and adjust density.

== Frequently Asked Questions ==

= Does it require a specific theme? =

No. The overlay is drawn on a fixed canvas appended to `<body>`, so it works with any theme. Snow caps are auto-detected using the configurable CSS selector; you can also mark elements explicitly with `data-snowcap`.

= How do I disable snow caps on an element? =

Remove it from the auto-detect selector or add a more specific selector in the settings. Elements without `data-snowcap` are never capped unless they match the auto-detect selector.

= Does the plugin make network requests or track visitors? =

No. It only enqueues one local CSS file and one local JavaScript file on the frontend.

= Is it accessible? =

The canvas is `pointer-events: none` and `aria-hidden="true"`. Users with `prefers-reduced-motion: reduce` get a single static frame with no animation loop.

= Can developers customise it? =

Yes. Use the `sfws_should_load` filter to control where the overlay loads and the `sfws_config` filter to override the frontend configuration array.

== Screenshots ==

== Changelog ==

= 1.0.0 =
* Initial release: falling snow, auto/explicit snow caps, bottom snowbank scene, settings page.
