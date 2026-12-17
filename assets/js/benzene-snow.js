// Snowflakes built from benzene rings, falling over the Tools page.
// They settle on the top edge of each tool card and at the bottom of the page,
// then melt once they have been lying still for a while.
// Loaded from index.markdown, canvas styles in assets/main.scss.
// In season from 1 December to 31 January (visitor's local date); ?snow=on / ?snow=off overrides.
(function () {
  var forced = (location.search.match(/[?&]snow=(on|off)\b/) || [])[1];
  var month = new Date().getMonth();                 // 0 = January, 11 = December
  if (forced ? forced === 'off' : month !== 11 && month !== 0) return;
  if (!window.Path2D || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var RATE = 1.6;        // flakes per second per 1200px of page width
  var MAX = 220;         // hard cap on live flakes
  var LAND = 0.4;        // chance a flake lands on a card it crosses (the rest fall in front of it)
  var CARD_CAP = 26;     // px of snow a card holds before flakes stop sticking
  var REST = [9, 15];    // seconds a flake lies still before it starts to melt
  var FADE = 1.6;        // seconds the melt takes
  var BIN = 3;           // px per column of the pile height map
  var SINK = 0.7;        // how deep a flake sits in the pile, as a fraction of its radius
  var STROKE = 'rgb(118, 158, 198)';
  var FILL = 'rgba(255, 255, 255, 0.9)';
  var TAU = Math.PI * 2;

  // --- flake shapes, drawn in a unit circle -------------------------------
  function hexagon(p, cx, cy, a, rot) {
    for (var k = 0; k < 6; k++) {
      var th = rot + k * TAU / 6, x = cx + a * Math.cos(th), y = cy + a * Math.sin(th);
      if (k) p.lineTo(x, y); else p.moveTo(x, y);
    }
    p.closePath();
  }

  function spokes(fn) {
    for (var k = 0; k < 6; k++) fn(Math.cos(k * TAU / 6), Math.sin(k * TAU / 6));
  }

  var SHAPES = (function () {
    // benzene: one ring with its aromatic circle and six substituent stubs
    var benzene = new Path2D();
    hexagon(benzene, 0, 0, 0.6, 0);
    benzene.moveTo(0.34, 0);
    benzene.arc(0, 0, 0.34, 0, TAU);
    spokes(function (c, s) { benzene.moveTo(0.6 * c, 0.6 * s); benzene.lineTo(c, s); });

    // coronene: a ring fused to six more
    var coronene = new Path2D(), a = 1 / (1 + Math.sqrt(3));
    hexagon(coronene, 0, 0, a, TAU / 12);
    spokes(function (c, s) { hexagon(coronene, Math.sqrt(3) * a * c, Math.sqrt(3) * a * s, a, TAU / 12); });

    // hexaphenylbenzene: a ring carrying a phenyl on every carbon
    var star = new Path2D(), b = 0.25;
    hexagon(star, 0, 0, b, 0);
    spokes(function (c, s) {
      star.moveTo(b * c, b * s);
      star.lineTo(2 * b * c, 2 * b * s);
      hexagon(star, 3 * b * c, 3 * b * s, b, 0);
    });

    return [
      { path: benzene, size: [6, 9] },
      { path: coronene, size: [9, 13] },
      { path: star, size: [11, 15] }
    ];
  })();

  // --- canvas -------------------------------------------------------------
  var canvas = document.createElement('canvas');
  canvas.className = 'benzene-snow';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  var dpr = 1, vw = 0, vh = 0;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = canvas.clientWidth;
    vh = canvas.clientHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
  }

  // --- surfaces snow can lie on -------------------------------------------
  // Everything is kept in document coordinates, so settled snow scrolls with the page.
  // A surface with no element is the bottom of the page.
  function surface(el) {
    return { el: el, left: 0, top: 0, width: -1, bins: new Float32Array(0), flakes: [] };
  }

  var surfaces = Array.prototype.map.call(document.querySelectorAll('.tool-tile-link'), surface);
  surfaces.push(surface(null));

  function place(s) {
    var width;
    if (s.el) {
      var r = s.el.getBoundingClientRect();
      s.left = r.left + window.scrollX;
      s.top = r.top + window.scrollY;
      width = r.width;
    } else {
      var d = document.documentElement;
      s.left = 0;
      s.top = Math.max(d.scrollHeight, window.innerHeight);
      width = d.clientWidth;
    }
    if (width !== s.width) {              // layout changed: let the pile fall and re-form
      s.width = width;
      s.bins = new Float32Array(Math.ceil(width / BIN) + 1);
      while (s.flakes.length) unsettle(s, s.flakes[s.flakes.length - 1]);
    }
  }

  function span(s, dx, r, fn) {
    var i0 = Math.max(0, Math.floor((dx - 0.6 * r) / BIN));
    var i1 = Math.min(s.bins.length - 1, Math.ceil((dx + 0.6 * r) / BIN));
    for (var i = i0; i <= i1; i++) fn(i);
  }

  function pileHeight(s, dx, r) {
    var h = 0;
    span(s, dx, r, function (i) { if (s.bins[i] > h) h = s.bins[i]; });
    return h;
  }

  function rebuild(s) {
    s.bins.fill(0);
    s.flakes.forEach(function (f) {
      var top = f.dy + 0.25 * f.r;
      span(s, f.dx, f.r, function (i) { if (top > s.bins[i]) s.bins[i] = top; });
    });
  }

  function settle(s, f, dx, h) {
    f.on = s;
    f.dx = dx;
    f.dy = h + SINK * f.r;                // height of the flake's centre above the surface
    f.until = clock + REST[0] + Math.random() * (REST[1] - REST[0]);
    f.sticky = f.pass = null;
    s.flakes.push(f);
    rebuild(s);
  }

  function unsettle(s, f) {
    s.flakes.splice(s.flakes.indexOf(f), 1);
    f.x = s.left + f.dx;
    f.y = s.top - f.dy;
    f.on = null;
    f.sticky = s;                         // it was lying here, so it lands here again
  }

  // A flake melted: whatever was resting on it drops, and its rest timer starts over.
  function collapse(s, gone) {
    var queue = [gone];
    while (queue.length) {
      var f = queue.pop();
      s.flakes.slice().forEach(function (g) {
        if (g.on === s && g.dy > f.dy && Math.abs(g.dx - f.dx) < 0.6 * (g.r + f.r)) {
          unsettle(s, g);
          queue.push(g);
        }
      });
    }
    rebuild(s);
  }

  // --- flakes -------------------------------------------------------------
  var flakes = [], clock = 0, owed = 0, last = 0;

  function spawn(y) {
    var shape = SHAPES[Math.floor(Math.random() * SHAPES.length)];
    var r = shape.size[0] + Math.random() * (shape.size[1] - shape.size[0]);
    flakes.push({
      path: shape.path, r: r,
      x: window.scrollX + Math.random() * vw,
      y: y === undefined ? window.scrollY - r - Math.random() * 40 : y,
      vy: 16 + r * 1.6 + Math.random() * 12,
      drift: (Math.random() - 0.5) * 8,
      sway: 6 + Math.random() * 12, freq: 0.4 + Math.random() * 0.8, phase: Math.random() * TAU,
      a: Math.random() * TAU, spin: (Math.random() - 0.5) * 0.9,
      alpha: 0.55 + Math.random() * 0.4,
      on: null, sticky: null, pass: null, dx: 0, dy: 0, until: 0
    });
  }

  // Returns false when the flake has left the page.
  function fall(f, dt) {
    var before = f.y + SINK * f.r;
    f.y += f.vy * dt;
    f.x += (f.drift + Math.sin(clock * f.freq + f.phase) * f.sway) * dt;
    f.a += f.spin * dt;
    var foot = f.y + SINK * f.r;

    for (var i = 0; i < surfaces.length; i++) {
      var s = surfaces[i];
      if (f.sticky && f.sticky !== s) continue;
      var dx = f.x - s.left;
      if (dx < 0 || dx > s.width) {
        if (f.sticky === s) f.sticky = null;
        continue;
      }
      var h = pileHeight(s, dx, f.r), line = s.top - h;
      if (foot < line) continue;
      if (s.el && f.sticky !== s) {
        if (before > line + 1 || f.pass === s) continue;   // already past the top edge: in front of the card
        if (h > CARD_CAP || Math.random() > LAND) { f.pass = s; continue; }
      }
      settle(s, f, dx, h);
      return true;
    }
    var page = surfaces[surfaces.length - 1];
    return f.x > -40 && f.x < page.width + 40 && f.y < page.top + 60;
  }

  function draw(f, x, y, alpha) {
    var sx = x - window.scrollX, sy = y - window.scrollY;
    if (sx < -f.r || sx > vw + f.r || sy < -f.r || sy > vh + f.r) return;
    var k = dpr * f.r, c = Math.cos(f.a) * k, s = Math.sin(f.a) * k;
    ctx.setTransform(c, s, -s, c, sx * dpr, sy * dpr);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.1 / f.r;
    ctx.fill(f.path);
    ctx.stroke(f.path);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - last) / 1000);   // clamp, so a backgrounded tab does not jump
    last = now;
    clock += dt;
    surfaces.forEach(place);

    owed += RATE * (vw / 1200) * dt;
    while (owed >= 1) { owed--; if (flakes.length < MAX) spawn(); }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = STROKE;
    ctx.fillStyle = FILL;
    ctx.lineJoin = 'round';

    for (var i = flakes.length - 1; i >= 0; i--) {
      var f = flakes[i];
      if (!f.on && !fall(f, dt)) { flakes.splice(i, 1); continue; }
      if (!f.on) { draw(f, f.x, f.y, f.alpha); continue; }
      var s = f.on, left = 1 - (clock - f.until) / FADE;
      if (left <= 0) {
        s.flakes.splice(s.flakes.indexOf(f), 1);
        flakes.splice(i, 1);
        collapse(s, f);
        continue;
      }
      draw(f, s.left + f.dx, s.top - f.dy, f.alpha * Math.min(1, left));
    }
  }

  resize();
  window.addEventListener('resize', resize);
  for (var n = Math.round(14 * vw / 1200); n > 0; n--) spawn(window.scrollY + Math.random() * vh);
  requestAnimationFrame(function (now) { last = now; frame(now); });
})();
