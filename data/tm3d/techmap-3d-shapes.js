/* tech-map 3D v2 造型批次 A：odm / mech / net / psu / thm / conn（共 24 模組）
   P 工具包：P.box / P.cyl / P.led / P.M(alu,darkAlu,black,plastic,pcb,copper,gold,glass,steel,white,accent)
             P.fans（風扇葉片 group，朝 +Z、rotation.z 轉）/ P.label(text,w,h) / P.THREE
   每個造型回傳 THREE.Group，原點在產品中心，寬約 2.2 內，底部約 y=-0.85，高度約 1.6~2.0。 */
(function () {
  var PI = Math.PI;
  function B(P, g, w, h, d, m, x, y, z, rx, ry, rz) {
    var o = P.box(w, h, d, m, x || 0, y || 0, z || 0);
    if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz;
    g.add(o); return o;
  }
  function C(P, g, rt, rb, h, m, x, y, z, rx, ry, rz, seg) {
    var o = P.cyl(rt, rb, h, m, x || 0, y || 0, z || 0, seg || 24);
    if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz;
    g.add(o); return o;
  }
  function LED(P, g, color, x, y, z, r) { var o = P.led(color, x, y, z, r || 0.026); g.add(o); return o; }
  function LAB(P, g, text, w, h, x, y, z, rx, ry, rz) {
    var o = P.label(text, w, h); o.position.set(x, y, z);
    if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz;
    g.add(o); return o;
  }
  /* 兩點之間的直管（水管/銅排支桿/線材） */
  function pipe(P, g, ax, ay, az, bx, by, bz, r, m) {
    var T = P.THREE, a = new T.Vector3(ax, ay, az), b = new T.Vector3(bx, by, bz);
    var dir = b.clone().sub(a), len = dir.length();
    var o = P.cyl(r, r, len, m, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 16);
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize());
    g.add(o); return o;
  }
  /* 彎曲線材/軟管 */
  function hose(P, g, pts, r, m) {
    var T = P.THREE;
    var curve = new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); }));
    var o = new T.Mesh(new T.TubeGeometry(curve, 40, r, 10), m);
    o.castShadow = true; g.add(o); return o;
  }
  /* 風扇：外框環 + 葉片（push 進 P.fans 自動轉，朝 +Z） */
  function fanUnit(P, g, x, y, z, r, frameMat) {
    var T = P.THREE, M = P.M, fan = new T.Group(); fan.position.set(x, y, z);
    B(P, fan, r * 2.15, r * 2.15, 0.07, frameMat || M.black, 0, 0, -0.045);
    var ring = new T.Mesh(new T.TorusGeometry(r, r * 0.13, 12, 40), M.plastic);
    ring.castShadow = true; fan.add(ring);
    var hub = P.cyl(r * 0.34, r * 0.34, 0.09, M.darkAlu, 0, 0, 0.01, 24); hub.rotation.x = PI / 2; fan.add(hub);
    var blades = new T.Group();
    for (var i = 0; i < 9; i++) {
      var pivot = new T.Group(); pivot.rotation.z = i / 9 * PI * 2;
      var bl = P.box(r * 0.34, r * 0.78, 0.018, M.plastic, 0, r * 0.58, 0);
      bl.rotation.z = 0.55; pivot.add(bl); blades.add(pivot);
    }
    blades.position.z = 0.005; fan.add(blades); P.fans.push(blades);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (s) {
      var sc = P.cyl(0.022, 0.022, 0.03, M.steel, s[0] * r * 0.95, s[1] * r * 0.95, 0.0, 12);
      sc.rotation.x = PI / 2; fan.add(sc);
    });
    g.add(fan); return fan;
  }
  /* 前面板散熱孔排 */
  function vents(P, g, x, y, z, n, dx, w, h) {
    for (var i = 0; i < n; i++) B(P, g, w || 0.035, h || 0.16, 0.02, P.M.black, x + i * dx, y, z);
  }
  /* OSFP/QSFP 埠口籠：外框 + 黑口 + 燈 */
  function cage(P, g, x, y, z, w, h, lit) {
    B(P, g, w, h, 0.1, P.M.alu, x, y, z);
    B(P, g, w * 0.78, h * 0.62, 0.04, P.M.black, x, y, z + 0.045);
    B(P, g, w * 0.78, 0.018, 0.02, P.M.darkAlu, x, y, z + 0.06);
    if (lit) LED(P, g, 0x22ff88, x + w * 0.36, y + h * 0.36, z + 0.06, 0.016);
  }
  /* 抽屜把手（前面板 U 形） */
  function handle(P, g, x, y, z, w, m) {
    B(P, g, 0.035, 0.035, 0.1, m || P.M.alu, x - w / 2, y, z + 0.05);
    B(P, g, 0.035, 0.035, 0.1, m || P.M.alu, x + w / 2, y, z + 0.05);
    B(P, g, w + 0.04, 0.045, 0.045, m || P.M.alu, x, y, z + 0.1);
  }
  /* 鰭片散熱器（直立鰭，沿 x 排） */
  function fins(P, g, x, y, z, n, dx, h, d, m) {
    for (var i = 0; i < n; i++) B(P, g, 0.028, h, d, m || P.M.alu, x + i * dx, y, z);
  }
  /* 晶片模組：基板 + 銀蓋 + HBM 小塊 */
  function chipMod(P, g, x, y, z, s, rx) {
    var t = new P.THREE.Group(); t.position.set(x, y, z); if (rx) t.rotation.x = rx; g.add(t);
    B(P, t, s, s * 0.92, 0.05, P.M.pcb, 0, 0, 0);
    B(P, t, s * 0.52, s * 0.52, 0.07, P.M.alu, 0, 0, 0.05);
    B(P, t, s * 0.34, s * 0.34, 0.03, P.M.darkAlu, 0, 0, 0.095);
    [-1, 1].forEach(function (sd) {
      B(P, t, s * 0.16, s * 0.7, 0.06, P.M.black, sd * s * 0.38, 0, 0.045);
      B(P, t, s * 0.16, 0.02, 0.02, P.M.gold, sd * s * 0.38, s * 0.2, 0.08);
    });
    return t;
  }
  /* 電容陣列 */
  function caps(P, g, x, y, z, n, dx, r, h) {
    for (var i = 0; i < n; i++) {
      C(P, g, r, r, h, P.M.darkAlu, x + i * dx, y, z, 0, 0, 0, 18);
      C(P, g, r * 0.98, r * 0.98, 0.015, P.M.alu, x + i * dx, y + h / 2, z, 0, 0, 0, 18);
    }
  }
  /* 展示底座（平板類產品站立用） */
  function stand(P, g, w, y) {
    B(P, g, w, 0.07, 0.62, P.M.darkAlu, 0, y, 0.02);
    B(P, g, 0.08, 0.3, 0.08, P.M.steel, -w / 2 + 0.18, y + 0.16, -0.14, 0.35);
    B(P, g, 0.08, 0.3, 0.08, P.M.steel, w / 2 - 0.18, y + 0.16, -0.14, 0.35);
  }

  window.TM3D_SHAPES = window.TM3D_SHAPES || {};
  Object.assign(window.TM3D_SHAPES, {

    /* ============ odm 伺服器整機 ============ */
    /* L11 整機櫃：42U 櫃體 + 運算/交換托盤排 + 電源架 + 側邊分歧管 */
    odmRack: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, y;
      B(P, g, 1.34, 1.92, 0.92, M.black, 0, 0.11, -0.06);                 // 櫃體
      B(P, g, 0.07, 1.96, 0.07, M.darkAlu, -0.68, 0.11, 0.42);            // 四柱
      B(P, g, 0.07, 1.96, 0.07, M.darkAlu, 0.68, 0.11, 0.42);
      B(P, g, 1.44, 0.08, 1.0, M.darkAlu, 0, 1.1, -0.02);                 // 櫃頂
      B(P, g, 1.44, 0.1, 1.0, M.darkAlu, 0, -0.82, -0.02);                // 底座
      [-0.55, 0.55].forEach(function (x) { [-0.38, 0.34].forEach(function (z) { C(P, g, 0.075, 0.075, 0.06, M.plastic, x, -0.84, z, 0, 0, PI / 2, 20); }); });
      for (i = 0; i < 9; i++) {                                           // 運算托盤（上半）
        y = 0.92 - i * 0.105;
        B(P, g, 1.22, 0.085, 0.05, i % 3 === 2 ? M.plastic : M.alu, -0.04, y, 0.43);
        vents(P, g, -0.52, y, 0.465, 7, 0.075, 0.03, 0.05);
        LED(P, g, i % 4 === 3 ? 0xffb020 : 0x22ff88, 0.42, y, 0.465, 0.018);
        B(P, g, 0.1, 0.03, 0.03, M.accent, 0.28, y, 0.46);
      }
      for (i = 0; i < 3; i++) {                                           // NVLink 交換托盤
        y = -0.06 - i * 0.12;
        B(P, g, 1.22, 0.1, 0.05, M.darkAlu, -0.04, y, 0.43);
        for (var j = 0; j < 6; j++) cage(P, g, -0.48 + j * 0.17, y, 0.45, 0.13, 0.07, j % 2 === 0);
      }
      for (i = 0; i < 4; i++) {                                           // 電源架模組（下層）
        var x = -0.48 + i * 0.29;
        B(P, g, 0.25, 0.3, 0.06, M.plastic, x, -0.58, 0.43);
        handle(P, g, x, -0.52, 0.46, 0.13);
        LED(P, g, 0x22ff88, x - 0.07, -0.68, 0.47, 0.018);
      }
      C(P, g, 0.045, 0.045, 1.7, M.steel, 0.6, 0.12, 0.47, 0, 0, 0, 18);  // 分歧管
      for (i = 0; i < 6; i++) C(P, g, 0.032, 0.032, 0.12, M.copper, 0.53, 0.78 - i * 0.27, 0.47, 0, 0, PI / 2, 14);
      LAB(P, g, 'L11 RACK', 0.62, 0.16, -0.28, 1.1, 0.49);
      return g;
    },
    /* L10 液冷運算托盤：抽出式托盤 + 雙 CPU/GPU 冷板 + 水管 + 後盲插面板 */
    odmTray: function (P) {
      var M = P.M, g = new P.THREE.Group();
      B(P, g, 2.05, 1.05, 0.08, M.darkAlu, 0, 0.32, -0.52);               // 後方盲插背板
      for (var i = 0; i < 5; i++) cage(P, g, -0.72 + i * 0.36, 0.62, -0.46, 0.26, 0.16, true);
      C(P, g, 0.05, 0.05, 1.9, M.steel, 0, 0.08, -0.46, 0, 0, PI / 2, 18); // 背板水管
      [-0.7, -0.25, 0.25, 0.7].forEach(function (x) { C(P, g, 0.04, 0.04, 0.14, M.copper, x, 0.08, -0.38, PI / 2, 0, 0, 14); });
      var tray = new P.THREE.Group(); tray.position.set(0, -0.38, 0.12); tray.rotation.x = 0.1; g.add(tray);
      B(P, tray, 2.1, 0.07, 1.25, M.alu, 0, 0, 0);                        // 托盤底
      B(P, tray, 0.06, 0.34, 1.25, M.darkAlu, -1.03, 0.17, 0);            // 側牆
      B(P, tray, 0.06, 0.34, 1.25, M.darkAlu, 1.03, 0.17, 0);
      B(P, tray, 2.1, 0.42, 0.07, M.black, 0, 0.2, 0.63);                 // 前面板
      LAB(P, tray, 'L10 TRAY', 0.66, 0.18, -0.6, 0.22, 0.675);
      for (i = 0; i < 4; i++) cage(P, tray, 0.18 + i * 0.24, 0.26, 0.66, 0.18, 0.13, i % 2 === 0);
      LED(P, tray, 0x22ff88, 0.92, 0.08, 0.675, 0.022);
      handle(P, tray, -0.82, 0.08, 0.66, 0.2);
      B(P, tray, 1.9, 0.04, 1.05, M.pcb, 0, 0.06, -0.02);                 // 主板
      [-0.62, 0.62].forEach(function (x) {                                // CPU 冷板
        B(P, tray, 0.42, 0.1, 0.42, M.copper, x, 0.14, 0.28);
        fins(P, tray, x - 0.16, 0.22, 0.28, 9, 0.04, 0.07, 0.36, M.copper);
      });
      [-0.62, -0.21, 0.21, 0.62].forEach(function (x) {                   // GPU 冷板
        B(P, tray, 0.34, 0.09, 0.34, M.alu, x, 0.13, -0.28);
        B(P, tray, 0.2, 0.04, 0.2, M.darkAlu, x, 0.19, -0.28);
      });
      hose(P, tray, [[-0.62, 0.24, 0.28], [-0.3, 0.34, 0.02], [-0.21, 0.22, -0.28]], 0.032, M.plastic);
      hose(P, tray, [[0.62, 0.24, 0.28], [0.3, 0.34, 0.02], [0.21, 0.22, -0.28]], 0.032, M.plastic);
      hose(P, tray, [[-0.62, 0.2, -0.28], [-0.85, 0.3, -0.55], [-0.7, 0.42, -0.72]], 0.036, M.black);
      hose(P, tray, [[0.62, 0.2, -0.28], [0.85, 0.3, -0.55], [0.7, 0.42, -0.72]], 0.036, M.black);
      caps(P, tray, -0.9, 0.14, 0.42, 5, 0.11, 0.035, 0.12);
      B(P, g, 0.07, 0.5, 0.9, M.steel, -1.04, -0.55, 0.05);               // 滑軌
      B(P, g, 0.07, 0.5, 0.9, M.steel, 1.04, -0.55, 0.05);
      stand(P, g, 1.9, -0.85);
      return g;
    },
    /* L6 GPU 主板（UBB）：直立大板 + 8 顆 GPU 模組 + NVLink 銅橋 + 金手指 */
    odmBaseboard: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      var board = new P.THREE.Group(); board.position.set(0, 0.08, -0.05); board.rotation.x = -0.1; g.add(board);
      B(P, board, 2.05, 1.5, 0.07, M.pcb, 0, 0, 0);
      B(P, board, 2.05, 0.06, 0.09, M.darkAlu, 0, 0.78, 0);
      for (j = 0; j < 2; j++) for (i = 0; i < 4; i++)
        chipMod(P, board, -0.72 + i * 0.48, 0.34 - j * 0.62, 0.06, 0.42);
      for (i = 0; i < 3; i++) B(P, board, 0.4, 0.05, 0.03, M.copper, -0.48 + i * 0.48, 0.34, 0.16); // NVLink 橋
      for (i = 0; i < 3; i++) B(P, board, 0.4, 0.05, 0.03, M.copper, -0.48 + i * 0.48, -0.28, 0.16);
      caps(P, board, -0.88, 0.68, 0.1, 8, 0.13, 0.032, 0.1);
      for (i = 0; i < 14; i++) B(P, board, 0.07, 0.14, 0.03, M.gold, -0.85 + i * 0.13, -0.8, 0.02); // 金手指
      B(P, board, 0.3, 0.18, 0.12, M.black, 0.82, -0.55, 0.08);           // 電源座
      LED(P, board, 0xa78bfa, 0.82, -0.38, 0.12, 0.024);
      LAB(P, board, 'UBB · L6', 0.6, 0.16, -0.62, -0.56, 0.06);
      stand(P, g, 1.9, -0.85);
      return g;
    },
    /* 企業/儲存機架：JBOD 硬碟抽屜陣列 + 一顆抽出的硬碟 */
    odmStorage: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      B(P, g, 1.9, 0.42, 0.95, M.darkAlu, 0, 0.72, -0.05);                // 上層品牌伺服器
      B(P, g, 1.92, 0.38, 0.06, M.black, 0, 0.72, 0.44);
      LAB(P, g, 'AI SERVER', 0.72, 0.2, -0.5, 0.74, 0.48);
      for (i = 0; i < 3; i++) cage(P, g, 0.35 + i * 0.26, 0.74, 0.46, 0.2, 0.14, true);
      vents(P, g, -0.85, 0.56, 0.48, 10, 0.09, 0.04, 0.06);
      B(P, g, 1.9, 1.15, 0.95, M.black, 0, -0.12, -0.05);                 // JBOD 櫃
      for (j = 0; j < 4; j++) for (i = 0; i < 4; i++) {                  // 硬碟抽屜 4x4
        var x = -0.68 + i * 0.45, y = 0.28 - j * 0.27;
        if (j === 3 && i === 1) continue;                                 // 抽出那格留空
        B(P, g, 0.4, 0.23, 0.05, M.plastic, x, y, 0.44);
        B(P, g, 0.3, 0.035, 0.03, M.alu, x, y - 0.05, 0.48);
        LED(P, g, (i + j) % 5 === 4 ? 0xffb020 : 0x22ff88, x + 0.14, y + 0.06, 0.475, 0.017);
        vents(P, g, x - 0.13, y + 0.05, 0.47, 4, 0.06, 0.028, 0.07);
      }
      B(P, g, 0.4, 0.23, 0.05, M.black, -0.23, -0.53, 0.44);              // 空槽
      var drv = new P.THREE.Group(); drv.position.set(-0.23, -0.62, 0.72); drv.rotation.x = 0.35; g.add(drv);
      B(P, drv, 0.38, 0.2, 0.62, M.alu, 0, 0, 0);                         // 抽出的硬碟
      B(P, drv, 0.34, 0.03, 0.5, M.darkAlu, 0, 0.11, 0);
      C(P, drv, 0.11, 0.11, 0.03, M.steel, 0, 0.13, -0.05, 0, 0, 0, 28); // 碟片軸心
      LAB(P, drv, 'HDD', 0.24, 0.1, 0, 0.02, 0.32);
      B(P, g, 1.98, 0.09, 1.02, M.darkAlu, 0, -0.78, -0.03);
      [-0.8, 0.8].forEach(function (x) { C(P, g, 0.07, 0.07, 0.06, M.plastic, x, -0.83, 0.3, 0, 0, PI / 2, 18); });
      LAB(P, g, 'JBOD', 0.5, 0.15, 0.62, 0.44, 0.48);
      return g;
    },

    /* ============ mech 機殼導軌 ============ */
    /* 三節式滑軌：一對滑軌三段抽出 + 鋼珠 + 安裝耳 + 托盤邊 */
    mechRail: function (P) {
      var M = P.M, g = new P.THREE.Group();
      [0.42, -0.28].forEach(function (y, k) {
        var z = k === 0 ? 0.18 : -0.22;
        B(P, g, 1.15, 0.2, 0.06, M.darkAlu, -0.45, y, z);                 // 外軌
        B(P, g, 1.05, 0.15, 0.05, M.steel, 0.02, y, z + 0.07);            // 中軌
        B(P, g, 0.95, 0.11, 0.05, M.alu, 0.48, y, z + 0.13);              // 內軌
        B(P, g, 0.9, 0.03, 0.02, M.black, -0.45, y, z + 0.04);            // 溝槽
        for (var i = 0; i < 9; i++) {                                     // 鋼珠
          var s = new P.THREE.Mesh(new P.THREE.SphereGeometry(0.028, 12, 12), M.steel);
          s.position.set(-0.85 + i * 0.11, y - 0.055, z + 0.075); s.castShadow = true; g.add(s);
        }
        B(P, g, 0.08, 0.34, 0.22, M.darkAlu, -1.05, y, z);                // 機櫃安裝耳
        B(P, g, 0.05, 0.16, 0.16, M.accent, 0.98, y, z + 0.13);           // 鎖扣
        [-0.8, -0.1, 0.6].forEach(function (x) { C(P, g, 0.032, 0.032, 0.03, M.steel, x, y + 0.05, z + 0.16, PI / 2, 0, 0, 14); });
      });
      B(P, g, 1.5, 0.05, 0.75, M.plastic, 0.25, 0.68, -0.02);             // 上方托盤邊（示意承重）
      B(P, g, 1.5, 0.16, 0.05, M.black, 0.25, 0.6, 0.36);
      LAB(P, g, '150kg RAIL', 0.78, 0.2, -0.35, 0.62, 0.4);
      B(P, g, 0.07, 0.55, 0.07, M.steel, -0.85, -0.62, 0.1);
      B(P, g, 0.07, 0.55, 0.07, M.steel, 0.85, -0.62, -0.1);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* AI 伺服器機殼：開蓋機箱 + 內部隔板/走線槽 + 上蓋半掀 */
    mechChassis: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 2.1, 0.07, 1.25, M.darkAlu, 0, -0.55, 0);                   // 底板
      B(P, g, 0.06, 0.62, 1.25, M.alu, -1.03, -0.24, 0);                  // 側牆
      B(P, g, 0.06, 0.62, 1.25, M.alu, 1.03, -0.24, 0);
      B(P, g, 2.1, 0.62, 0.06, M.black, 0, -0.24, 0.62);                  // 前面板
      B(P, g, 2.1, 0.62, 0.06, M.darkAlu, 0, -0.24, -0.62);               // 後面板
      LAB(P, g, '2U CHASSIS', 0.78, 0.2, -0.55, -0.14, 0.66);
      vents(P, g, 0.05, -0.14, 0.66, 9, 0.1, 0.045, 0.24);
      for (i = 0; i < 3; i++) cage(P, g, -0.75 + i * 0.3, -0.42, 0.64, 0.22, 0.13, true);
      LED(P, g, 0x22ff88, 0.92, -0.42, 0.66, 0.022);
      B(P, g, 0.05, 0.4, 1.05, M.steel, -0.25, -0.32, 0);                 // 內部隔板
      B(P, g, 0.5, 0.12, 1.05, M.plastic, 0.62, -0.45, 0);                // 水冷走線槽
      hose(P, g, [[0.62, -0.36, 0.45], [0.55, -0.28, 0], [0.62, -0.36, -0.45]], 0.04, M.black);
      B(P, g, 0.62, 0.3, 0.7, M.pcb, -0.65, -0.36, -0.1);                 // 背板支撐座
      for (i = 0; i < 4; i++) B(P, g, 0.09, 0.22, 0.5, M.black, -0.88 + i * 0.16, -0.16, -0.1);
      var lid = new P.THREE.Group(); lid.position.set(0, 0.58, -0.3); lid.rotation.x = -0.42; g.add(lid);
      pipe(P, g, -0.9, 0.05, -0.55, -0.9, 0.72, -0.52, 0.025, M.steel); // 上蓋支撐桿
      pipe(P, g, 0.9, 0.05, -0.55, 0.9, 0.72, -0.52, 0.025, M.steel);
      B(P, lid, 2.08, 0.05, 1.22, M.alu, 0, 0, 0);                        // 半掀上蓋
      for (i = 0; i < 8; i++) B(P, lid, 0.06, 0.02, 0.9, M.darkAlu, -0.85 + i * 0.24, 0.035, 0); // 沖壓補強肋
      LAB(P, lid, 'EMI SHIELD', 0.7, 0.18, 0.45, 0.04, 0.3, -PI / 2);
      [[-0.95, 0.55], [0.95, 0.55], [-0.95, -0.55], [0.95, -0.55]].forEach(function (p) {
        C(P, g, 0.035, 0.035, 0.04, M.steel, p[0], 0.09, p[1], 0, 0, 0, 14);
      });
      B(P, g, 0.14, 0.5, 0.8, M.darkAlu, -1.02, -0.24, 0.2);              // 機架耳
      B(P, g, 0.14, 0.5, 0.8, M.darkAlu, 1.02, -0.24, 0.2);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* ORv3 機櫃骨架 + Sidecar：鋼構框架 + 側櫃散熱鰭/風扇 + 分歧管 */
    mechRackSidecar: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      [[-0.95, 0.38], [-0.25, 0.38], [-0.95, -0.42], [-0.25, -0.42]].forEach(function (p) {
        B(P, g, 0.09, 1.95, 0.09, M.steel, p[0], 0.12, p[1]);             // 骨架四柱
      });
      [1.06, 0.12, -0.82].forEach(function (y) {
        B(P, g, 0.8, 0.08, 0.08, M.steel, -0.6, y, 0.38);
        B(P, g, 0.8, 0.08, 0.08, M.steel, -0.6, y, -0.42);
        B(P, g, 0.08, 0.08, 0.88, M.steel, -0.95, y, -0.02);
        B(P, g, 0.08, 0.08, 0.88, M.steel, -0.25, y, -0.02);
      });
      for (i = 0; i < 6; i++) {                                           // 骨架內托盤滑軌層
        var y = 0.82 - i * 0.28;
        B(P, g, 0.05, 0.06, 0.8, M.darkAlu, -0.9, y, -0.02);
        B(P, g, 0.05, 0.06, 0.8, M.darkAlu, -0.3, y, -0.02);
        if (i % 2 === 0) B(P, g, 0.62, 0.16, 0.72, M.plastic, -0.6, y + 0.1, -0.02);
      }
      B(P, g, 0.78, 1.95, 0.92, M.black, 0.62, 0.12, -0.02);              // Sidecar 側櫃
      B(P, g, 0.8, 0.08, 0.96, M.darkAlu, 0.62, 1.13, -0.02);
      fins(P, g, 0.32, 0.62, 0.46, 11, 0.06, 0.85, 0.04, M.alu);          // 水對氣散熱鰭
      fanUnit(P, g, 0.45, -0.38, 0.47, 0.19);
      fanUnit(P, g, 0.82, -0.38, 0.47, 0.19);
      LAB(P, g, 'SIDECAR', 0.56, 0.15, 0.62, 1.0, 0.49);
      LED(P, g, 0x38bdf8, 0.3, -0.72, 0.46, 0.024);
      C(P, g, 0.045, 0.045, 1.6, M.steel, 0.12, 0.1, 0.4, 0, 0, 0, 18);   // 分歧管
      for (i = 0; i < 5; i++) pipe(P, g, 0.12, 0.72 - i * 0.32, 0.4, -0.28, 0.72 - i * 0.32, 0.36, 0.028, M.copper);
      hose(P, g, [[0.12, -0.68, 0.4], [0.3, -0.8, 0.45], [0.5, -0.72, 0.44]], 0.04, M.black);
      B(P, g, 2.1, 0.1, 1.05, M.darkAlu, 0, -0.85, -0.02);                 // 防震底座
      return g;
    },
    /* 盲插導引 + 鈑金沖壓件：EMI 遮蔽罩、浮動導引銷、UQD 快接頭、折彎支架 */
    mechStamp: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      var plate = new P.THREE.Group(); plate.position.set(-0.35, 0.15, -0.25); plate.rotation.x = -0.12; g.add(plate);
      B(P, plate, 1.25, 1.35, 0.05, M.alu, 0, 0, 0);                      // EMI 遮蔽罩
      for (j = 0; j < 7; j++) for (i = 0; i < 7; i++)
        C(P, plate, 0.026, 0.026, 0.02, M.black, -0.48 + i * 0.16, -0.48 + j * 0.16, 0.035, PI / 2, 0, 0, 12); // 沖孔
      B(P, plate, 1.25, 0.08, 0.18, M.darkAlu, 0, 0.7, 0.06);             // 折邊
      B(P, plate, 0.08, 1.35, 0.18, M.darkAlu, -0.66, 0, 0.06);
      LAB(P, plate, 'EMI COVER', 0.62, 0.16, 0, -0.78, 0.05);
      [[0.48, 0.45], [0.48, -0.05], [0.88, 0.45], [0.88, -0.05]].forEach(function (p) { // 浮動導引銷
        C(P, g, 0.055, 0.055, 0.12, M.darkAlu, p[0], p[1], 0.05, PI / 2, 0, 0, 18);
        C(P, g, 0.012, 0.042, 0.34, M.steel, p[0], p[1], 0.28, PI / 2, 0, 0, 18);
        C(P, g, 0.07, 0.07, 0.04, M.copper, p[0], p[1], -0.02, PI / 2, 0, 0, 18);
      });
      B(P, g, 0.72, 0.95, 0.07, M.steel, 0.68, 0.2, -0.08);               // 導引背板
      [0.68].forEach(function (x) {
        C(P, g, 0.11, 0.11, 0.22, M.steel, x, -0.48, 0.12, PI / 2, 0, 0, 22);  // UQD 快接頭
        C(P, g, 0.085, 0.085, 0.1, M.copper, x, -0.48, 0.26, PI / 2, 0, 0, 22);
        C(P, g, 0.05, 0.05, 0.12, M.black, x, -0.48, 0.34, PI / 2, 0, 0, 16);
      });
      B(P, g, 0.55, 0.05, 0.4, M.alu, -0.72, -0.62, 0.25);                // L 形折彎支架
      B(P, g, 0.55, 0.42, 0.05, M.alu, -0.72, -0.42, 0.06);
      B(P, g, 0.4, 0.05, 0.3, M.darkAlu, 0.05, -0.66, 0.3, 0, 0.4);
      B(P, g, 0.4, 0.3, 0.05, M.darkAlu, -0.12, -0.5, 0.2, 0, 0.4);
      [[-0.88, -0.6], [-0.56, -0.6], [0.45, 0.62], [0.92, 0.62]].forEach(function (p) {
        C(P, g, 0.035, 0.035, 0.04, M.steel, p[0], p[1], 0.3, PI / 2, 0, 0, 6); // 六角螺絲
      });
      LAB(P, g, 'GUIDE PIN', 0.6, 0.16, 0.68, 0.82, 0.02);
      stand(P, g, 2.0, -0.85);
      return g;
    },

    /* ============ net 網通 ============ */
    /* 800G/1.6T OSFP 埠口陣列：雙層交換器前面板 + 插著模組與光纖 */
    netPorts: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      [0.42, -0.28].forEach(function (y, row) {
        B(P, g, 2.15, 0.58, 0.95, row ? M.black : M.darkAlu, 0, y, -0.12);
        B(P, g, 2.17, 0.54, 0.06, M.black, 0, y, 0.38);
        for (i = 0; i < 8; i++) cage(P, g, -0.82 + i * 0.235, y + 0.1, 0.42, 0.2, 0.17, i % 2 === 0);
        for (i = 0; i < 8; i++) cage(P, g, -0.82 + i * 0.235, y - 0.14, 0.42, 0.2, 0.17, i % 2 === 1);
        vents(P, g, -0.9, y + 0.24, 0.42, 12, 0.09, 0.04, 0.05);
        LED(P, g, 0x22ff88, 0.98, y + 0.18, 0.43, 0.02);
      });
      LAB(P, g, '800G OSFP ×64', 0.85, 0.2, -0.5, 0.85, 0.3, -0.5);
      [-0.59, 0.12, 0.59].forEach(function (x, k) {                       // 插入的光模組 + 光纖
        B(P, g, 0.17, 0.13, 0.3, M.alu, x, 0.52, 0.58);
        B(P, g, 0.1, 0.05, 0.06, M.accent, x, 0.58, 0.74);
        hose(P, g, [[x, 0.48, 0.74], [x + 0.1, 0.1, 0.95], [x - 0.05, -0.55, 0.85], [x + 0.15, -0.82, 0.6]], 0.026, k === 1 ? M.accent : M.plastic);
      });
      B(P, g, 0.14, 0.5, 0.7, M.alu, -1.02, 0.42, 0.05);                  // 機架耳
      B(P, g, 0.14, 0.5, 0.7, M.alu, 1.02, 0.42, 0.05);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* 交換器核心：開蓋機箱 + 中央 ASIC 銅散熱器熱管 + 前排埠 + 後風扇 */
    netSwitchCore: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 2.1, 0.08, 1.3, M.darkAlu, 0, -0.5, 0);                     // 機箱底
      B(P, g, 0.06, 0.5, 1.3, M.alu, -1.03, -0.26, 0);
      B(P, g, 0.06, 0.5, 1.3, M.alu, 1.03, -0.26, 0);
      B(P, g, 2.1, 0.5, 0.06, M.black, 0, -0.26, 0.65);                   // 前面板
      for (i = 0; i < 8; i++) cage(P, g, -0.82 + i * 0.235, -0.18, 0.69, 0.2, 0.16, i % 2 === 0);
      LAB(P, g, '51.2T SWITCH', 0.85, 0.2, -0.45, -0.42, 0.69);
      LED(P, g, 0x22ff88, 0.9, -0.42, 0.69, 0.022);
      B(P, g, 1.95, 0.05, 1.1, M.pcb, 0, -0.42, -0.02);                   // 主板
      B(P, g, 0.78, 0.09, 0.78, M.copper, 0, -0.2, -0.18);                // ASIC 銅均熱板
      fins(P, g, -0.34, 0.02, -0.18, 13, 0.057, 0.36, 0.72, M.copper);   // 純銅鰭片塔
      [-0.28, 0, 0.28].forEach(function (x) {                             // 熱管
        pipe(P, g, x, -0.24, 0.28, x, 0.12, -0.18, 0.032, M.copper);
        pipe(P, g, x, 0.12, -0.18, x * 1.8, -0.3, -0.5, 0.032, M.copper);
      });
      LAB(P, g, 'TOMAHAWK', 0.62, 0.16, 0, 0.34, 0.22, -0.45);
      [-0.72, 0.72].forEach(function (x) {                                // 兩側記憶體/電源模組
        B(P, g, 0.42, 0.16, 0.6, M.black, x, -0.3, -0.15);
        fins(P, g, x - 0.16, -0.16, -0.15, 7, 0.055, 0.14, 0.52, M.alu);
      });
      caps(P, g, -0.85, -0.3, 0.38, 6, 0.12, 0.038, 0.16);
      caps(P, g, 0.35, -0.3, 0.38, 5, 0.12, 0.038, 0.16);
      fanUnit(P, g, -0.62, 0.48, -0.55, 0.24);                            // 後排熱插拔風扇（抬高展示）
      fanUnit(P, g, 0.0, 0.48, -0.55, 0.24);
      fanUnit(P, g, 0.62, 0.48, -0.55, 0.24);
      B(P, g, 1.9, 0.07, 0.1, M.darkAlu, 0, 0.18, -0.55);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* 交換器主板：直立 PCB + 交換晶片 + OSFP 籠排 + Wi-Fi 天線/PON */
    netMainboard: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      var board = new P.THREE.Group(); board.position.set(0, 0.05, -0.08); board.rotation.x = -0.08; g.add(board);
      B(P, board, 2.05, 1.45, 0.06, M.pcb, 0, 0, 0);
      for (i = 0; i < 7; i++) B(P, board, 1.8, 0.018, 0.015, M.gold, 0, -0.55 + i * 0.18, 0.04); // 高速走線
      chipMod(P, board, -0.35, 0.28, 0.06, 0.62);
      B(P, board, 0.5, 0.34, 0.1, M.alu, 0.45, 0.42, 0.07);               // 射頻模組罩
      LAB(P, board, 'Wi-Fi 7', 0.42, 0.13, 0.45, 0.42, 0.13);
      [-0.15, 0.15].forEach(function (dx) {                               // 天線
        pipe(P, board, 0.45 + dx, 0.6, 0.05, 0.45 + dx * 2.2, 1.02, 0.02, 0.03, M.black);
        C(P, board, 0.045, 0.045, 0.1, M.plastic, 0.45 + dx * 2.2, 1.05, 0.02, 0, 0, dx > 0 ? -0.3 : 0.3, 14);
      });
      for (i = 0; i < 6; i++) cage(P, board, -0.78 + i * 0.27, -0.52, 0.08, 0.22, 0.17, i % 2 === 0); // OSFP 籠
      for (i = 0; i < 4; i++) B(P, board, 0.34, 0.09, 0.08, M.black, 0.68, 0.05 - i * 0.17, 0.06);   // DDR 槽
      caps(P, board, -0.9, 0.62, 0.08, 5, 0.13, 0.034, 0.12);
      B(P, board, 0.22, 0.22, 0.14, M.white, 0.88, -0.55, 0.08);          // PON 光纖座
      C(P, board, 0.05, 0.05, 0.1, M.plastic, 0.88, -0.55, 0.18, PI / 2, 0, 0, 16);
      LED(P, board, 0x38bdf8, 0.88, -0.36, 0.1, 0.022);
      LAB(P, board, 'M8 PCB · 224G', 0.78, 0.18, -0.5, 0.68, 0.05);
      stand(P, g, 1.9, -0.85);
      return g;
    },
    /* 企業資安/EMC：防火牆 + 冗餘風扇電源模組 + EMC 屏蔽測試箱 */
    netEdgeEmc: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 1.55, 1.5, 0.75, M.darkAlu, 0.28, 0.18, -0.38);             // EMC 屏蔽箱（後）
      B(P, g, 1.3, 1.15, 0.05, M.alu, 0.28, 0.24, 0.0);
      B(P, g, 0.72, 0.62, 0.04, M.glass, 0.1, 0.42, 0.04);                // 觀察窗
      for (i = 0; i < 6; i++) B(P, g, 0.66, 0.02, 0.02, M.steel, 0.1, 0.18 + i * 0.1, 0.07); // 屏蔽網
      LAB(P, g, 'EMC TEST', 0.58, 0.16, 0.62, 0.78, 0.04);
      LED(P, g, 0xffb020, 0.82, 0.45, 0.05, 0.026);
      C(P, g, 0.035, 0.035, 0.16, M.steel, 0.82, 0.18, 0.06, PI / 2, 0, 0, 14); // 門把
      B(P, g, 2.05, 0.5, 0.85, M.black, 0, -0.52, 0.28);                  // 防火牆本體（前下）
      B(P, g, 2.07, 0.46, 0.06, M.plastic, 0, -0.52, 0.72);
      LAB(P, g, 'SD-WAN UTM', 0.72, 0.19, -0.58, -0.44, 0.76);
      for (i = 0; i < 6; i++) cage(P, g, 0.02 + i * 0.17, -0.46, 0.75, 0.14, 0.15, i % 2 === 0);
      vents(P, g, -0.9, -0.66, 0.76, 8, 0.1, 0.04, 0.08);
      fanUnit(P, g, -0.78, -0.05, 0.55, 0.2);                             // 熱插拔風扇模組
      B(P, g, 0.52, 0.42, 0.5, M.plastic, -0.35, -0.06, 0.42);            // 冗餘電源模組
      handle(P, g, -0.35, 0.02, 0.68, 0.24);
      LED(P, g, 0x22ff88, -0.52, -0.18, 0.68, 0.02);
      LAB(P, g, 'PSU N+1', 0.44, 0.13, -0.35, -0.2, 0.68);
      hose(P, g, [[0.7, -0.35, 0.7], [0.95, -0.05, 0.55], [0.85, 0.3, 0.15]], 0.03, M.accent); // 連接線
      stand(P, g, 2.0, -0.85);
      return g;
    },

    /* ============ psu 機櫃電源 BBU ============ */
    /* 機櫃電源架：6 顆整流器模組 + 把手/風扇孔 + 上方銅排 */
    psuShelf: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      B(P, g, 2.1, 1.35, 0.8, M.black, 0, -0.08, -0.18);                  // 電源架櫃體
      B(P, g, 2.14, 0.09, 0.86, M.darkAlu, 0, 0.64, -0.16);
      for (j = 0; j < 2; j++) for (i = 0; i < 3; i++) {                  // 6 顆 PSU 模組
        var x = -0.66 + i * 0.66, y = 0.28 - j * 0.62;
        B(P, g, 0.58, 0.54, 0.07, M.plastic, x, y, 0.24);
        var ring = new P.THREE.Mesh(new P.THREE.TorusGeometry(0.13, 0.022, 10, 32), M.darkAlu);
        ring.position.set(x - 0.12, y + 0.08, 0.29); ring.castShadow = true; g.add(ring); // 風扇孔環
        C(P, g, 0.05, 0.05, 0.04, M.black, x - 0.12, y + 0.08, 0.29, PI / 2, 0, 0, 18);
        vents(P, g, x + 0.06, y + 0.08, 0.285, 3, 0.07, 0.035, 0.2);
        handle(P, g, x, y - 0.17, 0.28, 0.26);
        LED(P, g, (i + j) % 4 === 3 ? 0xffb020 : 0x22ff88, x + 0.2, y - 0.17, 0.3, 0.02);
      }
      LAB(P, g, '110kW SHELF', 0.85, 0.2, -0.45, 0.82, 0.18, -0.35);
      B(P, g, 1.9, 0.07, 0.16, M.copper, 0, 0.78, -0.3);                  // 輸出銅排
      B(P, g, 1.9, 0.07, 0.16, M.alu, 0, 0.78, -0.05);
      for (i = 0; i < 6; i++) C(P, g, 0.035, 0.035, 0.12, M.steel, -0.8 + i * 0.32, 0.78, -0.17, 0, 0, 0, 14);
      hose(P, g, [[-0.85, 0.72, -0.3], [-1.0, 0.3, -0.45], [-0.9, -0.5, -0.5]], 0.045, M.black); // 輸入電纜
      hose(P, g, [[0.85, 0.72, -0.05], [1.0, 0.3, -0.3], [0.9, -0.5, -0.5]], 0.045, M.accent);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* BBU 備援抽屜：抽屜拉出露出 21700 電芯陣列 + BMS 板 */
    psuBbu: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      B(P, g, 2.0, 0.95, 0.7, M.black, 0, 0.42, -0.42);                   // 機櫃上半（BBU 槽位）
      B(P, g, 1.8, 0.7, 0.06, M.darkAlu, 0, 0.42, -0.05);
      LAB(P, g, 'BBU SHELF', 0.7, 0.18, -0.5, 0.62, -0.01);
      for (i = 0; i < 4; i++) LED(P, g, 0x22ff88, 0.35 + i * 0.16, 0.62, -0.01, 0.02);
      vents(P, g, -0.8, 0.25, -0.01, 12, 0.13, 0.05, 0.14);
      var dr = new P.THREE.Group(); dr.position.set(0, -0.42, 0.28); dr.rotation.x = 0.06; g.add(dr);
      B(P, dr, 1.95, 0.08, 1.05, M.darkAlu, 0, -0.18, 0);                 // 抽屜底
      B(P, dr, 0.06, 0.42, 1.05, M.alu, -0.96, 0.02, 0);
      B(P, dr, 0.06, 0.42, 1.05, M.alu, 0.96, 0.02, 0);
      B(P, dr, 1.95, 0.48, 0.07, M.plastic, 0, 0.04, 0.54);               // 抽屜面板
      LAB(P, dr, 'BBU · BMS', 0.68, 0.18, -0.55, 0.12, 0.585);
      handle(P, dr, 0.55, 0.1, 0.58, 0.34);
      for (i = 0; i < 5; i++) B(P, dr, 0.09, 0.05, 0.03, i < 4 ? M.accent : M.black, -0.75 + i * 0.13, -0.08, 0.585); // 電量條
      for (j = 0; j < 4; j++) for (i = 0; i < 9; i++) {                  // 21700 電芯陣列
        var x = -0.8 + i * 0.2, z = -0.36 + j * 0.24;
        C(P, dr, 0.075, 0.075, 0.34, (i + j) % 3 ? M.darkAlu : M.accent, x, 0.02, z, 0, 0, 0, 18);
        C(P, dr, 0.04, 0.04, 0.03, M.steel, x, 0.2, z, 0, 0, 0, 14);
      }
      B(P, dr, 1.7, 0.03, 0.16, M.copper, 0, 0.24, -0.36);                // 鎳片匯流排
      B(P, dr, 1.7, 0.03, 0.16, M.copper, 0, 0.24, 0.36);
      B(P, dr, 0.5, 0.05, 0.7, M.pcb, 0.68, 0.26, 0);                     // BMS 板
      chipMod(P, dr, 0.68, 0.32, 0, 0.26, -PI / 2);
      hose(P, dr, [[0.45, 0.26, -0.3], [0.2, 0.36, -0.45], [-0.2, 0.3, -0.55]], 0.04, M.accent);
      hose(P, dr, [[0.45, 0.26, 0.3], [0.15, 0.34, 0.48], [-0.3, 0.28, 0.5]], 0.04, M.black);
      stand(P, g, 2.0, -0.85);
      return g;
    },
    /* 800V HVDC 銅排：雙直立鍍銀銅排 + 絕緣子 + 分接盲插端子 + 粗電纜 */
    psuBusbar: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 0.85, 1.9, 0.1, M.plastic, -0.42, 0.12, -0.32);             // 絕緣背板
      B(P, g, 0.24, 1.85, 0.07, M.copper, -0.62, 0.12, -0.2);             // 正極銅排
      B(P, g, 0.24, 1.85, 0.07, M.alu, -0.22, 0.12, -0.2);                // 負極鍍銀排
      LAB(P, g, '800V HVDC', 0.72, 0.18, -0.42, 0.92, -0.15);
      LED(P, g, 0xff4444, -0.62, 0.72, -0.15, 0.026);
      LED(P, g, 0x38bdf8, -0.22, 0.72, -0.15, 0.026);
      for (i = 0; i < 5; i++) {                                           // 分接至托盤
        var y = 0.55 - i * 0.32;
        B(P, g, 0.62, 0.09, 0.06, M.copper, 0.12, y, -0.2);
        B(P, g, 0.3, 0.2, 0.34, M.black, 0.55, y, -0.12);                 // 盲插端子盒
        B(P, g, 0.16, 0.1, 0.08, M.gold, 0.55, y, 0.08);
        C(P, g, 0.04, 0.04, 0.06, M.steel, -0.62, y, -0.14, PI / 2, 0, 0, 6);
        C(P, g, 0.04, 0.04, 0.06, M.steel, -0.22, y, -0.14, PI / 2, 0, 0, 6);
      }
      [-0.62, -0.22].forEach(function (x, k) {                            // 底部粗電纜
        hose(P, g, [[x, -0.78, -0.2], [x - 0.1, -0.88, 0.05], [x + 0.25, -0.88, 0.42]], 0.055, k ? M.black : M.accent);
        C(P, g, 0.07, 0.07, 0.16, M.copper, x, -0.72, -0.2, 0, 0, 0, 16);
      });
      [0.75, 0.1, -0.55].forEach(function (y) {                            // 絕緣支柱
        C(P, g, 0.06, 0.075, 0.18, M.white, -0.42, y, -0.26, PI / 2, 0, 0, 16);
      });
      stand(P, g, 1.7, -0.86);
      return g;
    },
    /* SST 固態變壓器：磁芯 + 銅繞組 + SiC 模組散熱器 + 高壓電容 */
    psuSst: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 1.15, 1.5, 0.09, M.darkAlu, -0.42, 0.08, -0.38);            // 磁芯背板
      B(P, g, 0.22, 1.42, 0.5, M.steel, -0.85, 0.08, -0.12);              // 磁芯柱
      B(P, g, 0.22, 1.42, 0.5, M.steel, 0.0, 0.08, -0.12);
      B(P, g, 1.07, 0.22, 0.5, M.steel, -0.42, 0.82, -0.12);              // 磁芯橫樑
      B(P, g, 1.07, 0.22, 0.5, M.steel, -0.42, -0.66, -0.12);
      for (i = 0; i < 7; i++) {                                           // 銅繞組（兩柱）
        var y = 0.52 - i * 0.17;
        C(P, g, 0.21, 0.21, 0.11, M.copper, -0.85, y, -0.12, 0, 0, 0, 26);
        C(P, g, 0.21, 0.21, 0.11, i % 2 ? M.copper : M.gold, 0.0, y, -0.12, 0, 0, 0, 26);
      }
      LAB(P, g, 'SST', 0.44, 0.15, -0.42, 0.82, 0.15);
      fins(P, g, 0.38, 0.42, -0.28, 9, 0.065, 0.95, 0.3, M.alu);          // SiC 散熱器
      for (i = 0; i < 3; i++) {                                           // SiC 功率模組
        B(P, g, 0.34, 0.24, 0.1, M.black, 0.62, 0.68 - i * 0.34, -0.05);
        B(P, g, 0.2, 0.05, 0.04, M.copper, 0.62, 0.78 - i * 0.34, 0.02);
        LED(P, g, 0x22ff88, 0.5, 0.6 - i * 0.34, 0.01, 0.018);
      }
      LAB(P, g, 'SiC / GaN', 0.58, 0.15, 0.62, 0.95, -0.05);
      caps(P, g, 0.38, -0.48, 0.22, 4, 0.2, 0.085, 0.42);                 // 高壓鋁電解電容
      hose(P, g, [[-0.85, 0.95, -0.12], [-0.4, 1.05, 0.15], [0.35, 0.85, 0.1]], 0.04, M.accent);
      hose(P, g, [[0.0, -0.75, -0.12], [0.3, -0.85, 0.2], [0.62, -0.7, 0.22]], 0.04, M.black);
      stand(P, g, 2.0, -0.85);
      return g;
    },

    /* ============ thm 散熱 ============ */
    /* 微水道冷板：紫銅板 + 鏟齒微流道 + 進出水嘴 + 軟管 */
    thmColdplate: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      var plate = new P.THREE.Group(); plate.position.set(-0.15, 0.12, 0); plate.rotation.x = -0.1; g.add(plate);
      B(P, plate, 1.35, 1.35, 0.12, M.copper, 0, 0, 0);                   // 紫銅底板
      B(P, plate, 1.45, 0.1, 0.16, M.darkAlu, 0, 0.7, 0);                 // 固定框
      B(P, plate, 1.45, 0.1, 0.16, M.darkAlu, 0, -0.7, 0);
      B(P, plate, 0.1, 1.45, 0.16, M.darkAlu, -0.7, 0, 0);
      B(P, plate, 0.1, 1.45, 0.16, M.darkAlu, 0.7, 0, 0);
      for (i = 0; i < 17; i++) B(P, plate, 0.03, 1.05, 0.06, M.gold, -0.48 + i * 0.06, 0, 0.09); // 微水道鏟齒
      B(P, plate, 0.62, 0.62, 0.04, M.black, 0, 0, 0.13);                 // GPU 接觸面示意
      B(P, plate, 0.44, 0.44, 0.03, M.alu, 0, 0, 0.16);
      LAB(P, plate, '1500W', 0.44, 0.14, 0, 0, 0.19);
      [[-0.5, 0.78], [0.5, 0.78], [-0.5, -0.78], [0.5, -0.78]].forEach(function (p) {
        C(P, plate, 0.04, 0.04, 0.05, M.steel, p[0], p[1], 0.1, PI / 2, 0, 0, 6);
      });
      C(P, g, 0.07, 0.07, 0.22, M.steel, 0.72, 0.55, 0.05, 0, 0, PI / 2, 18);  // 進水嘴
      C(P, g, 0.07, 0.07, 0.22, M.steel, 0.72, -0.3, 0.05, 0, 0, PI / 2, 18);  // 出水嘴
      C(P, g, 0.09, 0.09, 0.08, M.copper, 0.6, 0.55, 0.05, 0, 0, PI / 2, 18);
      C(P, g, 0.09, 0.09, 0.08, M.copper, 0.6, -0.3, 0.05, 0, 0, PI / 2, 18);
      hose(P, g, [[0.85, 0.55, 0.05], [1.05, 0.15, 0.3], [0.9, -0.5, 0.35], [0.6, -0.78, 0.2]], 0.045, M.accent);
      hose(P, g, [[0.85, -0.3, 0.05], [1.02, -0.62, 0.28], [0.75, -0.85, 0.45]], 0.045, M.plastic);
      LAB(P, g, 'COLD PLATE', 0.72, 0.18, -0.25, 0.92, 0.12, -0.3);
      stand(P, g, 1.8, -0.85);
      return g;
    },
    /* 分歧管 + UQD 快接頭：不鏽鋼主管 + 五路分支軟管至托盤邊 + 壓力表 */
    thmManifold: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      C(P, g, 0.11, 0.11, 1.85, M.steel, 0.55, 0.12, -0.1, 0, 0, 0, 26);  // 主幹管
      C(P, g, 0.14, 0.14, 0.12, M.darkAlu, 0.55, 1.08, -0.1, 0, 0, 0, 22); // 頂蓋
      C(P, g, 0.14, 0.16, 0.14, M.darkAlu, 0.55, -0.85, -0.1, 0, 0, 0, 22);
      for (i = 0; i < 5; i++) {
        var y = 0.72 - i * 0.34;
        C(P, g, 0.075, 0.075, 0.16, M.copper, 0.4, y, -0.1, 0, 0, PI / 2, 18); // UQD 母座
        C(P, g, 0.055, 0.055, 0.18, M.steel, 0.24, y, -0.1, 0, 0, PI / 2, 16); // UQD 公頭
        hose(P, g, [[0.14, y, -0.1], [-0.25, y + 0.06, 0.05], [-0.62, y, 0.12]], 0.04, i % 2 ? M.plastic : M.black);
        B(P, g, 0.34, 0.2, 0.3, M.darkAlu, -0.82, y, 0.12);               // 托盤邊（示意）
        LED(P, g, 0x38bdf8, -0.82, y + 0.05, 0.29, 0.018);
        C(P, g, 0.035, 0.035, 0.1, M.accent, 0.55, y + 0.14, 0.02, PI / 2, 0, 0, 12); // 閥門手柄
      }
      C(P, g, 0.13, 0.13, 0.06, M.white, 0.55, 0.92, 0.06, PI / 2, 0, 0, 26); // 壓力表
      C(P, g, 0.145, 0.145, 0.04, M.steel, 0.55, 0.92, 0.03, PI / 2, 0, 0, 26);
      B(P, g, 0.02, 0.1, 0.02, M.accent, 0.58, 0.95, 0.1, 0, 0, -0.7);     // 表針
      LAB(P, g, 'MANIFOLD', 0.66, 0.17, 0.35, -0.72, 0.22, -0.25);
      hose(P, g, [[0.55, -0.9, -0.1], [0.85, -0.85, 0.25], [0.95, -0.55, 0.4]], 0.05, M.black);
      stand(P, g, 1.9, -0.86);
      return g;
    },
    /* CDU 冷卻分配單元：機櫃 + 顯示面板 + 雙泵浦 + 板式熱交換器 */
    thmCdu: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 1.35, 1.95, 0.95, M.darkAlu, -0.25, 0.12, -0.15);           // CDU 櫃體
      B(P, g, 1.15, 0.62, 0.06, M.black, -0.25, 0.68, 0.35);              // 上門板
      B(P, g, 0.72, 0.42, 0.04, M.glass, -0.38, 0.72, 0.4);               // 顯示屏
      LAB(P, g, 'CDU 24.5°C', 0.62, 0.16, -0.38, 0.78, 0.43);
      for (i = 0; i < 4; i++) B(P, g, 0.1 + i * 0.05, 0.045, 0.02, M.accent, -0.6 + i * 0.16, 0.58, 0.43); // 流量條
      LED(P, g, 0x22ff88, 0.18, 0.85, 0.4, 0.024);
      LED(P, g, 0x38bdf8, 0.18, 0.68, 0.4, 0.024);
      B(P, g, 1.15, 0.95, 0.05, M.plastic, -0.25, -0.28, 0.34);           // 下門（半開示意內部）
      [-0.58, -0.05].forEach(function (x, k) {                             // 雙冗餘泵浦
        C(P, g, 0.17, 0.17, 0.34, k ? M.steel : M.accent, x, -0.42, 0.42, PI / 2, 0, 0, 24);
        C(P, g, 0.1, 0.13, 0.16, M.darkAlu, x, -0.42, 0.62, PI / 2, 0, 0, 20);
        C(P, g, 0.045, 0.045, 0.2, M.copper, x, -0.18, 0.42, 0, 0, 0, 14);
      });
      LAB(P, g, 'PUMP ×2', 0.5, 0.14, -0.32, -0.72, 0.42);
      for (i = 0; i < 9; i++) B(P, g, 0.05, 1.15, 0.62, i % 2 ? M.steel : M.alu, 0.52 + i * 0.062, 0.05, -0.1); // 板式熱交換器
      B(P, g, 0.62, 0.1, 0.7, M.darkAlu, 0.77, 0.68, -0.1);
      B(P, g, 0.62, 0.1, 0.7, M.darkAlu, 0.77, -0.58, -0.1);
      LAB(P, g, 'HX', 0.3, 0.13, 0.77, 0.85, 0.1, -0.4);
      hose(P, g, [[-0.58, -0.1, 0.42], [-0.1, 0.15, 0.45], [0.5, 0.35, 0.15]], 0.045, M.accent);
      hose(P, g, [[-0.05, -0.1, 0.42], [0.25, -0.35, 0.45], [0.55, -0.45, 0.15]], 0.045, M.plastic);
      C(P, g, 0.06, 0.06, 0.18, M.steel, -0.62, 1.14, -0.3, 0, 0, 0, 18);   // 頂部進出水口
      C(P, g, 0.06, 0.06, 0.18, M.steel, -0.25, 1.14, -0.3, 0, 0, 0, 18);
      B(P, g, 2.05, 0.09, 1.05, M.black, 0, -0.88, -0.08);
      return g;
    },
    /* 對轉風扇 + 3D VC 均熱板：雙風扇框 + 銅 VC 板熱管鰭片 */
    thmFanVc: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 1.95, 1.0, 0.1, M.black, 0, 0.42, -0.18);                   // 風扇牆背板
      fanUnit(P, g, -0.48, 0.42, -0.05, 0.4);
      fanUnit(P, g, 0.48, 0.42, -0.05, 0.4);
      LAB(P, g, 'COUNTER-ROTATING', 0.95, 0.18, 0, 1.02, 0.05, -0.3);
      LED(P, g, 0x38bdf8, -0.88, 0.82, -0.1, 0.022);
      LED(P, g, 0x38bdf8, 0.88, 0.82, -0.1, 0.022);
      var vc = new P.THREE.Group(); vc.position.set(0, -0.48, 0.18); vc.rotation.x = 0.28; g.add(vc);
      B(P, vc, 1.55, 0.07, 0.85, M.copper, 0, 0, 0);                      // 3D VC 均熱板
      B(P, vc, 0.55, 0.05, 0.55, M.gold, 0, 0.06, 0);                     // 晶片接觸區
      fins(P, vc, -0.68, 0.16, -0.22, 15, 0.097, 0.26, 0.3, M.alu);       // 鰭片塔
      [-0.45, -0.15, 0.15, 0.45].forEach(function (x) {                   // 熱管
        pipe(P, vc, x, 0.08, 0.3, x, 0.2, -0.22, 0.03, M.copper);
      });
      LAB(P, vc, '3D VC', 0.44, 0.14, 0.45, 0.1, 0.32, -PI / 2.4);
      B(P, g, 0.07, 0.45, 0.07, M.steel, -0.85, -0.62, -0.1);
      B(P, g, 0.07, 0.45, 0.07, M.steel, 0.85, -0.62, -0.1);
      stand(P, g, 2.0, -0.85);
      return g;
    },

    /* ============ conn 高速連接 ============ */
    /* AEC 主動銅纜：雙端 OSFP 插頭（內建 Retimer）+ 雙軸粗纜迴圈 */
    connAec: function (P) {
      var M = P.M, g = new P.THREE.Group();
      [-0.72, 0.72].forEach(function (x, k) {
        var plug = new P.THREE.Group(); plug.position.set(x, 0.55, 0.15); plug.rotation.z = k ? -0.18 : 0.18; g.add(plug);
        B(P, plug, 0.34, 0.62, 0.22, M.alu, 0, 0, 0);                     // OSFP 殼體
        fins(P, plug, -0.12, 0.05, 0.13, 5, 0.06, 0.42, 0.04, M.darkAlu); // 散熱肋
        B(P, plug, 0.26, 0.14, 0.16, M.gold, 0, 0.38, 0);                 // 金手指端
        B(P, plug, 0.3, 0.16, 0.2, M.accent, 0, -0.36, 0);                // 拉環座
        var ring = new P.THREE.Mesh(new P.THREE.TorusGeometry(0.11, 0.025, 10, 28), M.plastic);
        ring.position.set(0, -0.52, 0.05); ring.castShadow = true; plug.add(ring); // 拉環
        LAB(P, plug, 'RETIMER', 0.3, 0.1, 0, -0.12, 0.14);
        LED(P, plug, 0x22ff88, 0.11, 0.22, 0.13, 0.02);
      });
      LAB(P, g, 'AEC 800G', 0.66, 0.18, 0, 0.95, 0.25, -0.25);
      hose(P, g, [[-0.72, 0.05, 0.15], [-0.95, -0.45, 0.35], [-0.45, -0.8, 0.45], [0.1, -0.62, 0.3], [0.55, -0.82, 0.45], [0.9, -0.4, 0.35], [0.72, 0.05, 0.15]], 0.055, M.black);
      hose(P, g, [[-0.6, 0.02, 0.05], [-0.7, -0.55, 0.15], [-0.1, -0.88, 0.2], [0.45, -0.7, 0.12], [0.62, 0.02, 0.05]], 0.04, M.plastic);
      B(P, g, 0.16, 0.1, 0.12, M.accent, 0.05, -0.68, 0.38, 0, 0, 0.3);   // 線材標籤環
      stand(P, g, 1.9, -0.86);
      return g;
    },
    /* PCIe Gen6 插槽/背板：直立板 + 長插槽排 + CPU Socket + DDR 槽 + 正交連接器 */
    connBackplane: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      var board = new P.THREE.Group(); board.position.set(0, 0.08, -0.1); board.rotation.x = -0.08; g.add(board);
      B(P, board, 2.05, 1.5, 0.06, M.pcb, 0, 0, 0);
      for (i = 0; i < 3; i++) {                                           // PCIe 長插槽
        var y = -0.18 - i * 0.24;
        B(P, board, 1.25, 0.11, 0.12, M.black, -0.28, y, 0.08);
        B(P, board, 1.15, 0.03, 0.04, M.gold, -0.28, y + 0.02, 0.15);
        B(P, board, 0.09, 0.16, 0.12, M.accent, 0.4, y, 0.08);            // 插槽卡扣
      }
      B(P, board, 0.62, 0.62, 0.09, M.plastic, -0.58, 0.42, 0.07);        // CPU Socket 框
      B(P, board, 0.48, 0.48, 0.05, M.alu, -0.58, 0.42, 0.12);
      for (j = 0; j < 6; j++) for (i = 0; i < 6; i++)
        C(P, board, 0.014, 0.014, 0.03, M.gold, -0.76 + i * 0.072, 0.24 + j * 0.072, 0.15, PI / 2, 0, 0, 8); // 彈片陣列
      for (i = 0; i < 4; i++) {                                           // DDR5/CAMM2 槽
        B(P, board, 0.09, 0.78, 0.1, M.black, 0.28 + i * 0.18, 0.38, 0.07);
        B(P, board, 0.04, 0.7, 0.04, M.gold, 0.28 + i * 0.18, 0.38, 0.13);
      }
      B(P, board, 0.34, 0.5, 0.18, M.darkAlu, 0.8, -0.42, 0.1);           // 正交背板連接器
      for (j = 0; j < 5; j++) for (i = 0; i < 3; i++)
        B(P, board, 0.05, 0.05, 0.06, M.gold, 0.71 + i * 0.09, -0.6 + j * 0.09, 0.2);
      LAB(P, board, 'PCIe GEN6', 0.72, 0.18, -0.55, 0.86, 0.06);
      LED(P, board, 0xa78bfa, 0.88, 0.78, 0.08, 0.022);
      stand(P, g, 1.9, -0.85);
      return g;
    },
    /* ORv3 Busbar 盲插：機櫃後框 + 鍍銀母排 + 多組盲插夾接托盤邊 */
    connBusbar: function (P) {
      var M = P.M, g = new P.THREE.Group(), i;
      B(P, g, 0.09, 1.95, 0.09, M.steel, -0.95, 0.12, -0.35);             // 機櫃後框
      B(P, g, 0.09, 1.95, 0.09, M.steel, 0.95, 0.12, -0.35);
      B(P, g, 2.0, 0.09, 0.09, M.steel, 0, 1.08, -0.35);
      B(P, g, 2.0, 0.09, 0.09, M.steel, 0, -0.84, -0.35);
      B(P, g, 0.3, 1.8, 0.08, M.alu, 0, 0.12, -0.28);                     // 鍍銀 Busbar 母排
      B(P, g, 0.1, 1.8, 0.1, M.copper, 0, 0.12, -0.22);                   // 紫銅芯
      LAB(P, g, 'ORv3 BUSBAR', 0.8, 0.19, 0, 0.92, -0.16);
      for (i = 0; i < 4; i++) {
        var y = 0.58 - i * 0.42;
        B(P, g, 0.52, 0.26, 0.3, M.black, 0, y, -0.05);                   // 盲插連接器本體
        B(P, g, 0.3, 0.12, 0.1, M.gold, 0, y, 0.13);                      // 彈片接點
        B(P, g, 0.78, 0.3, 0.55, M.plastic, -0.62, y, 0.08);              // 左托盤邊
        B(P, g, 0.78, 0.3, 0.55, M.plastic, 0.62, y, 0.08);               // 右托盤邊
        vents(P, g, -0.88, y, 0.37, 5, 0.11, 0.045, 0.16);
        vents(P, g, 0.4, y, 0.37, 5, 0.11, 0.045, 0.16);
        LED(P, g, 0x22ff88, -0.3, y + 0.09, 0.37, 0.018);
        LED(P, g, 0x22ff88, 0.92, y + 0.09, 0.37, 0.018);
        C(P, g, 0.04, 0.04, 0.05, M.steel, 0, y + 0.18, -0.2, PI / 2, 0, 0, 6); // 固定螺栓
      }
      stand(P, g, 2.0, -0.86);
      return g;
    },
    /* 800V 車用高壓連接器 + 機器人線束 + Pogo Pin 探針陣列 */
    connEv: function (P) {
      var M = P.M, g = new P.THREE.Group(), i, j;
      var plug = new P.THREE.Group(); plug.position.set(-0.48, 0.42, 0.1); plug.rotation.z = 0.15; g.add(plug);
      C(P, plug, 0.3, 0.34, 0.55, M.accent, 0, 0, 0, 0, 0, PI / 2, 26);   // 高壓插頭殼
      C(P, plug, 0.24, 0.24, 0.18, M.black, 0.34, 0, 0, 0, 0, PI / 2, 24);
      C(P, plug, 0.07, 0.07, 0.12, M.gold, 0.46, 0.09, 0, 0, 0, PI / 2, 16); // 端子
      C(P, plug, 0.07, 0.07, 0.12, M.gold, 0.46, -0.09, 0, 0, 0, PI / 2, 16);
      B(P, plug, 0.3, 0.12, 0.3, M.plastic, -0.05, 0.34, 0);              // 鎖扣
      LAB(P, plug, '800V', 0.34, 0.13, 0, 0, 0.33);
      var sock = new P.THREE.Group(); sock.position.set(0.62, 0.42, 0.1); g.add(sock);
      B(P, sock, 0.5, 0.68, 0.55, M.black, 0, 0, -0.1);                   // 車端插座
      C(P, sock, 0.27, 0.27, 0.2, M.plastic, -0.3, 0, 0, 0, 0, PI / 2, 24);
      C(P, sock, 0.09, 0.09, 0.08, M.copper, -0.42, 0.09, 0, 0, 0, PI / 2, 16);
      C(P, sock, 0.09, 0.09, 0.08, M.copper, -0.42, -0.09, 0, 0, 0, PI / 2, 16);
      LED(P, sock, 0xffb020, 0.15, 0.24, 0.2, 0.024);                     // HVIL 互鎖燈
      hose(P, g, [[-0.82, 0.36, 0.1], [-1.0, -0.05, 0.3], [-0.7, -0.45, 0.42], [-0.25, -0.3, 0.3]], 0.065, M.accent); // 高壓粗纜
      hose(P, g, [[0.72, 0.1, 0.0], [0.95, -0.3, 0.25], [0.7, -0.62, 0.4]], 0.05, M.black);
      for (i = 0; i < 4; i++)                                             // 機器人關節線束（細線束）
        hose(P, g, [[-0.15 + i * 0.07, -0.32, 0.28], [0.05 + i * 0.07, -0.58, 0.42], [0.32 + i * 0.06, -0.42, 0.3]], 0.022,
          [M.accent, M.plastic, M.gold, M.black][i]);
      B(P, g, 0.85, 0.34, 0.08, M.pcb, -0.52, -0.62, 0.28, -0.35);        // Pogo Pin 探針板
      for (j = 0; j < 3; j++) for (i = 0; i < 8; i++)
        C(P, g, 0.016, 0.026, 0.14, M.gold, -0.85 + i * 0.095, -0.52 - j * 0.09, 0.38 + j * 0.03, PI / 2.6, 0, 0, 10);
      LAB(P, g, 'POGO PIN', 0.52, 0.14, 0.55, -0.78, 0.42, -0.3);
      stand(P, g, 2.0, -0.86);
      return g;
    }
  });
})();
/* tech-map 3D v2 造型批次 B：fnd 晶圓代工 / fab 廠務 / sub 基板 / mem 記憶體 / osat 封測 / waf 矽晶圓
   每個造型回傳 Group、原點中心、寬約 2.2、高度 1.6-2.2。無外部資源。 */
(()=>{'use strict';
const _mats={};
function mat(P,c,metal=.55,rough=.42,em=0){const k=c+'/'+metal+'/'+rough+'/'+em;
 if(!_mats[k])_mats[k]=new P.THREE.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,
  emissive:em?c:0x000000,emissiveIntensity:em});
 return _mats[k]}
function grp(P){return new P.THREE.Group()}
function sph(P,r,m,x,y,z){const s=new P.THREE.Mesh(new P.THREE.SphereGeometry(r,16,12),m);
 s.position.set(x,y,z);s.castShadow=true;return s}
function torus(P,r,t,m,x,y,z){const s=new P.THREE.Mesh(new P.THREE.TorusGeometry(r,t,12,48),m);
 s.position.set(x,y,z);s.castShadow=true;return s}
function cone(P,r,h,m,x,y,z){const s=new P.THREE.Mesh(new P.THREE.ConeGeometry(r,h,32,1,true),m);
 s.position.set(x,y,z);return s}
function glow(P,c,op=.32){return new P.THREE.MeshBasicMaterial({color:c,transparent:true,opacity:op,
 side:P.THREE.DoubleSide,depthWrite:false})}
/* 兩點之間的管線 */
function tube(P,a,b,r,m){const A=new P.THREE.Vector3(...a),B=new P.THREE.Vector3(...b);
 const d=B.clone().sub(A),len=d.length();
 const s=P.cyl(r,r,len,m,(A.x+B.x)/2,(A.y+B.y)/2,(A.z+B.z)/2,16);
 s.quaternion.setFromUnitVectors(new P.THREE.Vector3(0,1,0),d.normalize());return s}
function label(P,g,text,w,h,x,y,z,ry=0){try{const l=P.label(text,w,h);
 if(l&&l.isObject3D){l.position.set(x,y,z);l.rotation.y=ry;g.add(l)}}catch(e){}}
/* 金色焊墊陣列（載板 / 中介層表面） */
function pads(P,g,nx,nz,dx,dz,y,size=.055,m){for(let i=0;i<nx;i++)for(let j=0;j<nz;j++)
 g.add(P.box(size,.022,size,m||P.M.gold,(i-(nx-1)/2)*dx,y,(j-(nz-1)/2)*dz))}
/* 晶圓：薄圓柱 + 定位缺口 + 晶粒格線（upright=true 時直立面朝前） */
function wafer(P,r,thick,m,grid){const g=grp(P);
 const disc=P.cyl(r,r,thick,m||P.M.silicon,0,0,0,64);g.add(disc);
 const rim=torus(P,r-.012,thick*.42,P.M.steel,0,0,0);rim.rotation.x=Math.PI/2;g.add(rim);
 if(grid){const step=r/3.4,lm=mat(P,0x8fb7d9,.7,.35);
  for(let i=-3;i<=3;i++){const p=i*step,ch=2*Math.sqrt(Math.max(r*r-p*p,0))*.96;
   g.add(P.box(.014,.012,ch,lm,p,thick/2+.006,0));
   g.add(P.box(ch,.012,.014,lm,0,thick/2+.006,p));}
  [[-.45,-.3,0x38bdf8],[.3,.42,0xa78bfa],[.52,-.5,0x34d399],[-.2,.55,0xf59e0b]]
   .forEach(([fx,fz,c])=>g.add(P.box(step*.86,.016,step*.86,mat(P,c,.4,.3,.25),fx*r,thick/2+.008,fz*r)));}
 const notch=P.box(.09,thick+.03,.07,P.M.black,0,0,r-.01);g.add(notch);
 return g}
function stand(P,g,w=.9){g.add(P.box(w,.09,.5,P.M.darkAlu,0,-.86,0));
 [-w/2+.12,w/2-.12].forEach(x=>g.add(P.box(.07,.34,.07,P.M.steel,x,-.66,0)))}
/* 風扇（面朝前，葉片推入 P.fans 供動畫旋轉） */
function fan(P,g,x,y,z,r){const f=grp(P);f.position.set(x,y,z);
 f.add(torus(P,r,r*.13,P.M.plastic,0,0,0));
 const hub=P.cyl(r*.34,r*.34,.07,P.M.darkAlu,0,0,.01);hub.rotation.x=Math.PI/2;f.add(hub);
 const blades=grp(P);
 for(let i=0;i<7;i++){const b=P.box(r*.3,r*.78,.02,P.M.plastic,0,r*.52,0);b.rotation.z=.55;
  const p=grp(P);p.rotation.z=i/7*Math.PI*2;p.add(b);blades.add(p)}
 f.add(blades);if(P.fans)P.fans.push(blades);g.add(f);return f}

window.TM3D_SHAPES=window.TM3D_SHAPES||{};
Object.assign(window.TM3D_SHAPES,{

/* ============ fnd 晶圓代工 ============ */
/* EUV 曝光機：白色機台 + 光源塔 + 反射鏡光路錐 + 晶圓載台 */
fnd_euv:function(P){const g=grp(P),M=P.M;
 g.add(P.box(1.85,1.5,1.25,M.white,-.12,-.05,-.15));                 // 主機體
 g.add(P.box(1.9,.14,1.3,M.darkAlu,-.12,-.86,-.15));                 // 底座
 g.add(P.box(.5,1.15,1.1,M.alu,.85,-.22,-.15));                      // 側邊電控櫃
 const tower=P.cyl(.3,.36,.5,M.alu,-.55,.85,-.35,32);g.add(tower); // EUV 光源塔
 g.add(P.cyl(.16,.16,.18,M.accent,-.55,1.16,-.35,24));
 g.add(P.box(1.1,.72,.05,M.glass,-.3,.28,.49));                      // 前窗
 const mirror=P.cyl(.3,.3,.05,M.gold,-.3,.55,.3,32);mirror.rotation.x=.7;g.add(mirror);
 const beam=cone(P,.34,.85,glow(P,0xa78bfa,.3),-.3,-.05,.42);beam.rotation.x=Math.PI;g.add(beam);
 const stage=P.cyl(.42,.46,.12,M.darkAlu,-.3,-.62,.55,40);g.add(stage); // 晶圓載台
 const w=wafer(P,.38,.035,M.silicon,true);w.position.set(-.3,-.54,.55);g.add(w);
 for(let i=0;i<6;i++)g.add(P.box(.44,.035,.03,M.black,.85,.18-i*.13,.42)); // 散熱孔
 [.62,.8,.98].forEach((x,i)=>g.add(P.led([0x22ff88,0xffb020,0x38bdf8][i],x,-.62,.42)));
 label(P,g,'EUV 13.5nm',.95,.3,-.3,-.32,.52);
 return g},
/* 12 吋矽晶圓：直立晶圓 + 晶粒格 + 支架 */
fnd_wafer:function(P){const g=grp(P),M=P.M;
 const w=wafer(P,.88,.045,M.silicon,true);w.rotation.x=Math.PI/2;w.position.y=.08;g.add(w);
 const halo=torus(P,.93,.02,mat(P,0x38bdf8,.3,.3,.5),0,.08,-.06);g.add(halo);
 stand(P,g,1.1);
 [-.55,.55].forEach(x=>{const arm=P.box(.07,.5,.07,M.steel,x,-.55,.1);arm.rotation.z=x>0?.5:-.5;g.add(arm)});
 label(P,g,'300mm · 2nm',.8,.24,0,-.86,.27);
 return g},
/* GAA 奈米片電晶體：三層奈米片 + 環繞閘極 + 源汲極 + 背面供電軌 */
fnd_gaa:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.1,.16,1.15,M.darkAlu,0,-.88,0));                      // 展示底座
 g.add(P.box(1.9,.3,.95,mat(P,0x2b3a55,.4,.5),0,-.65,0));            // 矽基底
 g.add(P.box(1.9,.07,.2,M.copper,0,-.46,.32));                       // 背面供電軌
 [-.68,.68].forEach(x=>{g.add(P.box(.52,.95,.8,mat(P,0x7c5cd6,.5,.4),x,.02,0)); // 源/汲極
  g.add(P.cyl(.09,.09,.34,M.gold,x,.66,0,20));
  g.add(P.box(.3,.08,.3,M.gold,x,.86,0))});                          // 接觸墊
 [-.28,0,.28].forEach(y=>g.add(P.box(1.05,.11,.55,M.silicon,0,y,0))); // 三層奈米片
 const gate=P.box(.62,1.05,.85,mat(P,0x38bdf8,.35,.25,.18),0,.02,0);g.add(gate); // 環繞閘極
 g.add(P.cyl(.08,.08,.3,M.copper,0,.7,0,20));
 g.add(P.box(.34,.09,.34,M.copper,0,.88,0));                         // 閘極接觸
 [-.28,0,.28].forEach(y=>g.add(P.led(0x38bdf8,-.42,y,.44,.026)));
 label(P,g,'GAA NANOSHEET',1.0,.26,0,-.88,.6);
 return g},
/* 化合物晶圓：GaAs / InP / SiC 三片扇形排列 */
fnd_compound:function(P){const g=grp(P),M=P.M;
 const specs=[[-.62,.02,-.18,mat(P,0xd9a441,.85,.25),-.28],
              [0,.16,.12,mat(P,0x2dd4bf,.85,.25),0],
              [.62,.02,-.18,mat(P,0x9fb4c8,.9,.2),.28]];
 specs.forEach(([x,y,z,m,rz])=>{const w=wafer(P,.56,.04,m,true);
  w.rotation.x=Math.PI/2;w.rotation.z=rz;w.position.set(x,y,z);g.add(w)});
 stand(P,g,1.5);
 label(P,g,'GaAs · InP · SiC',1.15,.28,0,-.86,.27);
 return g},

/* ============ fab 廠務 ============ */
/* FFU 天花板：龍骨格 + 2×2 風機濾網單元 + 層流氣流錐 */
fab_ffu:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.2,.1,1.7,M.alu,0,.82,0));                             // 天花板龍骨
 [[-.55,-.42],[.55,-.42],[-.55,.42],[.55,.42]].forEach(([x,z])=>{
  g.add(P.box(.98,.2,.74,M.white,x,.68,z));                          // FFU 機殼
  const ring=torus(P,.24,.035,M.darkAlu,x,.8,z);ring.rotation.x=Math.PI/2;g.add(ring);
  for(let i=0;i<6;i++){const b=P.box(.09,.02,.3,M.plastic,x,.79,z);
   const p=grp(P);p.position.set(x,.79,z);b.position.set(0,0,.14);b.rotation.y=.5;
   p.rotation.y=i/6*Math.PI*2;p.add(b);g.add(p)}                    // 風機葉片（水平面）
  for(let i=0;i<7;i++)g.add(P.box(.9,.05,.045,M.steel,x,.55,z-.3+i*.1)); // ULPA 濾網褶
  const air=cone(P,.3,.95,glow(P,0x38bdf8,.16),x,-.05,z);g.add(air)}); // 層流下壓
 [-1.02,1.02].forEach(x=>[-.78,.78].forEach(z=>g.add(P.cyl(.03,.03,1.7,M.steel,x,0,z,12))));
 g.add(P.box(2.2,.07,1.7,M.darkAlu,0,-.88,0));
 label(P,g,'FFU · ULPA',.85,.24,0,-.88,.87);
 return g},
/* 氣體櫃 VMB：不鏽鋼櫃 + 雙鋼瓶 + 閥門分流箱 + 管路 */
fab_gaschem:function(P){const g=grp(P),M=P.M;
 g.add(P.box(1.5,1.95,.14,M.steel,0,0,-.42));                        // 背板
 [-.72,.72].forEach(x=>g.add(P.box(.1,1.95,.85,M.steel,x,0,0)));     // 側柱
 g.add(P.box(1.55,.12,.9,M.steel,0,.95,0));
 g.add(P.box(1.55,.12,.9,M.darkAlu,0,-.95,0));
 [[-.36,0x38bdf8],[.36,0xf59e0b]].forEach(([x,c])=>{                // 氣體鋼瓶
  g.add(P.cyl(.27,.27,1.25,mat(P,c,.6,.35),x,-.22,0,32));
  g.add(P.cyl(.1,.24,.22,M.steel,x,.52,0,24));
  g.add(P.cyl(.055,.055,.16,M.gold,x,.68,0,16));
  const wheel=torus(P,.11,.025,M.black,x+.13,.68,.1);wheel.rotation.y=.6;g.add(wheel);
  g.add(tube(P,[x,.74,0],[x,.88,-.2],.032,M.steel))});
 g.add(P.box(1.3,.3,.5,M.alu,0,.78,-.18));                           // VMB 閥門箱
 [-.45,-.15,.15,.45].forEach((x,i)=>g.add(P.led(i?0x22ff88:0xff3b30,x,.78,.08,.03)));
 g.add(tube(P,[.55,.9,-.2],[1.0,.9,-.2],.04,M.steel));
 g.add(tube(P,[1.0,.9,-.2],[1.0,-.7,-.2],.04,M.steel));              // 供氣管
 g.add(P.box(.5,.34,.04,mat(P,0xf59e0b,.3,.5,.15),-.36,-.62,.3));    // 警示牌
 label(P,g,'VMB GAS',.75,.24,.36,-.62,.3);
 return g},
/* 管線橋架 Hook-up：雙層梯架 + 多路管線 + 閥門 + 泵浦 */
fab_hookup:function(P){const g=grp(P),M=P.M;
 [-.95,.95].forEach(x=>{g.add(P.box(.09,1.8,.09,M.darkAlu,x,0,-.3));
  g.add(P.box(.09,1.8,.09,M.darkAlu,x,0,.35))});
 [.62,.05].forEach(y=>{[-.3,.35].forEach(z=>g.add(P.box(2.1,.07,.07,M.alu,0,y,z)));
  for(let i=0;i<9;i++)g.add(P.box(.06,.05,.72,M.aluDark,-.95+i*.24,y,0))}); // 梯架橫檔
 const pipes=[[0.78,-.18,M.steel,.055],[0.78,.05,M.copper,.045],[0.78,.26,mat(P,0x38bdf8,.5,.35),.04],
              [0.2,-.12,M.white,.05],[0.2,.14,mat(P,0x34d399,.5,.35),.04]];
 pipes.forEach(([y,z,m,r])=>{g.add(tube(P,[-1.08,y,z],[1.08,y,z],r,m));
  g.add(sph(P,r*1.25,m,-1.08,y,z));g.add(sph(P,r*1.25,m,1.08,y,z))});
 g.add(tube(P,[.8,.78,.05],[.8,-.45,.05],.045,M.copper));            // 下垂配管
 g.add(tube(P,[-.7,.2,-.12],[-.7,-.45,-.12],.05,M.white));
 [[-.3,.95,.05],[.45,.38,.14]].forEach(([x,y,z])=>{                  // 閥門手輪
  g.add(P.cyl(.035,.035,.14,M.gold,x,y-.08,z,12));
  const w=torus(P,.11,.025,mat(P,0xef4444,.5,.4),x,y,z);w.rotation.x=Math.PI/2;g.add(w)});
 g.add(P.box(.85,.55,.7,M.plastic,-.45,-.68,0));                     // 真空泵浦
 const pump=P.cyl(.24,.24,.5,M.darkAlu,.45,-.68,0,28);pump.rotation.z=Math.PI/2;g.add(pump);
 g.add(P.led(0x22ff88,-.75,-.5,.37,.03));
 label(P,g,'HOOK-UP',.8,.24,-.45,-.68,.37);
 return g},
/* 尾氣處理機 Scrubber：洗滌塔 + 電控櫃 + 排氣管 + 風扇 */
fab_scrubber:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.1,.12,1.1,M.darkAlu,0,-.92,0));                       // 底撬
 g.add(P.cyl(.52,.56,1.65,M.steel,-.52,-.02,-.05,40));               // 洗滌塔
 g.add(P.cyl(.56,.56,.1,M.alu,-.52,.82,-.05,40));
 [-.45,.05,.5].forEach(y=>{const r=torus(P,.545,.028,M.darkAlu,-.52,y,-.05);
  r.rotation.x=Math.PI/2;g.add(r)});                                 // 塔身加強環
 g.add(P.box(.12,.9,.05,mat(P,0x38bdf8,.3,.2,.35),-.52,-.1,.5));     // 液位視窗
 g.add(tube(P,[-.52,.9,-.05],[-.52,1.05,-.05],.11,M.steel));
 g.add(tube(P,[-.52,1.05,-.05],[.35,1.05,-.05],.11,M.steel));        // 排氣管
 g.add(tube(P,[.35,1.05,-.05],[.35,.72,-.05],.11,M.steel));
 g.add(P.box(.95,1.55,.95,M.white,.58,-.08,-.05));                   // 電控櫃
 fan(P,g,.58,.28,.45,.3);
 for(let i=0;i<5;i++)g.add(P.box(.7,.035,.03,M.black,.58,-.28-i*.11,.44));
 [.35,.58,.81].forEach((x,i)=>g.add(P.led([0x22ff88,0xffb020,0x38bdf8][i],x,-.78,.44)));
 label(P,g,'SCRUBBER',.85,.26,.58,.68,.44);
 return g},

/* ============ sub 基板 ============ */
/* ABF 載板：增層板 + 金焊墊陣列 + 中央裸晶與 HBM 迷你堆疊 */
sub_abf:function(P){const g=grp(P),M=P.M;
 [.02,-.09,-.2].forEach((y,i)=>g.add(P.box(2.15-i*.07,.07,1.5-i*.05,
  i?mat(P,0x14503c,.3,.5):mat(P,0x1b6b4a,.3,.45),i*.03,y,i*.02)));   // ABF 增層
 pads(P,g,13,9,.145,.145,.075,.06);
 g.add(P.box(.78,.14,.78,M.silicon,0,.16,0));                        // 中央邏輯裸晶
 g.add(P.box(.6,.05,.6,mat(P,0x38bdf8,.4,.3,.2),0,.25,0));
 [-.78,.78].forEach(x=>{for(let i=0;i<8;i++)g.add(P.box(.42,.07,.62,
  i%2?M.darkAlu:M.silicon,x,.1+i*.075,0))});                         // HBM 堆疊
 for(let i=0;i<10;i++)g.add(P.box(.1,.03,.16,M.gold,-.9+i*.2,-.26,.72)); // 邊緣金手指
 [-.9,.9].forEach(x=>[-.6,.6].forEach(z=>g.add(P.cyl(.04,.04,.5,M.steel,x,-.52,z,12))));
 g.add(P.box(2.0,.08,1.35,M.darkAlu,0,-.8,0));
 label(P,g,'ABF SUBSTRATE',1.05,.26,0,-.8,.7);
 return g},
/* 銅箔卷：HVLP 銅箔捲 + 展開箔面 + 支架 */
sub_foil:function(P){const g=grp(P),M=P.M;
 const roll=P.cyl(.62,.62,1.5,M.copper,0,.28,-.15,48);roll.rotation.z=Math.PI/2;g.add(roll);
 [-.76,.76].forEach(x=>{const cap=P.cyl(.63,.63,.05,mat(P,0xd98a4b,.95,.3),x,.28,-.15,48);
  cap.rotation.z=Math.PI/2;g.add(cap);
  [.45,.3,.16].forEach(r=>{const ring=torus(P,r,.018,mat(P,0x8a4f1d,.9,.4),x+(x>0?.03:-.03),.28,-.15);
   ring.rotation.y=Math.PI/2;g.add(ring)})});                        // 捲層同心圓
 const core=P.cyl(.13,.13,1.85,M.darkAlu,0,.28,-.15,24);core.rotation.z=Math.PI/2;g.add(core);
 const sheet=P.box(1.45,.02,.85,mat(P,0xe09a55,1,.22),0,-.28,.42);sheet.rotation.x=.5;g.add(sheet);
 const sheet2=P.box(1.45,.02,.6,mat(P,0xe09a55,1,.22),0,-.62,.68);sheet2.rotation.x=.08;g.add(sheet2);
 [-.85,.85].forEach(x=>{g.add(P.box(.09,1.15,.09,M.steel,x,-.3,-.15));
  g.add(P.box(.3,.08,.7,M.darkAlu,x,-.9,0))});
 label(P,g,'HVLP4 Cu FOIL',1.0,.26,0,-.62,1.0);
 return g},
/* 玻纖布卷：白色布捲 + 編織格紋展開布面 */
sub_glass:function(P){const g=grp(P),M=P.M;
 const roll=P.cyl(.6,.6,1.5,M.white,0,.3,-.18,48);roll.rotation.z=Math.PI/2;g.add(roll);
 [-.76,.76].forEach(x=>{const cap=P.cyl(.61,.61,.05,mat(P,0xdfe8ee,.2,.6),x,.3,-.18,48);
  cap.rotation.z=Math.PI/2;g.add(cap);
  [.42,.27,.14].forEach(r=>{const ring=torus(P,r,.016,mat(P,0xaebfca,.3,.6),x+(x>0?.03:-.03),.3,-.18);
   ring.rotation.y=Math.PI/2;g.add(ring)})});
 const core=P.cyl(.12,.12,1.85,mat(P,0xb08954,.3,.6),0,.3,-.18,24);core.rotation.z=Math.PI/2;g.add(core);
 const sheet=grp(P);sheet.position.set(0,-.42,.45);sheet.rotation.x=.42;
 sheet.add(P.box(1.45,.018,.95,mat(P,0xeef4f6,.15,.55),0,0,0));
 for(let i=0;i<11;i++)sheet.add(P.box(.014,.008,.95,mat(P,0x9fc6d8,.3,.5),-.65+i*.13,.014,0));
 for(let i=0;i<7;i++)sheet.add(P.box(1.45,.008,.014,mat(P,0x9fc6d8,.3,.5),0,.014,-.42+i*.14));
 g.add(sheet);                                                      // 編織格紋
 [-.85,.85].forEach(x=>{g.add(P.box(.09,1.2,.09,M.steel,x,-.28,-.18));
  g.add(P.box(.3,.08,.7,M.darkAlu,x,-.9,0))});
 label(P,g,'LOW-Dk GLASS',1.0,.26,0,-.78,.92);
 return g},
/* BT 載板：核心層剖面堆疊 + 焊墊 + 晶片 */
sub_core:function(P){const g=grp(P),M=P.M;
 const layers=[[0.34,M.copper],[0.2,mat(P,0x1b6b4a,.3,.5)],[0.02,mat(P,0xe8dcc0,.25,.55)],
               [-0.16,mat(P,0x1b6b4a,.3,.5)],[-0.3,M.copper]];
 layers.forEach(([y,m],i)=>g.add(P.box(2.05,.13,1.4,m,(i-2)*.045,y,(i-2)*.03))); // 錯位剖面
 pads(P,g,11,7,.16,.16,.43,.065);
 [-.62,0,.62].forEach((x,i)=>g.add(P.box(.44,.16,.5,i==1?M.silicon:M.black,x,.54,0)));
 for(let i=0;i<6;i++)g.add(P.cyl(.035,.035,.95,M.gold,-.85+i*.34,0,.62,12)); // 導通孔
 g.add(P.box(.9,.3,.05,mat(P,0xf59e0b,.4,.4,.12),.45,-.02,.74));     // 核心層標示
 label(P,g,'BT CORE',.8,.24,.45,-.02,.78);
 [-.9,.9].forEach(x=>[-.55,.55].forEach(z=>g.add(P.cyl(.04,.04,.42,M.steel,x,-.58,z,12))));
 g.add(P.box(2.0,.08,1.3,M.darkAlu,0,-.82,0));
 return g},

/* ============ mem 記憶體 ============ */
/* HBM 堆疊：12 層 DRAM 裸晶 + 邏輯基底 + 微凸塊 */
mem_hbm:function(P){const g=grp(P),M=P.M;
 g.add(P.box(1.7,.1,1.25,M.darkAlu,0,-.9,0));
 g.add(P.box(1.35,.16,1.0,mat(P,0x2b3a55,.5,.4),0,-.76,0));          // 邏輯基底
 for(let i=0;i<9;i++)g.add(sph(P,.045,M.gold,-.56+i*.14,-.63,.42)); // 微凸塊
 for(let i=0;i<12;i++){const y=-.52+i*.115;
  g.add(P.box(1.25,.085,.92,i%2?M.silicon:mat(P,0x54677f,.85,.3),0,y,0));
  g.add(P.box(1.27,.02,.94,mat(P,0x38bdf8,.4,.3,.3),0,y+.05,0))}    // 層間鍵合線
 g.add(P.box(.85,.05,.6,mat(P,0xa78bfa,.4,.3,.25),0,.9,0));
 label(P,g,'HBM4 · 16H',.9,.26,0,-.76,.52);
 return g},
/* TSV 矽穿孔：三層矽片剖開 + 銅柱貫穿陣列 */
mem_tsv:function(P){const g=grp(P),M=P.M;
 [-.55,0,.55].forEach((y,li)=>{
  g.add(P.box(1.9,.16,1.25,M.silicon,0,y,0));
  g.add(P.box(1.92,.04,1.27,mat(P,0x38bdf8,.4,.3,.2),0,y+.1,0))});
 for(let i=0;i<5;i++)for(let j=0;j<3;j++){const x=-.72+i*.36,z=-.4+j*.4;
  g.add(P.cyl(.055,.055,1.5,M.copper,x,0,z,16));                     // TSV 銅柱
  g.add(P.cyl(.1,.1,.05,M.gold,x,.72,z,16));
  g.add(P.cyl(.1,.1,.05,M.gold,x,-.72,z,16))}                        // 上下焊墊
 g.add(P.box(2.0,.09,1.35,M.darkAlu,0,-.88,0));
 label(P,g,'TSV Cu',.7,.24,0,-.88,.7);
 return g},
/* 邏輯基底晶片：大裸晶 + 電路區塊 + 底部凸塊陣列 */
mem_basedie:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.0,.09,1.45,mat(P,0x14503c,.3,.5),0,-.72,0));          // 載板
 pads(P,g,12,8,.15,.15,-.66,.06);
 for(let i=0;i<11;i++)for(let j=0;j<3;j++)
  g.add(sph(P,.042,M.gold,-.75+i*.15,-.52,-.3+j*.3));                // 凸塊
 g.add(P.box(1.75,.22,1.2,M.silicon,0,-.32,0));                      // 邏輯裸晶
 const blocks=[[-.5,.1,.55,.5,0x38bdf8],[.35,-.25,.7,.42,0xa78bfa],[.45,.32,.55,.34,0x34d399],
               [-.55,-.35,.45,.3,0xf59e0b],[0,.38,.4,.26,0xfb7185]];
 blocks.forEach(([x,z,w,d,c])=>g.add(P.box(w,.07,d,mat(P,c,.45,.35,.22),x,-.17,z)));
 for(let i=0;i<7;i++)g.add(P.box(1.5,.02,.03,M.copper,0,-.2,-.48+i*.16)); // 佈線
 for(let i=0;i<4;i++)g.add(P.box(1.45,.08,.95,i%2?M.darkAlu:M.silicon,0,.28+i*.1,0)); // 上方 DRAM 展開
 g.add(P.box(1.0,.05,.6,mat(P,0xa78bfa,.4,.3,.25),0,.72,0));
 [-.65,.65].forEach(x=>g.add(P.cyl(.02,.02,.42,M.accent,x,.05,0,10)));
 [-.8,.8].forEach(x=>[-.5,.5].forEach(z=>g.add(P.cyl(.04,.04,.3,M.steel,x,-.9,z,12))));
 label(P,g,'LOGIC BASE DIE',1.15,.28,0,-.32,.62);
 return g},
/* 企業級 eSSD：直立固態硬碟 + 散熱鰭 + 金手指介面 */
mem_essd:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.2,1.35,.3,M.black,0,.08,0));                          // 本體
 g.add(P.box(2.24,.12,.34,M.darkAlu,0,.8,0));
 for(let i=0;i<13;i++)g.add(P.box(.07,1.05,.1,M.aluDark,-.95+i*.16,.05,.18)); // 散熱鰭
 g.add(P.box(1.5,.5,.04,mat(P,0x1d4ed8,.4,.4,.15),0,.32,.25));       // 標籤底
 label(P,g,'eSSD Gen5',1.15,.34,0,.32,.28);
 for(let i=0;i<14;i++)g.add(P.box(.09,.22,.06,M.gold,-.85+i*.13,-.72,0)); // 金手指
 g.add(P.box(1.95,.1,.2,M.pcb,0,-.58,0));
 [[-1.02,.68],[1.02,.68],[-1.02,-.45],[1.02,-.45]].forEach(([x,y])=>{
  const s=P.cyl(.05,.05,.05,M.steel,x,y,.17,16);s.rotation.x=Math.PI/2;g.add(s)});
 g.add(P.led(0x22ff88,.92,-.32,.26,.035));
 g.add(P.box(1.6,.08,.7,M.darkAlu,0,-.9,0));
 return g},

/* ============ osat 封測 ============ */
/* CoWoS 封裝：載板 + 中介層 + 雙邏輯裸晶 + 四顆 HBM + 補強環 */
osat_cowos:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.2,.12,1.55,mat(P,0x14503c,.3,.5),0,-.72,0));          // ABF 載板
 for(let i=0;i<12;i++)g.add(sph(P,.055,M.steel,-.95+i*.17,-.83,.62)); // BGA 錫球
 g.add(P.box(2.0,.1,1.35,M.silicon,0,-.58,0));                       // 矽中介層
 [[-1.02,0],[1.02,0]].forEach(([x,z])=>g.add(P.box(.08,.3,1.4,M.steel,x,-.4,z))); // 補強環
 [[0,-.7],[0,.7]].forEach(([x,z])=>g.add(P.box(2.1,.3,.08,M.steel,x,-.4,z)));
 [-.32,.32].forEach(x=>{g.add(P.box(.56,.2,.95,mat(P,0x2b3a55,.6,.35),x,-.42,0)); // 邏輯裸晶
  g.add(P.box(.42,.05,.75,mat(P,0x38bdf8,.4,.3,.25),x,-.3,0))});
 [-.82,.82].forEach(x=>[-.34,.34].forEach(z=>{                        // HBM 堆疊 ×4
  for(let i=0;i<5;i++)g.add(P.box(.34,.07,.56,i%2?M.darkAlu:M.silicon,x,-.48+i*.075,z));
  g.add(P.box(.3,.04,.5,mat(P,0xa78bfa,.4,.3,.25),x,-.07,z))}));
 label(P,g,'CoWoS',.8,.26,0,-.72,.8);
 return g},
/* 矽中介層：薄矽板 + RDL 佈線 + LSI 矽橋 + 微凸塊墊 */
osat_interposer:function(P){const g=grp(P),M=P.M;
 g.add(P.box(2.15,.09,1.5,M.silicon,0,-.15,0));                      // 中介層本體
 for(let i=0;i<9;i++)g.add(P.box(1.95,.018,.035,M.copper,0,-.095,-.6+i*.15)); // RDL 線
 for(let i=0;i<11;i++)g.add(P.box(.035,.018,1.3,mat(P,0xd98a4b,.9,.35),-.9+i*.18,-.088,0));
 pads(P,g,14,4,.14,.14,-.07,.05);
 [-.42,.42].forEach(x=>{g.add(P.box(.62,.16,.5,mat(P,0x2b3a55,.6,.35),x,.05,0)); // LSI 矽橋
  for(let i=0;i<5;i++)g.add(P.box(.5,.02,.04,M.gold,x,.14,-.16+i*.08))});
 [-.42,.42].forEach(x=>{g.add(P.box(.7,.18,.85,mat(P,0x2b3a55,.6,.35),x,.52,0)); // 展開裸晶
  g.add(P.box(.54,.05,.65,mat(P,0x38bdf8,.4,.3,.25),x,.63,0));
  [-.28,.28].forEach(dx=>g.add(P.cyl(.02,.02,.34,M.accent,x+dx,.3,0,10)))});
 [-.9,.9].forEach(x=>[-.6,.6].forEach(z=>g.add(P.cyl(.04,.04,.55,M.steel,x,-.48,z,12))));
 g.add(P.box(2.0,.08,1.35,M.darkAlu,0,-.8,0));
 label(P,g,'Si INTERPOSER',1.15,.28,0,-.8,.7);
 return g},
/* C4 覆晶凸塊：裸晶 / 錫球陣列 / 底部填充膠 / 載板 剖面展開 */
osat_c4:function(P){const g=grp(P),M=P.M;
 g.add(P.box(1.7,.24,1.15,M.silicon,0,.72,0));                       // 裸晶
 g.add(P.box(1.3,.06,.8,mat(P,0x38bdf8,.4,.3,.22),0,.87,0));
 pads(P,g,9,5,.17,.19,.57,.07);
 for(let i=0;i<9;i++)for(let j=0;j<5;j++)
  g.add(sph(P,.072,M.steel,-.68+i*.17,.34,-.38+j*.19));              // C4 錫球
 const uf=P.box(1.85,.3,1.3,glow(P,0xf59e0b,.28),0,.05,0);g.add(uf); // 底部填充膠
 pads(P,g,9,5,.17,.19,-.16,.07);
 g.add(P.box(2.1,.16,1.45,mat(P,0x14503c,.3,.5),0,-.3,0));           // ABF 載板
 g.add(P.box(2.1,.1,1.45,mat(P,0x1b6b4a,.3,.5),0,-.44,0));
 for(let i=0;i<11;i++)g.add(sph(P,.05,M.steel,-.85+i*.17,-.56,.55));
 [-.95,.95].forEach(x=>g.add(P.cyl(.025,.025,1.5,M.accent,x,.2,0,10))); // 展開導引線
 label(P,g,'C4 BUMP',.8,.26,0,-.3,.75);
 return g},
/* MEMS 探針卡：圓形 PCB + 探針頭 + 針陣列 + 下方晶圓 */
osat_probe:function(P){const g=grp(P),M=P.M;
 const card=P.cyl(1.02,1.02,.09,M.pcb,0,.62,0,56);g.add(card);       // 探針卡
 const ring=torus(P,.78,.05,M.alu,0,.7,0);ring.rotation.x=Math.PI/2;g.add(ring); // 補強環
 for(let i=0;i<12;i++){const a=i/12*Math.PI*2;
  g.add(P.box(.16,.12,.1,M.black,Math.cos(a)*.9,.72,Math.sin(a)*.9))} // 邊緣連接器
 pads(P,g,7,7,.11,.11,.68,.045);
 g.add(P.box(.62,.22,.62,M.darkAlu,0,.42,0));                        // MEMS 探針頭
 for(let i=0;i<7;i++)for(let j=0;j<7;j++)
  g.add(P.cyl(.012,.004,.62,M.gold,-.27+i*.09,-.02,-.27+j*.09,8));   // 探針陣列
 const w=wafer(P,.82,.04,M.silicon,true);w.position.y=-.42;g.add(w); // 待測晶圓
 g.add(P.cyl(.88,.92,.12,M.darkAlu,0,-.54,0,48));                    // 載台
 [-.95,.95].forEach(x=>g.add(P.cyl(.04,.04,1.35,M.steel,x,-.05,-.55,12)));
 label(P,g,'MEMS PROBE',.95,.26,0,-.82,.55);
 g.add(P.box(1.7,.08,.9,M.darkAlu,0,-.82,0));
 return g},

/* ============ waf 矽晶圓 ============ */
/* 單晶晶圓：CZ 晶棒 + 拋光晶圓 */
waf_ingot:function(P){const g=grp(P),M=P.M;
 g.add(P.cyl(.27,.29,1.45,M.silicon,-.72,-.05,-.25,36));             // 單晶晶棒
 g.add(cone(P,.27,.4,M.silicon,-.72,.88,-.25));
 g.add(P.cyl(.3,.3,.06,M.steel,-.72,-.8,-.25,36));
 [-.4,0,.4].forEach(y=>{const r=torus(P,.285,.015,mat(P,0x38bdf8,.5,.3,.3),-.72,y,-.25);
  r.rotation.x=Math.PI/2;g.add(r)});
 const w=wafer(P,.8,.045,M.silicon,false);w.rotation.x=Math.PI/2;
 w.position.set(.32,.1,.15);g.add(w);                                // 拋光晶圓
 const sheen=P.box(.16,1.3,.02,glow(P,0xbfe3ff,.35),.05,.1,.2);sheen.rotation.z=.5;g.add(sheen);
 stand(P,g,1.5);
 label(P,g,'300mm MONO',.9,.26,.32,-.86,.27);
 return g},
/* 磊晶晶圓：基底 + 磊晶層展開 + 原子格點 */
waf_epi:function(P){const g=grp(P),M=P.M;
 const base=wafer(P,.92,.14,mat(P,0x54677f,.85,.3),false);base.position.y=-.42;g.add(base);
 const epi=wafer(P,.92,.05,mat(P,0x2dd4bf,.7,.25,.18),false);epi.position.y=.02;g.add(epi);
 const top=wafer(P,.92,.035,M.silicon,true);top.position.y=.42;g.add(top);
 [-.75,.75].forEach(x=>[-.45,.45].forEach(z=>g.add(P.cyl(.022,.022,1.15,M.accent,x,0,z,10))));
 for(let i=0;i<6;i++)for(let j=0;j<4;j++){const x=-.6+i*.24,z=-.36+j*.24;
  if(x*x+z*z<.62)g.add(sph(P,.035,mat(P,0x2dd4bf,.4,.3,.5),x,.52,z))} // 磊晶原子層
 g.add(P.box(1.7,.08,1.1,M.darkAlu,0,-.85,0));
 label(P,g,'EPI · SiC/GaN',1.05,.28,0,-.85,.57);
 return g},
/* SOI 晶圓：頂層矽 / 氧化絕緣層 / 底層矽 三層展開 */
waf_soi:function(P){const g=grp(P),M=P.M;
 const top=wafer(P,.9,.04,M.silicon,true);top.position.y=.55;g.add(top);
 const ox=wafer(P,.9,.07,mat(P,0xf2f6fa,.2,.35,.12),false);ox.position.y=.08;g.add(ox);
 const bot=wafer(P,.9,.16,mat(P,0x54677f,.85,.3),false);bot.position.y=-.45;g.add(bot);
 [-.8,.8].forEach(x=>g.add(P.cyl(.025,.025,1.5,M.accent,x,.05,0,10)));
 const wg=P.box(1.3,.05,.14,mat(P,0x38bdf8,.4,.25,.5),0,.62,0);g.add(wg); // 矽光波導
 g.add(P.box(1.7,.08,1.1,M.darkAlu,0,-.85,0));
 label(P,g,'SOI WAFER',.9,.26,0,-.85,.57);
 return g},
/* 再生晶圓：晶圓匣 + 多片晶圓 + 抽出的一片 + 循環箭頭 */
waf_reclaim:function(P){const g=grp(P),M=P.M;
 [-.95,.95].forEach(x=>{g.add(P.box(.09,1.6,1.15,M.plastic,x,-.02,-.1));
  for(let i=0;i<6;i++)g.add(P.box(.16,.05,1.05,M.darkAlu,x*(0.92),-.62+i*.24,-.1))}); // 匣槽
 g.add(P.box(2.0,.1,1.2,M.plastic,0,.82,-.1));
 g.add(P.box(2.0,.12,1.2,M.darkAlu,0,-.88,-.1));
 for(let i=0;i<5;i++){const w=wafer(P,.78,.035,i==4?M.silicon:mat(P,0x7d93ab,.85,.3),i==4);
  w.position.set(0,-.55+i*.24,i==4?.42:-.1);if(i==4)w.rotation.x=.18;g.add(w)} // 頂片抽出
 const arc=torus(P,.3,.035,mat(P,0x34d399,.4,.35,.45),.68,.55,.55);
 arc.rotation.z=.6;g.add(arc);                                       // 循環箭頭環
 const head=cone(P,.1,.22,mat(P,0x34d399,.4,.35,.45),.95,.42,.55);
 head.rotation.z=-1.9;g.add(head);
 label(P,g,'RECLAIM',.85,.26,-.45,-.88,.52);
 return g}
});
})();
/* tech-map 3D v2 造型批次 C：cpo / icd / mat / pas / bot（20 模組）
   P: box(w,h,d,mat,x,y,z) cyl(rt,rb,h,mat,x,y,z,seg) led(color,x,y,z,r)
      M{alu,darkAlu,black,plastic,pcb,copper,gold,glass,steel,white,accent,silicon}
      fans[] label(text,w,h) THREE。Group 原點置中，寬約 2.2、高 1.6–2.2。 */
(function(){
'use strict';
function grp(P){return new P.THREE.Group();}
function mesh(P,geo,mat,x,y,z){var m=new P.THREE.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);m.castShadow=true;m.receiveShadow=true;return m;}
function torus(P,R,t,mat,x,y,z,rx,ry){var m=mesh(P,new P.THREE.TorusGeometry(R,t,12,44),mat,x,y,z);m.rotation.x=rx||0;m.rotation.y=ry||0;return m;}
function sph(P,r,mat,x,y,z){return mesh(P,new P.THREE.SphereGeometry(r,16,12),mat,x,y,z);}
/* 面向鏡頭的圓盤（軸向 z） */
function disc(P,r,h,mat,x,y,z,seg){var m=P.cyl(r,r,h,mat,x,y,z,seg||44);m.rotation.x=Math.PI/2;return m;}
/* 沿 x 軸的圓柱 */
function rodX(P,r,len,mat,x,y,z,seg){var m=P.cyl(r,r,len,mat,x,y,z,seg||20);m.rotation.z=Math.PI/2;return m;}
/* 沿 z 軸的圓柱 */
function rodZ(P,r,len,mat,x,y,z,seg){var m=P.cyl(r,r,len,mat,x,y,z,seg||20);m.rotation.x=Math.PI/2;return m;}
function tube(P,pts,r,mat){var v=pts.map(function(p){return new P.THREE.Vector3(p[0],p[1],p[2]);});
  return mesh(P,new P.THREE.TubeGeometry(new P.THREE.CatmullRomCurve3(v),36,r,7),mat,0,0,0);}
function mat(P,color,rough,metal){return new P.THREE.MeshStandardMaterial({color:color,roughness:rough==null?.45:rough,metalness:metal==null?.15:metal});}
function lab(P,g,text,w,h,x,y,z){var l=P.label(text,w,h);l.position.set(x,y,z);g.add(l);return l;}
/* PCB 基板 + 金色走線，y 為板面高度 */
function pcbBase(P,g,y,w,d){g.add(P.box(w||2.2,.1,d||1.45,P.M.pcb,0,y,0));
  for(var i=0;i<7;i++)g.add(P.box((w||2.2)-.3,.012,.025,P.M.gold,0,y+.056,-(d||1.45)/2+.18+i*((d||1.45)-.36)/6));}

window.TM3D_SHAPES=window.TM3D_SHAPES||{};
Object.assign(window.TM3D_SHAPES,{

/* ── cpo 矽光子 ─────────────────────────────── */
/* 光學引擎：PIC 光子晶片 + EIC 堆疊 + 金線 + 微透鏡列 + 光纖出口 */
cpo_oe:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.72);
  g.add(P.box(1.95,.13,1.25,M.silicon,-.05,-.58,0));                    // 矽中介層
  g.add(P.box(1.55,.16,1.0,M.black,-.18,-.43,0));                       // PIC 光子晶片
  for(var i=0;i<6;i++)g.add(P.box(1.35,.02,.045,i%2?M.accent:M.gold,-.18,-.34,-.38+i*.15)); // 波導
  g.add(P.box(.95,.3,.78,M.darkAlu,-.42,-.12,-.05));                    // EIC 電子晶片
  for(var f=0;f<6;f++)g.add(P.box(.9,.72,.05,M.alu,-.42,.38,-.36+f*.13)); // EIC 高鰭散熱器
  for(var w=0;w<7;w++){var x=-.8+w*.13;                                 // 黃金鍵合線弧
    g.add(tube(P,[[x,-.02,.34],[x+.02,.52,.55],[x+.05,-.5,.6]],.012,M.gold));}
  for(var l=0;l<8;l++)g.add(sph(P,.055,M.glass,.62,-.36,-.42+l*.12));   // 微透鏡陣列
  for(var s=0;s<4;s++)g.add(rodX(P,.035,.55,s%2?M.accent:M.white,.92,-.36,-.3+s*.2)); // 光纖短尾
  g.add(P.box(.16,.34,.95,M.plastic,.68,-.42,0));                       // FAU 接口座
  g.add(P.led(0xff2fb3,-.95,-.6,.68,.035));g.add(P.led(0x22d3ee,-.78,-.6,.68,.035));
  lab(P,g,'PIC + EIC',.95,.3,-.35,-.72,.74);
  return g;},

/* FAU：V 型槽座 + 32 芯彩色光纖束扇出 */
cpo_fau:function(P){var g=grp(P),M=P.M;
  var cols=[0xff2fb3,0x22d3ee,0xfacc15,0x34d399,0x818cf8,0xfb7185].map(function(c){return mat(P,c,.4,.05);});
  g.add(P.box(.62,1.25,1.15,M.darkAlu,-.78,0,0));                       // V-Groove 矽座
  g.add(P.box(.66,.16,1.19,M.glass,-.78,.66,0));                        // 玻璃壓蓋
  for(var v=0;v<8;v++)g.add(P.box(.05,.05,1.02,M.black,-.45,-.49+v*.14,0)); // V 槽口
  [[-.78,.52],[ -.78,-.52]].forEach(function(p){g.add(rodZ(P,.07,.08,M.steel,p[0],p[1],.6));}); // 對位銷
  for(var r=0;r<4;r++)for(var c=0;c<8;c++){                             // 4×8=32 芯光纖
    var y=-.42+r*.28,z=-.42+c*.12;
    g.add(tube(P,[[-.47,y,z],[.05,y*1.25,z*1.35],[.72,y*1.55+(r-1.5)*.06,z*1.7]],.026,cols[(r*8+c)%6]));}
  g.add(P.box(.2,1.5,1.35,M.plastic,.92,0,0));                          // 束線護套環
  g.add(P.box(.22,.3,.5,M.black,.92,.86,0));
  lab(P,g,'FAU 32CH',.8,.26,-.78,-.05,.6);
  return g;},

/* ELS 雷射光源盒：可抽換模組、掀蓋露出 InP 雷射列、前面板光口+風扇 */
cpo_els:function(P){var g=grp(P),M=P.M;
  g.add(P.box(2.15,.85,1.4,M.alu,0,-.42,0));                            // 盒體
  g.add(P.box(2.17,.7,.07,M.black,0,-.42,.72));                         // 前面板
  for(var i=0;i<8;i++){var d=P.box(.16,.3,.3,M.silicon,-.84+i*.24,.18,-.15);g.add(d); // InP 雷射二極體列
    g.add(P.led(0xff3355,-.84+i*.24,.36,.02,.028));}
  g.add(P.box(1.95,.08,.55,M.copper,0,-.02,-.15));                      // 雷射載板
  var lid=grp(P);lid.position.set(-.1,.72,-.32);lid.rotation.x=-.5;      // 掀開的上蓋
  lid.add(P.box(2.1,.09,1.35,M.darkAlu,0,0,0));
  for(var f=0;f<11;f++)lid.add(P.box(.07,.26,1.3,M.alu,-.95+f*.19,.17,0)); // 鰭片
  g.add(lid);
  [-.62,-.2].forEach(function(x){g.add(rodZ(P,.13,.1,M.steel,x,-.42,.76)); // 光纖口
    g.add(rodZ(P,.075,.12,M.glass,x,-.42,.78));g.add(P.led(0xff2fb3,x,-.18,.77,.03));});
  var fan=grp(P);fan.position.set(.68,-.42,.77);                         // 冷卻風扇
  fan.add(torus(P,.27,.035,M.plastic,0,0,0));
  var blades=grp(P);
  for(var b=0;b<7;b++){var p=grp(P);p.rotation.z=b/7*Math.PI*2;
    var bl=P.box(.09,.22,.02,M.plastic,0,.15,0);bl.rotation.z=.55;p.add(bl);blades.add(p);}
  fan.add(blades);fan.add(rodZ(P,.09,.06,M.darkAlu,0,0,.01));g.add(fan);P.fans.push(blades);
  g.add(torus(P,.26,.035,M.steel,-.8,.14,.55,0,0));                     // 抽取拉環
  lab(P,g,'ELS CW',.62,.24,-.42,-.78,.77);
  return g;},

/* BGA 封裝爆炸疊層：錫球陣列 / 載板 / 矽中介層 / 裸晶 / IHS 蓋板 */
cpo_test:function(P){var g=grp(P),M=P.M;
  for(var r=0;r<6;r++)for(var c=0;c<10;c++)                             // BGA 錫球陣列
    g.add(sph(P,.062,(r+c)%5?M.steel:M.gold,-.95+c*.21,-.88,-.5+r*.2));
  g.add(P.box(2.2,.12,1.35,M.pcb,0,-.68,0));                            // 載板
  for(var t=0;t<8;t++)g.add(P.box(1.9,.015,.03,M.gold,0,-.61,-.5+t*.14));
  g.add(P.box(1.9,.13,1.15,M.silicon,0,-.34,0));                        // 矽中介層
  for(var w=0;w<5;w++)g.add(P.box(1.6,.02,.04,M.accent,0,-.26,-.36+w*.18)); // 波導
  g.add(P.box(1.15,.16,.8,M.black,-.15,.02,0));                         // 裸晶
  g.add(P.box(.55,.12,.6,M.darkAlu,.68,.0,0));
  var ihs=grp(P);ihs.position.y=.55;                                    // IHS 均熱蓋
  ihs.add(P.box(2.05,.16,1.25,M.alu,0,0,0));
  ihs.add(P.box(2.12,.07,1.32,M.gold,0,-.1,0));                         // 鍍金邊框
  for(var f=0;f<8;f++)ihs.add(P.box(.06,.2,1.1,M.darkAlu,-.84+f*.24,.17,0));
  g.add(ihs);
  [[-1.02,-.58],[1.02,-.58],[-1.02,.58],[1.02,.58]].forEach(function(p){ // 導引柱
    g.add(P.cyl(.035,.035,1.7,M.steel,p[0],-.05,p[1]));});
  lab(P,g,'BGA · IHS',.85,.27,0,-.68,.7);
  return g;},

/* ── icd IC 設計 ────────────────────────────── */
/* AI 張量運算晶片：裸晶上的 Systolic 核心陣列 + SRAM 區塊 */
icd_npu:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.78);
  g.add(P.box(2.0,.18,1.5,M.black,0,-.62,0));                           // 封裝基板
  g.add(P.box(1.5,.2,1.12,M.silicon,-.12,-.42,0));                      // 裸晶
  for(var r=0;r<4;r++)for(var c=0;c<4;c++)                              // 張量核心陣列
    g.add(P.box(.24,.09,.18,(r+c)%3?M.accent:M.gold,-.62+c*.3,-.28,-.36+r*.24));
  g.add(P.box(.34,.14,1.0,M.darkAlu,.72,-.36,0));                       // SRAM 快取
  for(var s=0;s<5;s++)g.add(P.box(.3,.03,.14,M.gold,.72,-.27,-.4+s*.2));
  var lid=P.box(1.9,.1,1.4,M.alu,.06,.42,-.1);lid.rotation.z=.1;lid.rotation.x=-.14;g.add(lid); // 掀起的蓋板
  for(var f=0;f<7;f++){var fin=P.box(.06,.22,1.2,M.darkAlu,-.75+f*.27,.58,-.1);fin.rotation.z=.1;g.add(fin);}
  [[-.85,-.6],[.85,-.6],[-.85,.6],[.85,.6]].forEach(function(p){g.add(P.cyl(.05,.05,.1,M.gold,p[0],-.5,p[1]));});
  g.add(P.led(0x22ff88,.92,-.62,.68,.035));
  lab(P,g,'NPU CORE',.85,.27,-.2,-.78,.75);
  return g;},

/* SerDes 晶片：邊緣 PHY 通道列 + 差分走線 + 金手指 */
icd_serdes:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.72,2.2,1.5);
  g.add(P.box(1.7,.22,1.05,M.black,-.1,-.52,-.12));                     // 主晶片
  g.add(P.box(1.2,.1,.7,M.silicon,-.1,-.36,-.12));
  g.add(P.box(1.7,1.45,.07,M.darkAlu,-.1,.18,-.58));                    // 直立背板
  for(var f=0;f<6;f++)g.add(P.box(1.1,.68,.05,M.alu,-.1,.02,-.42+f*.12)); // 散熱鰭
  for(var i=0;i<8;i++){var x=-.92+i*.26;                                // 224G PHY 通道
    g.add(P.box(.19,.3,.24,M.darkAlu,x,-.42,.48));
    g.add(P.led(i%2?0x22d3ee:0xff2fb3,x,-.24,.62,.026));
    g.add(P.box(.035,.015,.34,M.gold,x-.045,-.66,.18));                 // 差分對走線
    g.add(P.box(.035,.015,.34,M.copper,x+.045,-.66,.18));
    g.add(P.box(.14,.05,.2,M.gold,x,-.7,.78));}                         // 金手指
  var xtal=sph(P,.16,M.steel,.82,-.48,-.45);xtal.scale.set(1,.55,.75);g.add(xtal); // 時脈晶振
  g.add(P.cyl(.11,.11,.3,M.black,.82,-.5,.05));                         // 電源電容
  lab(P,g,'224G SerDes',1.05,.3,-.1,.68,-.53);
  return g;},

/* HBM 控制器：邏輯裸晶 + 寬匯流排走線 + HBM 堆疊 */
icd_hbmctrl:function(P){var g=grp(P),M=P.M;
  g.add(P.box(2.2,.12,1.45,M.silicon,0,-.74,0));                        // 中介層
  g.add(P.box(.95,.24,1.05,M.black,-.55,-.55,0));                       // 控制器裸晶
  for(var r=0;r<3;r++)for(var c=0;c<3;c++)
    g.add(P.box(.2,.07,.24,(r+c)%2?M.accent:M.darkAlu,-.82+c*.27,-.4,-.32+r*.32));
  for(var i=0;i<14;i++)g.add(P.box(.62,.018,.035,i%2?M.gold:M.copper,.08,-.66,-.52+i*.08)); // 2048-bit 寬匯流排
  g.add(P.box(.8,.14,1.1,M.darkAlu,.68,-.6,0));                         // HBM 邏輯基底
  for(var s=0;s<8;s++)                                                  // 8 層 DRAM 堆疊
    g.add(P.box(.74-s*.012,.115,1.02,s%2?M.silicon:M.black,.68+(s%2?.015:-.015),-.44+s*.14,0));
  for(var b=0;b<6;b++)g.add(sph(P,.032,M.gold,.34,-.42,-.45+b*.18));    // 微凸塊
  g.add(P.box(.84,.08,1.14,M.alu,.68,.66,0));                           // HBM 頂蓋
  for(var hf=0;hf<4;hf++)g.add(P.box(.7,.24,.05,M.darkAlu,.68,.82,-.36+hf*.24));
  g.add(P.led(0x22ff88,-.95,-.55,.58,.032));
  lab(P,g,'HBM PHY',.8,.26,-.55,-.74,.75);
  return g;},

/* PMIC：多相電源 — 控制器 + 功率級電感列 + 電容 + 輸出銅排 */
icd_pmic:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.75);
  g.add(P.box(2.05,1.5,.08,M.darkAlu,0,.12,-.64));                      // 電源背板
  for(var vf=0;vf<9;vf++)g.add(P.box(.06,1.3,.05,M.alu,-.88+vf*.22,.12,-.58));
  g.add(P.box(1.9,.03,.9,M.copper,0,-.68,-.1));                         // 銅箔電源平面
  g.add(P.box(.72,.2,.72,M.black,-.68,-.55,.25));                       // PMIC 控制器
  lab(P,g,'PMIC',.55,.2,-.68,-.43,.63);
  for(var i=0;i<4;i++){var x=-.05+i*.34;                                // 4 相功率級
    g.add(P.box(.28,.58,.34,M.darkAlu,x,-.36,-.38));                    // 一體電感
    g.add(P.box(.2,.06,.26,M.copper,x,-.05,-.38));
    g.add(P.box(.24,.14,.3,M.black,x,-.6,.08));                         // MOSFET
    g.add(P.led(0xffb020,x,-.42,.25,.026));}
  for(var c=0;c<3;c++){g.add(P.cyl(.13,.13,.85,M.black,-.85+c*.3,-.25,-.42)); // 輸入電容
    g.add(P.cyl(.13,.13,.05,M.alu,-.85+c*.3,.2,-.42));}
  g.add(P.box(2.0,.14,.22,M.copper,0,-.55,.58));                        // 輸出銅排
  for(var b=0;b<5;b++)g.add(P.cyl(.045,.045,.2,M.gold,-.8+b*.4,-.42,.58)); // 輸出端子
  g.add(tube(P,[[-.68,-.45,-.05],[-.3,-.2,-.3],[.6,-.25,-.38]],.025,M.accent)); // 控制訊號線
  return g;},

/* ── mat 半導體材料 ─────────────────────────── */
/* 12 吋矽晶圓：直立晶圓 + 晶粒格線 + 雙片晶舟座 */
mat_wafer:function(P){var g=grp(P),M=P.M;
  var back=disc(P,.92,.05,M.darkAlu,-.14,.08,-.22);g.add(back);         // 後片晶圓
  g.add(disc(P,.95,.06,M.silicon,.08,.12,0));                           // 主晶圓
  g.add(torus(P,.95,.028,M.steel,.08,.12,.03));                         // 晶圓邊緣
  for(var i=-3;i<=3;i++){var chord=2*Math.sqrt(Math.max(.05,.9*.9-(i*.24)*(i*.24)));
    g.add(P.box(chord,.016,.012,M.black,.08,.12+i*.24,.045));           // 晶粒格線（依弦長）
    g.add(P.box(.016,chord,.012,M.black,.08+i*.24,.12,.045));}
  var shine=P.box(.16,1.5,.01,M.accent,-.32,.12,.05);shine.rotation.z=.5;g.add(shine); // 反射光帶
  g.add(P.box(.3,.1,.1,M.black,.08,-.82,0));                            // Notch 缺口座
  g.add(P.box(1.7,.14,.8,M.plastic,0,-.92,-.05));                       // 晶舟底座
  for(var s=0;s<5;s++)g.add(P.box(.06,.3,.6,M.darkAlu,-.64+s*.32,-.72,-.05)); // 槽位齒
  lab(P,g,'Si 300mm',.8,.26,0,-.92,.37);
  return g;},

/* CMP 鑽石研磨碟：傾斜碟面鑲鑽石粒 + 研磨墊 + 旋轉臂 */
mat_cmp:function(P){var g=grp(P),M=P.M;
  g.add(P.cyl(1.02,1.06,.2,M.plastic,0,-.8,0,48));                      // 研磨平台
  g.add(P.cyl(.96,.96,.09,M.accent,0,-.66,0,48));                       // 研磨墊
  for(var ring=0;ring<3;ring++)g.add(torus(P,.35+ring*.26,.018,M.white,0,-.61,0,Math.PI/2)); // 墊面溝槽
  var head=grp(P);head.position.set(-.05,.28,.05);head.rotation.x=-.42;  // 鑽石碟頭（傾斜面對鏡頭）
  head.add(disc(P,.78,.1,M.steel,0,0,0,48));
  head.add(disc(P,.68,.05,M.darkAlu,0,0,.06,48));
  for(var r2=0;r2<4;r2++)for(var a=0;a<14;a++){var th=a/14*Math.PI*2+r2*.22,rr=.18+r2*.16;
    head.add(sph(P,.032,(a+r2)%3?M.gold:M.white,Math.cos(th)*rr,Math.sin(th)*rr,.1));} // 鑽石磨粒
  head.add(rodZ(P,.16,.16,M.black,0,0,.1));
  g.add(head);
  g.add(tube(P,[[-.05,.62,-.15],[.55,.95,-.4],[1.0,.8,-.45]],.07,M.darkAlu)); // 旋轉臂
  g.add(P.cyl(.14,.17,.55,M.alu,1.0,.45,-.45));                         // 臂座馬達
  g.add(P.cyl(.09,.09,.34,mat(P,0xf59e0b,.35,.05),-.88,-.42,.45));      // 研磨液瓶
  g.add(P.cyl(.05,.05,.12,M.black,-.88,-.2,.45));
  lab(P,g,'CMP DISC',.8,.26,0,-.8,.95);
  return g;},

/* 光阻瓶 + 特氣鋼瓶：琥珀光阻瓶、鋼瓶閥門手輪、管線 */
mat_chem:function(P){var g=grp(P),M=P.M;
  var amber=mat(P,0xb45309,.25,.05);
  g.add(P.cyl(.42,.46,1.15,amber,-.62,-.32,.1,32));                     // EUV 光阻瓶
  g.add(P.cyl(.3,.38,.22,amber,-.62,.36,.1,32));
  g.add(P.cyl(.2,.2,.24,M.black,-.62,.58,.1));                          // 瓶蓋
  for(var i=0;i<10;i++){var th=i/10*Math.PI*2;
    g.add(P.box(.04,.2,.04,M.plastic,-.62+Math.cos(th)*.2,.58,.1+Math.sin(th)*.2));} // 蓋紋
  lab(P,g,'EUV PR',.62,.3,-.62,-.3,.55);
  g.add(P.cyl(.13,.13,.55,M.white,.02,-.6,.35));                        // 表面改質劑小瓶
  g.add(P.cyl(.08,.08,.14,M.accent,.02,-.26,.35));
  g.add(P.cyl(.4,.42,1.55,M.steel,.68,-.12,-.1,36));                    // 特氣鋼瓶
  var dome=sph(P,.4,M.steel,.68,.65,-.1);dome.scale.y=.55;g.add(dome);
  g.add(P.cyl(.43,.43,.3,M.accent,.68,.28,-.1,36));                     // 氣體色帶
  g.add(P.box(.2,.22,.2,M.gold,.68,.95,-.1));                           // 閥門
  var wheel=torus(P,.17,.032,M.black,.68,1.12,-.1,Math.PI/2);g.add(wheel); // 手輪
  for(var s=0;s<3;s++){var sp=P.box(.32,.035,.035,M.black,.68,1.12,-.1);sp.rotation.y=s*Math.PI/3;g.add(sp);}
  g.add(tube(P,[[.58,.95,-.1],[.15,.75,.15],[-.4,.62,.12]],.032,M.steel)); // 輸送管線
  g.add(P.cyl(.09,.09,.05,M.white,.42,.88,.02));                        // 壓力表
  g.add(P.box(2.1,.1,1.15,M.darkAlu,0,-.95,0));                         // 托盤
  return g;},

/* FOUP 載具：白色盒體、透明門窗內見晶圓疊層、提把與底座 */
mat_carrier:function(P){var g=grp(P),M=P.M;
  g.add(P.box(1.65,1.8,1.25,M.white,0,0,-.08));                         // 盒體
  g.add(P.box(1.45,1.55,.07,M.plastic,0,-.02,.58));                     // 前門框
  g.add(P.box(1.18,1.28,.05,M.glass,0,-.02,.63));                       // 透明門窗
  for(var i=0;i<7;i++){var w=P.cyl(.52,.52,.035,i%2?M.silicon:M.darkAlu,0,-.58+i*.19,.42,40);
    g.add(w);}                                                          // 窗內晶圓疊層（水平）
  for(var r=0;r<5;r++){g.add(P.box(.07,1.6,.9,M.plastic,-.86,0,-.08)); // 側肋
    g.add(P.box(.07,1.6,.9,M.plastic,.86,0,-.08));break;}
  g.add(tube(P,[[-.45,.9,-.1],[-.45,1.1,-.1],[.45,1.1,-.1],[.45,.9,-.1]],.055,M.plastic)); // 提把
  g.add(P.box(.5,.16,.1,M.accent,0,.72,.64));                           // 門閂
  g.add(P.led(0x22ff88,.58,.72,.66,.032));
  g.add(P.box(1.8,.14,1.4,M.darkAlu,0,-.94,-.05));                      // 運動學底座
  [[-.7,-.5],[.7,-.5],[0,.55]].forEach(function(p){g.add(P.cyl(.09,.12,.1,M.steel,p[0],-1.03,p[1]));});
  lab(P,g,'FOUP 300',.85,.28,0,-.78,.68);
  return g;},

/* ── pas 被動元件 ───────────────────────────── */
/* MLCC 陣列 + 後方剖面巨型 MLCC 露出千層內電極 */
pas_mlcc:function(P){var g=grp(P),M=P.M;
  var ceramic=mat(P,0xd6b48a,.5,.05);
  pcbBase(P,g,-.82);
  var big=grp(P);big.position.set(0,.18,-.42);                          // 剖面放大 MLCC
  for(var i=0;i<11;i++)big.add(P.box(1.7,.085,.5,i%2?M.steel:ceramic,0,-.5+i*.1,0)); // 內電極層
  big.add(P.box(.24,1.12,.54,M.alu,-.95,0,0));big.add(P.box(.24,1.12,.54,M.alu,.95,0,0)); // 端電極
  g.add(big);
  [-.7,.7].forEach(function(x){g.add(P.box(.12,.42,.3,M.plastic,x,-.58,-.42));}); // 展示支柱
  for(var r=0;r<2;r++)for(var c=0;c<5;c++){var x=-.85+c*.42,z=.28+r*.36; // 板上 MLCC 陣列
    g.add(P.box(.3,.2,.2,ceramic,x,-.65,z));
    g.add(P.box(.07,.21,.21,M.steel,x-.16,-.65,z));
    g.add(P.box(.07,.21,.21,M.steel,x+.16,-.65,z));}
  lab(P,g,'MLCC',.65,.24,0,-.82,.75);
  return g;},

/* 功率電感：中央剖面露出扁平銅線圈 + 兩側一體成形電感 */
pas_inductor:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.82);
  var core=grp(P);core.position.set(0,.05,-.15);                        // 剖面電感
  core.add(P.box(1.15,1.25,.62,M.darkAlu,0,0,-.18));                    // 磁粉芯體（後半）
  core.add(P.box(.34,1.25,.7,M.plastic,-.62,0,0));core.add(P.box(.34,1.25,.7,M.plastic,.62,0,0));
  for(var i=0;i<5;i++)core.add(torus(P,.34,.075,M.copper,0,-.44+i*.22,.12,Math.PI/2)); // 扁平銅線圈
  core.add(P.cyl(.17,.17,1.1,M.steel,0,0,.12));                         // 中柱
  core.add(P.box(.5,.12,.3,M.copper,-.45,-.72,.12));core.add(P.box(.5,.12,.3,M.copper,.45,-.72,.12)); // 引腳
  g.add(core);
  [-.45,.45].forEach(function(x){g.add(P.box(.14,.22,.3,M.plastic,x,-.72,-.15));});
  [-.88,.88].forEach(function(x){                                       // 完整一體成形電感
    g.add(P.box(.42,.5,.55,M.black,x,-.52,.42));
    g.add(P.box(.3,.06,.4,M.copper,x,-.25,.42));
    g.add(P.box(.46,.08,.6,M.steel,x,-.79,.42));});
  lab(P,g,'TLVR',.6,.24,0,-.82,.75);
  return g;},

/* 鉭質電容：橘黃聚合物鉭電容陣列 + 極性色帶 */
pas_tantalum:function(P){var g=grp(P),M=P.M;
  var tant=mat(P,0xf59e0b,.42,.08),tant2=mat(P,0xd97706,.42,.08);
  pcbBase(P,g,-.82);
  function cap(x,y,z,s,m){var c=grp(P);c.position.set(x,y,z);
    c.add(P.box(.52*s,.62*s,.4*s,m,0,0,0));
    c.add(P.box(.1*s,.64*s,.42*s,M.white,.2*s,0,0));                    // 極性色帶
    c.add(P.box(.56*s,.07*s,.44*s,M.steel,0,-.34*s,0));                 // 焊腳
    return c;}
  g.add(P.box(.9,.3,.6,M.plastic,-.55,-.62,-.3));                       // 展示座
  g.add(cap(-.55,.16,-.3,1.85,tant));                                   // 放大主角
  lab(P,g,'Ta +',.55,.24,-.66,.28,.1);
  for(var r=0;r<2;r++)for(var c=0;c<4;c++)
    g.add(cap(-.78+c*.52,-.58,.32+r*.34,.72,(r+c)%2?tant:tant2));       // 陣列
  g.add(cap(.72,-.28,-.35,1.05,tant2));
  return g;},

/* 電流感測電阻：合金分流器橋 + Kelvin 感測腳 + 探棒量測 */
pas_resistor:function(P){var g=grp(P),M=P.M;
  pcbBase(P,g,-.82);
  g.add(P.box(1.5,.16,.85,M.white,0,-.68,-.1));                         // 陶瓷基座
  g.add(P.box(.55,.42,.7,M.copper,-.62,-.4,-.1));                       // 大電流端子
  g.add(P.box(.55,.42,.7,M.copper,.62,-.4,-.1));
  g.add(P.box(.78,.14,.5,M.steel,0,-.18,-.1));                          // 合金感測橋
  for(var i=0;i<5;i++)g.add(P.box(.05,.03,.44,M.black,-.28+i*.14,-.1,-.1)); // 雷射修阻槽
  [-.18,.18].forEach(function(x){g.add(P.cyl(.028,.028,.55,M.gold,x,.12,-.1)); // Kelvin 感測腳
    g.add(sph(P,.05,M.gold,x,.42,-.1));});
  [[-.62,0xef4444],[.62,0x111827]].forEach(function(p){                 // 量測探棒
    var probe=P.cyl(.012,.05,.85,mat(P,p[1],.4,.1),p[0]*1.25,.28,.35);
    probe.rotation.z=p[0]>0?.5:-.5;probe.rotation.x=.35;g.add(probe);
    g.add(tube(P,[[p[0]*1.45,.68,.5],[p[0]*1.15,.95,.2],[p[0]*.6,1.0,-.3]],.028,mat(P,p[1],.5,.05)));});
  for(var d=0;d<3;d++){g.add(P.box(.3,.18,.22,M.black,-.7+d*.7,-.66,.52)); // TVS 保護元件
    g.add(P.box(.06,.19,.23,M.steel,-.87+d*.7,-.66,.52));
    g.add(P.box(.06,.19,.23,M.steel,-.53+d*.7,-.66,.52));}
  lab(P,g,'0.5mΩ',.65,.25,0,-.82,.75);
  return g;},

/* ── bot 人形機器人 ─────────────────────────── */
/* 無框力矩馬達：24 槽定子銅繞組 + 永磁轉子環 + 中空軸承 */
bot_motor:function(P){var g=grp(P),M=P.M;
  g.add(torus(P,.88,.17,M.darkAlu,0,.08,0));                            // 定子鐵芯環
  g.add(torus(P,.99,.07,M.steel,0,.08,-.1));                            // 鈦合金外殼緣
  for(var i=0;i<24;i++){var th=i/24*Math.PI*2;                          // 24 槽銅繞組
    var tooth=P.box(.13,.24,.3,i%2?M.copper:M.gold,Math.cos(th)*.74,.08+Math.sin(th)*.74,0);
    tooth.rotation.z=th+Math.PI/2;g.add(tooth);}
  g.add(torus(P,.55,.11,M.steel,0,.08,.05));                            // 轉子環
  for(var m=0;m<16;m++){var a=m/16*Math.PI*2;                           // 釹鐵硼磁石
    var mag=P.box(.16,.14,.24,m%2?M.accent:M.black,Math.cos(a)*.55,.08+Math.sin(a)*.55,.05);
    mag.rotation.z=a+Math.PI/2;g.add(mag);}
  g.add(torus(P,.34,.06,M.alu,0,.08,.12));                              // 中空軸承
  for(var b=0;b<12;b++){var ba=b/12*Math.PI*2;
    g.add(sph(P,.045,M.steel,Math.cos(ba)*.34,.08+Math.sin(ba)*.34,.12));}
  g.add(P.box(.18,.5,.5,M.plastic,-.62,-.78,0));g.add(P.box(.18,.5,.5,M.plastic,.62,-.78,0)); // 腳座
  g.add(P.box(1.6,.1,.7,M.darkAlu,0,-1.0,0));
  lab(P,g,'TORQUE',.7,.24,0,-1.0,.37);
  return g;},

/* 行星滾柱絲杠：螺旋主軸 + 6 根行星滾柱 + 交叉滾子軸承 */
bot_screw:function(P){var g=grp(P),M=P.M;
  g.add(rodX(P,.3,2.1,M.steel,0,.05,0,36));                             // 主軸
  var pts=[];for(var i=0;i<=90;i++){var t=i/90,th=t*Math.PI*14;         // 螺旋螺紋
    pts.push([-1.0+t*1.55,.05+Math.cos(th)*.31,Math.sin(th)*.31]);}
  g.add(tube(P,pts,.035,M.darkAlu));
  [-.28,.42].forEach(function(x){var ring=torus(P,.52,.09,M.alu,x,.05,0);ring.rotation.y=Math.PI/2;g.add(ring);}); // 螺母端環
  for(var r=0;r<6;r++){var a=r/6*Math.PI*2;                             // 6 根行星滾柱
    var y=.05+Math.cos(a)*.45,z=Math.sin(a)*.45;
    g.add(rodX(P,.11,.72,r%2?M.steel:M.gold,.07,y,z,20));
    for(var gr=0;gr<5;gr++){var groove=torus(P,.11,.016,M.darkAlu,-.2+gr*.14,y,z);groove.rotation.y=Math.PI/2;g.add(groove);}}
  var brg=torus(P,.55,.1,M.darkAlu,.88,.05,0);brg.rotation.y=Math.PI/2;g.add(brg); // 軸承外環
  for(var b=0;b<16;b++){var ba=b/16*Math.PI*2;                          // 交叉滾子
    var roll=P.cyl(.05,.05,.14,M.steel,.88,.05+Math.cos(ba)*.44,Math.sin(ba)*.44);
    roll.rotation.x=ba+(b%2?Math.PI/4:-Math.PI/4);g.add(roll);}
  g.add(rodX(P,.16,.24,M.accent,-1.02,.05,0));                           // 輸入軸端
  [-.75,.75].forEach(function(x){g.add(P.box(.22,.75,.6,M.plastic,x,-.62,0));}); // 支座
  g.add(P.box(2.1,.1,.85,M.darkAlu,0,-1.0,0));
  lab(P,g,'ROLLER SCREW',.95,.26,0,-1.0,.45);
  return g;},

/* 六維力感測器：輻條彈性體 + 應變規 + 編碼器 PCB 環 */
bot_sensor:function(P){var g=grp(P),M=P.M;
  g.add(disc(P,.92,.16,M.darkAlu,0,.08,-.28,48));                       // 編碼器 PCB 背環
  g.add(disc(P,.78,.05,M.pcb,0,.08,-.18,48));
  for(var e=0;e<24;e++){var ea=e/24*Math.PI*2;
    g.add(P.box(.05,.1,.03,M.gold,Math.cos(ea)*.7,.08+Math.sin(ea)*.7,-.14));} // 編碼刻度
  g.add(torus(P,.86,.14,M.alu,0,.08,.05));                              // 外環
  g.add(disc(P,.34,.3,M.steel,0,.08,.05,36));                           // 中心輪轂
  for(var s=0;s<4;s++){var a=s*Math.PI/2+Math.PI/4;                     // 四輻條彈性體
    var spoke=P.box(.62,.2,.18,M.steel,Math.cos(a)*.56,.08+Math.sin(a)*.56,.05);
    spoke.rotation.z=a;g.add(spoke);
    var gauge=P.box(.3,.13,.03,M.accent,Math.cos(a)*.56,.08+Math.sin(a)*.56,.16); // 應變規貼片
    gauge.rotation.z=a;g.add(gauge);
    for(var l=0;l<3;l++){var line=P.box(.24,.02,.012,M.gold,Math.cos(a)*.56,.08+Math.sin(a)*.56,.18);
      line.rotation.z=a;g.add(line);break;}}
  for(var b=0;b<8;b++){var ba=b/8*Math.PI*2;                            // 外環螺栓
    g.add(rodZ(P,.055,.1,M.black,Math.cos(ba)*.86,.08+Math.sin(ba)*.86,.18));}
  g.add(rodZ(P,.13,.12,M.black,0,.08,.24));                             // 中心軸孔
  g.add(tube(P,[[.75,-.45,-.1],[1.05,-.8,.1],[.85,-1.05,.35]],.04,M.black)); // 訊號線
  g.add(P.box(1.5,.1,.6,M.plastic,0,-1.02,0));
  lab(P,g,'6-AXIS F/T',.85,.26,0,-1.02,.32);
  return g;},

/* 靈巧手：掌心 + 五指三節指骨關節（微屈抓握姿態）+ 腱繩 */
bot_hand:function(P){var g=grp(P),M=P.M;
  g.add(P.cyl(.34,.4,.45,M.darkAlu,0,-.8,0,32));                        // 腕部
  g.add(torus(P,.36,.05,M.accent,0,-.6,0,Math.PI/2));
  var palm=P.box(1.15,.92,.42,M.alu,0,-.2,0);g.add(palm);               // 掌心
  g.add(P.box(.95,.74,.06,M.plastic,0,-.2,.23));                        // 掌墊
  for(var t=0;t<4;t++)g.add(tube(P,[[-.4+t*.27,-.62,.26],[-.4+t*.27,-.1,.28],[-.4+t*.27,.28,.2]],.018,M.steel)); // 腱繩
  function finger(x,len,curl,spread){var root=grp(P);root.position.set(x,.26,0);root.rotation.z=spread;
    var parent=root,y=0;
    [1,.78,.6].forEach(function(k,seg){                                 // 三節指骨
      var joint=grp(P);joint.position.y=y;joint.rotation.x=curl*(seg===0?.35:seg===1?.55:.45);
      joint.add(sph(P,.105-seg*.015,M.darkAlu,0,0,0));                  // 關節球
      var L=len*k;
      joint.add(P.box(.17-seg*.02,L,.19-seg*.02,seg===2?M.plastic:M.alu,0,L/2,0));
      joint.add(P.box(.13-seg*.02,L*.8,.04,M.black,0,L/2,.11-seg*.01)); // 指腹觸覺墊
      if(seg===2)joint.add(sph(P,.075,M.accent,0,L,0));                 // 指尖
      parent.add(joint);parent=joint;y=L;});
    return root;}
  g.add(finger(-.42,.36,.5,.1));                                        // 食指
  g.add(finger(-.14,.42,.42,.03));                                      // 中指
  g.add(finger(.14,.39,.55,-.03));                                      // 無名指
  g.add(finger(.42,.3,.7,-.12));                                       // 小指
  var thumb=finger(0,.3,.35,0);thumb.position.set(-.6,-.3,.08);      // 拇指（側向對掌）
  thumb.rotation.z=.85;thumb.rotation.y=-.35;g.add(thumb);
  g.add(P.led(0x22ff88,.42,-.52,.26,.032));
  lab(P,g,'22-DOF',.6,.22,0,-.8,.42);
  return g;}
});
})();
/* tech-map 3D v2 造型批次 D：edg 邊緣AI資安 / leo 低軌衛星 / def 無人機軍工 / ev 電動車 / pwr 重電電網能源
   P 工具包：box/cyl/led 回傳 mesh（自行 add）、M 材質、fans 陣列（animator 以 rotation.z 轉動）、label(text,w,h)、THREE。
   每組 Group 原點置中，寬約 2.2、高約 1.6–2.2。無外部資源。 */
(function () {
  'use strict';
  function grp(P) { return new P.THREE.Group(); }
  function mesh(P, geo, mat, x, y, z) {
    var m = new P.THREE.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function torus(P, r, t, mat, x, y, z, arc) {
    return mesh(P, new P.THREE.TorusGeometry(r, t, 12, 48, arc || Math.PI * 2), mat, x, y, z);
  }
  function sph(P, r, mat, x, y, z) {
    return mesh(P, new P.THREE.SphereGeometry(r, 24, 18), mat, x, y, z);
  }
  function cone(P, r, h, mat, x, y, z) {
    return mesh(P, new P.THREE.ConeGeometry(r, h, 28), mat, x, y, z);
  }
  /* 兩點間圓管（支架 / 線纜 / 管路） */
  function tube(P, a, b, r, mat) {
    var A = new P.THREE.Vector3(a[0], a[1], a[2]), B = new P.THREE.Vector3(b[0], b[1], b[2]);
    var d = B.clone().sub(A), len = d.length();
    var m = P.cyl(r, r, len, mat, 0, 0, 0, 12);
    m.position.copy(A.clone().add(B).multiplyScalar(0.5));
    m.quaternion.setFromUnitVectors(new P.THREE.Vector3(0, 1, 0), d.normalize());
    return m;
  }
  /* 正面風扇（XY 平面，blades 推入 P.fans 以 rotation.z 轉） */
  function fan(P, g, x, y, z, r, mat) {
    var f = grp(P); f.position.set(x, y, z);
    f.add(torus(P, r, r * 0.13, P.M.plastic, 0, 0, 0));
    var hub = P.cyl(r * 0.36, r * 0.36, 0.07, P.M.darkAlu, 0, 0, 0.01); hub.rotation.x = Math.PI / 2; f.add(hub);
    var blades = grp(P);
    for (var i = 0; i < 9; i++) {
      var pivot = grp(P); pivot.rotation.z = i / 9 * Math.PI * 2;
      var b = P.box(r * 0.3, r * 0.82, 0.02, mat || P.M.plastic, 0, r * 0.58, 0);
      b.rotation.z = 0.5; pivot.add(b); blades.add(pivot);
    }
    blades.position.z = 0.005; f.add(blades); P.fans.push(blades); g.add(f);
    return f;
  }
  /* 水平旋翼 / 掃描頭：wrapper 轉 x 使內層 rotation.z 對應世界 Y 軸旋轉 */
  function rotorY(P, g, x, y, z, r, mat) {
    var wrap = grp(P); wrap.position.set(x, y, z); wrap.rotation.x = Math.PI / 2;
    var blades = grp(P);
    for (var i = 0; i < 3; i++) {
      var pivot = grp(P); pivot.rotation.z = i / 3 * Math.PI * 2;
      var b = P.box(r * 0.16, r, 0.015, mat || P.M.black, 0, r * 0.5, 0);
      b.rotation.y = 0.35; pivot.add(b); blades.add(pivot);
    }
    wrap.add(blades); P.fans.push(blades); g.add(wrap);
    return wrap;
  }
  function lab(P, g, text, w, h, x, y, z) {
    var l = P.label(text, w, h); l.position.set(x, y, z); g.add(l); return l;
  }
  function ports(P, g, n, x0, dx, y, z, w, h) {
    for (var i = 0; i < n; i++) g.add(P.box(w || 0.16, h || 0.15, 0.05, P.M.plastic, x0 + i * dx, y, z));
  }
  function ledRow(P, g, colors, x0, dx, y, z, r) {
    colors.forEach(function (c, i) { g.add(P.led(c, x0 + i * dx, y, z, r || 0.026)); });
  }

  window.TM3D_SHAPES = window.TM3D_SHAPES || {};
  Object.assign(window.TM3D_SHAPES, {

    /* ===== edg 邊緣AI與資安（改寫自 edg-3d-demo-v2 示範版） ===== */

    /* 工業電腦：鋁擠鰭片無風扇機殼 */
    edg_pc: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.2, 0.72, 1.45, M.alu, 0, -0.28, 0));
      for (var i = 0; i < 14; i++) g.add(P.box(2.24, 0.42, 0.055, M.darkAlu, 0, 0.29, -0.65 + i * 0.1)); // 散熱鰭片
      g.add(P.box(2.22, 0.6, 0.06, M.black, 0, -0.26, 0.75));                                            // 前面板
      lab(P, g, 'EDGE AI PC', 1.0, 0.3, -0.5, -0.18, 0.79);
      ports(P, g, 3, 0.3, 0.26, -0.14, 0.79);                                                            // 網路埠
      ledRow(P, g, [0x22ff88, 0xffb020, 0x38bdf8], 0.32, 0.26, -0.42, 0.8);
      [[-1.0, 0.62], [1.0, 0.62], [-1.0, -0.62], [1.0, -0.62]].forEach(function (p) {
        g.add(P.cyl(0.045, 0.045, 0.06, M.darkAlu, p[0], 0.1, p[1]));                                    // 殼體螺絲
        g.add(P.box(0.22, 0.1, 0.22, M.black, p[0], -0.69, p[1]));                                       // 腳墊
      });
      g.add(P.box(2.24, 0.07, 0.1, M.accent, 0, 0.53, 0.68));                                            // 品牌色條
      return g;
    },

    /* AI 加速卡：雙風扇 + 熱導管 + 金手指 */
    edg_gpu: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.2, 1.35, 0.08, M.pcb, 0.05, 0.05, -0.2));                                            // PCB
      g.add(P.box(2.12, 1.24, 0.32, M.black, 0.05, 0.05, -0.02));                                        // 導風罩
      g.add(P.box(2.12, 0.12, 0.34, M.darkAlu, 0.05, 0.72, -0.02));
      fan(P, g, -0.48, 0.12, 0.16, 0.4);
      fan(P, g, 0.58, 0.12, 0.16, 0.4);
      for (var i = 0; i < 3; i++) {                                                                      // 熱導管
        var pipe = P.cyl(0.035, 0.035, 1.95, M.copper, 0.05, 0.6 - i * 0.13, -0.17);
        pipe.rotation.z = Math.PI / 2; g.add(pipe);
      }
      for (var j = 0; j < 12; j++) g.add(P.box(0.09, 0.2, 0.03, M.gold, -0.75 + j * 0.14, -0.72, -0.2)); // 金手指
      g.add(P.box(0.06, 1.5, 0.55, M.darkAlu, -1.08, 0.05, -0.08));                                      // 擋板
      [0.42, 0.1, -0.22].forEach(function (y) { g.add(P.box(0.03, 0.18, 0.32, M.black, -1.12, y, -0.08)); });
      g.add(P.box(0.5, 0.16, 0.2, M.white, 0.78, 0.82, -0.1));                                           // 8pin 電源座
      g.add(P.led(0xa78bfa, 0.95, 0.58, 0.16, 0.035));
      lab(P, g, 'GPU / NPU', 0.85, 0.26, 0.05, -0.48, 0.15);
      return g;
    },

    /* POS 終端：傾斜觸控螢幕 + 底座 + PoE 埠 */
    edg_pos: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.7, 0.16, 1.25, M.plastic, 0, -0.92, 0));                                             // 底座
      g.add(P.box(1.5, 0.34, 0.85, M.black, 0, -0.67, -0.08));
      var neck = P.box(0.34, 0.8, 0.14, M.darkAlu, 0, -0.28, -0.3); neck.rotation.x = 0.22; g.add(neck);
      var scr = grp(P); scr.position.set(0, 0.42, -0.1); scr.rotation.x = -0.28;
      scr.add(P.box(1.95, 1.32, 0.09, M.black));
      scr.add(P.box(1.8, 1.17, 0.02, M.glass, 0, 0, 0.05));
      for (var r = 0; r < 3; r++) for (var c = 0; c < 4; c++)                                            // 結帳 UI 磚
        scr.add(P.box(0.36, 0.26, 0.015, (r + c) % 3 ? M.plastic : M.accent, -0.63 + c * 0.42, 0.28 - r * 0.36, 0.065));
      lab(P, scr, 'POS · OT/IT', 0.95, 0.24, -0.35, 0.52, 0.07);
      g.add(scr);
      ports(P, g, 4, -0.55, 0.26, -0.67, 0.37);                                                          // PoE 埠
      ledRow(P, g, [0x22ff88, 0x22ff88, 0xffb020], 0.42, 0.18, -0.67, 0.38);
      return g;
    },

    /* 資安閘道：1U 防火牆端口陣列 + 天線 */
    edg_fw: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.2, 0.62, 1.5, M.darkAlu, 0, -0.42, 0));
      g.add(P.box(2.22, 0.56, 0.06, M.black, 0, -0.42, 0.77));                                           // 前面板
      lab(P, g, 'ZERO TRUST', 0.85, 0.28, -0.58, -0.36, 0.81);
      for (var i = 0; i < 5; i++) {
        var x = 0.18 + i * 0.2;
        g.add(P.box(0.16, 0.2, 0.05, M.plastic, x, -0.32, 0.8));
        g.add(P.led(i % 3 ? 0x22ff88 : 0xffb020, x - 0.04, -0.56, 0.81, 0.02));
        g.add(P.led(0x38bdf8, x + 0.04, -0.56, 0.81, 0.02));
      }
      for (var j = 0; j < 9; j++) g.add(P.box(0.06, 0.02, 1.25, M.black, -0.95 + j * 0.24, -0.1, 0));    // 頂部散熱孔
      [-1.14, 1.14].forEach(function (x) { g.add(P.box(0.08, 0.56, 0.9, M.alu, x, -0.42, 0.3)); });      // 機架耳
      [-0.85, 0.85].forEach(function (x) {                                                               // Wi-Fi 天線
        var a = P.cyl(0.035, 0.05, 0.95, M.black, x, 0.38, -0.62); a.rotation.x = -0.12; g.add(a);
        g.add(P.cyl(0.07, 0.07, 0.1, M.plastic, x, -0.06, -0.57));
      });
      g.add(P.box(0.34, 0.2, 0.04, M.accent, -0.58, -0.62, 0.81));                                       // 狀態色塊
      return g;
    },

    /* ===== leo 低軌衛星 ===== */

    /* 相位陣列天線：傾斜平板 + 陣元格 + 波導管 */
    leo_array: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.cyl(0.42, 0.52, 0.22, M.darkAlu, 0, -0.95, 0));                                            // 底座
      g.add(P.cyl(0.13, 0.17, 0.55, M.steel, 0, -0.6, -0.05));                                           // 立柱
      var panel = grp(P); panel.position.set(0, 0.28, 0); panel.rotation.x = -0.42;
      panel.add(P.box(2.1, 1.45, 0.12, M.white));
      panel.add(P.box(2.16, 0.09, 0.14, M.darkAlu, 0, 0.74, 0));
      panel.add(P.box(2.16, 0.09, 0.14, M.darkAlu, 0, -0.74, 0));
      for (var r = 0; r < 6; r++) for (var c = 0; c < 9; c++) {                                          // 陣元
        var el = P.cyl(0.045, 0.045, 0.03, (r + c) % 4 ? M.gold : M.accent, -0.88 + c * 0.22, -0.55 + r * 0.22, 0.07, 12);
        el.rotation.x = Math.PI / 2; panel.add(el);
      }
      for (var i = 0; i < 4; i++) {                                                                      // 背面波導
        var w = P.cyl(0.045, 0.045, 1.9, M.copper, 0, -0.48 + i * 0.32, -0.13);
        w.rotation.z = Math.PI / 2; panel.add(w);
      }
      g.add(panel);
      g.add(tube(P, [0, -0.45, -0.1], [0, -0.05, -0.42], 0.05, M.steel));                                // 俯仰支撐
      ledRow(P, g, [0x22ff88, 0x38bdf8], -0.12, 0.24, -0.95, 0.48);
      lab(P, g, 'Ka / E / V', 0.8, 0.24, 0, -0.95, 0.52);
      return g;
    },

    /* 星間雷射終端：萬向雲台望遠鏡 */
    leo_laser: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.15, 0.5, 1.0, M.gold, 0, -0.78, 0));                                                 // 金箔電子艙
      g.add(P.box(1.2, 0.1, 1.05, M.darkAlu, 0, -0.5, 0));
      g.add(P.cyl(0.3, 0.36, 0.24, M.darkAlu, 0, -0.34, 0));                                             // 方位轉台
      [-0.42, 0.42].forEach(function (x) { g.add(P.box(0.12, 0.75, 0.34, M.alu, x, 0.12, 0)); });        // 雲台叉臂
      var scope = grp(P); scope.position.set(0, 0.42, 0); scope.rotation.x = -0.62;                      // 仰角
      var barrel = P.cyl(0.3, 0.36, 1.15, M.white, 0, 0, 0); barrel.rotation.x = Math.PI / 2; scope.add(barrel);
      var shade = P.cyl(0.4, 0.32, 0.34, M.black, 0, 0, 0.68); shade.rotation.x = Math.PI / 2; scope.add(shade);
      var lens = P.cyl(0.27, 0.27, 0.04, M.glass, 0, 0, 0.6); lens.rotation.x = Math.PI / 2; scope.add(lens);
      scope.add(torus(P, 0.31, 0.035, M.accent, 0, 0, 0.45));
      var eye = P.cyl(0.13, 0.17, 0.3, M.darkAlu, 0, 0, -0.68); eye.rotation.x = Math.PI / 2; scope.add(eye);
      g.add(scope);
      g.add(tube(P, [0.3, -0.15, -0.4], [0.45, -0.55, -0.45], 0.035, M.copper));                         // 光纖束
      g.add(tube(P, [-0.3, -0.15, -0.4], [-0.45, -0.55, -0.45], 0.035, M.copper));
      g.add(P.led(0xff3860, 0, 0.98, 0.42, 0.04));                                                       // 雷射指示
      lab(P, g, 'OISL 1550nm', 0.9, 0.26, 0, -0.78, 0.52);
      return g;
    },

    /* 衛星本體 + 太陽能翼 */
    leo_sat: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(0.72, 1.05, 0.72, M.gold, 0, 0.05, 0));                                                // 星體（金箔）
      g.add(P.box(0.78, 0.14, 0.78, M.darkAlu, 0, 0.62, 0));
      [-1, 1].forEach(function (s) {
        var wing = grp(P); wing.position.set(s * 0.72, 0.12, 0); wing.rotation.y = s * 0.1;
        wing.add(P.box(0.72, 1.35, 0.05, M.darkAlu));
        for (var r = 0; r < 5; r++) for (var c = 0; c < 3; c++)
          wing.add(P.box(0.2, 0.23, 0.02, M.silicon, -0.23 + c * 0.23, -0.52 + r * 0.26, 0.04));          // 太陽能電池
        g.add(wing);
        var boom = P.cyl(0.04, 0.04, 0.4, M.steel, s * 0.42, 0.12, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
      });
      var dishMat = M.white.clone ? M.white.clone() : M.white;
      if (dishMat.side !== undefined) dishMat.side = P.THREE.DoubleSide;
      var dish = mesh(P, new P.THREE.SphereGeometry(0.55, 28, 14, 0, Math.PI * 2, 0, 0.85), dishMat, 0, -0.62, 0.1);
      dish.rotation.x = Math.PI * 0.82; g.add(dish);                                                     // 對地天線
      g.add(tube(P, [0, -0.5, 0], [0, -0.88, 0.28], 0.03, M.steel));
      g.add(sph(P, 0.07, M.accent, 0, -0.9, 0.3));                                                       // 饋源
      var noz = cone(P, 0.17, 0.3, M.darkAlu, 0, -0.62, -0.28); noz.rotation.x = Math.PI; g.add(noz);    // 推進噴嘴
      g.add(P.cyl(0.025, 0.025, 0.5, M.steel, 0.24, 0.92, 0));                                           // 遙測天線
      g.add(P.led(0xff3860, 0.24, 1.18, 0, 0.035));
      lab(P, g, 'LEO SAT', 0.6, 0.22, 0, 0.05, 0.38);
      return g;
    },

    /* 用戶碟盤終端：傾斜平板 + 路由器 */
    leo_dish: function (P) {
      var g = grp(P), M = P.M;
      var panel = grp(P); panel.position.set(-0.25, 0.32, 0); panel.rotation.x = -0.72; panel.rotation.z = 0.08;
      panel.add(P.box(1.55, 1.05, 0.09, M.white));
      for (var r = 0; r < 4; r++) for (var c = 0; c < 6; c++) {
        var dot = P.cyl(0.035, 0.035, 0.02, M.darkAlu, -0.6 + c * 0.24, -0.36 + r * 0.24, 0.055, 10);
        dot.rotation.x = Math.PI / 2; panel.add(dot);
      }
      panel.add(P.box(1.55, 0.08, 0.1, M.accent, 0, -0.52, 0));
      g.add(panel);
      g.add(tube(P, [-0.25, -0.05, -0.15], [-0.75, -0.95, 0.35], 0.045, M.steel));                       // 三腳架
      g.add(tube(P, [-0.25, -0.05, -0.15], [0.25, -0.95, 0.35], 0.045, M.steel));
      g.add(tube(P, [-0.25, -0.05, -0.15], [-0.25, -0.95, -0.55], 0.045, M.steel));
      g.add(P.cyl(0.11, 0.13, 0.3, M.darkAlu, -0.25, -0.12, -0.12));                                     // 馬達座
      g.add(P.box(0.52, 0.72, 0.3, M.plastic, 0.82, -0.6, 0.25));                                        // 路由器
      g.add(P.box(0.54, 0.08, 0.32, M.black, 0.82, -0.22, 0.25));
      ledRow(P, g, [0x22ff88, 0x38bdf8, 0xffb020], 0.68, 0.14, -0.45, 0.41, 0.022);
      g.add(tube(P, [-0.1, -0.2, -0.2], [0.62, -0.85, 0.15], 0.028, M.black));                           // 線纜
      lab(P, g, 'USER TERM', 0.48, 0.18, 0.82, -0.72, 0.41);
      return g;
    },

    /* ===== def 無人機軍工 ===== */

    /* 無人機：四旋翼 + EO/IR 雲台 */
    def_uav: function (P) {
      var g = grp(P), M = P.M;
      var body = P.cyl(0.24, 0.3, 1.15, M.darkAlu, 0, 0.28, 0); body.rotation.x = Math.PI / 2; g.add(body);
      g.add(sph(P, 0.24, M.darkAlu, 0, 0.28, 0.58));                                                     // 機鼻
      g.add(P.box(0.4, 0.16, 0.7, M.black, 0, 0.52, -0.05));                                             // 電池 / 飛控艙
      g.add(P.box(0.44, 0.05, 0.3, M.accent, 0, 0.62, -0.25));
      [[-0.78, 0.55], [0.78, 0.55], [-0.78, -0.55], [0.78, -0.55]].forEach(function (p, i) {
        g.add(tube(P, [p[0] * 0.25, 0.34, p[1] * 0.6], [p[0], 0.42, p[1]], 0.045, M.black));              // 機臂
        g.add(P.cyl(0.09, 0.11, 0.16, M.darkAlu, p[0], 0.46, p[1]));                                     // 馬達
        rotorY(P, g, p[0], 0.58, p[1], 0.34);
        g.add(P.led(i % 2 ? 0x22ff88 : 0xff3860, p[0], 0.36, p[1], 0.03));                               // 航行燈
      });
      g.add(sph(P, 0.19, M.white, 0, -0.02, 0.42));                                                      // EO/IR 雲台球
      var eye = P.cyl(0.09, 0.11, 0.1, M.glass, 0, -0.04, 0.58); eye.rotation.x = Math.PI / 2; g.add(eye);
      g.add(P.led(0x38bdf8, 0.12, 0.08, 0.55, 0.025));
      [-0.28, 0.28].forEach(function (x) {                                                               // 起落架
        g.add(tube(P, [x, 0.1, 0.35], [x, -0.78, 0.45], 0.035, M.steel));
        g.add(tube(P, [x, 0.1, -0.35], [x, -0.78, -0.45], 0.035, M.steel));
        var skid = P.cyl(0.035, 0.035, 1.05, M.steel, x, -0.8, 0); skid.rotation.x = Math.PI / 2; g.add(skid);
      });
      var ant = P.cyl(0.02, 0.03, 0.55, M.black, 0.15, 0.85, -0.45); ant.rotation.z = -0.25; g.add(ant);
      return g;
    },

    /* 噴射發動機：進氣風扇 + 機匣 + 尾錐 */
    def_jet: function (P) {
      var g = grp(P), M = P.M;
      var nac = P.cyl(0.82, 0.72, 1.35, M.alu, 0, 0, -0.1); nac.rotation.x = Math.PI / 2; g.add(nac);    // 短艙
      g.add(torus(P, 0.8, 0.09, M.darkAlu, 0, 0, 0.55));                                                 // 進氣唇口
      var duct = P.cyl(0.72, 0.72, 0.06, M.black, 0, 0, 0.42); duct.rotation.x = Math.PI / 2; g.add(duct);
      fan(P, g, 0, 0, 0.48, 0.62, M.steel);                                                              // 風扇葉片
      var spin = cone(P, 0.2, 0.45, M.accent, 0, 0, 0.62); spin.rotation.x = Math.PI / 2; g.add(spin);   // 整流錐
      [-0.25, -0.55].forEach(function (z) { g.add(torus(P, 0.8, 0.035, M.darkAlu, 0, 0, z)); });         // 機匣環
      var tail = cone(P, 0.42, 0.7, M.steel, 0, 0, -0.95); tail.rotation.x = -Math.PI / 2; g.add(tail);  // 尾錐
      var noz = P.cyl(0.55, 0.68, 0.35, M.darkAlu, 0, 0, -0.82); noz.rotation.x = Math.PI / 2; g.add(noz);
      g.add(P.box(0.16, 0.5, 0.95, M.darkAlu, 0, 0.98, -0.15));                                          // 吊掛
      for (var i = 0; i < 6; i++) {                                                                      // 外部管路
        var a = i / 6 * Math.PI * 2;
        var pipe = P.cyl(0.03, 0.03, 1.0, M.copper, Math.cos(a) * 0.84, Math.sin(a) * 0.84, -0.25);
        pipe.rotation.x = Math.PI / 2; g.add(pipe);
      }
      lab(P, g, 'TURBOFAN', 0.8, 0.24, 0, -0.62, 0.62);
      g.scale.setScalar(1.08);
      return g;
    },

    /* AESA 雷達：陣面 + GaN 陣元 + 旋轉座 */
    def_aesa: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.5, 0.28, 1.1, M.darkAlu, 0, -0.92, 0));                                              // 車載基座
      g.add(P.cyl(0.42, 0.5, 0.3, M.steel, 0, -0.64, -0.05));                                            // 旋轉座
      var face = grp(P); face.position.set(0, 0.32, 0); face.rotation.x = -0.3;
      var panel = P.cyl(0.98, 0.98, 0.16, M.darkAlu, 0, 0, 0, 8); panel.rotation.x = Math.PI / 2; face.add(panel); // 八角陣面
      for (var r = -3; r <= 3; r++) for (var c = -3; c <= 3; c++) {
        if (Math.abs(r) + Math.abs(c) > 5) continue;
        var el = P.cyl(0.055, 0.055, 0.05, (r + c) % 3 ? M.gold : M.accent, c * 0.24, r * 0.24, 0.1, 10);
        el.rotation.x = Math.PI / 2; face.add(el);                                                       // GaN 陣元
      }
      face.add(P.box(1.1, 0.9, 0.3, M.black, 0, 0, -0.24));                                              // 背面冷卻艙
      for (var i = 0; i < 4; i++) {
        var pipe = P.cyl(0.035, 0.035, 1.0, M.copper, 0, -0.33 + i * 0.22, -0.42);
        pipe.rotation.z = Math.PI / 2; face.add(pipe);
      }
      g.add(face);
      g.add(tube(P, [0, -0.5, -0.1], [0, -0.05, -0.42], 0.07, M.steel));
      ledRow(P, g, [0x22ff88, 0xffb020, 0xff3860], -0.2, 0.2, -0.92, 0.57);
      lab(P, g, 'AESA GaN', 0.8, 0.24, 0.42, -0.92, 0.57);
      return g;
    },

    /* 地面控制站：強固筆電式主控台 */
    def_gcs: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.9, 0.3, 1.25, M.darkAlu, 0, -0.78, 0.05));                                           // 強固機箱
      g.add(P.box(1.94, 0.1, 1.29, M.black, 0, -0.6, 0.05));                                             // 防撞邊框
      for (var r = 0; r < 3; r++) for (var c = 0; c < 10; c++)                                           // 鍵盤
        g.add(P.box(0.13, 0.03, 0.13, M.plastic, -0.72 + c * 0.16, -0.53, 0.08 + r * 0.18));
      g.add(P.box(0.5, 0.03, 0.3, M.glass, 0, -0.53, 0.62));                                             // 觸控板
      var lid = grp(P); lid.position.set(0, -0.55, -0.52); lid.rotation.x = -0.32;
      lid.add(P.box(1.9, 1.35, 0.12, M.darkAlu, 0, 0.68, 0));
      lid.add(P.box(1.7, 1.15, 0.03, M.glass, 0, 0.68, 0.07));
      for (var i = 0; i < 4; i++) lid.add(P.box(0.36, 0.22, 0.015, i % 2 ? M.accent : M.plastic, -0.6 + (i % 2) * 0.85, 0.92 - Math.floor(i / 2) * 0.5, 0.09));
      lab(P, lid, 'GCS · UAV LINK', 1.1, 0.26, 0, 1.22, 0.09);
      g.add(lid);
      [-0.8, 0.8].forEach(function (x) {                                                                 // 天線
        var a = P.cyl(0.025, 0.04, 0.85, M.black, x, 0.55, -0.68); a.rotation.z = x > 0 ? -0.18 : 0.18; g.add(a);
        g.add(P.led(0x22ff88, x * 1.08, 0.98, -0.68, 0.03));
      });
      var handle = torus(P, 0.32, 0.04, M.black, 0, -0.78, 0.72, Math.PI); g.add(handle);                // 提把
      ledRow(P, g, [0x22ff88, 0x38bdf8, 0xffb020], -0.75, 0.18, -0.78, 0.69);
      return g;
    },

    /* ===== ev 電動車 ===== */

    /* 滑板底盤：電池包 + 車輪 + 電驅 */
    ev_skate: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.2, 0.2, 1.15, M.darkAlu, 0, -0.18, 0));                                              // 底盤甲板
      g.add(P.box(1.55, 0.24, 0.95, M.black, 0, 0.02, 0));                                               // 電池包
      for (var r = 0; r < 3; r++) for (var c = 0; c < 8; c++)                                            // 電芯模組
        g.add(P.box(0.16, 0.05, 0.24, (r + c) % 4 ? M.silicon : M.accent, -0.66 + c * 0.19, 0.17, -0.3 + r * 0.3));
      [[-0.82, 0.62], [0.82, 0.62], [-0.82, -0.62], [0.82, -0.62]].forEach(function (p) {
        var wheel = P.cyl(0.34, 0.34, 0.2, M.black, p[0], -0.42, p[1], 28); wheel.rotation.x = Math.PI / 2; g.add(wheel);
        var hub = P.cyl(0.16, 0.16, 0.22, M.alu, p[0], -0.42, p[1], 20); hub.rotation.x = Math.PI / 2; g.add(hub);
        g.add(tube(P, [p[0] * 0.55, -0.1, p[1] * 0.6], [p[0], -0.38, p[1] * 0.85], 0.04, M.steel));       // 懸吊臂
      });
      [-0.82, 0.82].forEach(function (x) {                                                               // 電驅軸
        var motor = P.cyl(0.17, 0.17, 0.85, M.steel, x, -0.42, 0); motor.rotation.x = Math.PI / 2; g.add(motor);
        g.add(P.box(0.42, 0.22, 0.5, M.plastic, x, 0.02, 0));                                            // SiC 逆變器
      });
      g.add(tube(P, [-0.6, 0.16, 0.3], [-0.82, 0.05, 0.1], 0.04, M.accent));                             // 高壓線束
      g.add(tube(P, [0.6, 0.16, -0.3], [0.82, 0.05, -0.1], 0.04, M.accent));
      g.add(P.box(0.5, 0.34, 0.7, M.plastic, 0, 0.42, 0));                                               // OBC / 中央控制
      ledRow(P, g, [0x22ff88, 0x38bdf8], -0.12, 0.24, 0.42, 0.37);
      lab(P, g, '800V SiC', 0.7, 0.22, 0, -0.18, 0.6);
      return g;
    },

    /* LiDAR 感測：車頂感測橫樑 */
    ev_lidar: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.9, 0.14, 0.85, M.darkAlu, 0, -0.92, 0));                                             // 車頂基座
      [-0.7, 0.7].forEach(function (x) { g.add(P.box(0.14, 0.55, 0.3, M.black, x, -0.58, 0)); });        // 支柱
      g.add(P.box(2.1, 0.2, 0.55, M.black, 0, -0.22, 0));                                                // 感測橫樑
      var head = grp(P); head.position.set(0, 0.32, 0);
      head.add(P.cyl(0.34, 0.38, 0.62, M.plastic, 0, 0, 0));                                             // LiDAR 本體
      head.add(P.cyl(0.35, 0.35, 0.3, M.glass, 0, 0.05, 0));                                             // 光學窗
      head.add(P.cyl(0.3, 0.34, 0.1, M.darkAlu, 0, 0.36, 0));
      var scanWrap = grp(P); scanWrap.rotation.x = Math.PI / 2; scanWrap.position.y = 0.05;              // 掃描環（隨 fans 轉）
      var scan = grp(P);
      scan.add(torus(P, 0.52, 0.018, M.accent, 0, 0, 0));
      scan.add(P.box(0.5, 0.035, 0.02, M.accent, 0.26, 0, 0));
      scanWrap.add(scan); head.add(scanWrap); P.fans.push(scan);
      g.add(head);
      [-0.78, 0.78].forEach(function (x) {                                                               // 相機莢艙
        g.add(P.box(0.42, 0.34, 0.42, M.plastic, x, 0.05, 0));
        var lens = P.cyl(0.11, 0.13, 0.08, M.glass, x, 0.08, 0.24); lens.rotation.x = Math.PI / 2; g.add(lens);
        g.add(P.led(0x38bdf8, x + 0.14, -0.06, 0.24, 0.025));
      });
      ledRow(P, g, [0x22ff88, 0xffb020, 0x22ff88], -0.2, 0.2, -0.22, 0.3);
      lab(P, g, 'LiDAR 905nm', 0.85, 0.24, 0, -0.92, 0.45);
      return g;
    },

    /* 毫米波雷達：天線罩 + PCB + 射頻晶片 */
    ev_mmwave: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(0.9, 0.16, 0.7, M.darkAlu, 0, -0.95, 0));                                              // 底座
      g.add(P.box(0.16, 0.5, 0.16, M.steel, 0, -0.65, -0.1));                                            // 支架
      var mod = grp(P); mod.position.set(0, 0.12, 0); mod.rotation.x = -0.12;
      mod.add(P.box(1.55, 1.15, 0.16, M.white, 0, 0, 0.22));                                             // 天線罩
      mod.add(torus(P, 0.34, 0.03, M.accent, 0, 0.05, 0.32));
      mod.add(sph(P, 0.09, M.accent, 0, 0.05, 0.32));
      mod.add(P.box(1.45, 1.05, 0.07, M.pcb, 0, 0, 0.02));                                               // 雷達 PCB
      for (var r = 0; r < 4; r++) for (var c = 0; c < 6; c++)                                            // 貼片天線陣列
        mod.add(P.box(0.14, 0.14, 0.02, M.gold, -0.58 + c * 0.23, -0.36 + r * 0.24, 0.07));
      mod.add(P.box(0.55, 0.55, 0.1, M.silicon, -0.35, 0, -0.08));                                       // RF SoC
      mod.add(P.box(0.4, 0.4, 0.08, M.black, 0.42, 0.18, -0.07));
      for (var i = 0; i < 8; i++) mod.add(P.box(0.05, 0.5, 0.12, M.darkAlu, -0.63 + i * 0.18, -0.15, -0.14)); // 散熱鰭
      g.add(mod);
      [0.55, 0.8, 1.05].forEach(function (r, i) {                                                        // 探測波弧
        var arc = torus(P, r, 0.016, M.accent, 0, 0.17, 0.55 + i * 0.12, Math.PI * 0.7);
        arc.rotation.z = Math.PI * 0.15; g.add(arc);
      });
      lab(P, g, '77GHz 4D', 0.75, 0.24, 0, -0.95, 0.37);
      return g;
    },

    /* AR-HUD 車燈：儀表台 + 擋風玻璃投影 + 貫穿燈條 */
    ev_hud: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.15, 0.42, 0.95, M.plastic, 0, -0.72, 0.05));                                         // 儀表台
      g.add(P.box(2.15, 0.14, 0.2, M.black, 0, -0.45, 0.42));
      for (var i = 0; i < 11; i++)                                                                       // 貫穿式 LED 燈條
        g.add(P.box(0.15, 0.07, 0.04, i % 3 ? M.white : M.accent, -0.92 + i * 0.185, -0.45, 0.53));
      ledRow(P, g, [0xffffff, 0x38bdf8, 0xffffff], -0.8, 0.8, -0.72, 0.54, 0.03);
      var shield = grp(P); shield.position.set(0, 0.32, -0.28); shield.rotation.x = -0.38;
      shield.add(P.box(2.05, 1.3, 0.04, M.glass));                                                       // 擋風玻璃
      shield.add(P.box(2.1, 0.09, 0.07, M.black, 0, 0.67, 0));
      shield.add(P.box(0.09, 1.34, 0.07, M.black, -1.03, 0, 0));
      shield.add(P.box(0.09, 1.34, 0.07, M.black, 1.03, 0, 0));
      var hud = P.box(0.95, 0.52, 0.02, M.accent, -0.35, 0.05, 0.05); shield.add(hud);                   // HUD 投影區
      lab(P, shield, 'AR-HUD 72km', 0.9, 0.3, -0.35, 0.05, 0.08);
      shield.add(torus(P, 0.17, 0.025, M.white, 0.55, 0.1, 0.05));                                       // 導航箭頭圈
      var arrow = cone(P, 0.09, 0.22, M.white, 0.55, 0.12, 0.05); shield.add(arrow);
      g.add(shield);
      g.add(P.box(0.6, 0.18, 0.4, M.black, -0.35, -0.42, -0.05));                                        // HUD 投影機
      g.add(P.led(0x38bdf8, -0.35, -0.32, 0.05, 0.04));
      var wheel = torus(P, 0.34, 0.045, M.black, 0.62, -0.28, 0.32); wheel.rotation.x = -0.5; g.add(wheel); // 方向盤
      g.add(tube(P, [0.62, -0.55, 0.15], [0.62, -0.3, 0.3], 0.04, M.darkAlu));
      return g;
    },

    /* ===== pwr 重電電網能源 ===== */

    /* 變壓器：油箱 + 散熱片 + 高壓套管 */
    pwr_xfmr: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.55, 1.05, 1.0, M.darkAlu, 0, -0.35, 0));                                             // 油箱
      for (var i = 0; i < 6; i++) {                                                                      // 側面散熱片
        g.add(P.box(0.06, 0.9, 0.16, M.steel, -0.86, -0.35, -0.4 + i * 0.16));
        g.add(P.box(0.06, 0.9, 0.16, M.steel, 0.86, -0.35, -0.4 + i * 0.16));
      }
      g.add(P.box(1.65, 0.1, 1.1, M.steel, 0, 0.22, 0));                                                 // 箱蓋
      [-0.55, 0, 0.55].forEach(function (x, i) {                                                         // 高壓套管
        g.add(P.cyl(0.09, 0.13, 0.62, i === 1 ? M.accent : M.white, x, 0.58, 0.18));
        [0.38, 0.56, 0.74].forEach(function (y) { g.add(P.cyl(0.16, 0.16, 0.045, M.darkAlu, x, y, 0.18)); });
        g.add(sph(P, 0.06, M.copper, x, 0.94, 0.18));                                                    // 接線端子
      });
      [-0.35, 0.35].forEach(function (x) { g.add(P.cyl(0.06, 0.09, 0.34, M.white, x, 0.44, -0.32)); });  // 低壓套管
      var cons = P.cyl(0.19, 0.19, 1.15, M.steel, 0, 0.52, -0.62); cons.rotation.z = Math.PI / 2; g.add(cons); // 儲油櫃
      g.add(tube(P, [0.4, 0.28, -0.3], [0.4, 0.45, -0.58], 0.04, M.steel));
      [-0.6, 0.6].forEach(function (x) {                                                                 // 底座軌道
        g.add(P.box(0.18, 0.14, 1.25, M.black, x, -0.95, 0));
        [-0.45, 0.45].forEach(function (z) {
          var w = P.cyl(0.11, 0.11, 0.08, M.darkAlu, x, -0.98, z); w.rotation.z = Math.PI / 2; g.add(w);
        });
      });
      lab(P, g, '345kV XFMR', 0.95, 0.3, 0, -0.3, 0.52);
      ledRow(P, g, [0xffb020, 0x22ff88], -0.55, 0.2, -0.62, 0.52);
      return g;
    },

    /* GIS 開關：三相氣體絕緣筒 + 套管 + 控制櫃 */
    pwr_gis: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(2.1, 0.14, 1.05, M.darkAlu, 0, -0.95, 0));                                             // 基座
      [-0.62, 0, 0.62].forEach(function (x, i) {
        var tank = P.cyl(0.27, 0.27, 1.25, M.steel, x, -0.35, -0.05); tank.rotation.x = Math.PI / 2; g.add(tank); // SF6 筒體
        g.add(torus(P, 0.27, 0.04, M.darkAlu, x, -0.35, 0.45));
        g.add(torus(P, 0.27, 0.04, M.darkAlu, x, -0.35, -0.55));
        var cap = sph(P, 0.27, M.steel, x, -0.35, 0.58); cap.scale.z = 0.45; g.add(cap);
        g.add(P.box(0.3, 0.35, 0.5, M.darkAlu, x, -0.78, -0.05));                                        // 支撐座
        g.add(P.cyl(0.07, 0.11, 0.85, i === 1 ? M.accent : M.white, x, 0.42, -0.35));                    // 出線套管
        [0.18, 0.42, 0.66].forEach(function (y) { g.add(P.cyl(0.14, 0.14, 0.04, M.darkAlu, x, y, -0.35)); });
        g.add(sph(P, 0.055, M.copper, x, 0.9, -0.35));
        g.add(P.led(0x22ff88, x, -0.35, 0.72, 0.03));                                                    // 氣壓指示
      });
      var bus = P.cyl(0.09, 0.09, 1.7, M.steel, 0, 0.02, -0.35); bus.rotation.z = Math.PI / 2; g.add(bus); // 母線筒
      g.add(P.box(0.62, 0.85, 0.4, M.plastic, 0.78, -0.48, 0.42));                                       // 控制櫃
      lab(P, g, 'GIS 345kV', 0.55, 0.2, 0.78, -0.3, 0.63);
      ledRow(P, g, [0x22ff88, 0xffb020, 0xff3860], 0.62, 0.16, -0.62, 0.63, 0.022);
      return g;
    },

    /* 海纜卷：電纜捲筒 + 銅芯纜頭 */
    pwr_cable: function (P) {
      var g = grp(P), M = P.M;
      [-0.48, 0.48].forEach(function (z) {
        var flange = P.cyl(0.98, 0.98, 0.09, M.darkAlu, 0, 0.05, z, 36); flange.rotation.x = Math.PI / 2; g.add(flange); // 捲筒側板
        g.add(torus(P, 0.98, 0.045, M.steel, 0, 0.05, z + (z > 0 ? 0.05 : -0.05)));
        for (var i = 0; i < 6; i++) {                                                                    // 側板螺栓
          var a = i / 6 * Math.PI * 2;
          var bolt = P.cyl(0.05, 0.05, 0.06, M.steel, Math.cos(a) * 0.78, 0.05 + Math.sin(a) * 0.78, z + (z > 0 ? 0.07 : -0.07), 10);
          bolt.rotation.x = Math.PI / 2; g.add(bolt);
        }
      });
      var core = P.cyl(0.74, 0.74, 0.88, M.black, 0, 0.05, 0, 36); core.rotation.x = Math.PI / 2; g.add(core); // 纏繞海纜
      for (var j = 0; j < 5; j++) g.add(torus(P, 0.75, 0.035, M.plastic, 0, 0.05, -0.34 + j * 0.17));    // 纜圈紋路
      var axle = P.cyl(0.13, 0.13, 1.25, M.steel, 0, 0.05, 0); axle.rotation.x = Math.PI / 2; g.add(axle);
      g.add(tube(P, [0.55, -0.55, 0.3], [1.02, -0.92, 0.55], 0.09, M.black));                            // 拉出纜段
      g.add(tube(P, [1.02, -0.92, 0.55], [1.12, -0.98, 0.62], 0.055, M.copper));                         // 銅芯
      g.add(P.box(0.24, 0.16, 0.24, M.accent, 0.72, -0.72, 0.42));                                       // 纜頭標記
      [-0.7, 0.7].forEach(function (x) { g.add(P.box(0.16, 0.22, 1.1, M.darkAlu, x, -0.95, 0)); });      // 墊木
      lab(P, g, '345kV CABLE', 0.95, 0.28, 0, 0.05, 0.56);
      return g;
    },

    /* 儲能櫃：電池櫃 + 冷卻風扇 + 匯流排 */
    pwr_ess: function (P) {
      var g = grp(P), M = P.M;
      g.add(P.box(1.5, 2.0, 0.85, M.white, 0, 0, 0));                                                    // 櫃體
      g.add(P.box(1.56, 0.12, 0.91, M.darkAlu, 0, 1.04, 0));                                             // 櫃頂
      g.add(P.box(0.03, 1.85, 0.03, M.darkAlu, 0, -0.02, 0.44));                                         // 門縫
      [-0.38, 0.38].forEach(function (x) {
        g.add(P.box(0.62, 0.5, 0.03, M.glass, x, 0.62, 0.44));                                           // 觀察窗
        for (var i = 0; i < 5; i++) g.add(P.box(0.58, 0.045, 0.03, M.darkAlu, x, -0.15 - i * 0.13, 0.44)); // 散熱百葉
        g.add(P.box(0.05, 0.3, 0.06, M.steel, x > 0 ? 0.08 : -0.08, 0.05, 0.46));                        // 門把
      });
      fan(P, g, -0.38, 0.62, 0.47, 0.2);                                                                 // 冷卻風扇
      ledRow(P, g, [0x22ff88, 0x22ff88, 0xffb020, 0x38bdf8], 0.14, 0.16, 0.78, 0.46, 0.024);
      lab(P, g, 'ESS 3.7MWh', 0.85, 0.26, 0.3, 0.42, 0.46);
      [-0.45, 0, 0.45].forEach(function (x, i) {                                                         // 頂部匯流排端子
        g.add(P.cyl(0.06, 0.08, 0.22, i === 1 ? M.accent : M.copper, x, 1.2, -0.15));
      });
      var bus = P.box(1.1, 0.06, 0.14, M.copper, 0, 1.14, -0.15); g.add(bus);
      g.add(P.box(1.6, 0.14, 0.95, M.black, 0, -1.05, 0));                                               // 底座
      g.scale.setScalar(0.9);
      return g;
    },

    /* 太陽能模組：傾斜電池板 + 支架 */
    pwr_solar: function (P) {
      var g = grp(P), M = P.M;
      var panel = grp(P); panel.position.set(0, 0.28, 0); panel.rotation.x = -0.55;
      panel.add(P.box(2.15, 1.4, 0.07, M.alu));                                                          // 鋁框
      for (var r = 0; r < 4; r++) for (var c = 0; c < 6; c++)                                            // 電池片
        panel.add(P.box(0.31, 0.29, 0.025, (r * 6 + c) % 7 ? M.silicon : M.accent, -0.87 + c * 0.35, -0.49 + r * 0.33, 0.05));
      panel.add(P.box(0.4, 0.28, 0.1, M.black, 0.5, -0.3, -0.09));                                       // 接線盒
      g.add(panel);
      [-0.85, 0.85].forEach(function (x) {
        g.add(tube(P, [x, 0.72, -0.42], [x, -0.95, -0.55], 0.05, M.steel));                              // 後支柱
        g.add(tube(P, [x, -0.18, 0.42], [x, -0.95, 0.55], 0.05, M.steel));                               // 前支柱
        g.add(P.box(0.22, 0.12, 1.35, M.darkAlu, x, -0.98, 0));                                          // 地基樑
      });
      var rail = P.cyl(0.04, 0.04, 1.9, M.steel, 0, 0.72, -0.42); rail.rotation.z = Math.PI / 2; g.add(rail);
      g.add(P.box(0.55, 0.7, 0.28, M.white, 0.82, -0.6, 0.45));                                          // 逆變器
      ledRow(P, g, [0x22ff88, 0xffb020], 0.7, 0.2, -0.42, 0.6, 0.024);
      lab(P, g, 'PV 550W', 0.48, 0.18, 0.82, -0.72, 0.6);
      g.add(tube(P, [0.45, -0.05, -0.25], [0.75, -0.35, 0.35], 0.03, M.black));                          // 直流線
      return g;
    }
  });
})();
