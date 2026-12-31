/* tech-map 3D v2 真產品渲染框架（Wu 2026-12-31 批准示範風格）
   共用：assets/three.min.js + 本檔 + assets/techmap-3d-shapes.js
   每頁以 window.TM3D_CONFIG={ind,accent,stations:[{short,shape}]} 設定。
   覆寫舊引擎的 initThreeStage/buildIndustrialModel/buildCalloutPins/focusOnStation/applyCameraPreset，
   其餘頁面功能（純度排行、chips、主題）不動。 */
(function () {
  'use strict';
  var CFG = window.TM3D_CONFIG || {};
  var ACCENTS = { odm:0xff7a29, mech:0x60a5fa, net:0x38bdf8, fnd:0x3b82f6, psu:0xc084fc, pwr:0xfacc15, cpo:0xff4db8, bot:0x3b82f6, fab:0x14b8a6, sub:0xf59e0b, mem:0x8b5cf6, leo:0x38bdf8, osat:0xfb7185, pas:0xf59e0b, thm:0xf87171, icd:0x818cf8, mat:0x34d399, waf:0x38bdf8, conn:0x22d3ee, def:0x84cc16, edg:0xa78bfa, ev:0x4ade80 };
  var accent = CFG.accent || ACCENTS[CFG.ind] || 0xf59e0b;
  var fans = [], leds = [], products = [], badges = [], pulses = [];
  var renderer, scene, camera, world, sel = 0, ready = false;
  var ry = .35, rx = .06, targetRy = .35, drag = false, lx = 0, ly = 0, idle = 99, explodeCur = 0;
  var spots = [];

  function $(s) { return document.querySelector(s); }
  function showErr(msg) {
    var fb = $('#webglFallback');
    if (fb) {
      fb.style.display = 'flex';
      fb.innerHTML = '<div><strong style="font-size:16px;display:block;margin-bottom:6px;">3D 圖目前無法顯示</strong><span>' + msg + '</span></div>';
    }
  }

  function makeParts(THREE) {
    var M = {
      alu: new THREE.MeshStandardMaterial({ color: 0xc7d0da, metalness: .92, roughness: .32, envMapIntensity: 1.45 }),
      darkAlu: new THREE.MeshStandardMaterial({ color: 0x697482, metalness: .9, roughness: .4, envMapIntensity: 1.3 }),
      aluDark: new THREE.MeshStandardMaterial({ color: 0x697482, metalness: .9, roughness: .4, envMapIntensity: 1.3 }),
      steel: new THREE.MeshStandardMaterial({ color: 0x9fb0c0, metalness: .95, roughness: .25, envMapIntensity: 1.4 }),
      black: new THREE.MeshStandardMaterial({ color: 0x252b34, metalness: .55, roughness: .48, envMapIntensity: 1.1 }),
      plastic: new THREE.MeshStandardMaterial({ color: 0x39424f, metalness: .15, roughness: .6, envMapIntensity: .9 }),
      white: new THREE.MeshStandardMaterial({ color: 0xe8ecf1, metalness: .1, roughness: .45, envMapIntensity: 1 }),
      pcb: new THREE.MeshStandardMaterial({ color: 0x14503c, metalness: .25, roughness: .52, envMapIntensity: .9 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 1, roughness: .28, envMapIntensity: 1.3 }),
      copper: new THREE.MeshStandardMaterial({ color: 0xb87333, metalness: 1, roughness: .32, envMapIntensity: 1.2 }),
      glass: new THREE.MeshPhysicalMaterial({ color: 0x0a1420, metalness: 0, roughness: .08, clearcoat: 1, clearcoatRoughness: .08, envMapIntensity: 1.5 }),
      silicon: new THREE.MeshPhysicalMaterial({ color: 0x2b4a7a, metalness: .85, roughness: .12, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.8, iridescence: .6 }),
      accent: new THREE.MeshStandardMaterial({ color: accent, metalness: .4, roughness: .35, emissive: accent, emissiveIntensity: .35, envMapIntensity: 1.2 })
    };
    function box(w, h, d, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || M.plastic);
      m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m;
    }
    function cyl(rt, rb, h, mat, x, y, z, seg) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 28), mat || M.alu);
      m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.receiveShadow = true; return m;
    }
    function led(color, x, y, z, r) {
      var m = new THREE.Mesh(new THREE.SphereGeometry(r || .028, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: 2.6, roughness: .3 }));
      m.position.set(x || 0, y || 0, z || 0); m.userData.led = true; leds.push(m); return m;
    }
    function label(text, w, h) {
      var cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
      var g = cv.getContext('2d');
      g.fillStyle = '#151a22'; g.fillRect(0, 0, 512, 160);
      g.fillStyle = '#e8ecf3'; g.font = '700 52px system-ui'; g.textAlign = 'center';
      g.fillText(String(text || ''), 256, 100);
      var t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      return new THREE.Mesh(new THREE.PlaneGeometry(w || .9, h || .28),
        new THREE.MeshStandardMaterial({ map: t, metalness: .3, roughness: .5 }));
    }
    return { THREE: THREE, M: M, box: box, cyl: cyl, led: led, label: label, fans: fans, accent: accent };
  }

  function init() {
    var THREE = window.THREE, cvs = $('#stageCanvas');
    if (!THREE || !cvs) { showErr('3D 引擎載入失敗，請重新整理頁面；下方技術架構與純度排行可正常瀏覽。'); return; }
    try {
      if (!window.WebGLRenderingContext) throw new Error('no-webgl');
      renderer = new THREE.WebGLRenderer({ canvas: cvs, antialias: true, alpha: true, powerPreference: 'high-performance' });
      if (!renderer.getContext()) throw new Error('no-context');
    } catch (e) {
      showErr('此裝置或瀏覽器無法啟用 WebGL，3D 圖無法顯示。請換用支援 WebGL 的瀏覽器開啟，下方內容可正常瀏覽。');
      return;
    }
    cvs.addEventListener('webglcontextlost', function (ev) {
      ev.preventDefault(); showErr('WebGL 繪圖中斷，請重新整理頁面再試。');
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.38;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x141c2a, 15, 28);
    camera = new THREE.PerspectiveCamera(38, 1.4, .1, 100);
    camera.position.set(0, 4.4, 11.8); camera.lookAt(0, .7, 0);

    // 程序化攝影棚環境貼圖（金屬反射）
    (function () {
      var cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
      var g = cv.getContext('2d');
      var gr = g.createLinearGradient(0, 0, 0, 512);
      gr.addColorStop(0, '#8ba0bd'); gr.addColorStop(.45, '#3a4a63'); gr.addColorStop(1, '#141c2a');
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 512);
      g.fillStyle = 'rgba(255,252,245,.95)'; g.fillRect(100, 40, 300, 55);
      g.fillStyle = 'rgba(147,197,253,.85)'; g.fillRect(620, 60, 280, 60);
      g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(0, 246, 1024, 12);
      var tex = new THREE.CanvasTexture(cv);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      scene.environment = tex;
    })();

    scene.add(new THREE.HemisphereLight(0xcfe0f5, 0x2e2418, 1.05));
    var key = new THREE.DirectionalLight(0xfff1dd, 3.4);
    key.position.set(5, 8, 6); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -7; key.shadow.camera.right = 7;
    key.shadow.camera.top = 7; key.shadow.camera.bottom = -7;
    key.shadow.bias = -.0004; key.shadow.radius = 6;
    scene.add(key);
    var rim = new THREE.DirectionalLight(0x7fb4ff, 2.1); rim.position.set(-7, 4, -6); scene.add(rim);
    var fill = new THREE.PointLight(0xffb36b, 32, 22); fill.position.set(-4, 2.5, 6); scene.add(fill);

    world = new THREE.Group(); scene.add(world);
    var floor = new THREE.Mesh(new THREE.CircleGeometry(9, 64),
      new THREE.MeshStandardMaterial({ color: 0x202b3d, metalness: .6, roughness: .38, envMapIntensity: 1.25 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -.02; floor.receiveShadow = true; world.add(floor);
    var ring = new THREE.Mesh(new THREE.RingGeometry(4.55, 4.62, 96),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: .35, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .001; world.add(ring);

    buildProducts(THREE);
    bindDrag(cvs);
    ready = true;
    resize();
    window.addEventListener('resize', resize);
    requestAnimationFrame(tick);
  }

  function buildProducts(THREE) {
    var P = makeParts(THREE);
    var shapes = window.TM3D_SHAPES || {};
    var sts = CFG.stations || [];
    var n = sts.length || 4;
    spots = [];
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + .4;
      spots.push([Math.cos(a) * 2.9, 0, Math.sin(a) * 2.9]);
    }
    if (n === 4) spots = [[-2.6, 0, 1.5], [2.6, 0, 1.5], [-2.6, 0, -1.7], [2.6, 0, -1.7]];
    if (n === 5) spots = [[-3.1, 0, 1.4], [0, 0, 2.2], [3.1, 0, 1.4], [-2.2, 0, -1.9], [2.2, 0, -1.9]];
    products = sts.map(function (st, i) {
      var fn = shapes[st.shape];
      var g;
      try { g = fn ? fn(P) : null; } catch (e) { g = null; }
      if (!g) { // 造型缺失保底：金屬機殼，不黑畫面
        g = new THREE.Group();
        g.add(P.box(2.1, 1.1, 1.4, P.M.alu, 0, .55, 0));
        g.add(P.box(2.14, .5, .06, P.M.black, 0, .55, .72));
        g.add(P.led(0x22ff88, .8, .35, .76));
      }
      g.position.set(spots[i][0], spots[i][1], spots[i][2]);
      g.rotation.y = Math.atan2(spots[i][0], spots[i][2]) * .55;
      g.userData.i = i;
      g.traverse(function (o) { o.userData.i = i; });
      world.add(g);
      return g;
    });
    // 連線光點（低調）
    for (var j = 0; j < n; j++) {
      var a2 = spots[j], b2 = spots[(j + 1) % n];
      var curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(a2[0], 1.1, a2[2]),
        new THREE.Vector3((a2[0] + b2[0]) / 2, 2.1, (a2[2] + b2[2]) / 2),
        new THREE.Vector3(b2[0], 1.1, b2[2]));
      var line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(curve.getPoints(40)),
        new THREE.LineBasicMaterial({ color: accent, transparent: true, opacity: .28 }));
      world.add(line);
      var dot = new THREE.Mesh(new THREE.SphereGeometry(.045, 10, 10),
        new THREE.MeshBasicMaterial({ color: accent }));
      world.add(dot);
      pulses.push({ curve: curve, dot: dot, off: j / n });
    }
    buildBadges();
  }

  function buildBadges() {
    var layer = $('#calloutLayer');
    if (!layer) return;
    layer.innerHTML = '';
    badges = (CFG.stations || []).map(function (st, i) {
      var d = document.createElement('button');
      d.type = 'button';
      d.textContent = String(i + 1).padStart(2, '0');
      d.title = st.short || '';
      d.setAttribute('aria-label', st.short || ('模組 ' + (i + 1)));
      d.style.cssText = 'position:absolute;transform:translate(-50%,-100%);min-width:30px;height:24px;padding:0 7px;border-radius:999px;border:1px solid rgba(255,255,255,.35);background:rgba(13,17,25,.82);color:#e8ecf3;font:700 12px system-ui;cursor:pointer;pointer-events:auto;z-index:5;';
      d.addEventListener('click', function () { select(i, true); });
      layer.appendChild(d);
      return d;
    });
  }

  function select(i, fromBadge) {
    sel = i;
    badges.forEach(function (b, j) {
      b.style.background = j === i ? '#f59e0b' : 'rgba(13,17,25,.82)';
      b.style.color = j === i ? '#14100a' : '#e8ecf3';
    });
    if (typeof window.renderStation === 'function') window.renderStation(i);
  }

  function bindDrag(cvs) {
    cvs.style.touchAction = 'none';
    cvs.addEventListener('pointerdown', function (e) {
      drag = true; lx = e.clientX; ly = e.clientY; idle = 0;
      cvs.setPointerCapture(e.pointerId);
      cvs.dataset.downAt = performance.now();
      cvs.dataset.moved = '0';
    });
    cvs.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - lx, dy = e.clientY - ly;
      if (Math.abs(dx) + Math.abs(dy) > 3) cvs.dataset.moved = '1';
      ry += dx * .008;
      rx = Math.max(-.15, Math.min(.55, rx + dy * .004));
      lx = e.clientX; ly = e.clientY; idle = 0;
    });
    function up(e) {
      var wasDrag = drag; drag = false; idle = 0;
      if (wasDrag && cvs.dataset.moved !== '1' && performance.now() - (+cvs.dataset.downAt || 0) < 300) {
        pick(e);
      }
    }
    cvs.addEventListener('pointerup', up);
    cvs.addEventListener('pointercancel', function () { drag = false; });
  }

  function pick(e) {
    var THREE = window.THREE, cvs = $('#stageCanvas');
    var r = cvs.getBoundingClientRect();
    var ptr = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top) / r.height) * 2 + 1);
    var ray = new THREE.Raycaster();
    ray.setFromCamera(ptr, camera);
    var hit = ray.intersectObjects(products, true)[0];
    if (hit && hit.object.userData.i !== undefined) select(hit.object.userData.i, true);
  }

  function resize() {
    if (!renderer) return;
    var cvs = $('#stageCanvas'), box = cvs.parentElement;
    var w = box.clientWidth, h = box.clientHeight || 520;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  var t0 = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (!ready) return;
    var t = (now - t0) / 1000;
    var autoBtn = $('#btnAutoRotate');
    var autoOn = autoBtn && /開/.test(autoBtn.textContent);
    if (!drag) { idle += 1 / 60; if (idle > 2.5 || autoOn) ry += .0016; }
    world.rotation.y = ry; world.rotation.x = rx;
    fans.forEach(function (f) { f.rotation.z -= .35; });
    pulses.forEach(function (p) { p.dot.position.copy(p.curve.getPoint((t * .14 + p.off) % 1)); });
    var exEl = $('#explodeRange');
    var exTarget = exEl ? (+exEl.value || 0) / 100 : 0;
    explodeCur += (exTarget - explodeCur) * .08;
    products.forEach(function (p, i) {
      var s = i === sel ? 1.07 : 1;
      p.scale.lerp(new window.THREE.Vector3(s, s, s), .12);
      var sp = spots[i];
      var lift = explodeCur * .9;
      p.position.set(sp[0] * (1 + explodeCur * .35),
        sp[1] + lift * (i % 2 ? .6 : 1) + (i === sel ? Math.sin(t * 2) * .035 + .05 : 0),
        sp[2] * (1 + explodeCur * .35));
    });
    leds.forEach(function (m) {
      m.material.emissiveIntensity = 2.3 + Math.sin(t * 6 + m.position.x * 9) * 1.4;
    });
    renderer.render(scene, camera);
    // 徽章投影（只放編號，不重疊長標籤）
    var cvs = $('#stageCanvas'), box = cvs.parentElement;
    var v = new window.THREE.Vector3();
    products.forEach(function (p, i) {
      v.setFromMatrixPosition(p.matrixWorld); v.y += 1.85; v.project(camera);
      var b = badges[i]; if (!b) return;
      b.style.left = ((v.x * .5 + .5) * box.clientWidth) + 'px';
      b.style.top = ((-v.y * .5 + .5) * box.clientHeight) + 'px';
      b.style.opacity = v.z < 1 ? 1 : 0;
      b.style.pointerEvents = v.z < 1 ? 'auto' : 'none';
    });
  }

  /* 覆寫舊引擎入口（本檔在主程式之後載入、load 事件之前） */
  window.initThreeStage = init;
  window.buildIndustrialModel = function () {};
  window.buildCalloutPins = function () { if (ready) buildBadges(); };
  window.focusOnStation = function (idx) { select(idx); };
  window.applyCameraPreset = function (name) {
    document.querySelectorAll('.preset-btn[data-cam]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.cam === name);
    });
    if (name === 'explode') {
      var r = $('#explodeRange'); if (r && +r.value < 65) { r.value = 80; var v = $('#explodeVal'); if (v) v.textContent = '80%'; }
    } else if (name === 'overview') {
      var r2 = $('#explodeRange'); if (r2) { r2.value = 0; var v2 = $('#explodeVal'); if (v2) v2.textContent = '0%'; }
      ry = .35; rx = .06;
    } else if (name === 'closeup') { ry += .5; }
    else if (name === 'macro') { ry -= .5; }
  };
  window.TM3D_V2 = { select: select, init: init };
})();
