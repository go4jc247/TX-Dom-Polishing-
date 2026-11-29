// v14.13.0: LIVING SUNBURST (owner's design, Nov 29 2026)
// A full 360-degree burst of pie slices of different widths (about 2-4% of the circle each). Every slice
// slowly stretches out past the edge of the screen and shrinks back to about half, at its own pace, and
// gently brightens and fades; the whole burst turns slowly. Slices pointing down (roughly 4 o'clock round to
// 8 o'clock) fade out so the buttons stay clean.
// It replaces the old picture-style bursts: #lightBurst (home screen) and #gsBurst (game picker) now only
// mark the centre and on/off (their opacity); a canvas behind each screen does the drawing.
(function(){
  'use strict';
  var TWO_PI = Math.PI * 2;

  function makeSlices(seed){
    var r = seed, rnd = function(){ r = (r * 9301 + 49297) % 233280; return r / 233280; };
    var out = [], a = 0;
    while(a < 360 - 6){
      var w = 6 + rnd() * 9;                 // 6-15 degrees (about 2-4% of the circle)
      var gap = 4 + rnd() * 10;
      if(a + w > 360) break;
      out.push({
        a0: a, w: w,
        alpha: 0.07 + rnd() * 0.15,          // base brightness
        speed: TWO_PI / (7 + rnd() * 11),    // one grow/shrink every 7-18 s
        phase: rnd() * TWO_PI,
        aSpeed: TWO_PI / (5 + rnd() * 9),    // brightness breathing
        aPhase: rnd() * TWO_PI
      });
      a += w + gap;
    }
    return out;
  }

  // how much a slice shows at a screen angle (0 = 12 o'clock, clockwise): fades out from ~4 o'clock
  // round to ~8 o'clock, faintest at 6 o'clock
  function downFade(deg){
    deg = ((deg % 360) + 360) % 360;
    var from = 115, to = 245;                // 4 o'clock = 120, 8 o'clock = 240
    if(deg <= from || deg >= to) return 1;
    var mid = (from + to) / 2, half = (to - from) / 2;
    var x = Math.abs(deg - mid) / half;      // 0 at 6 o'clock, 1 at the edges
    var k = 0.5 - 0.5 * Math.cos(Math.PI * x);
    return 0.08 + 0.92 * k;
  }

  function Burst(hostId, markerId, seed){
    this.host = document.getElementById(hostId);
    this.marker = document.getElementById(markerId);
    if(!this.host || !this.marker) return;
    var c = this.canvas = document.createElement('canvas');
    c.className = 'livingBurst';
    this.host.insertBefore(c, this.host.firstChild);
    this.ctx = c.getContext('2d');
    this.slices = makeSlices(seed);
    this.t0 = performance.now();
  }
  Burst.prototype.visible = function(){
    if(!this.host) return false;
    var cs = getComputedStyle(this.host);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && this.host.offsetWidth > 0;
  };
  Burst.prototype.draw = function(now){
    var host = this.host, c = this.canvas, ctx = this.ctx;
    var W = host.clientWidth, H = host.clientHeight;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if(c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)){
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      c.style.width = W + 'px'; c.style.height = H + 'px';
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var on = parseFloat(getComputedStyle(this.marker).opacity);
    if(!(on > 0.01)) return;
    // centre = the centre of the old burst element (it is positioned by the existing code)
    var hr = host.getBoundingClientRect(), mr = this.marker.getBoundingClientRect();
    var cx = mr.left + mr.width / 2 - hr.left, cy = mr.top + mr.height / 2 - hr.top;
    var far = Math.max(Math.hypot(cx, cy), Math.hypot(W - cx, cy), Math.hypot(cx, H - cy), Math.hypot(W - cx, H - cy));
    var t = (now - this.t0) / 1000;
    var spin = (t * 360 / 120) % 360;        // one full turn every 2 minutes
    ctx.globalAlpha = Math.min(1, on);
    for(var i = 0; i < this.slices.length; i++){
      var s = this.slices[i];
      var mid = s.a0 + s.w / 2 + spin;
      var fade = downFade(mid);
      if(fade < 0.02) continue;
      // length: from about half the way out to well past the screen edge
      var grow = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      var len = far * (0.5 + grow * 0.75);
      var a = s.alpha * (0.75 + 0.25 * Math.sin(t * s.aSpeed + s.aPhase)) * fade;
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
      g.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(255,255,255,' + (a * 0.6).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      // canvas angles: 0 = 3 o'clock; ours: 0 = 12 o'clock
      var a0 = (s.a0 + spin - 90) * Math.PI / 180, a1 = a0 + s.w * Math.PI / 180;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, len, a0, a1); ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  var bursts = [], last = 0;
  function loop(now){
    requestAnimationFrame(loop);
    if(now - last < 33) return;              // about 30 frames a second is plenty
    last = now;
    for(var i = 0; i < bursts.length; i++){
      var b = bursts[i];
      if(b.canvas && b.visible()) b.draw(now);
    }
  }
  function start(){
    bursts = [new Burst('startScreenBackdrop', 'lightBurst', 7), new Burst('gameSelectScreen', 'gsBurst', 42)]
      .filter(function(b){ return !!b.canvas; });
    if(bursts.length) requestAnimationFrame(loop);
  }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
