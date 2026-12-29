/**
 * Snowfall & Winter Scene — frontend overlay.
 *
 * One fixed, pointer-events:none canvas covers the viewport:
 *  - very fine snowflakes falling across the whole page
 *  - snow caps settling on prominent elements ([data-snowcap] and, when
 *    enabled, automatically detected cards/buttons/inputs)
 *  - a tiny scene pinned to the bottom of the browser viewport: a snowman
 *    plus tiny people who alternate between a snowball fight, skiing across
 *    the snowbank, and flying diamond kites.
 *
 * The canvas lives on <body> so it survives AJAX/PJAX theme swaps; the cap
 * list is refreshed after DOM mutations and common navigation events.
 * Initialisation always waits for window load + requestIdleCallback so the
 * effect never competes with LCP. Reduced-motion users get a single static
 * frame instead of an animation loop.
 */
(function () {
    'use strict';

    var rawConfig = window.SFWS_CONFIG || {};
    var config = {
        fallingSnow: rawConfig.fallingSnow !== false,
        snowCaps: rawConfig.snowCaps !== false,
        autoCaps: rawConfig.autoCaps !== false,
        autoSelector: typeof rawConfig.autoSelector === 'string'
            ? rawConfig.autoSelector
            : 'article, .card, .woocommerce ul.products li.product, button, .button, .btn, input[type="search"], input[type="submit"], form[role="search"]',
        darkSelector: typeof rawConfig.darkSelector === 'string' && rawConfig.darkSelector
            ? rawConfig.darkSelector
            : '.dark, [data-theme="dark"], [data-color-scheme="dark"]',
        scene: rawConfig.scene !== false,
        mobileNavSelector: typeof rawConfig.mobileNavSelector === 'string'
            ? rawConfig.mobileNavSelector
            : '',
        zIndex: typeof rawConfig.zIndex === 'number' && rawConfig.zIndex > 0 ? rawConfig.zIndex : 45,
        density: typeof rawConfig.density === 'number' && rawConfig.density > 0 ? rawConfig.density : 1
    };

    if (!config.fallingSnow && !config.snowCaps && !config.scene) return;

    var canvas = null;
    var ctx = null;
    var W = 0;
    var H = 0;
    var dpr = 1;
    var reduceMotion = false;
    var rafId = 0;
    var lastNow = 0;
    var caps = [];
    var flakes = [];
    var scene = null;
    var palCache = null;
    var refreshTimer = 0;
    var resizeTimer = 0;
    var mutObserver = null;
    var motionQuery = null;
    var capCanvas = null;
    var capCtx = null;
    var capDirty = true;
    var lastCapPal = null;
    var lastDraw = 0;
    var frameInterval = 1000 / 30;
    var MAX_CAPS = 80;

    var TAU = Math.PI * 2;
    var CAP_CONF = {
        card:   { radius: 12, base: 2.6, amp: 4.4, sparkle: true },
        panel:  { radius: 24, base: 3.0, amp: 5.2, sparkle: true },
        button: { radius: 11, base: 1.9, amp: 2.7, sparkle: false },
        input:  { radius: 8,  base: 2.1, amp: 3.4, sparkle: true }
    };
    var COATS = ['#ef4444', '#3b82f6', '#14b8a6', '#f59e0b', '#a855f7', '#ec4899', '#22c55e'];
    var HATS  = ['#fbbf24', '#f87171', '#60a5fa', '#34d399', '#c084fc', '#fb923c'];
    var KITES = [
        { body: '#ff6b6b', tail: '#f59e0b' },
        { body: '#60a5fa', tail: '#fbbf24' },
        { body: '#34d399', tail: '#fb923c' },
        { body: '#c084fc', tail: '#f472b6' }
    ];

    function rand(a, b) { return a + Math.random() * (b - a); }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

    function hashSeed(el, index) {
        var str = (el.id || '') + '|' + (el.getAttribute('class') || '') + '|' + index;
        var h = 2166136261;
        for (var i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return Math.abs(h % 100000) / 1000;
    }

    function safeQueryAll(selector) {
        if (!selector) return [];
        try {
            return document.querySelectorAll(selector);
        } catch (e) {
            return [];
        }
    }

    function safeQueryOne(selector) {
        if (!selector) return null;
        try {
            return document.querySelector(selector);
        } catch (e) {
            return null;
        }
    }

    function matches(el, selector) {
        if (!el || !el.matches) return false;
        try {
            return el.matches(selector);
        } catch (e) {
            return false;
        }
    }

    function isDark() {
        return !!safeQueryOne(config.darkSelector);
    }

    function palette() {
        var dark = isDark();
        if (palCache && palCache.dark === dark) return palCache.pal;
        var pal = dark ? {
            dark: true,
            flake: '255, 255, 255',
            capTop: '#ffffff',
            capBottom: '#d7ecff',
            capShadow: 'rgba(4, 28, 52, .45)',
            snowBack: 'rgba(173, 211, 242, .55)',
            snowTop: '#ffffff',
            snowMid: '#e7f4ff',
            snowBottom: '#7fb2dd',
            outline: 'rgba(8, 37, 62, .42)',
            kiteString: 'rgba(255, 255, 255, .5)'
        } : {
            dark: false,
            flake: '118, 170, 232',
            capTop: '#ffffff',
            capBottom: '#e4f2ff',
            capShadow: 'rgba(96, 150, 210, .38)',
            snowBack: 'rgba(186, 220, 250, .65)',
            snowTop: '#ffffff',
            snowMid: '#eef7ff',
            snowBottom: '#b9dbf6',
            outline: 'rgba(80, 133, 194, .35)',
            kiteString: 'rgba(84, 140, 200, .5)'
        };
        palCache = { dark: dark, pal: pal };
        return pal;
    }

    /* ---------- falling fine snow ---------- */

    function buildFlakes() {
        flakes = [];
        if (!config.fallingSnow) return;
        var base = (W * H) / 9500;
        var minCount = 40;
        var maxCount = Math.round(150 * Math.max(1, config.density));
        if (W < 1024) {
            base *= 0.55;
            minCount = 24;
            maxCount = Math.round(70 * Math.max(1, config.density));
        }
        var count = clamp(Math.round(base * config.density), minCount, maxCount);
        for (var i = 0; i < count; i++) {
            var big = Math.random() < 0.14;
            flakes.push({
                x: rand(-10, W + 10),
                y: rand(0, H),
                r: big ? rand(1.15, 1.55) : rand(0.45, 1.05),
                vy: rand(12, 34) * (big ? 1.25 : 1),
                drift: rand(-8, 14),
                swayAmp: rand(4, 16),
                swaySpeed: rand(0.35, 1.1),
                phase: rand(0, TAU),
                alpha: big ? rand(0.45, 0.8) : rand(0.35, 0.9),
                halo: big && Math.random() < 0.5
            });
        }
    }

    function updateFlakes(dt, time) {
        var wind = Math.sin(time * 0.22) * 9 + Math.sin(time * 0.071 + 1.7) * 6;
        for (var i = 0; i < flakes.length; i++) {
            var f = flakes[i];
            f.y += f.vy * dt;
            f.x += (f.drift + wind + Math.sin(time * f.swaySpeed + f.phase) * f.swayAmp) * dt;
            if (f.y > H + 6) { f.y = -6; f.x = rand(-10, W + 10); }
            if (f.x < -14) f.x = W + 12;
            else if (f.x > W + 14) f.x = -12;
        }
    }

    function drawFlakes(pal) {
        var color = 'rgb(' + pal.flake + ')';
        for (var i = 0; i < flakes.length; i++) {
            var f = flakes[i];
            if (f.halo) {
                ctx.globalAlpha = f.alpha * 0.16;
                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(f.x, f.y, f.r * 2.4, 0, TAU);
                ctx.fill();
            }
            ctx.globalAlpha = f.alpha;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r, 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    /* ---------- snow caps on prominent elements ---------- */

    function inferKind(el) {
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'button') return 'button';
        if (tag === 'input') {
            var type = (el.getAttribute('type') || 'text').toLowerCase();
            return (type === 'submit' || type === 'button' || type === 'reset' || type === 'image') ? 'button' : 'input';
        }
        if (matches(el, '.btn, .button, a.button, [role="button"], .wp-block-button__link')) return 'button';
        if (tag === 'textarea' || tag === 'select') return 'input';
        if (matches(el, 'form, .search-form, [role="search"], .form-control')) return 'input';
        if (matches(el, '[role="dialog"], .modal, .panel, .woocommerce-tabs, .cart-collaterals')) return 'panel';
        return 'card';
    }

    function hasVisibleSurface(el, kind) {
        var cs;
        try {
            cs = window.getComputedStyle(el);
        } catch (e) {
            return false;
        }
        if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) {
            return false;
        }
        if (kind === 'button' || kind === 'input') return true;
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
        var bg = cs.backgroundColor || '';
        var m = bg.match(/rgba?\(([^)]+)\)/);
        if (m) {
            var parts = m[1].split(',');
            if (parts.length < 4 || parseFloat(parts[3]) > 0.05) return true;
        }
        if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') return true;
        if (cs.boxShadow && cs.boxShadow !== 'none') return true;
        return false;
    }

    function collectCaps() {
        var next = [];

        if (config.snowCaps) {
            var nodes = document.querySelectorAll('[data-snowcap]');
            for (var i = 0; i < nodes.length; i++) {
                var el = nodes[i];
                var kind = el.getAttribute('data-snowcap') || 'card';
                if (!CAP_CONF[kind]) kind = 'card';
                next.push({
                    el: el,
                    kind: kind,
                    seed: hashSeed(el, next.length)
                });
            }

            if (config.autoCaps && config.autoSelector && next.length < MAX_CAPS) {
                var autoNodes = safeQueryAll(config.autoSelector);
                var selectedAuto = [];
                for (var a = 0; a < autoNodes.length && next.length < MAX_CAPS; a++) {
                    var autoEl = autoNodes[a];
                    if (!autoEl || autoEl.nodeType !== 1) continue;
                    if (autoEl === document.body || autoEl === document.documentElement) continue;
                    if (canvas && autoEl === canvas) continue;
                    if (autoEl.hasAttribute('data-snowcap')) continue;

                    var autoKind = inferKind(autoEl);

                    // Skip an auto element when an already-selected auto ancestor
                    // has the same kind (nested wrappers would double-stack caps).
                    var nestedSame = false;
                    for (var p = autoEl.parentElement, depth = 0; p && depth < 16; p = p.parentElement, depth++) {
                        for (var s = 0; s < selectedAuto.length; s++) {
                            if (selectedAuto[s].el === p && selectedAuto[s].kind === autoKind) {
                                nestedSame = true;
                                break;
                            }
                        }
                        if (nestedSame) break;
                    }
                    if (nestedSame) continue;

                    var rect = autoEl.getBoundingClientRect();
                    if (rect.width < 24 || rect.height < 12) continue;
                    if (!hasVisibleSurface(autoEl, autoKind)) continue;

                    selectedAuto.push({ el: autoEl, kind: autoKind });
                    next.push({
                        el: autoEl,
                        kind: autoKind,
                        seed: hashSeed(autoEl, next.length)
                    });
                }
            }
        }

        caps = next;
        capDirty = true;
        if (reduceMotion && ctx) renderStatic();
    }

    function drawCaps(time, pal) {
        if (!caps.length) return;
        for (var i = 0; i < caps.length; i++) {
            var cap = caps[i];
            var el = cap.el;
            if (!el || !el.isConnected) continue;
            var r = el.getBoundingClientRect();
            if (r.width < 4 || r.height < 4) continue;
            if (r.bottom < -24 || r.top > H + 24) continue;
            drawSnowCap(r.left, r.top, r.width, cap, pal, time);
        }
    }

    function drawSnowCap(x, y, w, cap, pal, time) {
        var conf = CAP_CONF[cap.kind] || CAP_CONF.card;
        var radius = Math.min(conf.radius, w * 0.5);
        var inset = Math.min(radius * 0.4, w * 0.14);
        var x0 = x + inset;
        var x1 = x + w - inset;
        var span = x1 - x0;
        if (span < 5) return;

        var seed = cap.seed;
        var n = Math.max(6, Math.min(54, Math.round(span / (cap.kind === 'button' ? 5 : 7))));
        var edge = Math.max(2, Math.min(7, Math.round(n * 0.18)));
        var pts = [];
        for (var i = 0; i <= n; i++) {
            var t = i / n;
            var ramp = Math.min(1, Math.min(i / edge, (n - i) / edge));
            ramp = ramp * ramp * (3 - 2 * ramp);
            var lump = 0.5
                + 0.3 * Math.sin(t * 7.1 + seed * 1.7)
                + 0.2 * Math.sin(t * 15.3 + seed * 0.9);
            lump = clamp(lump, 0, 1);
            var h = (conf.base + conf.amp * lump) * ramp;
            pts.push([x0 + t * span, y - h + 0.4]);
        }

        // Soft coloured under-shadow keeps snow visible on light cards too.
        ctx.beginPath();
        ctx.moveTo(x0, y + 2);
        for (var s = 0; s < pts.length; s++) {
            ctx.lineTo(pts[s][0], pts[s][1] + 1.5);
        }
        ctx.lineTo(x1, y + 2);
        ctx.closePath();
        ctx.fillStyle = pal.capShadow;
        ctx.fill();

        // Snow silhouette sitting on the top edge.
        ctx.beginPath();
        ctx.moveTo(x0, y + 0.9);
        for (var p = 0; p < pts.length; p++) {
            ctx.lineTo(pts[p][0], pts[p][1]);
        }
        ctx.lineTo(x1, y + 0.9);
        ctx.closePath();
        var grad = ctx.createLinearGradient(0, y - conf.base - conf.amp, 0, y + 1.2);
        grad.addColorStop(0, pal.capTop);
        grad.addColorStop(0.72, '#f4faff');
        grad.addColorStop(1, pal.capBottom);
        ctx.fillStyle = grad;
        ctx.fill();

        if (conf.sparkle && span > 40) {
            var tw = 0.5 + 0.5 * Math.sin(time * 1.8 + seed);
            ctx.globalAlpha = 0.25 + 0.45 * tw;
            ctx.fillStyle = '#ffffff';
            var sx = x0 + span * (0.22 + 0.12 * Math.sin(seed * 2.1));
            var sy = y - conf.base - conf.amp * 0.45;
            ctx.beginPath();
            ctx.arc(sx, sy, 0.9, 0, TAU);
            ctx.fill();
            ctx.globalAlpha = 1;
        }
    }

    /* ---------- bottom scene: snowman + snowball fight / skiers ---------- */

    function createScene(w, h) {
        var compact = w < 640;
        // On mobile the sticky bottom nav owns the last ~62px of the
        // viewport. Sit the little snow scene on its top edge so it never
        // hides the nav icons/labels; on desktop it rests on the frame.
        var navPad = 0;
        var nav = safeQueryOne(config.mobileNavSelector);
        if (nav) {
            var nr = nav.getBoundingClientRect();
            var nd = window.getComputedStyle(nav);
            if (nr.height > 0 && nd.display !== 'none' && nd.visibility !== 'hidden') {
                navPad = Math.round(nr.height);
            }
        }
        var groundBottom = h - navPad;
        var sc = {
            w: w,
            h: h,
            compact: compact,
            groundBottom: groundBottom,
            feetY: groundBottom - (compact ? 9 : 11),
            snowmanX: Math.round(w - (compact ? 42 : 78)),
            mode: 'fight',
            modeTime: 0,
            modeDuration: rand(11, 15),
            fighters: [],
            snowballs: [],
            particles: [],
            skiers: [],
            flyers: [],
            skiDir: -1
        };
        sc.fighters = makeFighters(sc);
        return sc;
    }

    function makeFighters(sc) {
        var w = sc.w;
        var perTeam = sc.compact ? 2 : 3;
        var maxRight = Math.max(w * 0.55, sc.snowmanX - (sc.compact ? 36 : 56));
        var leftStart = Math.max(22, w * 0.05);
        var leftEnd = Math.max(leftStart + 30, w * 0.31);
        var rightStart = Math.max(leftEnd + 70, w * 0.53);
        var rightEnd = Math.max(rightStart + 20, maxRight);
        var fighters = [];
        for (var team = 0; team < 2; team++) {
            for (var i = 0; i < perTeam; i++) {
                var frac = perTeam === 1 ? 0.5 : i / (perTeam - 1);
                var x = team === 0
                    ? leftStart + (leftEnd - leftStart) * frac
                    : rightStart + (rightEnd - rightStart) * frac;
                if (perTeam === 3 && i === 1) x += team === 0 ? 8 : -10;
                x = Math.round(x);
                fighters.push({
                    x: x,
                    team: team,
                    dir: team === 0 ? 1 : -1,
                    coat: pick(COATS),
                    hat: pick(HATS),
                    pants: '#1e3a5f',
                    bobPhase: rand(0, TAU),
                    state: 'idle',
                    timer: 0,
                    cool: rand(0.25, 1.8)
                });
            }
        }
        return fighters;
    }

    function startFightMode(sc) {
        sc.mode = 'fight';
        sc.modeTime = 0;
        sc.modeDuration = rand(10.5, 15.5);
        sc.snowballs = [];
        sc.skiers = [];
        sc.flyers = [];
        sc.fighters = makeFighters(sc);
    }

    function startSkiMode(sc) {
        sc.mode = 'ski';
        sc.modeTime = 0;
        sc.snowballs = [];
        sc.skiDir = -sc.skiDir;
        var dir = sc.skiDir;
        var count = sc.compact ? 3 : 4;
        var speed = Math.max(105, sc.w / 9.5);
        var gap = sc.compact ? 26 : 38;
        var skiers = [];
        for (var i = 0; i < count; i++) {
            skiers.push({
                x: dir > 0 ? -24 - i * gap : sc.w + 24 + i * gap,
                lane: i % 2,
                speed: speed * rand(0.92, 1.08) * dir,
                phase: rand(0, TAU),
                coat: pick(COATS),
                hat: pick(HATS),
                pants: '#1e3a5f'
            });
        }
        sc.skiers = skiers;
        sc.fighters = [];
        sc.flyers = [];
    }

    function makeFlyers(sc) {
        var w = sc.w;
        var compact = sc.compact;
        var count = compact ? 2 : 3;
        var leftStart = Math.max(26, w * 0.09);
        var rightEnd = Math.min(
            sc.snowmanX - (compact ? 62 : 110),
            w * (compact ? 0.66 : 0.68)
        );
        rightEnd = Math.max(leftStart + (compact ? 90 : 220), rightEnd);
        var baseLift = compact ? 78 : 106;
        var stepLift = compact ? 24 : 30;
        var flyers = [];
        for (var i = 0; i < count; i++) {
            var frac = count === 1 ? 0.5 : i / (count - 1);
            var x = Math.round(leftStart + (rightEnd - leftStart) * frac);
            flyers.push({
                baseX: x,
                coat: pick(COATS),
                hat: pick(HATS),
                pants: '#1e3a5f',
                phase: rand(0, TAU),
                glideSpeed: rand(0.5, 0.68),
                glideAmp: rand(7, 13) * (compact ? 0.8 : 1),
                kiteDX: (compact ? rand(26, 42) : rand(36, 62)) + i * 2,
                kiteLift: baseLift + i * stepLift + rand(-5, 5),
                driftAmp: rand(8, 17),
                driftSpeed: rand(0.9, 1.35),
                tiltBase: 0.36 + rand(-0.05, 0.05),
                tiltAmp: rand(0.12, 0.18),
                kite: KITES[i % KITES.length],
                scale: compact ? 0.86 : 1
            });
        }
        return flyers;
    }

    function startKiteMode(sc) {
        sc.mode = 'kite';
        sc.modeTime = 0;
        sc.modeDuration = rand(11, 15.5);
        sc.snowballs = [];
        sc.skiers = [];
        sc.fighters = [];
        sc.flyers = makeFlyers(sc);
    }

    function launchSnowball(sc, from, target) {
        var sx = from.x + from.dir * 6;
        var sy = sc.feetY - 9;
        var dist = Math.abs(target.x - from.x);
        var dur = clamp(dist / 240 + rand(0.18, 0.42), 0.45, 1.65);
        var willHit = Math.random() < 0.78;
        var tx = target.x;
        var ty = sc.feetY - 8;
        if (!willHit) {
            tx += from.dir * rand(10, 26);
            ty = sc.feetY - 1;
        }
        sc.snowballs.push({
            sx: sx,
            sy: sy,
            tx: tx,
            ty: ty,
            t: 0,
            dur: dur,
            arc: clamp(dist * 0.18, 14, 42) + rand(0, 10),
            team: from.team,
            hitTarget: willHit,
            target: target,
            r: rand(1.5, 2.1)
        });
    }

    function spawnPuff(sc, x, y, dir, count) {
        for (var i = 0; i < count; i++) {
            sc.particles.push({
                x: x + rand(-2, 2),
                y: y + rand(-2, 2),
                vx: rand(-28, 28) + dir * rand(4, 26),
                vy: rand(-42, -8),
                life: rand(0.22, 0.5),
                maxLife: 0.5,
                size: rand(0.8, 1.9)
            });
        }
        if (sc.particles.length > 140) sc.particles.splice(0, sc.particles.length - 140);
    }

    function updateFight(sc, dt) {
        var fighters = sc.fighters;
        for (var i = 0; i < fighters.length; i++) {
            var f = fighters[i];
            f.bobPhase += dt * 0.9;
            if (f.state === 'hit') {
                f.timer -= dt;
                if (f.timer <= 0) {
                    f.state = 'idle';
                    f.cool = rand(0.7, 1.8);
                }
                continue;
            }
            if (f.state === 'throw') {
                f.timer -= dt;
                if (f.timer <= 0) {
                    f.state = 'idle';
                    f.cool = rand(0.55, 1.9);
                }
                continue;
            }
            f.cool -= dt;
            if (f.cool <= 0) {
                var targets = [];
                for (var j = 0; j < fighters.length; j++) {
                    if (fighters[j].team !== f.team && fighters[j].state !== 'hit') {
                        targets.push(fighters[j]);
                    }
                }
                if (targets.length) {
                    launchSnowball(sc, f, targets[Math.floor(Math.random() * targets.length)]);
                    f.state = 'throw';
                    f.timer = 0.36;
                } else {
                    f.cool = 0.8;
                }
            }
        }
        for (var b = sc.snowballs.length - 1; b >= 0; b--) {
            var ball = sc.snowballs[b];
            ball.t += dt / ball.dur;
            if (ball.t >= 1) {
                spawnPuff(sc, ball.tx, Math.min(ball.ty + 5, sc.feetY + 2), ball.team === 0 ? 1 : -1, 7);
                if (ball.hitTarget && ball.target && ball.target.state !== 'hit') {
                    ball.target.state = 'hit';
                    ball.target.timer = 0.55;
                    spawnPuff(sc, ball.target.x, sc.feetY - 8, 0, 6);
                }
                sc.snowballs.splice(b, 1);
            }
        }
    }

    function updateSki(sc, dt) {
        for (var i = 0; i < sc.skiers.length; i++) {
            var s = sc.skiers[i];
            s.x += s.speed * dt;
            s.phase += dt * 8.5;
            if (Math.random() < dt * 18) {
                var dir = s.speed >= 0 ? 1 : -1;
                sc.particles.push({
                    x: s.x - dir * rand(6, 12),
                    y: sc.feetY - rand(0, 3),
                    vx: -dir * rand(12, 38),
                    vy: rand(-26, -6),
                    life: rand(0.18, 0.36),
                    maxLife: 0.36,
                    size: rand(0.7, 1.5)
                });
            }
        }
        if (sc.particles.length > 140) sc.particles.splice(0, sc.particles.length - 140);
    }

    function updateKite(sc, dt, time) {
        for (var i = 0; i < sc.flyers.length; i++) {
            var f = sc.flyers[i];
            if (Math.random() < dt * 5) {
                var glide = Math.sin(time * f.glideSpeed + f.phase) * f.glideAmp;
                sc.particles.push({
                    x: f.baseX + glide + rand(-3, 3),
                    y: sc.feetY - rand(0, 2),
                    vx: -Math.cos(time * f.glideSpeed + f.phase) * f.glideAmp * rand(1.5, 2.6),
                    vy: rand(-20, -6),
                    life: rand(0.2, 0.42),
                    maxLife: 0.42,
                    size: rand(0.5, 1.2)
                });
            }
        }
        if (sc.particles.length > 140) sc.particles.splice(0, sc.particles.length - 140);
    }

    function updateParticles(sc, dt) {
        for (var i = sc.particles.length - 1; i >= 0; i--) {
            var p = sc.particles[i];
            p.life -= dt;
            if (p.life <= 0) {
                sc.particles.splice(i, 1);
                continue;
            }
            p.vy += 130 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
        }
    }

    function updateScene(dt, time) {
        if (!scene) return;
        var sc = scene;
        sc.modeTime += dt;
        if (sc.mode === 'fight') {
            updateFight(sc, dt);
            if (sc.modeTime >= sc.modeDuration) startSkiMode(sc);
        } else if (sc.mode === 'ski') {
            updateSki(sc, dt);
            var alive = false;
            for (var i = 0; i < sc.skiers.length; i++) {
                var s = sc.skiers[i];
                if (sc.skiDir > 0 ? s.x < sc.w + 40 : s.x > -40) {
                    alive = true;
                    break;
                }
            }
            if (!alive && sc.modeTime > 0.7) startKiteMode(sc);
        } else {
            updateKite(sc, dt, time);
            if (sc.modeTime >= sc.modeDuration) startFightMode(sc);
        }
        updateParticles(sc, dt);
    }

    function drawSnowbank(sc, time, pal) {
        var w = sc.w;
        var h = sc.groundBottom;
        var base = h - (sc.compact ? 8 : 10);

        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, base - 2);
        for (var x = 0; x <= w; x += 16) {
            ctx.lineTo(x, base - 2 - 2.6 * Math.sin(x * 0.014 + 0.7) - 1.3 * Math.sin(x * 0.037 + 2.1));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = pal.snowBack;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, h);
        ctx.lineTo(0, base + 1);
        for (var x2 = 0; x2 <= w; x2 += 14) {
            ctx.lineTo(x2, base + 1 - 1.9 * Math.sin(x2 * 0.021 + 1.4) - 1.0 * Math.sin(x2 * 0.053 + 0.3));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        var grad = ctx.createLinearGradient(0, base - 7, 0, h);
        grad.addColorStop(0, pal.snowTop);
        grad.addColorStop(0.55, pal.snowMid);
        grad.addColorStop(1, pal.snowBottom);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = pal.outline;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        for (var x3 = 0; x3 <= w; x3 += 14) {
            var y3 = base + 1 - 1.9 * Math.sin(x3 * 0.021 + 1.4) - 1.0 * Math.sin(x3 * 0.053 + 0.3);
            if (x3 === 0) ctx.moveTo(x3, y3);
            else ctx.lineTo(x3, y3);
        }
        ctx.stroke();

        var sparkles = Math.max(3, Math.floor(w / 160));
        ctx.fillStyle = 'rgba(255,255,255,.9)';
        for (var k = 0; k < sparkles; k++) {
            var sx = ((k * 137 + 61) % Math.max(1, w - 20)) + 10;
            var sy = base - 1 + ((k * 7) % 4);
            ctx.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(time * 2.2 + k * 1.7));
            ctx.beginPath();
            ctx.arc(sx, sy, 0.9, 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawSnowman(x, feetY, time, pal, compact) {
        var scale = compact ? 0.82 : 1;
        ctx.save();
        ctx.translate(x, feetY + 1);
        ctx.scale(scale, scale);

        ctx.fillStyle = 'rgba(30, 70, 110, .16)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 2.6, 0, 0, TAU);
        ctx.fill();

        var ball = function (cx, cy, r) {
            var g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
            g.addColorStop(0, '#ffffff');
            g.addColorStop(0.65, '#f1f9ff');
            g.addColorStop(1, '#c7e2f8');
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, TAU);
            ctx.fillStyle = g;
            ctx.fill();
            ctx.lineWidth = 0.8;
            ctx.strokeStyle = pal.outline;
            ctx.stroke();
        };
        ball(0, -9.2, 9.2);
        ball(0, -21.2, 6.6);
        ball(0, -30.2, 4.8);

        ctx.strokeStyle = '#8b5e3c';
        ctx.lineWidth = 1.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6.4, -21.5); ctx.lineTo(-13.2, -25.2);
        ctx.moveTo(-10.8, -23.7); ctx.lineTo(-12.0, -28.2);
        ctx.moveTo(6.4, -21.5); ctx.lineTo(12.8, -24.2);
        ctx.moveTo(10.4, -23.1); ctx.lineTo(12.6, -27.4);
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        var buttons = [[0, -13.2], [0, -17.4], [0, -22.4]];
        for (var b = 0; b < buttons.length; b++) {
            ctx.beginPath();
            ctx.arc(buttons[b][0], buttons[b][1], 1.0, 0, TAU);
            ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(-2.1, -31.6, 0.75, 0, TAU);
        ctx.arc(-0.1, -31.6, 0.75, 0, TAU);
        ctx.fillStyle = '#0f172a';
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-4.8, -30.9);
        ctx.lineTo(-1.2, -30.2);
        ctx.lineTo(-4.6, -29.5);
        ctx.closePath();
        ctx.fillStyle = '#f97316';
        ctx.fill();

        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(-2.4, -28.3, 0.55, 0, TAU);
        ctx.arc(-0.9, -27.9, 0.55, 0, TAU);
        ctx.arc(0.5, -28.2, 0.55, 0, TAU);
        ctx.fill();

        var sway = Math.sin(time * 2.1) * 1.3;
        ctx.fillStyle = '#dc2626';
        if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(-5.6, -26.5, 11.2, 2.8, 1.4);
            ctx.fill();
        } else {
            ctx.fillRect(-5.6, -26.5, 11.2, 2.8);
        }
        ctx.beginPath();
        ctx.moveTo(3.4, -25);
        ctx.quadraticCurveTo(6.4 + sway, -20.5, 4.2 + sway, -15.8);
        ctx.lineTo(6.2 + sway, -15.4);
        ctx.quadraticCurveTo(8.6 + sway, -20.7, 5.4, -25.3);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#141821';
        if (ctx.roundRect) {
            ctx.beginPath();
            ctx.roundRect(-6.4, -35.1, 12.8, 1.9, 0.8);
            ctx.fill();
            ctx.beginPath();
            ctx.roundRect(-3.8, -41.2, 7.6, 6.6, 1.0);
            ctx.fill();
        } else {
            ctx.fillRect(-6.4, -35.1, 12.8, 1.9);
            ctx.fillRect(-3.8, -41.2, 7.6, 6.6);
        }
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-3.8, -36.6, 7.6, 1.3);

        ctx.restore();
    }

    function drawFighter(f, feetY, time) {
        var bob = f.state === 'hit' ? 0 : Math.sin(time * 3.1 + f.bobPhase) * 0.65;
        ctx.save();
        ctx.translate(Math.round(f.x), Math.round(feetY + bob));
        if (f.state === 'hit') {
            var tilt = clamp(f.timer / 0.55, 0, 1);
            ctx.translate(-f.dir * 2.5 * tilt, 2.2 * tilt);
            ctx.rotate(-f.dir * 0.5 * tilt);
        }
        ctx.scale(f.dir, 1);

        var r = function (color, x, y, w, h) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, w, h);
        };

        r(f.pants, -2.7, -4.3, 2.1, 3.1);
        r(f.pants, 0.6, -4.3, 2.1, 3.1);
        r('#1f2937', -3.2, -1.5, 2.8, 1.6);
        r('#1f2937', 0.5, -1.5, 3.4, 1.6);

        r(f.coat, -4.1, -8.7, 1.5, 3.9);
        r(f.coat, -3.1, -9.4, 6.2, 5.5);
        r('#111827', -3.1, -5.3, 6.2, 0.8);

        var throwing = f.state === 'throw' && f.timer > 0.08;
        ctx.strokeStyle = f.coat;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(2.6, -8.2);
        if (throwing) ctx.lineTo(5.4, -12.4);
        else ctx.lineTo(3.7, -4.8);
        ctx.stroke();

        r('#f6d3b4', -2.5, -12.7, 5, 3.6);
        r('#111827', 0.7, -11.6, 0.8, 0.8);

        r('#f8fafc', -3.1, -9.5, 6.2, 1.3);
        r(f.hat, -3.7, -8.6, 1.3, 2.7);

        r(f.hat, -3.4, -15.0, 6.2, 2.2);
        r('#f8fafc', -3.9, -13.2, 7.1, 1.0);
        r('#f8fafc', -0.7, -16.1, 2.0, 1.3);

        ctx.restore();
    }

    function drawSkier(s, feetY) {
        var dir = s.speed >= 0 ? 1 : -1;
        var bob = Math.sin(s.phase) * 0.9;
        ctx.save();
        ctx.translate(Math.round(s.x), Math.round(feetY + bob - s.lane * 1.2));
        ctx.scale(dir, 1);

        var r = function (color, x, y, w, h) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, w, h);
        };

        ctx.strokeStyle = '#0f2740';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-13, 0.4);
        ctx.lineTo(13, 0.4);
        ctx.moveTo(-11, -1.6);
        ctx.lineTo(12, -1.6);
        ctx.moveTo(13, 0.4); ctx.quadraticCurveTo(16, 0.1, 16.6, -1.8);
        ctx.moveTo(12, -1.6); ctx.quadraticCurveTo(14.5, -2, 15, -3.6);
        ctx.stroke();

        r(s.pants, -2.4, -5.4, 2.4, 3.4);
        r(s.pants, 1.1, -4.8, 2.3, 2.7);
        r('#1f2937', -2.8, -2.2, 3.0, 1.5);
        r('#1f2937', 1.2, -2.3, 3.1, 1.5);

        ctx.save();
        ctx.translate(0.4, -8.3);
        ctx.transform(1, 0, -0.16, 1, 0, 0);
        ctx.fillStyle = s.coat;
        ctx.fillRect(-3.0, -2.3, 5.8, 5.4);
        ctx.fillStyle = '#111827';
        ctx.fillRect(-3.0, 2.0, 5.8, 0.8);
        ctx.restore();

        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-1.5, -10.4);
        ctx.quadraticCurveTo(-5.8, -11.0 + Math.sin(s.phase) * 1.2, -9.4, -9.7 + Math.sin(s.phase + 0.7) * 1.6);
        ctx.stroke();

        r('#f6d3b4', 0.6, -14.4, 4.4, 3.5);
        r('#111827', 3.4, -13.3, 0.8, 0.8);
        r(s.hat, 0.2, -16.8, 5.2, 2.1);
        r('#f8fafc', -0.3, -15.0, 6.2, 1.0);
        r('#f8fafc', 2.2, -17.8, 1.8, 1.2);

        ctx.strokeStyle = s.coat;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(1.8, -10.4);
        ctx.lineTo(5.0, -8.2);
        ctx.stroke();
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(5.0, -8.2);
        ctx.lineTo(3.6, -0.6);
        ctx.moveTo(5.0, -8.2);
        ctx.lineTo(7.6, -1.4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(3.2, -1.0); ctx.lineTo(4.0, -1.0);
        ctx.moveTo(7.2, -1.8); ctx.lineTo(8.0, -1.8);
        ctx.stroke();

        ctx.globalAlpha = 0.75;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-10.5, -0.6, 1.2, 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;

        ctx.restore();
    }

    function flyerPose(f, sc, time) {
        var glide = Math.sin(time * f.glideSpeed + f.phase) * f.glideAmp;
        var px = f.baseX + glide;
        var bob = Math.sin(time * 2.7 + f.phase) * 0.6;
        var handX = px + 4.7;
        var handY = sc.feetY + bob - 12.2;
        var kiteX = f.baseX + f.kiteDX + Math.sin(time * f.driftSpeed + f.phase * 1.7) * f.driftAmp;
        kiteX = clamp(kiteX, 30, sc.w - 16);
        var kiteY = sc.feetY - f.kiteLift + Math.sin(time * 2.35 + f.phase * 0.9) * 7;
        var tilt = f.tiltBase + Math.sin(time * 2.1 + f.phase) * f.tiltAmp;
        return {
            px: px,
            fy: sc.feetY + bob,
            handX: handX,
            handY: handY,
            kiteX: kiteX,
            kiteY: kiteY,
            tilt: tilt
        };
    }

    function drawKiteString(f, sc, time, pal) {
        var pose = flyerPose(f, sc, time);
        var sagX = (pose.handX + pose.kiteX) * 0.5;
        var sagY = (pose.handY + pose.kiteY) * 0.5 + 16 + Math.cos(time * 1.8 + f.phase) * 3;
        ctx.strokeStyle = pal.kiteString;
        ctx.lineWidth = 0.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pose.handX, pose.handY);
        ctx.quadraticCurveTo(sagX, sagY, pose.kiteX, pose.kiteY);
        ctx.stroke();
    }

    function drawFlyer(f, sc, time) {
        var pose = flyerPose(f, sc, time);
        var px = Math.round(pose.px);
        var py = Math.round(pose.fy);
        ctx.save();
        ctx.translate(px, py);

        var r = function (color, x, y, w, h) {
            ctx.fillStyle = color;
            ctx.fillRect(x, y, w, h);
        };

        r(f.pants, -2.7, -4.3, 2.1, 3.1);
        r(f.pants, 0.6, -4.3, 2.1, 3.1);
        r('#1f2937', -3.2, -1.5, 2.8, 1.6);
        r('#1f2937', 0.5, -1.5, 3.4, 1.6);

        r(f.coat, -3.1, -9.4, 6.2, 5.5);
        r('#111827', -3.1, -5.3, 6.2, 0.8);

        ctx.strokeStyle = f.coat;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2.4, -8.2);
        ctx.lineTo(-3.7, -5.2);
        ctx.stroke();

        var hx = pose.handX - px;
        var hy = pose.handY - py;
        ctx.strokeStyle = f.coat;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(2.6, -8.2);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = '#f6d3b4';
        ctx.beginPath();
        ctx.arc(hx, hy, 1.1, 0, TAU);
        ctx.fill();

        r('#f6d3b4', -2.5, -12.7, 5, 3.6);
        r('#111827', 0.7, -11.6, 0.8, 0.8);
        r('#f8fafc', -3.1, -9.5, 6.2, 1.3);
        r(f.hat, -3.7, -8.6, 1.3, 2.7);
        r(f.hat, -3.4, -15.0, 6.2, 2.2);
        r('#f8fafc', -3.9, -13.2, 7.1, 1.0);
        r('#f8fafc', -0.7, -16.1, 2.0, 1.3);

        ctx.restore();
    }

    function drawKite(f, sc, time) {
        var pose = flyerPose(f, sc, time);
        var s = f.scale;
        ctx.save();
        ctx.translate(pose.kiteX, pose.kiteY);
        ctx.rotate(pose.tilt);
        ctx.scale(s, s);

        ctx.fillStyle = f.kite.body;
        ctx.beginPath();
        ctx.moveTo(0, -9.5);
        ctx.lineTo(6.4, 0);
        ctx.lineTo(0, 11.5);
        ctx.lineTo(-6.4, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, .16)';
        ctx.beginPath();
        ctx.moveTo(0, -9.5);
        ctx.lineTo(6.4, 0);
        ctx.lineTo(0, 11.5);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, .78)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, -9.5);
        ctx.lineTo(0, 11.5);
        ctx.moveTo(-6.4, 0);
        ctx.lineTo(6.4, 0);
        ctx.stroke();
        ctx.restore();

        var tipX = pose.kiteX - Math.sin(pose.tilt) * 11.5 * s;
        var tipY = pose.kiteY + Math.cos(pose.tilt) * 11.5 * s;
        ctx.strokeStyle = f.kite.tail;
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tipX, tipY);
        for (var i = 1; i <= 16; i++) {
            var segX = tipX - i * 2.2 * s;
            var segY = tipY + i * 1.25 * s + Math.sin(time * 8.5 - i * 0.65 + f.phase) * (i * 0.3 * s);
            ctx.lineTo(segX, segY);
        }
        ctx.stroke();
    }

    function drawSnowballs(sc) {
        for (var i = 0; i < sc.snowballs.length; i++) {
            var b = sc.snowballs[i];
            var p = clamp(b.t, 0, 1);
            var x = b.sx + (b.tx - b.sx) * p;
            var y = b.sy + (b.ty - b.sy) * p - Math.sin(p * Math.PI) * b.arc;
            ctx.globalAlpha = 0.25;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x - (b.tx - b.sx) * 0.035, y + 0.8, b.r * 1.2, 0, TAU);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.arc(x, y, b.r, 0, TAU);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
            ctx.lineWidth = 0.7;
            ctx.strokeStyle = 'rgba(70, 130, 185, .6)';
            ctx.stroke();
        }
    }

    function drawParticles(sc) {
        for (var i = 0; i < sc.particles.length; i++) {
            var p = sc.particles[i];
            ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1) * 0.9;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, TAU);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    function drawScene(time, pal) {
        if (!scene) return;
        var sc = scene;
        drawSnowbank(sc, time, pal);
        drawSnowman(sc.snowmanX, sc.feetY, time, pal, sc.compact);
        if (sc.mode === 'fight') {
            for (var i = 0; i < sc.fighters.length; i++) {
                drawFighter(sc.fighters[i], sc.feetY, time);
            }
            drawSnowballs(sc);
        } else if (sc.mode === 'ski') {
            for (var s = 0; s < sc.skiers.length; s++) {
                drawSkier(sc.skiers[s], sc.feetY);
            }
        } else {
            for (var f = 0; f < sc.flyers.length; f++) {
                drawKiteString(sc.flyers[f], sc, time, pal);
            }
            for (var g = 0; g < sc.flyers.length; g++) {
                drawFlyer(sc.flyers[g], sc, time);
            }
            for (var k = 0; k < sc.flyers.length; k++) {
                drawKite(sc.flyers[k], sc, time);
            }
        }
        drawParticles(sc);
    }

    /* ---------- lifecycle ---------- */

    function resizeCanvas() {
        if (!canvas || !ctx) return;
        W = Math.max(1, window.innerWidth || document.documentElement.clientWidth || 1);
        H = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
        // Cap the backing store so full-screen clears stay cheap on large
        // retina / 4K displays while keeping the tiny snow crisp.
        var ratio = Math.sqrt(4500000 / Math.max(1, W * H));
        var maxDpr = W < 1024 ? 1.5 : 2;
        dpr = Math.min(window.devicePixelRatio || 1, maxDpr, Math.max(0.75, ratio));
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        canvas.style.width = W + 'px';
        canvas.style.height = H + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (capCanvas && capCtx) {
            capCanvas.width = canvas.width;
            capCanvas.height = canvas.height;
        }
        palCache = null;
        lastCapPal = null;
        capDirty = true;
        buildFlakes();
        scene = config.scene ? createScene(W, H) : null;
    }

    // Snow caps are static geometry: cache them on an offscreen canvas and
    // only repaint when layout (scroll / resize / DOM change / theme) changes.
    function renderCapsLayer() {
        if (!capCanvas || !capCtx) return;
        capCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        capCtx.clearRect(0, 0, W, H);
        var prev = ctx;
        ctx = capCtx;
        drawCaps(0, palette());
        ctx = prev;
        capDirty = false;
    }

    function compositeCaps(pal) {
        if (!config.snowCaps) return;
        if (capCtx) {
            if (lastCapPal !== pal) {
                lastCapPal = pal;
                capDirty = true;
            }
            if (capDirty) renderCapsLayer();
            ctx.drawImage(capCanvas, 0, 0, canvas.width, canvas.height, 0, 0, W, H);
        } else {
            drawCaps(0, pal);
        }
    }

    function renderStatic() {
        if (!ctx) return;
        var pal = palette();
        ctx.clearRect(0, 0, W, H);
        compositeCaps(pal);
        if (config.fallingSnow) drawFlakes(pal);
        drawScene(0, pal);
    }

    function frame(now) {
        rafId = window.requestAnimationFrame(frame);
        if (reduceMotion || document.hidden || !ctx) return;
        // ~30fps is plenty for tiny snow and halves main-thread/battery cost.
        if (now - lastDraw < frameInterval) return;
        if (!lastNow) lastNow = now;
        var dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
        lastNow = now;
        lastDraw = now;
        var time = now / 1000;
        var pal = palette();
        ctx.clearRect(0, 0, W, H);
        compositeCaps(pal);
        if (config.fallingSnow) {
            updateFlakes(dt, time);
            drawFlakes(pal);
        }
        if (scene) {
            updateScene(dt, time);
            drawScene(time, pal);
        }
    }

    function startLoop() {
        if (rafId || reduceMotion || document.hidden || !ctx) return;
        lastNow = 0;
        lastDraw = 0;
        rafId = window.requestAnimationFrame(frame);
    }

    function stopLoop() {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = 0;
    }

    function onVisibility() {
        if (document.hidden) stopLoop();
        else if (!reduceMotion) startLoop();
    }

    function onMotionChange() {
        reduceMotion = !!(motionQuery && motionQuery.matches);
        if (reduceMotion) {
            stopLoop();
            renderStatic();
        } else {
            startLoop();
        }
    }

    function scheduleResize() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            resizeCanvas();
            if (reduceMotion) renderStatic();
        }, 120);
    }

    function markCapsDirty() { capDirty = true; }

    function observeBody() {
        if (typeof MutationObserver === 'undefined' || !config.snowCaps) return;
        if (!mutObserver) {
            mutObserver = new MutationObserver(function () {
                clearTimeout(refreshTimer);
                refreshTimer = setTimeout(function () {
                    if (canvas) collectCaps();
                }, 120);
            });
        }
        mutObserver.disconnect();
        if (document.body) {
            mutObserver.observe(document.body, { childList: true, subtree: true });
        }
    }

    function refreshCaps() {
        if (!canvas || !config.snowCaps) return;
        collectCaps();
        observeBody();
    }

    function initWinter() {
        if (canvas || !document.body) return;
        var testCanvas = document.createElement('canvas');
        if (!testCanvas.getContext || !testCanvas.getContext('2d')) return;

        canvas = document.createElement('canvas');
        canvas.id = 'sfws-snow-canvas';
        canvas.className = 'sfws-winter-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        canvas.style.zIndex = String(config.zIndex);
        document.body.appendChild(canvas);
        ctx = canvas.getContext('2d');
        if (!ctx) {
            canvas.remove();
            canvas = null;
            return;
        }

        collectCaps();
        observeBody();

        capCanvas = document.createElement('canvas');
        capCtx = capCanvas.getContext('2d');

        motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        reduceMotion = !!(motionQuery && motionQuery.matches);
        if (motionQuery) {
            if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
            else if (motionQuery.addListener) motionQuery.addListener(onMotionChange);
        }

        resizeCanvas();
        window.addEventListener('resize', scheduleResize, { passive: true });
        window.addEventListener('orientationchange', scheduleResize, { passive: true });
        window.addEventListener('scroll', markCapsDirty, { passive: true });
        document.addEventListener('visibilitychange', onVisibility);

        if (reduceMotion) renderStatic();
        else startLoop();
    }

    // Never race the LCP: let the page finish loading, then wait for an
    // idle slot to install the decorative winter layer. The observers and
    // navigation listeners stay active for AJAX/PJAX swaps.
    function scheduleWinterInit() {
        function run() {
            if (canvas) return;
            if ('requestIdleCallback' in window) {
                window.requestIdleCallback(function () { initWinter(); }, { timeout: 1200 });
            } else {
                window.setTimeout(initWinter, 350);
            }
        }
        if (document.readyState === 'complete') run();
        else window.addEventListener('load', run, { once: true });
    }

    scheduleWinterInit();

    ['pjax:end', 'turbo:load', 'swup:contentReplaced'].forEach(function (evt) {
        document.addEventListener(evt, refreshCaps);
    });
})();
