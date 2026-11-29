// v14.13.0: LIVING SUNBURST (v14.13.3: soft edges like the original, visible shrinking) (owner's design, Nov 29 2026)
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
        alpha: 0.09 + rnd() * 0.24,          // peak brightness (each streak fades across its width, so peaks run a bit above the original's 0.04-0.22)
        rise: 0.08 + rnd() * 0.22,           // how quickly the streak lights up across its width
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
    var SUB = 7;
    for(var i = 0; i < this.slices.length; i++){
      var s = this.slices[i];
      var mid = s.a0 + s.w / 2 + spin;
      var fade = downFade(mid);
      if(fade < 0.02) continue;
      // v14.13.3: length is measured to the screen edge in this streak's own direction, so the shrink shows:
      // from about 40% of the way to the edge out to well past it
      var dir = (mid - 90) * Math.PI / 180, ux = Math.cos(dir), uy = Math.sin(dir);
      var tx = ux > 0 ? (W - cx) / ux : (ux < 0 ? -cx / ux : 1e9);
      var ty = uy > 0 ? (H - cy) / uy : (uy < 0 ? -cy / uy : 1e9);
      var edge = Math.max(40, Math.min(tx, ty, far));
      var grow = 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
      var len = edge * (0.4 + grow * 0.95);
      var a = s.alpha * (0.7 + 0.3 * Math.sin(t * s.aSpeed + s.aPhase)) * fade;
      // like the original: each streak lights up quickly on one side and fades away across its width,
      // and it softens toward its tip
      for(var k = 0; k < SUB; k++){
        var f0 = k / SUB, f1 = (k + 1) / SUB, fm = (f0 + f1) / 2;
        var prof = fm < s.rise ? fm / s.rise : 1 - (fm - s.rise) / (1 - s.rise);
        var ak = a * Math.max(0, prof);
        if(ak < 0.004) continue;
        var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, len);
        g.addColorStop(0, 'rgba(255,255,255,' + ak.toFixed(3) + ')');
        g.addColorStop(0.65, 'rgba(255,255,255,' + (ak * 0.85).toFixed(3) + ')');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        var a0 = (s.a0 + spin + s.w * f0 - 90) * Math.PI / 180, a1 = (s.a0 + spin + s.w * f1 - 90) * Math.PI / 180 + 0.002;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, len, a0, a1); ctx.closePath(); ctx.fill();
      }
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
