/* tech-map 3D 場景版引擎（Wu 2026-12-31 核准 ODM 示範後套全部產業）
   每產業自己的真實場景：data/tm3d/scenes.js 定義 TM_SCENES[ind].build(C)
   覆寫舊引擎入口；分頁/inspector/chips 沿用頁面既有 renderStation。 */
(function () {
  'use strict';
  var CFG = window.TM3D_CONFIG || {};
  var ACCENTS = { odm:0xff7a29, mech:0x60a5fa, net:0x38bdf8, fnd:0x3b82f6, psu:0xc084fc, pwr:0xfacc15, cpo:0xff4db8, bot:0x3b82f6, fab:0x14b8a6, sub:0xf59e0b, mem:0x8b5cf6, leo:0x38bdf8, osat:0xfb7185, pas:0xf59e0b, thm:0xf87171, icd:0x818cf8, mat:0x34d399, waf:0x38bdf8, conn:0x22d3ee, def:0x84cc16, edg:0xa78bfa, ev:0x4ade80 };
  var accent = CFG.accent || ACCENTS[CFG.ind] || 0xf59e0b;
  var renderer, scene, camera, world, ready = false, sel = 0;
  var parts = [], pickables = [], xrays = [], anims = [], flows = [], leds = [], badges = [];
  var theta = .62, phi = 1.12, radius = 15, target, fly = null, autoRot = false, idle = 99;
  var explodeCur = 0, xrayOn = false;
  function $(s) { return document.querySelector(s); }
  function showErr(msg) {
    var fb = $('#webglFallback');
    if (fb) { fb.style.display = 'flex'; fb.innerHTML = '<div><strong style="font-size:16px;display:block;margin-bottom:6px;">3D 場景目前無法顯示</strong><span>' + msg + '</span></div>'; }
  }

  function init() {
    var THREE = window.THREE, cvs = $('#stageCanvas');
    var def = (window.TM_SCENES || {})[CFG.ind];
    if (!THREE || !cvs || !def) { showErr('3D 場景載入中或受網路限制，請重新整理。'); return; }
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true, powerPreference: 'high-performance' });
      if (!renderer.getContext()) throw new Error('no-context');
    } catch (e) { showErr('你的瀏覽器不支援 WebGL，請換 Chrome / Safari 最新版再開。'); return; }
    cvs.addEventListener('webglcontextlost', function (ev) { ev.preventDefault(); showErr('3D 畫面中斷，請重新整理頁面。'); });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.38;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x141c2a, 30, 70);
    camera = new THREE.PerspectiveCamera(42, 1.4, .1, 140);
    target = new THREE.Vector3(0, 1.8, 0);
    // studio environment
    try {
      var pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene();
      var mk = function (c, i, w, h, x, y, z) { var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
      mk(0xffffff, 9, 10, 5, 0, 8, 2); mk(0x9fc4ff, 5, 8, 4, -8, 4, -2); mk(0xffd9a0, 4, 8, 3, 8, 3, 4); mk(0xffffff, 2, 12, 6, 0, -6, 0);
      scene.environment = pm.fromScene(es, .04).texture;
    } catch (e) {}
    var key = new THREE.DirectionalLight(0xffffff, 3.4); key.position.set(6, 10, 7);
    key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -10; key.shadow.camera.right = 10; key.shadow.camera.top = 10; key.shadow.camera.bottom = -6;
    scene.add(key);
    var rim = new THREE.DirectionalLight(0x7fb4ff, 2.1); rim.position.set(-8, 6, -7); scene.add(rim);
    var warm = new THREE.PointLight(0xffc98a, 32, 40); warm.position.set(5, 3, 8); scene.add(warm);
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1a2436, 1.05));
    world = new THREE.Group(); scene.add(world);

    var C = makeCtx(THREE);
    try { def.build(C); } catch (e) { showErr('3D 場景建模失敗，請重新整理。'); return; }
    if (def.cam) { var d = Math.hypot(def.cam[0], def.cam[2]); radius = Math.max(9, Math.min(24, Math.hypot(def.cam[0], def.cam[1], def.cam[2]) * 1.15)); theta = Math.atan2(def.cam[0], def.cam[2]); }
    if (def.target) target.set(def.target[0], def.target[1], def.target[2]);
    ready = true;
    buildBadges(); bindUI(cvs); resize();
    window.addEventListener('resize', resize);
    var clock = new THREE.Clock();
    (function loop() {
      requestAnimationFrame(loop);
      var dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
      anims.forEach(function (f) { try { f(t, dt); } catch (e) {} });
      flows.forEach(function (fl) {
        fl.parts.forEach(function (p, i) {
          var u = ((t * fl.speed + i / fl.parts.length) % 1 + 1) % 1;
          p.position.copy(fl.curve.getPointAt(u));
        });
      });
      leds.forEach(function (l, i) { l.material.emissiveIntensity = 1.2 + Math.sin(t * 3 + i * 1.7) * 1.1; });
      var er = $('#explodeRange'), ev = er ? (+er.value) / 100 : 0;
      explodeCur += (ev - explodeCur) * .12;
      parts.forEach(function (p) { if (p.obj && p.home) p.obj.position.copy(p.home).addScaledVector(p.explode, explodeCur); });
      if (fly) {
        fly.t += dt * 1.6; var k = Math.min(1, fly.t), e2 = 1 - Math.pow(1 - k, 3);
        theta = fly.from[0] + (fly.to[0] - fly.from[0]) * e2;
        phi = fly.from[1] + (fly.to[1] - fly.from[1]) * e2;
        radius = fly.from[2] + (fly.to[2] - fly.from[2]) * e2;
        target.set(fly.from[3] + (fly.to[3] - fly.from[3]) * e2, fly.from[4] + (fly.to[4] - fly.from[4]) * e2, fly.from[5] + (fly.to[5] - fly.from[5]) * e2);
        if (k >= 1) fly = null;
      } else if (autoRot || idle > 6) { theta += dt * .12; }
      idle += dt;
      applyCam(); positionBadges();
      renderer.render(scene, camera);
    })();
    select(0, false);
  }

  function makeCtx(THREE) {
    function mat(color, o) {
      o = o || {};
      return new THREE.MeshStandardMaterial({ color: color, metalness: o.metal != null ? o.metal : .55, roughness: o.rough != null ? o.rough : .42,
        emissive: o.emis || 0x000000, emissiveIntensity: o.emisI != null ? o.emisI : 1,
        transparent: o.op != null, opacity: o.op != null ? o.op : 1, envMapIntensity: 1.25, side: o.double ? THREE.DoubleSide : THREE.FrontSide });
    }
    function add(mesh, x, y, z, parent) {
      mesh.position.set(x || 0, y || 0, z || 0);
      mesh.castShadow = true; mesh.receiveShadow = true;
      (parent || world).add(mesh); return mesh;
    }
    var C = {
      THREE: THREE, accent: accent,
      mat: mat,
      glass: function (color) { return new THREE.MeshPhysicalMaterial({ color: color || 0x9fd4ff, metalness: 0, roughness: .08, transparent: true, opacity: .28, envMapIntensity: 1.6 }); },
      alu: mat(0xc7d0da, { metal: .92, rough: .32 }), dark: mat(0x39424f, { metal: .5, rough: .5 }),
      black: mat(0x252b34, { metal: .55, rough: .48 }), steel: mat(0x9fb0c0, { metal: .95, rough: .25 }),
      copper: mat(0xd98a4a, { metal: .95, rough: .3 }), gold: mat(0xe8c25a, { metal: .95, rough: .28 }),
      pcb: mat(0x14503c, { metal: .25, rough: .52 }), white: mat(0xe8ecf1, { metal: .1, rough: .45 }),
      chip: mat(0x1b2230, { metal: .6, rough: .35 }),
      box: function (w, h, d, m, x, y, z, parent) { return add(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m), x, y, z, parent); },
      cyl: function (rt, rb, h, m, x, y, z, parent) { return add(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 28), m), x, y, z, parent); },
      sph: function (r, m, x, y, z, parent) { return add(new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), m), x, y, z, parent); },
      torus: function (R, r, m, x, y, z, parent) { return add(new THREE.Mesh(new THREE.TorusGeometry(R, r, 14, 40), m), x, y, z, parent); },
      cone: function (r, h, m, x, y, z, parent) { return add(new THREE.Mesh(new THREE.ConeGeometry(r, h, 28), m), x, y, z, parent); },
      group: function (x, y, z, parent) { var g = new THREE.Group(); g.position.set(x || 0, y || 0, z || 0); (parent || world).add(g); return g; },
      tube: function (pts, r, m, parent) {
        var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
        var mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, r, 10), m);
        mesh.castShadow = true; (parent || world).add(mesh); return mesh;
      },
      part: function (id, obj, anchor, explode) {
        var idx = stationIndex(id);
        var p = { id: id, idx: idx, obj: obj, anchor: new THREE.Vector3(anchor[0], anchor[1], anchor[2]),
          explode: new THREE.Vector3(explode ? explode[0] : 0, explode ? explode[1] : .8, explode ? explode[2] : 0),
          home: obj ? obj.position.clone() : null };
        parts.push(p);
        if (obj) obj.traverse(function (o) { if (o.isMesh) { o.userData.partIdx = idx; pickables.push(o); } });
        return p;
      },
      xray: function (obj) { obj.traverse(function (o) { if (o.isMesh) xrays.push({ mesh: o, mat: o.material }); }); },
      anim: function (fn) { anims.push(fn); },
      flow: function (pts, color, speed) {
        var curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }));
        var m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 2.4 });
        var ps = [];
        for (var i = 0; i < 22; i++) { var s = new THREE.Mesh(new THREE.SphereGeometry(.055, 10, 10), m); world.add(s); ps.push(s); }
        flows.push({ curve: curve, parts: ps, speed: speed || .18 });
      },
      led: function (x, y, z, color, parent) {
        var m = new THREE.Mesh(new THREE.SphereGeometry(.04, 10, 10),
          new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color || 0x2ee66b, emissiveIntensity: 2 }));
        m.position.set(x, y, z); (parent || world).add(m); leds.push(m); return m;
      },
      floor: function () {
        var f = new THREE.Mesh(new THREE.CircleGeometry(11, 48),
          new THREE.MeshStandardMaterial({ color: 0x1a2334, metalness: .3, roughness: .7, envMapIntensity: .7 }));
        f.rotation.x = -Math.PI / 2; f.position.y = -.01; f.receiveShadow = true; world.add(f);
        var grid = new THREE.GridHelper(20, 40, 0x2c3a52, 0x22304a);
        grid.position.y = 0; grid.material.transparent = true; grid.material.opacity = .5; world.add(grid);
      }
    };
    return C;
  }

  function stationIndex(id) {
    var sts = CFG.stations || [];
    for (var i = 0; i < sts.length; i++) if (sts[i].id === id || sts[i].shape === CFG.ind + '_' + id) return i;
    return parts.length % Math.max(1, sts.length);
  }

  function buildBadges() {
    var layer = $('#calloutLayer'); if (!layer) return;
    layer.innerHTML = '';
    badges = parts.map(function (p) {
      var st = (CFG.stations || [])[p.idx] || {};
      var d = document.createElement('button');
      d.type = 'button'; d.title = st.short || '';
      d.dataset.num = String(p.idx + 1); d.dataset.name = st.short || p.id;
      d.style.cssText = 'position:absolute;transform:translate(-50%,-50%);width:40px;height:40px;padding:0;border:none;background:transparent;cursor:pointer;pointer-events:auto;z-index:5;touch-action:manipulation;-webkit-tap-highlight-color:transparent;';
      d.innerHTML = '<span style="display:flex;align-items:center;justify-content:center;margin:auto;width:26px;height:26px;border-radius:999px;border:1.5px solid rgba(255,255,255,.75);background:rgba(10,16,26,.62);color:#fff;font:700 12px system-ui;backdrop-filter:blur(2px);transition:all .18s;white-space:nowrap;">' + d.dataset.num + '</span>';
      d.addEventListener('click', function () { select(p.idx, true); });
      layer.appendChild(d); return d;
    });
  }
  function positionBadges() {
    var cvs = $('#stageCanvas'); if (!cvs) return;
    var box = cvs.parentElement, v = new window.THREE.Vector3();
    parts.forEach(function (p, i) {
      var b = badges[i]; if (!b) return;
      v.copy(p.anchor);
      if (p.obj && p.home) v.add(p.obj.position).sub(p.home);
      v.project(camera);
      var vis = v.z < 1;
      b.style.left = ((v.x * .5 + .5) * box.clientWidth) + 'px';
      b.style.top = ((-v.y * .5 + .5) * box.clientHeight) + 'px';
      b.style.opacity = vis ? 1 : 0; b.style.pointerEvents = vis ? 'auto' : 'none';
      var sp = b.firstChild, on = p.idx === sel;
      if (b.dataset.on !== String(on)) {
        b.dataset.on = String(on);
        if (on) {
          sp.textContent = b.dataset.name;
          sp.style.width = 'auto'; sp.style.height = '32px'; sp.style.padding = '0 12px';
          sp.style.background = 'rgba(10,16,26,.92)'; sp.style.borderColor = '#f59e0b'; sp.style.color = '#fbbf24'; sp.style.fontSize = '13px';
          b.style.width = 'auto'; b.style.zIndex = 6;
        } else {
          sp.textContent = b.dataset.num;
          sp.style.width = '26px'; sp.style.height = '26px'; sp.style.padding = '0';
          sp.style.background = 'rgba(10,16,26,.62)'; sp.style.borderColor = 'rgba(255,255,255,.75)'; sp.style.color = '#fff'; sp.style.fontSize = '12px';
          b.style.width = '40px'; b.style.zIndex = 5;
        }
      }
    });
  }

  function select(i, flyTo) {
    sel = i;
    if (typeof window.renderStation === 'function') window.renderStation(i);
    if (flyTo) {
      var p = parts.filter(function (x) { return x.idx === i; })[0];
      if (p) fly = { t: 0, from: [theta, phi, radius, target.x, target.y, target.z],
        to: [theta, 1.08, Math.max(8.5, radius * .72), p.anchor.x, Math.max(.6, p.anchor.y - .4), p.anchor.z] };
    }
    idle = 0;
  }

  function applyCam() {
    camera.position.set(target.x + radius * Math.sin(phi) * Math.sin(theta),
      target.y + radius * Math.cos(phi), target.z + radius * Math.sin(phi) * Math.cos(theta));
    camera.lookAt(target);
  }
  function resize() {
    var cvs = $('#stageCanvas'); if (!cvs || !renderer) return;
    var box = cvs.parentElement, w = box.clientWidth || 800, h = box.clientHeight || 520;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }

  function bindUI(cvs) {
    cvs.style.touchAction = 'none';
    var drag = null, moved = 0, downAt = 0, pinch = 0;
    cvs.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; moved = 0; downAt = Date.now(); idle = 0; fly = null; try { cvs.setPointerCapture(e.pointerId); } catch (err) {} });
    cvs.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      moved += Math.abs(dx) + Math.abs(dy);
      theta -= dx * .005; phi = Math.max(.25, Math.min(1.45, phi - dy * .005));
      drag = { x: e.clientX, y: e.clientY }; idle = 0;
    });
    cvs.addEventListener('pointerup', function (e) { drag = null; if (moved < 16 && Date.now() - downAt < 600) pick(cvs, e); });
    cvs.addEventListener('pointercancel', function () { drag = null; });
    cvs.addEventListener('wheel', function (e) { e.preventDefault(); radius = Math.max(6, Math.min(26, radius + e.deltaY * .02)); idle = 0; }, { passive: false });
    cvs.addEventListener('touchmove', function (e) {
      if (e.touches.length === 2) {
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        if (pinch) radius = Math.max(6, Math.min(26, radius - (d - pinch) * .05));
        pinch = d;
      }
    }, { passive: true });
    cvs.addEventListener('touchend', function () { pinch = 0; });
    // X-ray button into vp-actions
    var actions = document.querySelector('.vp-actions');
    if (actions && !$('#btnXray')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'ctrl-btn'; b.id = 'btnXray'; b.textContent = 'X 光透視：關';
      b.style.minHeight = '44px';
      b.addEventListener('click', function () {
        xrayOn = !xrayOn; b.textContent = 'X 光透視：' + (xrayOn ? '開' : '關');
        var THREE = window.THREE;
        xrays.forEach(function (x) {
          x.mesh.material = xrayOn
            ? new THREE.MeshPhysicalMaterial({ color: 0x9fd4ff, transparent: true, opacity: .16, roughness: .08, metalness: 0, envMapIntensity: 1.4 })
            : x.mat;
        });
      });
      actions.appendChild(b);
    }
    var ar = $('#btnAutoRotate');
    if (ar) ar.addEventListener('click', function () { autoRot = !autoRot; ar.textContent = '自動旋轉：' + (autoRot ? '開' : '關'); });
    var rv = $('#btnResetView');
    if (rv) rv.addEventListener('click', function () { fly = { t: 0, from: [theta, phi, radius, target.x, target.y, target.z], to: [.62, 1.12, 15, 0, 1.8, 0] }; });
    var er = $('#explodeRange');
    if (er) { er.style.minHeight = '44px'; er.addEventListener('input', function () { var v = $('#explodeVal'); if (v) v.textContent = er.value + '%'; }); }
  }

  function pick(cvs, e) {
    var THREE = window.THREE, r = cvs.getBoundingClientRect();
    var cx = e.clientX - r.left, cy = e.clientY - r.top;
    var ray = new THREE.Raycaster();
    var offs = [[0,0],[28,0],[-28,0],[0,28],[0,-28],[20,20],[-20,20],[20,-20],[-20,-20],[44,0],[-44,0],[0,44],[0,-44]];
    for (var k = 0; k < offs.length; k++) {
      ray.setFromCamera(new THREE.Vector2(((cx + offs[k][0]) / r.width) * 2 - 1, -((cy + offs[k][1]) / r.height) * 2 + 1), camera);
      var hit = ray.intersectObjects(pickables, false)[0];
      if (hit && hit.object.userData.partIdx != null) { select(hit.object.userData.partIdx, true); return; }
    }
    var best = null, bd = 72, v = new THREE.Vector3();
    parts.forEach(function (p) {
      v.copy(p.anchor); if (p.obj && p.home) v.add(p.obj.position).sub(p.home);
      v.project(camera); if (v.z >= 1) return;
      var d = Math.hypot((v.x * .5 + .5) * r.width - cx, (-v.y * .5 + .5) * r.height - cy);
      if (d < bd) { bd = d; best = p.idx; }
    });
    if (best != null) select(best, true);
  }

  window.initThreeStage = init;
  window.buildIndustrialModel = function () {};
  window.buildCalloutPins = function () { if (ready) buildBadges(); };
  window.focusOnStation = function (idx) { if (ready) select(idx, false); };
  window.applyCameraPreset = function (name) {
    document.querySelectorAll('.preset-btn[data-cam]').forEach(function (b) { b.classList.toggle('active', b.dataset.cam === name); });
    var er = $('#explodeRange'), ev = $('#explodeVal');
    if (name === 'explode') { if (er) er.value = 80; if (ev) ev.textContent = '80%'; }
    else if (name === 'overview') { if (er) er.value = 0; if (ev) ev.textContent = '0%'; fly = { t: 0, from: [theta, phi, radius, target.x, target.y, target.z], to: [.62, 1.12, 15, 0, 1.8, 0] }; }
    else if (name === 'closeup') select(sel, true);
    else if (name === 'macro') { radius = Math.max(6, radius * .7); }
  };
  window.TM_SCENE_ENGINE = { select: select, init: init };
})();
