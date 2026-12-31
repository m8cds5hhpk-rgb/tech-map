/* tech-map 3D scenes batch A: odm / mech / net / psu / thm / conn
   Engine API: see TM_SCENES contract. Each station id in data/<code>.json
   maps to exactly one C.part() whose object is that station in the scene. */
window.TM_SCENES = window.TM_SCENES || {};

/* ---------- shared local helpers (prefixed to avoid collisions) ---------- */
function SA_mats(C) {
  return {
    dark:  C.mat(0x232830, { metal: .55, rough: .45 }),
    frame: C.mat(0x39414d, { metal: .7,  rough: .35 }),
    steel: C.mat(0x9aa7b4, { metal: .9,  rough: .28 }),
    alu:   C.mat(0xc7d0d9, { metal: .85, rough: .32 }),
    black: C.mat(0x14171c, { metal: .3,  rough: .6 }),
    pcb:   C.mat(0x0e5c46, { metal: .15, rough: .55 }),
    pcb2:  C.mat(0x123a6e, { metal: .15, rough: .55 }),
    chip:  C.mat(0x1b1e24, { metal: .4,  rough: .4 }),
    copper:C.mat(0xc47b4a, { metal: .95, rough: .25 }),
    gold:  C.mat(0xd9a94e, { metal: .95, rough: .22 }),
    blue:  C.mat(0x2f7fd0, { metal: .3,  rough: .4, emis: 0x0a2c52 }),
    cyan:  C.mat(0x37c8d9, { metal: .2,  rough: .35, emis: 0x0b3a42 }),
    orange:C.mat(0xe8762c, { metal: .25, rough: .45, emis: 0x3d1a05 }),
    red:   C.mat(0xc73e3e, { metal: .3,  rough: .45 }),
    green: C.mat(0x3fae6a, { metal: .3,  rough: .45, emis: 0x0c331d }),
    white: C.mat(0xe8edf2, { metal: .1,  rough: .5 }),
    yellow:C.mat(0xe3b93c, { metal: .3,  rough: .45 })
  };
}
/* open rack frame: 4 posts + top/bottom + side panel (xray) */
function SA_rack(C, M, x, w, h, d, parent) {
  const g = C.group(x, 0, 0, parent);
  [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(function (s) {
    C.box(.09, h, .09, M.frame, s[0]*(w/2-.05), h/2, s[1]*(d/2-.05), g);
  });
  C.box(w, .08, d, M.frame, 0, h-.04, 0, g);
  C.box(w, .1, d, M.dark, 0, .05, 0, g);
  const side = C.box(.03, h-.3, d-.15, M.dark, -w/2+.02, h/2, 0, g);
  C.xray(side);
  for (let i = 0; i < 6; i++) C.box(.02, .05, d-.3, M.black, -w/2+.05, .5+i*(h-.9)/5, 0, g);
  return g;
}
/* 1U-ish tray slab with front handle + vents + leds */
function SA_tray(C, M, x, y, z, w, h, d, parent, ledColor) {
  const g = C.group(x, y, z, parent);
  C.box(w, h, d, M.dark, 0, 0, 0, g);
  C.box(w-.06, h-.05, .04, M.frame, 0, 0, d/2+.01, g);
  for (let i = 0; i < 7; i++) C.box(.05, h*.5, .02, M.black, -w/2+.22+i*.16, 0, d/2+.04, g);
  const hd = C.torus(.09, .018, M.steel, w/2-.18, 0, d/2+.06, g);
  hd.rotation.x = Math.PI/2;
  C.led(-w/2+.1, h*.22, d/2+.05, ledColor || 0x51ff8a, g);
  return g;
}
/* fan: ring + hub + blades, returns blade group to spin around Z */
function SA_fan(C, M, x, y, z, r, parent) {
  const g = C.group(x, y, z, parent);
  const ring = C.torus(r, r*.1, M.frame, 0, 0, 0, g);
  const blades = C.group(0, 0, 0, g);
  for (let i = 0; i < 7; i++) {
    const b = C.box(r*.34, r*.78, .015, M.alu, 0, r*.48, 0, blades);
    const holder = C.group(0, 0, 0, blades);
    holder.rotation.z = i * Math.PI*2/7;
    holder.add ? null : null;
    b.position.set(Math.sin(i*Math.PI*2/7)*r*.48, Math.cos(i*Math.PI*2/7)*r*.48, 0);
    b.rotation.z = -i*Math.PI*2/7 + .5;
  }
  const hub = C.cyl(r*.3, r*.3, .07, M.dark, 0, 0, 0, g);
  hub.rotation.x = Math.PI/2;
  return blades;
}

/* ================= ODM ================= */
TM_SCENES.odm = {
  cam: [7.2, 4.6, 9.2], target: [0, 1.7, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);

    /* --- station: rack — centre L11 liquid-cooled rack --- */
    const rack = C.group(0, 0, -.4);
    SA_rack(C, M, 0, 1.7, 4.2, 1.5, rack);
    for (let i = 0; i < 9; i++) {
      if (i === 4) continue; /* slot the pulled tray came from */
      SA_tray(C, M, 0, .45 + i*.4, 0, 1.5, .3, 1.32, rack, i % 3 ? 0x51ff8a : 0x37c8d9);
    }
    /* NVLink switch trays (copper-accented) interleaved */
    [1.25, 2.85].forEach(function (y) {
      C.box(1.52, .1, .05, M.copper, 0, y, .68, rack);
    });
    /* vertical manifold pipes at rack rear sides */
    [-.78, .78].forEach(function (x) {
      C.cyl(.055, .055, 3.7, M.steel, x, 2.1, -.62, rack);
    });
    C.part('rack', rack, [0, 4.0, .3], [0, .7, -.6]);

    /* --- station: tray — L10 compute tray pulled out of centre rack --- */
    const tray = C.group(0, 2.05, 1.35);
    C.box(1.5, .3, 1.7, M.dark, 0, 0, 0, tray);
    C.box(1.44, .24, .05, M.frame, 0, 0, .87, tray);
    for (let i = 0; i < 8; i++) C.box(.05, .14, .02, M.black, -.6+i*.17, 0, .91, tray);
    [-.55, .55].forEach(function (x) {
      const hd = C.torus(.1, .02, M.steel, x, 0, .95, tray);
      hd.rotation.x = Math.PI/2;
    });
    C.led(-.68, .07, .92, 0x51ff8a, tray);
    C.led(-.68, -.07, .92, 0xffb84d, tray);
    /* blind-mate connectors at tray rear */
    [-.4, 0, .4].forEach(function (x) { C.box(.18, .14, .12, M.gold, x, 0, -.9, tray); });
    C.part('tray', tray, [0, 2.3, 2.2], [0, .25, 1.1]);

    /* --- station: baseboard — L6 UBB on top of the pulled tray --- */
    const bb = C.group(0, 2.32, 1.3);
    C.box(1.34, .05, 1.45, M.pcb, 0, 0, 0, bb);
    for (let i = 0; i < 8; i++) {           /* 8 GPU/ASIC modules */
      const x = -.48 + (i % 4) * .32, z = -.36 + Math.floor(i/4) * .72;
      C.box(.26, .07, .3, M.chip, x, .06, z, bb);
      C.box(.18, .05, .2, M.copper, x, .12, z, bb);       /* cold plate */
      C.cyl(.028, .028, .1, M.steel, x-.08, .16, z+.18, bb);
      C.cyl(.028, .028, .1, M.steel, x+.08, .16, z+.18, bb);
    }
    for (let i = 0; i < 6; i++) C.box(.2, .09, .05, M.black, -.55+i*.22, .07, .62, bb); /* HBM / caps row */
    C.box(.3, .1, .3, M.alu, .45, .08, -.58, bb);          /* CPU heatsink */
    C.part('baseboard', bb, [0, 2.75, 1.3], [0, .9, .5]);

    /* --- station: brand — right enterprise / JBOD storage rack --- */
    const brand = C.group(2.35, 0, -.4);
    SA_rack(C, M, 0, 1.7, 4.2, 1.5, brand);
    for (let i = 0; i < 5; i++) {
      const y = .5 + i*.72;
      C.box(1.5, .6, 1.32, M.frame, 0, y, 0, brand);
      for (let j = 0; j < 6; j++) {                        /* drive bays */
        C.box(.2, .48, .04, M.dark, -.62+j*.25, y, .68, brand);
        C.led(-.62+j*.25, y+.16, .71, j % 2 ? 0x51ff8a : 0xffb84d, brand);
      }
    }
    C.part('brand', brand, [2.35, 4.0, .3], [1.0, .4, 0]);

    /* --- left rack (context, second L11) + CDU sidecar far right --- */
    const left = C.group(-2.35, 0, -.4);
    SA_rack(C, M, 0, 1.7, 4.2, 1.5, left);
    for (let i = 0; i < 9; i++) SA_tray(C, M, 0, .45+i*.4, 0, 1.5, .3, 1.32, left);
    const cdu = C.group(3.85, 0, -.4);
    const cduShell = C.box(.85, 3.6, 1.4, M.blue, 0, 1.8, 0, cdu);
    C.xray(cduShell);
    C.box(.7, .9, .06, M.black, 0, 2.9, .72, cdu);
    C.led(-.25, 3.15, .76, 0x37c8d9, cdu);
    C.led(-.05, 3.15, .76, 0x51ff8a, cdu);
    [-.2, .2].forEach(function (x) {
      const p = C.cyl(.17, .17, .5, M.steel, x, .75, .3, cdu);
      p.rotation.x = Math.PI/2;
    });
    C.cyl(.09, .09, 2.2, M.cyan, 0, 2.0, -.3, cdu);

    /* liquid loop: CDU -> centre rack manifold (blue in), return (orange) */
    C.tube([[3.6,3.3,-.7],[2.6,3.75,-1.05],[1.0,3.75,-1.05],[.78,3.4,-1.02]], .05, M.blue);
    C.tube([[.78,.7,-1.02],[1.2,.35,-1.1],[2.8,.35,-1.1],[3.6,.8,-.7]], .05, M.orange);
    C.flow([[3.6,3.3,-.7],[2.6,3.75,-1.05],[1.0,3.75,-1.05],[.78,3.4,-1.02],[.78,1.2,-1.02]], 0x4db8ff, 1.1);
    C.flow([[.78,1.0,-1.02],[.78,.7,-1.02],[1.2,.35,-1.1],[2.8,.35,-1.1],[3.6,.8,-.7]], 0xff9a3d, 1.1);
    /* tray coolant hoses to manifold */
    C.tube([[.5,2.45,1.9],[1.15,2.6,.6],[.8,2.5,-.95]], .032, M.blue);
    C.tube([[-.5,2.45,1.9],[-1.15,2.6,.6],[-.8,2.5,-.95]], .032, M.orange);

    /* copper cable backplane arcs between racks (NVLink copper) */
    for (let i = 0; i < 5; i++) {
      const y = 1.3 + i*.55;
      C.tube([[-1.55,y,-1.0],[-.8,y+.35,-1.45],[0,y,-1.15]], .028, M.copper);
      C.tube([[.85,y,-1.0],[1.6,y+.35,-1.45],[2.35,y,-1.15]], .028, M.copper);
    }
    C.flow([[-1.55,2.4,-1.0],[-.8,2.75,-1.45],[0,2.4,-1.15],[.85,2.4,-1.0],[1.6,2.75,-1.45],[2.35,2.4,-1.15]], 0xffd27a, 1.6);
  }
};

/* ================= MECH ================= */
TM_SCENES.mech = {
  cam: [7.0, 4.4, 9.4], target: [0, 1.7, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);

    /* --- station: rack — ORv3 frame (rear) + Sidecar (right) --- */
    const rack = C.group(-.4, 0, -.9);
    SA_rack(C, M, 0, 2.0, 4.3, 1.6, rack);
    for (let i = 0; i < 7; i++) C.box(1.85, .06, .06, M.steel, 0, .55+i*.55, .72, rack); /* U rails */
    C.box(2.1, .18, 1.8, M.dark, 0, .09, 0, rack);                                     /* seismic base */
    /* Sidecar: water-to-air cabinet */
    const sc = C.group(2.5, 0, -.9, rack);
    const scShell = C.box(1.15, 4.1, 1.55, M.frame, 0, 2.05, 0, sc);
    C.xray(scShell);
    for (let i = 0; i < 8; i++) C.box(.95, .07, .04, M.black, 0, .6+i*.42, .8, sc);    /* grille */
    C.cyl(.07, .07, 3.6, M.cyan, -.38, 2.0, -.5, sc);
    C.cyl(.07, .07, 3.6, M.orange, .38, 2.0, -.5, sc);
    C.led(-.4, 3.85, .82, 0x37c8d9, sc);
    C.part('rack', rack, [1.2, 4.2, -.2], [.9, .5, -.5]);

    /* --- station: rail — three-section ball-bearing rails (animated) --- */
    const rail = C.group(-.4, 1.95, .35);
    [-1.02, 1.02].forEach(function (x) {
      C.box(.07, .16, 1.9, M.steel, x, 0, -.55, rail);          /* fixed outer member */
      C.box(.05, .12, 1.7, M.alu, x*.97, .02, .05, rail);       /* middle member */
      for (let i = 0; i < 9; i++)                                /* ball bearings */
        C.sph(.032, M.gold, x*.985, -.05, -.95+i*.24, rail);
      C.box(.1, .2, .18, M.dark, x, 0, -1.45, rail);            /* rack bracket */
    });
    C.part('rail', rail, [-1.5, 2.25, .9], [-1.0, .3, .4]);

    /* --- station: chassis — 2U sheet-metal chassis sliding on the rails --- */
    const chassis = C.group(-.4, 2.18, .75);
    const shell = C.box(1.9, .42, 1.85, M.alu, 0, 0, 0, chassis);
    C.xray(shell);
    C.box(1.86, .05, 1.8, M.steel, 0, .24, 0, chassis);         /* top cover */
    for (let i = 0; i < 10; i++) C.box(.09, .02, 1.5, M.frame, -.8+i*.18, .27, 0, chassis); /* stiffening ribs */
    C.box(1.9, .42, .06, M.frame, 0, 0, .95, chassis);          /* front panel */
    for (let i = 0; i < 9; i++) C.box(.06, .26, .02, M.black, -.75+i*.17, 0, .99, chassis);
    [-.7, .7].forEach(function (x) {
      const hd = C.torus(.11, .022, M.dark, x, 0, 1.04, chassis);
      hd.rotation.x = Math.PI/2;
    });
    C.led(-.88, .12, 1.0, 0x51ff8a, chassis);
    /* inside: board + GPU blocks visible through xray */
    C.box(1.7, .04, 1.6, M.pcb, 0, -.14, 0, chassis);
    for (let i = 0; i < 4; i++) C.box(.34, .16, .5, M.copper, -.6+i*.4, -.02, -.25, chassis);
    C.box(.5, .14, .5, M.dark, .45, -.03, .45, chassis);
    C.part('chassis', chassis, [-.4, 2.75, 1.6], [0, .35, 1.2]);

    /* slide animation: chassis + inner rail member travel together */
    C.anim(function (t) {
      const s = (Math.sin(t * .85) + 1) / 2;          /* 0..1 */
      const e = s * s * (3 - 2 * s);                  /* smoothstep */
      chassis.position.z = .15 + e * 1.15;
      rail.position.z = .35 + e * .55;
    });

    /* --- station: stamp — blind-mate guide pins + EMI shield at rear --- */
    const stamp = C.group(-.4, 1.35, .55);
    C.box(1.7, .5, .05, M.steel, 0, 0, -.85, stamp);            /* rear bulkhead plate */
    [-.65, .65].forEach(function (x) {                           /* floating guide pins */
      const pin = C.cyl(.035, .055, .42, M.gold, x, .05, -.6, stamp);
      pin.rotation.x = Math.PI/2;
      const bush = C.cyl(.09, .09, .12, M.dark, x, .05, -.82, stamp);
      bush.rotation.x = Math.PI/2;
    });
    [-.3, 0, .3].forEach(function (x) {                          /* UQD blind-mate sockets */
      const s = C.cyl(.075, .075, .16, M.cyan, x, -.05, -.75, stamp);
      s.rotation.x = Math.PI/2;
    });
    for (let i = 0; i < 12; i++)                                /* EMI finger stock */
      C.box(.05, .16, .02, M.gold, -.78+i*.14, .32, -.84, stamp);
    C.box(.62, .34, .3, M.frame, -.95, -.55, .5, stamp);         /* spare stamped shield can */
    for (let i = 0; i < 5; i++) C.box(.5, .02, .02, M.black, -.95, -.66+i*.07, .66, stamp);
    C.part('stamp', stamp, [-.4, 1.75, -.1], [0, -.4, 1.0]);

    /* coolant hoses from chassis rear to sidecar */
    C.tube([[.35,2.2,-.5],[1.4,2.5,-1.2],[1.72,2.4,-1.4]], .04, M.blue);
    C.tube([[.35,1.95,-.5],[1.4,1.7,-1.2],[1.72,1.8,-1.4]], .04, M.orange);
    C.flow([[.35,2.2,-.5],[1.4,2.5,-1.2],[1.72,2.4,-1.4]], 0x4db8ff, 1.0);
  }
};

/* ================= NET ================= */
TM_SCENES.net = {
  cam: [6.8, 4.8, 9.6], target: [0, 1.8, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);

    /* rack posts holding the switch */
    [-2.15, .75].forEach(function (x) {
      C.box(.1, 3.4, .1, M.frame, x, 1.7, .55);
      C.box(.1, 3.4, .1, M.frame, x, 1.7, -.75);
    });
    C.box(3.1, .09, 1.5, M.dark, -.7, .55, -.1);

    /* --- station: pcb — 30-layer switch mainboard (visible, cover xray) --- */
    const pcb = C.group(-.7, 2.05, -.1);
    C.box(2.75, .06, 1.35, M.pcb2, 0, 0, 0, pcb);
    for (let i = 0; i < 10; i++)                                 /* retimer / PHY chips */
      C.box(.16, .05, .16, M.chip, -1.15+i*.26, .06, .42, pcb);
    for (let i = 0; i < 8; i++)                                  /* caps + VRM */
      C.cyl(.045, .045, .12, M.alu, -1.1+i*.3, .09, -.5, pcb);
    for (let i = 0; i < 5; i++)                                  /* trace bundles */
      C.box(2.4, .012, .03, M.gold, 0, .04, -.25+i*.13, pcb);
    C.part('pcb', pcb, [-1.9, 2.3, .4], [-.7, .5, .3]);

    /* --- station: asic — Tomahawk-class switch ASIC + copper heatsink --- */
    const asic = C.group(-.7, 2.32, -.18);
    C.box(.85, .09, .85, M.chip, 0, 0, 0, asic);
    C.box(.6, .05, .6, M.alu, 0, .07, 0, asic);
    for (let i = 0; i < 9; i++)                                  /* heatsink fins */
      C.box(.78, .3, .035, M.copper, 0, .24, -.34+i*.085, asic);
    [-.3, .3].forEach(function (x) {                             /* heat pipes */
      const hp = C.cyl(.035, .035, 1.5, M.copper, x, .14, 0, asic);
      hp.rotation.z = Math.PI/2;
    });
    C.part('asic', asic, [-.7, 3.0, -.1], [0, 1.0, 0]);

    /* switch chassis shell + top cover (xray) */
    const shellG = C.group(-.7, 2.05, -.1);
    C.box(2.9, .55, .05, M.dark, 0, 0, -.72, shellG);
    [-1.46, 1.46].forEach(function (x) { C.box(.05, .55, 1.45, M.dark, x, 0, 0, shellG); });
    const cover = C.box(2.9, .05, 1.45, M.frame, 0, .42, 0, shellG);
    C.xray(cover);
    for (let i = 0; i < 12; i++) C.box(.08, .02, 1.2, M.black, -1.3+i*.24, .46, 0, shellG);

    /* --- station: ports — OSFP front-panel array with modules --- */
    const ports = C.group(-.7, 2.05, .68);
    C.box(2.9, .58, .07, M.frame, 0, 0, 0, ports);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
      const x = -1.24 + i*.355, y = r ? .15 : -.15;
      C.box(.3, .24, .06, M.black, x, y, .05, ports);            /* cage */
      if ((i + r) % 3 !== 2) {                                   /* inserted OSFP module */
        C.box(.26, .19, .3, M.alu, x, y, .2, ports);
        C.box(.2, .12, .04, M.blue, x, y, .37, ports);
        C.led(x+.09, y+.06, .4, 0x51ff8a, ports);
      }
    }
    C.led(-1.38, .22, .06, 0xffb84d, ports);
    C.part('ports', ports, [-.7, 2.55, 1.1], [0, .2, 1.1]);

    /* --- station: edge — firewall / Wi-Fi 7 gateway + redundant PSU-fans --- */
    const edge = C.group(-2.9, 0, 1.15);
    C.box(1.15, .32, .95, M.dark, 0, .85, 0, edge);              /* firewall appliance */
    C.box(1.1, .05, .9, M.frame, 0, 1.04, 0, edge);
    for (let i = 0; i < 6; i++) {
      C.box(.13, .16, .04, M.black, -.42+i*.17, .85, .49, edge);
      C.led(-.42+i*.17, .95, .51, i % 2 ? 0x51ff8a : 0xffb84d, edge);
    }
    C.box(.95, .55, .7, M.white, 0, .28, 0, edge);               /* Wi-Fi 7 gateway */
    [-.4, -.14, .14, .4].forEach(function (x) {                  /* antennas */
      const a = C.cyl(.022, .03, .85, M.black, x, .95, -.3, edge);
      a.rotation.z = x * .5;
    });
    C.led(0, .45, .37, 0x37c8d9, edge);
    /* redundant fan/PSU modules at switch rear-left */
    [-.25, .25].forEach(function (dy) {
      C.box(.55, .22, .8, M.frame, 2.05, 2.05+dy, -.55, edge);
      C.led(1.82, 2.05+dy, -.13, 0x51ff8a, edge);
    });
    C.part('edge', edge, [-2.9, 1.6, 1.5], [-1.0, .3, .6]);

    /* server rack opposite (right) receiving the fibres */
    const srv = C.group(2.75, 0, .15);
    SA_rack(C, M, 0, 1.55, 3.6, 1.35, srv);
    for (let i = 0; i < 7; i++) SA_tray(C, M, 0, .5+i*.44, 0, 1.38, .32, 1.2, srv);

    /* fibre runs: OSFP ports -> server NICs, with flowing light */
    const runs = [
      [[-1.55,2.2,1.05],[-.2,2.9,1.7],[1.5,2.8,1.5],[2.35,2.55,.75]],
      [[-.85,2.2,1.05],[.3,3.15,1.8],[1.7,3.0,1.4],[2.35,2.1,.75]],
      [[-.15,1.9,1.05],[.7,2.5,1.9],[1.9,2.3,1.5],[2.35,1.65,.75]],
      [[.55,1.9,1.05],[1.2,2.15,1.8],[2.1,1.9,1.3],[2.35,1.2,.75]]
    ];
    runs.forEach(function (p, i) {
      C.tube(p, .026, i % 2 ? M.yellow : M.cyan);
      C.flow(p, i % 2 ? 0xffe27a : 0x6fe8ff, 1.9);
    });
    /* uplink trunk going up-left out of frame */
    C.tube([[-1.9,2.2,1.05],[-2.9,3.1,1.3],[-3.6,4.3,.6]], .035, M.yellow);
    C.flow([[-1.9,2.2,1.05],[-2.9,3.1,1.3],[-3.6,4.3,.6]], 0xffe27a, 1.6);
  }
};

/* ================= PSU ================= */
TM_SCENES.psu = {
  cam: [7.0, 4.5, 9.4], target: [0, 1.8, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);

    /* rack frame (context) */
    const frame = C.group(.75, 0, -.55);
    SA_rack(C, M, 0, 2.0, 4.3, 1.55, frame);
    for (let i = 0; i < 4; i++) SA_tray(C, M, 0, 2.0+i*.42, 0, 1.8, .32, 1.35, frame);

    /* --- station: shelf — 110kW power shelf, 6 rectifier modules --- */
    const shelf = C.group(.75, 3.85, -.45);
    C.box(1.95, .5, 1.45, M.dark, 0, 0, 0, shelf);
    for (let i = 0; i < 6; i++) {
      const x = -.78 + i*.315;
      C.box(.28, .42, .1, M.frame, x, 0, .75, shelf);           /* rectifier face */
      for (let j = 0; j < 4; j++) C.box(.2, .04, .02, M.black, x, -.12+j*.09, .81, shelf);
      const hd = C.torus(.055, .014, M.steel, x, .13, .83, shelf);
      hd.rotation.x = Math.PI/2;
      C.led(x+.09, .16, .82, 0x51ff8a, shelf);
    }
    C.box(1.95, .07, .07, M.copper, 0, .3, .6, shelf);           /* output bus clip */
    C.part('shelf', shelf, [.75, 4.35, .3], [0, .8, .5]);

    /* --- station: bbu — battery drawer pulled out, 21700 cells + BMS --- */
    const bbu = C.group(.75, 1.05, .85);
    C.box(1.85, .42, 1.7, M.frame, 0, 0, 0, bbu);
    C.box(1.8, .38, .06, M.dark, 0, 0, .88, bbu);
    for (let i = 0; i < 8; i++) C.box(.06, .24, .02, M.black, -.7+i*.2, 0, .92, bbu);
    C.led(-.82, .1, .93, 0xffb84d, bbu);
    C.box(1.7, .04, 1.5, M.black, 0, .23, -.05, bbu);            /* cell deck */
    for (let r = 0; r < 4; r++) for (let i = 0; i < 11; i++) {   /* 21700 cells */
      C.cyl(.062, .062, .3, (i + r) % 5 ? M.blue : M.cyan,
            -.72 + i*.145, .4, -.58 + r*.34, bbu);
    }
    C.box(.55, .1, .4, M.pcb, .5, .3, .55, bbu);                 /* BMS board */
    for (let i = 0; i < 4; i++) C.box(.09, .05, .09, M.chip, .35+i*.13, .38, .55, bbu);
    C.box(1.6, .04, .09, M.copper, 0, .58, -.58, bbu);           /* nickel/copper straps */
    C.box(1.6, .04, .09, M.copper, 0, .58, .1, bbu);
    C.part('bbu', bbu, [.75, 1.75, 1.4], [0, .2, 1.1]);

    /* --- station: busbar — 800V HVDC silver-plated copper bars --- */
    const bus = C.group(1.95, 0, -1.15);
    [-.14, .14].forEach(function (x, k) {
      C.box(.17, 4.1, .05, k ? M.copper : M.alu, x, 2.05, 0, bus);
      for (let i = 0; i < 8; i++)                                /* tap-off clips */
        C.box(.3, .09, .12, M.gold, x, .5+i*.48, .06, bus);
    });
    for (let i = 0; i < 5; i++)                                  /* insulators */
      C.cyl(.06, .075, .16, M.red, 0, .6+i*.85, -.1, bus);
    C.box(.55, .3, .2, M.yellow, 0, 4.25, 0, bus);               /* HV warning block */
    C.part('busbar', bus, [1.95, 3.4, -1.0], [1.0, .3, -.4]);
    /* current flowing down the busbar into trays */
    C.flow([[1.81,4.1,-1.08],[1.81,2.6,-1.08],[1.81,1.2,-1.08]], 0xffd27a, 1.4);
    C.flow([[2.09,4.1,-1.08],[2.09,2.6,-1.08],[2.09,1.2,-1.08]], 0xff9a3d, 1.4);
    for (let i = 0; i < 4; i++)
      C.flow([[1.85,2.15+i*.42,-1.05],[1.4,2.15+i*.42,-.8],[1.0,2.15+i*.42,-.55]], 0xffe27a, 1.2);

    /* --- station: sst — solid-state transformer cabinet (left) --- */
    const sst = C.group(-2.35, 0, -.55);
    const cab = C.box(1.5, 3.7, 1.45, M.frame, 0, 1.85, 0, sst);
    C.xray(cab);
    C.box(1.3, .5, .06, M.black, 0, 3.25, .75, sst);
    C.led(-.5, 3.35, .79, 0x51ff8a, sst);
    C.led(-.28, 3.35, .79, 0xffb84d, sst);
    for (let i = 0; i < 3; i++) {                                /* transformer cores */
      const y = .75 + i*.85;
      C.box(.85, .6, .7, M.dark, -.15, y, 0, sst);
      for (let j = 0; j < 5; j++) {
        const coil = C.torus(.21, .055, M.copper, -.15, y-.2+j*.1, .38, sst);
      }
      C.box(.34, .5, .08, M.alu, .48, y, .3, sst);               /* SiC module plate */
      for (let j = 0; j < 3; j++) C.box(.09, .12, .05, M.chip, .48, y-.16+j*.16, .36, sst);
    }
    [-.45, 0, .45].forEach(function (x) {                        /* HV bushings on top */
      C.cyl(.05, .09, .45, M.red, x, 3.9, 0, sst);
      C.sph(.07, M.gold, x, 4.16, 0, sst);
    });
    C.part('sst', sst, [-2.35, 4.0, .2], [-1.0, .4, 0]);

    /* 800V feed: SST -> power shelf -> busbar */
    C.tube([[-1.55,3.9,-.9],[-.6,4.35,-1.15],[.4,4.2,-1.1],[1.8,4.25,-1.12]], .055, M.orange);
    C.tube([[-1.55,3.6,-.9],[-.6,4.05,-1.3],[.4,3.9,-1.25],[1.8,3.95,-1.2]], .055, M.black);
    C.flow([[-1.55,3.9,-.9],[-.6,4.35,-1.15],[.4,4.2,-1.1],[1.8,4.25,-1.12]], 0xffb84d, 1.5);
    /* BBU standby link to busbar */
    C.tube([[1.55,1.15,.6],[2.0,1.1,-.2],[1.95,1.15,-1.05]], .04, M.red);
    C.flow([[1.55,1.15,.6],[2.0,1.1,-.2],[1.95,1.15,-1.05]], 0xff6a5e, .8);
  }
};

/* ================= THM ================= */
TM_SCENES.thm = {
  cam: [7.0, 4.6, 9.4], target: [0, 1.8, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);
    const fans = [];

    /* compute tray board (context) on a low bench */
    C.box(3.0, .1, 2.0, M.dark, -1.15, .62, .35);
    [[-2.5,-.5],[.2,-.5],[-2.5,1.2],[.2,1.2]].forEach(function (p) {
      C.box(.09, .62, .09, M.frame, p[0], .31, p[1]);
    });
    C.box(2.7, .06, 1.7, M.pcb, -1.15, .72, .35);

    /* --- station: coldplate — micro-channel copper cold plates on GPUs --- */
    const cp = C.group(-1.15, .78, .35);
    for (let i = 0; i < 4; i++) {
      const x = -.95 + (i % 2) * 1.05, z = -.42 + Math.floor(i/2) * .85;
      C.box(.62, .1, .62, M.chip, x, .02, z, cp);                /* GPU package */
      C.box(.72, .09, .72, M.copper, x, .12, z, cp);             /* cold plate */
      for (let j = 0; j < 7; j++)                                /* micro-channel fins */
        C.box(.64, .05, .035, M.gold, x, .19, z-.27+j*.09, cp);
      [-.22, .22].forEach(function (dx) {                        /* inlet/outlet barbs */
        C.cyl(.045, .045, .16, M.steel, x+dx, .24, z+.3, cp);
      });
    }
    /* series hoses plate-to-plate */
    C.part('coldplate', cp, [-1.6, 1.35, .8], [-.5, .8, .6]);
    C.tube([[-1.88,1.05,.63],[-1.35,1.25,.95],[-.85,1.05,.63]], .035, M.blue);
    C.tube([[-1.88,1.05,1.48],[-1.35,1.25,1.75],[-.85,1.05,1.48]], .035, M.orange);

    /* --- station: manifold — vertical stainless manifold + UQD couplers --- */
    const man = C.group(.75, 0, -.55);
    [-.16, .16].forEach(function (x, k) {
      C.cyl(.085, .085, 3.9, M.steel, x, 1.95, 0, man);
      C.sph(.1, k ? M.orange : M.blue, x, 3.95, 0, man);
    });
    for (let i = 0; i < 6; i++) {
      const y = .55 + i*.6;
      [-.16, .16].forEach(function (x, k) {                      /* UQD blind-mate couplers */
        const u = C.cyl(.07, .085, .22, k ? M.orange : M.blue, x, y, .16, man);
        u.rotation.x = Math.PI/2;
        const ring = C.torus(.075, .02, M.steel, x, y, .27, man);
      });
      C.box(.5, .07, .07, M.frame, 0, y+.28, -.05, man);         /* mounting strap */
    }
    C.box(.62, .14, .4, M.dark, 0, .07, 0, man);
    C.part('manifold', man, [.75, 3.6, -.2], [.4, .6, .7]);

    /* --- station: cdu — CDU cabinet, twin pumps + plate heat exchanger --- */
    const cdu = C.group(2.55, 0, -.35);
    const cab = C.box(1.45, 3.9, 1.5, M.blue, 0, 1.95, 0, cdu);
    C.xray(cab);
    C.box(1.15, .62, .06, M.black, 0, 3.35, .78, cdu);           /* control panel */
    C.box(.62, .4, .03, M.cyan, -.18, 3.35, .82, cdu);
    C.led(.42, 3.48, .82, 0x51ff8a, cdu);
    C.led(.42, 3.26, .82, 0xffb84d, cdu);
    [-.34, .34].forEach(function (x) {                           /* redundant pumps */
      const p = C.cyl(.24, .24, .55, M.steel, x, .72, .35, cdu);
      p.rotation.x = Math.PI/2;
      const volute = C.torus(.24, .09, M.frame, x, .72, .62, cdu);
      C.cyl(.09, .09, .5, M.dark, x, 1.25, .35, cdu);
    });
    for (let i = 0; i < 9; i++)                                  /* plate heat exchanger */
      C.box(.95, 1.05, .045, i % 2 ? M.alu : M.steel, 0, 2.15, -.42+i*.1, cdu);
    C.cyl(.11, .11, 1.5, M.cyan, -.52, 2.2, .45, cdu);           /* reservoir */
    C.part('cdu', cdu, [2.55, 4.15, .4], [1.0, .4, 0]);

    /* --- station: fan — counter-rotating fan wall + 3D VC plate --- */
    const fan = C.group(-2.55, 0, -1.05);
    C.box(1.7, 2.9, .14, M.frame, 0, 1.75, 0, fan);
    [[-.42,2.45],[.42,2.45],[-.42,1.45],[.42,1.45]].forEach(function (p, i) {
      fans.push({ b: SA_fan(C, M, p[0], p[1], .12, .36, fan), dir: i % 2 ? -1 : 1 });
    });
    /* 3D vapour-chamber plate leaning at the base */
    const vc = C.group(.15, .42, .75, fan);
    C.box(1.05, .07, .8, M.copper, 0, 0, 0, vc);
    for (let i = 0; i < 6; i++) {
      const hp = C.cyl(.032, .032, .95, M.gold, 0, .07, -.3+i*.12, vc);
      hp.rotation.z = Math.PI/2;
    }
    for (let i = 0; i < 8; i++) C.box(.9, .14, .025, M.alu, 0, .12, -.32+i*.09, vc);
    vc.rotation.x = -.28;
    C.part('fan', fan, [-2.55, 3.45, -.7], [-.8, .5, -.3]);
    C.anim(function (t, dt) {
      fans.forEach(function (f) { f.b.rotation.z += f.dir * dt * 14; });
    });

    /* coolant circuit: CDU -> manifold -> cold plates (blue), return (orange) */
    C.tube([[1.95,3.55,-.8],[1.35,3.95,-.75],[.91,3.95,-.55]], .055, M.blue);
    C.tube([[.59,.55,-.4],[.1,.95,.15],[-.62,1.02,.68]], .045, M.blue);
    C.tube([[-.62,1.02,1.52],[.05,.8,1.35],[.59,.55,-.15]], .045, M.orange);
    C.tube([[.91,.5,-.7],[1.5,.35,-.95],[2.1,.6,-.8]], .055, M.orange);
    C.flow([[1.95,3.55,-.8],[1.35,3.95,-.75],[.91,3.95,-.55],[.91,2.0,-.55],[.91,.8,-.55]], 0x4db8ff, 1.2);
    C.flow([[.59,.55,-.4],[.1,.95,.15],[-.62,1.02,.68],[-1.35,1.15,.95],[-1.88,1.05,.63]], 0x4db8ff, 1.2);
    C.flow([[-1.88,1.05,1.48],[-1.35,1.2,1.7],[-.62,1.02,1.52],[.05,.8,1.35],[.59,.55,-.15],[.59,2.2,-.55]], 0xff9a3d, 1.2);
    C.flow([[.91,.5,-.7],[1.5,.35,-.95],[2.1,.6,-.8]], 0xff9a3d, 1.0);
  }
};

/* ================= CONN ================= */
TM_SCENES.conn = {
  cam: [6.9, 4.6, 9.6], target: [0, 1.8, 0],
  build(C) {
    C.floor();
    const M = SA_mats(C);

    /* two devices the AEC cables join: switch (left) + server (right) */
    function device(x, accent) {
      const g = C.group(x, 0, -.35);
      SA_rack(C, M, 0, 1.55, 3.7, 1.4, g);
      for (let i = 0; i < 6; i++) {
        SA_tray(C, M, 0, .6+i*.52, 0, 1.38, .36, 1.22, g);
        C.box(.3, .2, .05, accent, .42, .6+i*.52, .64, g);       /* port block */
      }
      return g;
    }
    device(-2.85, M.blue);
    device(2.95, M.cyan);

    /* --- station: aec — active copper cables with retimer connector shells --- */
    const aec = C.group(0, 0, 0);
    const cableRuns = [
      { y1: 3.2, y2: 3.2, sag: 2.55, z: .55 },
      { y1: 2.68, y2: 2.16, sag: 1.95, z: .75 },
      { y1: 2.16, y2: 2.68, sag: 1.7, z: .95 },
      { y1: 1.64, y2: 1.64, sag: 1.15, z: .7 }
    ];
    cableRuns.forEach(function (r) {
      const p = [[-2.42, r.y1, r.z], [-1.2, r.sag, r.z+.35], [0, r.sag-.12, r.z+.45],
                 [1.3, r.sag, r.z+.35], [2.52, r.y2, r.z]];
      C.tube(p, .042, M.black);
      C.flow(p, 0x6fe8ff, 2.0);
      [[-2.42, r.y1, r.z], [2.52, r.y2, r.z]].forEach(function (e) {
        const shell = C.box(.34, .17, .2, M.alu, e[0], e[1], e[2], aec);  /* OSFP shell */
        C.box(.2, .1, .22, M.chip, e[0] + (e[0] < 0 ? .22 : -.22), e[1], e[2], aec); /* retimer */
        C.led(e[0], e[1]+.12, e[2]+.06, 0x51ff8a, aec);
      });
    });
    /* one spare coiled AEC on the floor */
    const coil = C.torus(.42, .045, M.black, -.9, .07, 2.15, aec);
    coil.rotation.x = Math.PI/2;
    const coil2 = C.torus(.34, .045, M.black, -.9, .16, 2.15, aec);
    coil2.rotation.x = Math.PI/2;
    C.box(.34, .17, .2, M.alu, -.35, .12, 2.3, aec);
    C.part('aec', aec, [0, 2.9, 1.3], [0, .7, .8]);

    /* --- station: backplane — PCIe Gen6 slots + orthogonal backplane --- */
    const bp = C.group(-.15, 1.55, -1.15);
    C.box(2.3, 1.7, .07, M.pcb2, 0, 0, 0, bp);                   /* backplane board */
    for (let i = 0; i < 6; i++)                                  /* high-density connectors */
      C.box(.26, 1.35, .16, M.black, -.92+i*.37, 0, .12, bp);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 8; j++)      /* contact fingers */
      C.box(.2, .03, .02, M.gold, -.92+i*.37, -.58+j*.17, .21, bp);
    /* daughter board plugged in, with PCIe x16 slots + GPU card */
    const db = C.group(-.55, -.95, .75, bp);
    C.box(1.5, .06, 1.15, M.pcb, 0, 0, 0, db);
    for (let i = 0; i < 3; i++) {
      C.box(.95, .09, .09, M.black, -.1, .08, -.36+i*.34, db);   /* PCIe slot */
      C.box(.9, .03, .04, M.gold, -.1, .13, -.36+i*.34, db);
    }
    C.box(.85, .62, .07, M.dark, -.1, .42, .32, db);             /* GPU card upright */
    C.box(.7, .45, .05, M.copper, -.1, .42, .38, db);
    fansSpin(C, M, db);
    C.box(.62, .08, .62, M.alu, .42, .08, -.3, db);              /* CPU socket + ILM */
    C.box(.45, .05, .45, M.chip, .42, .15, -.3, db);
    for (let i = 0; i < 4; i++) C.box(.5, .16, .05, M.blue, .42, .12, .18+i*.11, db); /* DIMM/CAMM2 */
    C.part('backplane', bp, [-.15, 2.7, -.9], [0, .6, -.7]);

    function fansSpin(C2, M2, parent) {
      const f = SA_fan(C2, M2, -.1, .42, .44, .17, parent);
      C2.anim(function (t, dt) { f.rotation.z += dt * 10; });
    }

    /* --- station: busbar — ORv3 silver busbar + blind-mate power clips --- */
    const bus = C.group(1.55, 0, -1.25);
    [-.13, .13].forEach(function (x, k) {
      C.box(.16, 3.9, .05, k ? M.copper : M.alu, x, 1.95, 0, bus);
    });
    for (let i = 0; i < 7; i++) {
      const y = .45 + i*.52;
      C.box(.52, .13, .2, M.dark, 0, y, .1, bus);                /* blind-mate housing */
      C.box(.3, .07, .06, M.gold, 0, y, .22, bus);               /* power contacts */
      C.led(.2, y+.1, .16, 0xffb84d, bus);
    }
    C.box(.5, .26, .18, M.yellow, 0, 4.05, 0, bus);
    C.part('busbar', bus, [1.55, 3.5, -1.0], [.8, .4, -.5]);
    C.flow([[1.42,3.85,-1.18],[1.42,2.2,-1.18],[1.42,.7,-1.18]], 0xffd27a, 1.3);
    C.flow([[1.68,3.85,-1.18],[1.68,2.2,-1.18],[1.68,.7,-1.18]], 0xff9a3d, 1.3);

    /* --- station: evconn — 800V HV charge connector + robot harness + probes --- */
    const ev = C.group(-2.35, 0, 1.75);
    C.box(.85, .5, .55, M.dark, 0, .28, 0, ev);                  /* charge-port housing */
    const gun = C.group(.15, .78, .1, ev);
    C.box(.34, .3, .62, M.orange, 0, 0, 0, gun);                 /* HV connector body */
    const nose = C.cyl(.11, .13, .3, M.black, 0, .02, .45, gun);
    nose.rotation.x = Math.PI/2;
    [-.05, .05].forEach(function (x) {                           /* DC pins */
      const pin = C.cyl(.028, .028, .16, M.gold, x, .02, .62, gun);
      pin.rotation.x = Math.PI/2;
    });
    const grip = C.box(.16, .5, .2, M.orange, 0, -.38, -.18, gun);
    grip.rotation.x = .35;
    C.led(.12, .18, .2, 0x51ff8a, gun);
    /* robot joint harness: corrugated conduit loop */
    C.tube([[-3.15,.35,1.6],[-3.6,1.15,1.35],[-3.05,1.8,1.15],[-2.45,1.55,1.5]], .06, M.black);
    for (let i = 0; i < 6; i++) {
      const t = i / 5, a = Math.PI * (0.15 + t * .85);
      const ring = C.torus(.075, .02, M.frame,
        -3.05 + Math.cos(a) * .55, 1.05 + Math.sin(a) * .72, 1.32, ev);
      ring.rotation.y = Math.PI/2;
    }
    C.sph(.17, M.alu, -.7, 1.55, -.25, ev);                      /* robot joint */
    /* pogo-pin probe block */
    C.box(.55, .14, .4, M.pcb, .95, .1, .45, ev);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++)
      C.cyl(.014, .02, .22, M.gold, .75+i*.07, .28, .33+r*.12, ev);
    C.part('evconn', ev, [-2.2, 1.35, 2.1], [-.7, .4, .8]);
    /* charge current flow into the gun */
    C.flow([[-3.15,.35,1.6],[-2.9,.7,1.85],[-2.2,.8,1.85]], 0xffb84d, 1.1);
  }
};
/* tech-map 3D scenes batch B: bot leo def ev edg fab */
(function () {
  'use strict';
  window.TM_SCENES = window.TM_SCENES || {};
  function R(o, x, y, z) { o.rotation.set(x || 0, y || 0, z || 0); return o; }
  function pal(C) {
    return {
      alu: C.mat(0xc7d0da, { metal: .9, rough: .32 }),
      steel: C.mat(0x9fb0c0, { metal: .95, rough: .25 }),
      dark: C.mat(0x252b34, { metal: .55, rough: .48 }),
      plastic: C.mat(0x39424f, { metal: .15, rough: .6 }),
      white: C.mat(0xe8ecf1, { metal: .1, rough: .45 }),
      black: C.mat(0x14181f, { metal: .3, rough: .55 }),
      pcb: C.mat(0x14503c, { metal: .25, rough: .52 }),
      gold: C.mat(0xd9a441, { metal: 1, rough: .28 }),
      copper: C.mat(0xb87333, { metal: 1, rough: .32 }),
      orange: C.mat(0xf97316, { metal: .2, rough: .45, emis: 0x7c2d12 }),
      blue: C.mat(0x2563eb, { metal: .4, rough: .35, emis: 0x172554 }),
      cyan: C.mat(0x22d3ee, { metal: .2, rough: .3, emis: 0x155e75 }),
      green: C.mat(0x22c55e, { metal: .2, rough: .4, emis: 0x14532d }),
      red: C.mat(0xef4444, { metal: .2, rough: .4, emis: 0x7f1d1d }),
      olive: C.mat(0x4d5b3a, { metal: .3, rough: .6 }),
      solar: C.mat(0x1e3a8a, { metal: .7, rough: .22, emis: 0x0b1e4b })
    };
  }

  /* ================= bot 人形機器人（2026-12-31 重做：比例/質感/動作） ================= */
  TM_SCENES.bot = {
    cam: [5.6, 3.4, 8.2], target: [0, 2.15, 0],
    build(C) {
      const M = pal(C); C.floor();
      const pearl = C.mat(0xf2f5f9, { metal: .38, rough: .26 });
      const pearl2 = C.mat(0xdfe7f0, { metal: .45, rough: .3 });
      const joint = C.mat(0x2b333f, { metal: .85, rough: .32 });
      const accentM = C.mat(0x38bdf8, { metal: .3, rough: .3, emis: 0x0c4a6e });
      function ell(r, m, x, y, z, parent, sx, sy, sz) { const o = C.sph(r, m, x, y, z, parent); o.scale.set(sx||1, sy||1, sz||1); return o; }
      function taper(rt, rb, h, m, x, y, z, parent, sz) { const o = C.cyl(rt, rb, h, m, x, y, z, parent); if (sz) o.scale.z = sz; return o; }
      // 展示台
      C.cyl(1.5, 1.68, .14, M.dark, 0, .07, 0);
      R(C.torus(1.5, .022, accentM, 0, .15, 0), Math.PI / 2, 0, 0);
      C.cyl(1.28, 1.28, .03, M.plastic, 0, .155, 0);
      const bot = C.group(0, .17, 0);
      // ---- 腿：髖-大腿-膝-小腿-踝-腳，比例修長 ----
      const legs = [];
      [-1, 1].forEach(s => {
        const hip = C.group(s * .34, 1.78, 0, bot);
        ell(.21, joint, 0, 0, 0, hip, 1, 1, 1);
        taper(.17, .13, .78, pearl, 0, -.42, 0, hip, .82);              // 大腿殼
        C.box(.05, .5, .03, accentM, s * .14, -.42, .1, hip);           // 側邊光條
        const knee = C.group(0, -.84, 0, hip);
        R(C.cyl(.145, .145, .3, joint, 0, 0, 0, knee), 0, 0, Math.PI / 2);
        R(C.torus(.145, .02, accentM, s * .16, 0, 0, knee), 0, Math.PI / 2, 0);
        taper(.125, .095, .72, pearl2, 0, -.4, -.01, knee, .8);         // 小腿
        taper(.1, .13, .34, joint, 0, -.42, -.13, knee, .7);            // 小腿後致動器
        const ank = C.group(0, -.8, 0, knee);
        R(C.cyl(.09, .09, .22, joint, 0, 0, 0, ank), 0, 0, Math.PI / 2);
        const foot = ell(.16, M.dark, 0, -.1, .1, ank, .95, .42, 2.1);  // 腳掌圓潤
        C.box(.2, .035, .5, accentM, 0, -.16, .12, ank);                // 鞋底光條
        legs.push({ hip, knee, ank, side: s });
      });
      // ---- 骨盆 + 軀幹：收腰、胸廓弧面 ----
      ell(.42, pearl2, 0, 1.86, 0, bot, 1.25, .72, .82);
      taper(.3, .38, .34, joint, 0, 2.08, 0, bot, .78);                 // 腰部
      const chestG = C.group(0, 2.62, 0, bot);
      const chest = ell(.62, pearl, 0, .12, 0, chestG, 1.12, 1.05, .68); C.xray(chest);
      ell(.5, pearl2, 0, -.34, .02, chestG, 1.02, .62, .6);             // 腹部收分
      C.box(.52, .62, .3, M.dark, 0, .05, -.08, chestG);                // 電池包（X光可見）
      for (let i = 0; i < 4; i++) C.box(.42, .07, .04, accentM, 0, -.16 + i * .15, .09, chestG);
      C.box(.44, .34, .05, M.pcb, 0, .42, .14, chestG);                 // 主控板
      C.box(.2, .2, .07, M.black, 0, .42, .18, chestG);
      // 胸口光環 + 面板線
      R(C.torus(.14, .022, accentM, 0, .28, .43, chestG), 0, 0, 0);
      C.led(0, .28, .46, 0x38bdf8, chestG);
      R(C.torus(.58, .012, M.plastic, 0, -.08, 0, chestG), Math.PI / 2, 0, 0).scale.set(1.1, .66, 1);
      // 背包（散熱鰭片）
      const pack = C.group(0, .14, -.48, chestG);
      C.box(.66, .86, .2, joint, 0, 0, 0, pack);
      for (let i = 0; i < 6; i++) C.box(.58, .05, .06, M.steel, 0, -.32 + i * .13, -.13, pack);
      C.led(-.24, .36, -.12, 0x22c55e, pack); C.led(.24, .36, -.12, 0x38bdf8, pack);
      // ---- 頭：圓潤頭盔 + 全面罩 + 耳罩 ----
      const head = C.group(0, 3.52, 0, bot);
      taper(.1, .14, .26, joint, 0, -.3, 0, head);
      ell(.34, pearl, 0, 0, 0, head, .92, 1.08, .98);
      const visor = ell(.3, C.glass(0x0a1626), 0, -.02, .1, head, .88, .78, .82);
      C.box(.3, .045, .03, accentM, 0, .03, .36, head);                 // 眼部光帶
      C.led(-.1, .03, .38, 0x7dd3fc, head); C.led(.1, .03, .38, 0x7dd3fc, head);
      [-1, 1].forEach(s => {
        R(C.cyl(.11, .11, .07, joint, s * .32, -.02, 0, head), 0, 0, Math.PI / 2); // 耳罩/感測器
        R(C.torus(.07, .016, accentM, s * .36, -.02, 0, head), 0, Math.PI / 2, 0);
      });
      R(C.torus(.3, .014, accentM, 0, .16, 0, head), Math.PI / 2.4, 0, 0); // 頭頂光圈

      // --- part: motor 無框力矩馬達（雙肩+雙髖，細節盤）---
      const motor = C.group(0, 0, 0, bot);
      [[-0.78, 3.06], [0.78, 3.06], [-.34, 1.78], [.34, 1.78]].forEach(p => {
        const g = C.group(p[0], p[1], 0, motor), sg = Math.sign(p[0]);
        R(C.cyl(.24, .24, .2, joint, 0, 0, 0, g), 0, 0, Math.PI / 2);
        R(C.torus(.165, .045, M.copper, sg * .11, 0, 0, g), 0, Math.PI / 2, 0);
        R(C.cyl(.1, .1, .26, M.steel, 0, 0, 0, g), 0, 0, Math.PI / 2);
        for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; C.box(.04, .055, .055, M.gold, sg * .11, Math.cos(a) * .165, Math.sin(a) * .165, g); }
        R(C.torus(.24, .018, accentM, sg * .1, 0, 0, g), 0, Math.PI / 2, 0);
      });
      C.part('motor', motor, [-0.95, 3.2, 0], [-.8, .35, 0]);

      // --- part: screw 行星滾柱絲杠（大腿外側線性致動器）---
      const screw = C.group(0, 0, 0, bot);
      [-1, 1].forEach(s => {
        const g = C.group(s * .55, 1.28, .16, screw); R(g, 0, 0, s * .07);
        taper(.13, .15, .42, joint, 0, .38, 0, g);                      // 致動器筒
        R(C.torus(.135, .02, accentM, 0, .16, 0, g), Math.PI / 2, 0, 0);
        C.cyl(.055, .055, .78, M.steel, 0, -.22, 0, g);                 // 主絲杠
        for (let i = 0; i < 10; i++) R(C.torus(.06, .011, M.alu, 0, -.55 + i * .075, 0, g), Math.PI / 2, 0, 0);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; C.cyl(.02, .02, .6, M.gold, Math.cos(a) * .085, -.22, Math.sin(a) * .085, g); }
        ell(.07, joint, 0, -.64, 0, g);
      });
      C.part('screw', screw, [.62, 1.35, .3], [.7, -.15, .5]);

      // --- part: sensor 腰部六維力感測器 ---
      const sensor = C.group(0, 2.08, 0, bot);
      C.cyl(.3, .3, .13, M.steel, 0, 0, 0, sensor);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = C.box(.24, .04, .07, accentM, Math.cos(a) * .15, .085, Math.sin(a) * .15, sensor); R(sp, 0, -a, 0); C.box(.07, .025, .07, M.gold, Math.cos(a) * .25, .09, Math.sin(a) * .25, sensor); }
      C.cyl(.12, .12, .18, joint, 0, 0, 0, sensor);
      C.part('sensor', sensor, [0, 2.2, .42], [0, .1, 1]);

      // ---- 手臂 + 靈巧手 ----
      function makeHand(parent, side) {
        const hand = C.group(0, -.78, 0, parent);
        R(C.torus(.1, .028, accentM, 0, .05, 0, hand), Math.PI / 2, 0, 0);
        ell(.15, pearl, 0, -.13, 0, hand, .95, 1.25, .5);               // 掌心
        C.box(.17, .16, .03, M.pcb, 0, -.13, .07, hand);
        const fingers = [];
        for (let f = 0; f < 5; f++) {
          const thumb = f === 4;
          const base = C.group(thumb ? side * .15 : -.105 + f * .07, thumb ? -.14 : -.3, thumb ? .03 : 0, hand);
          if (thumb) R(base, 0, 0, side * .75);
          let cur = base; const joints = [base];
          const lens = thumb ? [.13, .11] : [.145, .11, .085];
          lens.forEach((L, j) => {
            taper(.026, .021, L, j === lens.length - 1 ? joint : M.alu, 0, -L / 2, 0, cur);
            ell(.028, M.steel, 0, 0, 0, cur);
            if (j < lens.length - 1) { const nx = C.group(0, -L, 0, cur); joints.push(nx); cur = nx; }
          });
          fingers.push(joints);
        }
        return { group: hand, fingers };
      }
      const arms = [];
      [-1, 1].forEach(s => {
        const sh = C.group(s * .8, 3.06, 0, bot);
        ell(.19, pearl, s * .04, .02, 0, sh, 1, 1.05, 1);               // 肩甲
        taper(.125, .1, .66, pearl, s * .05, -.38, 0, sh, .85);         // 上臂
        C.box(.04, .4, .03, accentM, s * .16, -.38, .06, sh);
        const el = C.group(s * .05, -.74, 0, sh);
        ell(.115, joint, 0, 0, 0, el);
        R(C.torus(.115, .016, accentM, s * .1, 0, 0, el), 0, Math.PI / 2, 0);
        taper(.1, .075, .6, pearl2, 0, -.34, 0, el, .85);               // 前臂
        taper(.07, .09, .3, joint, 0, -.34, -.1, el, .7);
        const h = makeHand(el, s);
        arms.push({ sh, el, hand: h, side: s });
      });
      C.part('hand', arms[1].hand.group, [1.15, 1.35, .3], [.7, -.4, .6]);
      C.flow([[0, 3.0, .45], [.7, 3.05, .4], [1.0, 2.3, .35], [1.1, 1.6, .3]], 0x38bdf8, 1.2);
      // 自然待機動作：呼吸、重心微移、右手輕揮、手指依序屈伸
      C.anim(t => {
        bot.position.y = .17 + Math.sin(t * 1.6) * .018;
        bot.rotation.y = Math.sin(t * .45) * .1;
        chestG.rotation.x = Math.sin(t * 1.6) * .02;
        head.rotation.y = Math.sin(t * .6) * .32;
        head.rotation.x = Math.sin(t * .9 + 1) * .06;
        arms.forEach((a, i) => {
          if (i === 1) { // 右手輕揮
            a.sh.rotation.z = a.side * (.5 + Math.sin(t * 2.4) * .14);
            a.sh.rotation.x = -.25;
            a.el.rotation.x = -1.15 + Math.sin(t * 2.4 + .5) * .18;
          } else {
            a.sh.rotation.z = a.side * (.13 + Math.sin(t * 1.6) * .03);
            a.sh.rotation.x = Math.sin(t * 1.6) * .06;
            a.el.rotation.x = -.32 - Math.max(0, Math.sin(t * 1.6 + .8)) * .12;
          }
          a.hand.fingers.forEach((joints, f) => {
            const curl = Math.sin(t * 2.0 - f * .6 + i * 1.4) * .5 + .5;
            joints.forEach((j, k) => { j.rotation.x = -curl * (.8 - k * .16); });
          });
        });
        legs.forEach((l, i) => { l.hip.rotation.x = Math.sin(t * 1.6 + i * Math.PI) * .015; });
      });
    }
  };


  /* ================= leo 低軌衛星 ================= */
  TM_SCENES.leo = {
    cam: [7, 4.2, 9], target: [0, 2.2, 0],
    build(C) {
      const M = pal(C);
      // 星空地面：地球弧面 + 星點（不用 C.floor）
      const earth = C.cyl(4.6, 4.6, .12, C.mat(0x0b2447, { metal: .3, rough: .5, emis: 0x061a38 }), 0, -.06, 0);
      R(C.torus(4.6, .03, M.cyan, 0, .01, 0), Math.PI / 2, 0, 0);
      R(C.torus(3.1, .015, M.blue, 0, .01, 0), Math.PI / 2, 0, 0);
      R(C.torus(1.7, .015, M.blue, 0, .01, 0), Math.PI / 2, 0, 0);
      for (let i = 0; i < 70; i++) {
        const a = i * 2.399, r = 3.2 + (i % 7) * .55;
        C.sph(.022 + (i % 3) * .012, C.mat(0xffffff, { emis: 0xbfd9ff }), Math.cos(a) * r, .4 + (i % 11) * .48, Math.sin(a) * r - 1.2);
      }
      const sat = C.group(-.4, 3.35, -.5);
      // 本體（X 光）+ 內部電池/推進氣瓶
      const bus = C.box(2.3, .62, 1.5, M.alu, 0, 0, 0, sat); C.xray(bus);
      C.box(.8, .4, .9, M.dark, -.55, 0, 0, sat);
      C.sph(.3, M.steel, .65, 0, -.3, sat);                             // 高壓氣瓶
      C.sph(.22, M.gold, .65, 0, .38, sat);
      C.box(.5, .34, .7, M.pcb, .05, 0, 0, sat);
      R(C.cone(.2, .45, M.dark, 1.35, 0, 0, sat), 0, 0, Math.PI / 2);   // 離子推進器
      C.led(-1.16, .2, .5, 0x38bdf8, sat);

      // --- part: payload 相位陣列天線（本體下表面）---
      const payload = C.group(0, -.42, 0, sat);
      C.box(2.0, .16, 1.25, M.dark, 0, 0, 0, payload);
      for (let ix = 0; ix < 10; ix++) for (let iz = 0; iz < 6; iz++)
        C.cyl(.045, .045, .06, (ix + iz) % 3 ? M.cyan : M.gold, -.9 + ix * .2, -.11, -.5 + iz * .2, payload);
      for (let i = 0; i < 5; i++) C.box(.22, .18, .3, M.steel, -.8 + i * .4, .16, .42, payload); // 波導/濾波器
      C.part('payload', payload, [-.4, 2.8, .1], [0, -.9, .3]);

      // --- part: power 太陽能翼（雙翼展開）---
      const power = C.group(0, .05, 0, sat);
      const wings = [];
      [-1, 1].forEach(s => {
        const w = C.group(s * 1.15, 0, 0, power); wings.push(w);
        R(C.cyl(.09, .09, .7, M.steel, s * .3, 0, 0, w), 0, 0, Math.PI / 2); // 展開鉸鏈臂
        for (let p = 0; p < 3; p++) {
          const px = s * (.92 + p * .78);
          C.box(.72, .05, 1.5, M.solar, px, 0, 0, w);
          for (let gx = 0; gx < 4; gx++) C.box(.02, .065, 1.5, M.cyan, px - .27 + gx * .18, 0, 0, w);
          for (let gz = 0; gz < 5; gz++) C.box(.72, .065, .02, M.cyan, px, 0, -.6 + gz * .3, w);
          C.box(.76, .09, .08, M.alu, px, 0, .76, w); C.box(.76, .09, .08, M.alu, px, 0, -.76, w);
        }
      });
      C.part('power', power, [-3.2, 3.5, -.5], [-1, .5, 0]);

      // --- part: laser 星間雷射終端 ---
      const laser = C.group(0, 0, 0, sat);
      const terminals = [];
      [[-1.2, .15, .8, -.7], [1.2, .15, .8, .7], [0, .35, -.85, 3.14]].forEach(p => {
        const g = C.group(p[0], p[1], p[2], laser); g.rotation.y = p[3]; terminals.push(g);
        C.sph(.17, M.white, 0, 0, 0, g);                                // 萬向雲台
        R(C.cyl(.1, .13, .34, M.dark, 0, 0, .22, g), Math.PI / 2, 0, 0);
        R(C.cyl(.07, .07, .05, M.cyan, 0, 0, .4, g), Math.PI / 2, 0, 0); // 光學孔徑
      });
      C.part('laser', laser, [.9, 3.6, .5], [.8, .5, .7]);
      // 遠方鄰星 + 星間雷射光流
      [[-3.9, 4.5, -2.4], [3.6, 4.3, -2.6]].forEach(p => {
        const s2 = C.group(p[0], p[1], p[2]);
        C.box(.7, .25, .45, M.alu, 0, 0, 0, s2);
        C.box(1.5, .04, .6, M.solar, 0, 0, 0, s2);
        C.led(0, .18, 0, 0xff4db8, s2);
      });
      C.flow([[-1.5, 3.55, .35], [-2.8, 4.1, -1.1], [-3.9, 4.5, -2.4]], 0xff4db8, 2.2);
      C.flow([[.75, 3.55, .35], [2.2, 4.0, -1.2], [3.6, 4.3, -2.6]], 0xff4db8, 2.2);

      // --- part: ground 地面碟盤 + 用戶終端 ---
      const ground = C.group(0, 0, 0);
      const dishG = C.group(2.5, 0, 1.7, ground);
      C.cyl(.42, .55, .25, M.plastic, 0, .12, 0, dishG);
      C.cyl(.09, .12, .85, M.steel, 0, .6, 0, dishG);
      const dish = C.group(0, 1.15, 0, dishG); R(dish, -.85, -.5, 0);
      const bowl = C.sph(.85, M.white, 0, 0, 0, dish); bowl.scale.set(1, .32, 1);
      R(C.torus(.85, .035, M.cyan, 0, .1, 0, dish), Math.PI / 2, 0, 0);
      C.cyl(.03, .03, .7, M.steel, 0, .35, 0, dish);
      C.sph(.11, M.dark, 0, .68, 0, dish);                              // 饋源
      C.led(0, .68, .12, 0x22c55e, dish);
      const term = C.group(-2.4, 0, 2.0, ground); R(term, 0, .5, 0);
      const plate = C.box(1.15, .1, .8, M.white, 0, .62, 0, term); R(plate, -.5, 0, 0); // 相位陣列終端
      for (let ix = 0; ix < 6; ix++) for (let iz = 0; iz < 4; iz++) C.box(.1, .04, .1, M.cyan, -.45 + ix * .18, .7 + iz * .02, -.28 + iz * .18, term);
      C.cyl(.06, .09, .6, M.steel, 0, .3, 0, term);
      C.box(.55, .34, .4, M.dark, .85, .17, .3, term);                  // 路由器
      C.led(.85, .3, .52, 0x22c55e, term);
      C.part('ground', ground, [2.5, 1.5, 1.9], [.6, -.2, .8]);
      // 天地鏈路光流
      C.flow([[-.4, 2.85, -.3], [.8, 2.0, .8], [2.35, 1.55, 1.65]], 0x38bdf8, 1.8);
      C.flow([[2.35, 1.55, 1.65], [.6, 2.2, .5], [-.7, 2.85, -.2]], 0x22c55e, 1.4);
      C.flow([[-.8, 2.85, -.2], [-1.9, 1.8, 1.0], [-2.4, .85, 1.95]], 0x38bdf8, 1.6);
      C.anim(t => {
        sat.position.y = 3.35 + Math.sin(t * .8) * .09;
        sat.rotation.z = Math.sin(t * .5) * .03;
        sat.rotation.y = Math.sin(t * .35) * .06;
        wings.forEach((w, i) => { w.rotation.x = Math.sin(t * .6 + i) * .05; });
        terminals.forEach((g, i) => { g.rotation.y += Math.sin(t * 1.3 + i * 2) * .0012; });
        dish.rotation.y = -.5 + Math.sin(t * .8) * .18;
      });
    }
  };

  /* ================= def 軍工無人機 ================= */
  TM_SCENES.def = {
    cam: [7, 4.4, 9], target: [0, 2.0, 0],
    build(C) {
      const M = pal(C); C.floor();
      const props = [];
      // --- part: uav 固定翼 VTOL 無人機（飛行姿態）---
      const uav = C.group(0, 0, 0);
      const fly = C.group(-.3, 3.45, -.4, uav); R(fly, 0, -.35, .06);
      R(C.cyl(.24, .3, 2.5, M.olive, 0, 0, 0, fly), Math.PI / 2, 0, 0); // 機身（軸向 Z）
      R(C.cone(.24, .6, M.dark, 0, 0, 1.5, fly), Math.PI / 2, 0, 0);    // 機鼻
      C.box(3.6, .07, .62, M.olive, 0, .22, .25, fly);                  // 主翼
      C.box(1.5, .06, .42, M.olive, 0, .18, -1.25, fly);                // 水平尾翼
      C.box(.06, .55, .45, M.olive, 0, .42, -1.25, fly);                // 垂直尾翼
      C.box(.5, .16, .8, M.dark, 0, .36, .5, fly);                      // 衛星導航罩
      const eo = C.group(0, -.34, 1.05, fly);                           // EO/IR 光電球
      C.sph(.21, M.white, 0, 0, 0, eo);
      R(C.cyl(.09, .09, .1, C.glass(0x0a1420), 0, -.05, .17, eo), Math.PI / 2, 0, 0);
      C.led(.12, .05, .16, 0xef4444, eo);
      [[-1.55, .75], [1.55, .75], [-1.55, -.55], [1.55, -.55]].forEach(p => {
        C.box(.09, .09, Math.abs(p[1]) + .3, M.dark, p[0], .1, p[1] / 2, fly); // VTOL 臂
        C.cyl(.11, .11, .18, M.black, p[0], .16, p[1], fly);            // 馬達
        const prop = C.group(p[0], .28, p[1], fly);
        C.box(1.05, .025, .11, M.plastic, 0, 0, 0, prop);
        C.box(.11, .025, 1.05, M.plastic, 0, 0, 0, prop);
        C.sph(.06, M.steel, 0, .02, 0, prop);
        props.push(prop);
      });
      C.led(-1.82, .22, .25, 0xef4444, fly); C.led(1.82, .22, .25, 0x22c55e, fly);
      C.part('uav', uav, [-.3, 3.7, .6], [0, .8, 0]);

      // --- part: radar AESA 相控陣雷達（左地面）---
      const radar = C.group(-2.75, 0, 1.15);
      C.box(1.1, .5, 1.1, M.olive, 0, .25, 0, radar);
      C.cyl(.16, .2, .7, M.steel, 0, .85, 0, radar);
      const panel = C.group(0, 1.75, 0, radar); R(panel, -.28, .45, 0);
      C.box(1.7, 1.25, .22, M.dark, 0, 0, 0, panel);
      for (let ix = 0; ix < 9; ix++) for (let iy = 0; iy < 6; iy++)
        C.cyl(.045, .045, .06, (ix * 6 + iy) % 4 ? M.cyan : M.gold, -.72 + ix * .18, -.48 + iy * .19, .13, panel).rotation.x = Math.PI / 2;
      for (let i = 0; i < 4; i++) C.box(.3, .9, .18, M.pcb, -.6 + i * .4, 0, -.22, panel); // GaN 模組
      const beam = R(C.cone(.85, 3.4, C.mat(0x84cc16, { emis: 0x365314, op: .14 }), 0, 0, 1.85, panel), -Math.PI / 2, 0, 0);
      C.led(0, .72, .13, 0x84cc16, panel);
      C.part('radar', radar, [-2.75, 2.2, 1.4], [-.7, .4, .5]);

      // --- part: engine 噴射發動機剖面（右地面支架）---
      const engine = C.group(2.65, 0, .9); R(engine, 0, -.5, 0);
      C.box(.18, .95, .18, M.dark, -.55, .48, 0, engine); C.box(.18, .95, .18, M.dark, .55, .48, 0, engine);
      C.box(1.5, .14, .7, M.plastic, 0, .07, 0, engine);
      const eng = C.group(0, 1.35, 0, engine);
      const casing = R(C.cyl(.72, .6, 1.7, M.steel, 0, 0, 0, eng), Math.PI / 2, 0, 0); C.xray(casing);
      R(C.torus(.72, .06, M.dark, 0, 0, .82, eng), 0, 0, 0);            // 進氣唇
      const fan = C.group(0, 0, .72, eng);
      for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; const b = C.box(.13, .52, .04, M.alu, Math.cos(a) * .36, Math.sin(a) * .36, 0, fan); R(b, .5, 0, a + Math.PI / 2); }
      R(C.cone(.18, .4, M.dark, 0, 0, .12, fan), Math.PI / 2, 0, 0);
      [.35, .05, -.25].forEach((z, k) => {                              // 壓氣/渦輪盤
        R(C.cyl(.5 - k * .07, .5 - k * .07, .14, k === 2 ? M.copper : M.steel, 0, 0, z, eng), Math.PI / 2, 0, 0);
        for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; C.box(.07, .16, .05, M.gold, Math.cos(a) * (.48 - k * .07), Math.sin(a) * (.48 - k * .07), z, eng); }
      });
      R(C.cone(.34, .7, M.dark, 0, 0, -.95, eng), -Math.PI / 2, 0, 0);  // 尾噴管
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; C.sph(.045, M.gold, Math.cos(a) * .68, Math.sin(a) * .68, .55, eng); } // 航太扣件
      C.part('engine', engine, [2.65, 1.9, 1.3], [.7, .4, .5]);

      // --- part: gcs 地面控制站（中前景）---
      const gcs = C.group(-.35, 0, 2.15); R(gcs, 0, .18, 0);
      C.box(1.7, .95, .8, M.olive, 0, .48, 0, gcs);                     // 強固機箱
      C.box(1.74, .1, .84, M.dark, 0, .98, 0, gcs);
      [-.42, .42].forEach(x => {
        const scr = C.group(x, 1.45, -.18, gcs); R(scr, -.22, x * .35, 0);
        C.box(.78, .56, .07, M.black, 0, 0, 0, scr);
        C.box(.68, .46, .03, C.mat(0x0e2a1a, { emis: 0x166534 }), 0, 0, .05, scr);
        C.box(.5, .05, .04, M.green, 0, .12, .06, scr); C.box(.34, .05, .04, M.cyan, -.08, -.05, .06, scr);
      });
      C.box(1.1, .06, .4, M.dark, 0, 1.06, .28, gcs);                   // 鍵盤
      for (let i = 0; i < 8; i++) C.box(.09, .03, .09, M.plastic, -.42 + i * .12, 1.1, .28, gcs);
      C.cyl(.035, .05, .3, M.black, .68, 1.18, .3, gcs); C.sph(.07, M.red, .68, 1.36, .3, gcs); // 搖桿
      C.cyl(.025, .025, 1.7, M.steel, -.78, 1.7, -.25, gcs);            // 天線桿
      C.sph(.09, M.white, -.78, 2.6, -.25, gcs);
      C.led(-.6, .75, .42, 0x22c55e, gcs); C.led(-.4, .75, .42, 0xfacc15, gcs);
      C.part('gcs', gcs, [-.35, 1.7, 2.5], [0, .2, 1]);
      // 資料鏈
      C.flow([[-.5, 3.25, .5], [-.9, 2.5, 1.6], [-1.1, 2.55, 1.95]], 0x84cc16, 1.8);
      C.flow([[-2.6, 2.1, 1.3], [-1.8, 1.5, 1.9], [-1.0, 1.1, 2.2]], 0x38bdf8, 1.4);
      C.anim((t, dt) => {
        props.forEach((p, i) => { p.rotation.y += dt * (i % 2 ? -38 : 38); });
        fan.rotation.z += dt * 7;
        fly.position.y = 3.45 + Math.sin(t * 1.6) * .12;
        fly.rotation.z = .06 + Math.sin(t * .9) * .09;
        fly.rotation.x = Math.sin(t * 1.2) * .045;
        eo.rotation.y = Math.sin(t * 1.1) * .55;
        panel.rotation.y = .45 + Math.sin(t * .85) * .6;               // AESA 掃描
        beam.material.opacity = .1 + Math.abs(Math.sin(t * 2.4)) * .1;
      });
    }
  };

  /* ================= ev 電動車滑板底盤 ================= */
  TM_SCENES.ev = {
    cam: [7.5, 4, 8], target: [0, 1.2, 0],
    build(C) {
      const M = pal(C); C.floor();
      // 道路標線
      for (let i = 0; i < 6; i++) C.box(.7, .02, .14, M.white, -3.4 + i * 1.35, .02, 1.85);
      C.box(7.6, .02, .1, M.gold, 0, .02, -1.85);
      // --- part: chassis 滑板底盤 + 電池包 ---
      const chassis = C.group(0, 0, 0);
      C.box(5.4, .3, 2.15, M.dark, 0, .52, 0, chassis);                 // 電池包殼
      for (let ix = 0; ix < 9; ix++) for (let iz = 0; iz < 3; iz++)
        C.box(.5, .1, .58, (ix + iz) % 2 ? M.blue : M.cyan, -2.35 + ix * .59, .71, -.68 + iz * .68, chassis); // 電芯模組
      C.tube([[-2.2, .78, 0], [0, .85, .3], [2.2, .78, 0]], .055, M.orange, chassis); // 高壓線束
      [[-2.05], [2.05]].forEach(p => {                                  // 前後電驅
        R(C.cyl(.3, .3, .85, M.steel, p[0], .55, 0, chassis), Math.PI / 2, 0, 0);
        C.box(.62, .34, .62, M.plastic, p[0], .95, 0, chassis);         // SiC 逆變器
        C.box(.5, .08, .5, M.cyan, p[0], 1.15, 0, chassis);
      });
      const wheels = [];
      [[-2.05, -1.12], [-2.05, 1.12], [2.05, -1.12], [2.05, 1.12]].forEach(p => {
        const w = C.group(p[0], .52, p[1], chassis);
        R(C.torus(.4, .17, M.black, 0, 0, 0, w), 0, 0, 0);
        R(C.cyl(.3, .3, .16, M.alu, 0, 0, 0, w), Math.PI / 2, 0, 0);
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; C.box(.09, .5, .18, M.dark, Math.cos(a) * .13, Math.sin(a) * .13, 0, w).rotation.z = a; }
        wheels.push(w);
        C.box(.7, .09, .12, M.steel, p[0] * .82, .78, p[1] * .72, chassis); // 懸吊臂
      });
      C.part('chassis', chassis, [0, .75, 1.25], [0, -.35, .9]);
      // 車身殼（X 光）+ 玻璃座艙
      const body = C.group(0, 0, 0);
      const shell = C.box(5.7, .62, 2.3, C.mat(0x16a34a, { metal: .6, rough: .3 }), 0, 1.18, 0, body); C.xray(shell);
      C.box(1.5, .14, 2.2, M.green, 2.35, 1.52, 0, body);               // 前蓋
      const cabin = C.box(2.9, .95, 2.05, C.glass(0x0e2233), -.25, 1.95, 0, body);
      C.box(3.0, .12, 2.12, M.dark, -.25, 2.48, 0, body);               // 車頂
      [[-1.62, -.98], [-1.62, .98], [1.12, -.98], [1.12, .98]].forEach(p => C.box(.14, .95, .14, M.dark, p[0], 1.98, p[1], body));
      C.box(.16, .5, 2.2, M.dark, 2.88, 1.05, 0, body);                 // 前保桿
      C.box(.16, .42, 2.2, M.dark, -2.88, 1.05, 0, body);
      // --- part: cockpit AR-HUD + 車燈 ---
      const cockpit = C.group(0, 0, 0);
      C.box(.55, .3, 1.9, M.plastic, 1.0, 1.72, 0, cockpit);            // 儀表台
      C.box(.08, .42, .85, C.mat(0x0b1e33, { emis: 0x1d4ed8 }), .72, 1.95, 0, cockpit); // 中控螢幕
      const hud = C.box(.04, .62, 1.15, C.glass(0x164e63), 1.32, 2.05, 0, cockpit); R(hud, 0, 0, -.28); // AR-HUD
      C.box(.05, .07, .7, M.cyan, 1.42, 2.22, 0, cockpit);
      R(C.cone(.14, .3, M.green, 1.48, 1.92, -.3, cockpit), 0, 0, -Math.PI / 2); // 導航箭頭
      const wheel = R(C.torus(.3, .045, M.black, .62, 1.82, -.55, cockpit), 0, Math.PI / 2.4, 0);
      C.box(.08, .5, .08, M.dark, .78, 1.66, -.55, cockpit);
      [[-.55], [.55]].forEach(p => {                                    // 座椅
        C.box(.62, .16, .62, M.plastic, -.35, 1.35, p[0], cockpit);
        const bk = C.box(.16, .8, .62, M.plastic, -.68, 1.78, p[0], cockpit); R(bk, 0, 0, .16);
      });
      C.box(.1, .16, 2.0, C.mat(0xe0f2fe, { emis: 0x7dd3fc }), 2.97, 1.34, 0, cockpit); // 貫穿車燈
      [-.72, .72].forEach(z => {
        C.box(.12, .24, .5, C.mat(0xfef9c3, { emis: 0xfde047 }), 2.97, 1.12, z, cockpit);
        R(C.cone(.42, 1.7, C.mat(0xfde68a, { emis: 0x92400e, op: .15 }), 3.85, .95, z, cockpit), 0, 0, Math.PI / 2); // 光束
      });
      C.box(.1, .14, 1.9, M.red, -2.97, 1.3, 0, cockpit);
      C.part('cockpit', cockpit, [.9, 2.1, .9], [.5, .7, .7]);
      // --- part: lidar 車頂光達 + 鏡頭陣列 ---
      const lidar = C.group(-.1, 2.62, 0);
      C.cyl(.34, .4, .14, M.dark, 0, 0, 0, lidar);
      const puck = C.group(0, .2, 0, lidar);
      C.cyl(.27, .27, .26, M.black, 0, 0, 0, puck);
      C.box(.1, .14, .3, M.cyan, .24, 0, 0, puck);                     // 發射窗
      C.box(1.7, .035, .07, C.mat(0x4ade80, { emis: 0x166534, op: .55 }), 1.05, 0, 0, puck); // 掃描光束
      [[1.45, -.95], [1.45, .95], [-1.75, 0]].forEach(p => {            // ADAS 鏡頭
        C.box(.22, .18, .22, M.black, p[0], -.28, p[1], lidar);
        R(C.cyl(.06, .06, .08, M.blue, p[0] + .12, -.28, p[1], lidar), 0, 0, Math.PI / 2);
      });
      C.part('lidar', lidar, [-.1, 3.0, 0], [0, .9, 0]);
      const ringPts = [];
      for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2; ringPts.push([Math.cos(a) * 3.5, 2.82, Math.sin(a) * 2.5]); }
      C.flow(ringPts, 0x4ade80, 1.6);
      // --- part: radar 毫米波雷達（前保桿+四角）---
      const radar = C.group(0, 0, 0);
      [[2.95, 0, 0], [2.8, -.95, -.5], [2.8, .95, .5], [-2.95, -.8, 3.14], [-2.95, .8, 3.14]].forEach(p => {
        const g = C.group(p[0], .92, p[1], radar); g.rotation.y = p[2];
        C.box(.14, .3, .42, M.plastic, 0, 0, 0, g);
        C.box(.05, .2, .3, M.cyan, .08, 0, 0, g);
        C.led(.12, .1, 0, 0xfacc15, g);
      });
      C.part('radar', radar, [3.05, 1.0, .7], [1, .1, .3]);
      [0, 1, 2].forEach(k => {                                          // 雷達波前擴散
        const pts = [];
        for (let i = 0; i <= 10; i++) { const a = -.7 + i / 10 * 1.4; pts.push([3.1 + Math.cos(a) * (0.7 + k * .55), .92, Math.sin(a) * (0.7 + k * .55)]); }
        C.flow(pts, 0xfacc15, 1.3 + k * .3);
      });
      C.flow([[2.9, .95, 0], [1.6, 1.5, .4], [.3, 2.4, .2], [-.1, 2.75, 0]], 0x38bdf8, 1.5);
      C.anim((t, dt) => {
        puck.rotation.y -= dt * 5.2;                                    // LiDAR 旋轉掃描
        wheel.rotation.x = Math.sin(t * .8) * .25;
        body.position.y = Math.sin(t * 2) * .012;
      });
    }
  };

  /* ================= edg 邊緣 AI 工廠 ================= */
  TM_SCENES.edg = {
    cam: [7, 4.6, 9], target: [0, 1.5, 0],
    build(C) {
      const M = pal(C); C.floor();
      // 產線輸送帶（前景）
      const belt = C.group(0, 0, 1.35);
      C.box(6.8, .18, 1.15, M.dark, 0, .92, 0, belt);
      C.box(6.8, .1, .1, M.steel, 0, 1.08, -.58, belt); C.box(6.8, .1, .1, M.steel, 0, 1.08, .58, belt);
      const rollers = [];
      for (let i = 0; i < 13; i++) { const r = R(C.cyl(.09, .09, 1.05, M.alu, -3.1 + i * .52, .98, 0, belt), Math.PI / 2, 0, 0); rollers.push(r); }
      [[-3.1, -.45], [-3.1, .45], [3.1, -.45], [3.1, .45], [0, -.45], [0, .45]].forEach(p => C.box(.14, .9, .14, M.plastic, p[0], .45, p[1], belt));
      const products = [];
      for (let i = 0; i < 4; i++) {
        const g = C.group(-3 + i * 1.9, 1.28, 1.35);
        C.box(.72, .5, .72, i % 2 ? M.white : M.cyan, 0, 0, 0, g);
        C.box(.74, .1, .74, M.dark, 0, .28, 0, g);
        C.led(0, .1, .38, 0x22c55e, g);
        products.push(g);
      }
      // 視覺檢測龍門 + 掃描光幕
      C.box(.14, 1.9, .14, M.steel, -.4, 1.7, .62); C.box(.14, 1.9, .14, M.steel, -.4, 1.7, 2.08);
      C.box(.2, .24, 1.65, M.dark, -.4, 2.68, 1.35);
      C.box(.3, .22, .3, M.black, -.4, 2.45, 1.35);
      R(C.cyl(.08, .1, .18, M.blue, -.4, 2.28, 1.35), 0, 0, 0);
      const curtain = C.box(.04, 1.25, 1.1, C.mat(0xa78bfa, { emis: 0x5b21b6, op: .16 }), -.4, 1.68, 1.35);
      // 機械手臂（背景）
      const robot = C.group(-3.15, 0, -.35);
      C.cyl(.42, .5, .5, M.orange, 0, .25, 0, robot);
      const rArm = C.group(0, .55, 0, robot);
      const rSeg = C.box(.3, 1.5, .3, M.orange, 0, .7, 0, rArm); R(rSeg, 0, 0, .35);
      const rElbow = C.group(.5, 1.35, 0, rArm);
      C.sph(.24, M.dark, 0, 0, 0, rElbow);
      const rFore = C.box(1.25, .24, .24, M.orange, .55, -.18, 0, rElbow); R(rFore, 0, 0, -.3);
      C.box(.1, .42, .1, M.steel, 1.12, -.55, 0, rElbow);
      C.box(.34, .1, .34, M.dark, 1.12, -.8, 0, rElbow);

      // --- part: edgebox 無風扇工業電腦（左後，鰭片殼）---
      const edgebox = C.group(-2.15, 0, -1.55); R(edgebox, 0, .35, 0);
      C.box(1.5, .75, .45, M.plastic, 0, .38, 0, edgebox);              // 機櫃台座
      const ipc = C.group(0, 1.25, 0, edgebox);
      C.box(1.45, .85, .95, M.dark, 0, 0, 0, ipc);
      for (let i = 0; i < 11; i++) C.box(.07, .95, 1.0, M.alu, -.62 + i * .125, .08, 0, ipc); // 鋁擠散熱鰭片
      C.box(1.3, .5, .06, M.black, 0, -.05, .5, ipc);
      for (let i = 0; i < 4; i++) { C.box(.16, .16, .08, M.steel, -.45 + i * .3, -.12, .53, ipc); C.led(-.45 + i * .3, .12, .54, i % 2 ? 0x22c55e : 0x38bdf8, ipc); }
      C.tube([[.5, -.3, .5], [.9, -.8, .9], [1.3, -1.1, 1.6]], .04, M.orange, edgebox);
      C.part('edgebox', edgebox, [-2.15, 1.9, -1.1], [-.7, .6, -.4]);

      // --- part: gpuacc AI 加速卡（中後立式展示）---
      const gpuacc = C.group(-.35, 0, -1.7); R(gpuacc, 0, .15, 0);
      C.box(1.5, .5, .5, M.plastic, 0, .25, 0, gpuacc);
      const card = C.group(0, 1.35, 0, gpuacc); R(card, -.12, 0, 0);
      C.box(1.65, 1.05, .08, M.pcb, 0, 0, 0, card);
      C.box(.62, .62, .12, M.black, -.32, .05, .1, card);               // GPU 晶片
      C.box(.4, .4, .05, M.cyan, -.32, .05, .18, card);
      for (let i = 0; i < 6; i++) C.box(.2, .16, .1, M.dark, .35 + (i % 3) * .26, .3 - Math.floor(i / 3) * .5, .09, card); // 記憶體
      for (let i = 0; i < 7; i++) C.box(.05, .8, .16, M.alu, .28 + i * .11, 0, .16, card); // 散熱鰭
      const fan = C.group(-.32, .05, .3, card);
      R(C.torus(.34, .05, M.dark, 0, 0, 0, fan), 0, 0, 0);
      const blades = C.group(0, 0, 0, fan);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const b = C.box(.13, .3, .03, M.plastic, Math.cos(a) * .18, Math.sin(a) * .18, 0, blades); R(b, .4, 0, a + Math.PI / 2); }
      C.sph(.09, M.steel, 0, 0, .02, fan);
      for (let i = 0; i < 10; i++) C.box(.09, .18, .05, M.gold, -.65 + i * .14, -.6, 0, card); // PCIe 金手指
      C.led(.72, .45, .08, 0xa78bfa, card);
      C.part('gpuacc', gpuacc, [-.35, 2.1, -1.4], [0, .9, -.4]);

      // --- part: iogw IO 閘道 + POS 終端 ---
      const iogw = C.group(0, 0, 0);
      const gw = C.group(1.35, 0, -1.6, iogw); R(gw, 0, -.2, 0);
      C.box(1.25, .62, .45, M.plastic, 0, .31, 0, gw);
      const gwBox = C.group(0, 1.05, 0, gw);
      C.box(1.3, .55, .8, M.steel, 0, 0, 0, gwBox);
      for (let i = 0; i < 6; i++) { C.box(.15, .18, .08, M.black, -.5 + i * .2, -.08, .42, gwBox); C.led(-.5 + i * .2, .14, .43, 0x22c55e, gwBox); } // PoE 埠
      C.cyl(.02, .02, .8, M.black, -.55, .65, -.25, gwBox); C.cyl(.02, .02, .8, M.black, .55, .65, -.25, gwBox);
      const pos = C.group(2.95, 0, 1.15, iogw); R(pos, 0, -.55, 0);
      C.box(.95, .75, .8, M.plastic, 0, .38, 0, pos);                   // 結帳台
      C.cyl(.07, .1, .65, M.steel, 0, 1.05, -.1, pos);
      const scr = C.group(0, 1.68, -.1, pos); R(scr, -.18, 0, 0);
      C.box(1.0, .72, .08, M.black, 0, 0, 0, scr);
      C.box(.88, .6, .04, C.mat(0x0b2436, { emis: 0x0369a1 }), 0, 0, .05, scr);
      C.box(.6, .09, .05, M.cyan, -.1, .16, .07, scr); C.box(.42, .09, .05, M.green, -.18, -.08, .07, scr);
      C.box(.34, .5, .14, M.dark, .62, 1.25, .25, pos);                 // 刷卡機
      C.box(.24, .3, .04, M.cyan, .62, 1.35, .34, pos);
      C.led(.62, 1.55, .34, 0x22c55e, pos);
      C.part('iogw', iogw, [2.95, 2.1, 1.5], [.7, .5, .6]);
      // 感測器柱（連到閘道）
      [[-1.6, .55], [1.7, .55]].forEach(p => {
        C.box(.12, 1.5, .12, M.steel, p[0], .75, p[1]);
        C.box(.24, .3, .24, M.black, p[0], 1.6, p[1]);
        C.led(p[0], 1.6, p[1] + .14, 0xfacc15);
      });

      // --- part: secgw 資安閘道機櫃（右後）---
      const secgw = C.group(2.85, 0, -1.65); R(secgw, 0, -.3, 0);
      const rack = C.box(1.25, 2.5, .95, M.dark, 0, 1.25, 0, secgw); C.xray(rack);
      for (let u = 0; u < 5; u++) {
        C.box(1.05, .36, .8, u === 2 ? M.blue : M.plastic, 0, .42 + u * .46, 0, secgw);
        for (let i = 0; i < 5; i++) C.led(-.4 + i * .2, .42 + u * .46, .42, u === 2 ? 0x38bdf8 : 0x22c55e, secgw);
      }
      const shield = C.group(0, 2.85, .2, secgw);
      R(C.torus(.34, .06, M.cyan, 0, 0, 0, shield), 0, 0, 0);
      C.box(.1, .42, .08, M.cyan, 0, -.02, 0, shield);
      const chk = C.box(.34, .1, .08, M.green, .05, -.05, 0, shield); R(chk, 0, 0, -.7);
      C.part('secgw', secgw, [2.85, 2.9, -1.2], [.7, .7, -.4]);
      // 網路流動：感測器→閘道→邊緣主機→加速卡→資安閘道→POS
      C.flow([[-1.6, 1.65, .6], [-1.9, 1.6, -.6], [-2.15, 1.45, -1.35]], 0xfacc15, 1.5);
      C.flow([[1.7, 1.65, .6], [1.55, 1.4, -.6], [1.35, 1.2, -1.35]], 0xfacc15, 1.5);
      C.flow([[1.35, 1.35, -1.5], [.4, 1.9, -1.7], [-.35, 1.7, -1.6]], 0x38bdf8, 1.7);
      C.flow([[-.35, 1.9, -1.7], [1.2, 2.5, -1.85], [2.7, 2.3, -1.6]], 0xa78bfa, 1.7);
      C.flow([[2.85, 1.6, -1.3], [3.1, 1.7, -.1], [2.95, 1.8, .95]], 0x22c55e, 1.4);
      C.anim((t, dt) => {
        products.forEach((g, i) => { g.position.x = -3.3 + ((t * .85 + i * 1.9) % 6.9); });
        rollers.forEach(r => { r.rotation.y += dt * 4; });
        blades.rotation.z -= dt * 14;
        rArm.rotation.y = Math.sin(t * .9) * .55;
        rElbow.rotation.z = Math.sin(t * 1.3) * .22;
        curtain.material.opacity = .1 + Math.abs(Math.sin(t * 3)) * .14;
        shield.rotation.y = Math.sin(t * 1.2) * .4;
        shield.position.y = 2.85 + Math.sin(t * 2) * .06;
      });
    }
  };

  /* ================= fab 廠務無塵室 ================= */
  TM_SCENES.fab = {
    cam: [7.5, 3.6, 9], target: [0, 2.0, 0],
    build(C) {
      const M = pal(C); C.floor();
      // 高架地板格線
      for (let ix = 0; ix < 8; ix++) C.box(.04, .03, 4.6, M.plastic, -3.5 + ix, .03, 0);
      for (let iz = 0; iz < 5; iz++) C.box(7.4, .03, .04, M.plastic, 0, .03, -2.2 + iz * 1.1);
      // --- part: cleanroom FFU 天花板 ---
      const cleanroom = C.group(0, 0, 0);
      const ffus = [];
      for (let ix = 0; ix < 5; ix++) for (let iz = 0; iz < 3; iz++) {
        const x = -3.1 + ix * 1.55, z = -1.9 + iz * 1.55;
        C.box(1.4, .16, 1.4, M.white, x, 4.35, z, cleanroom);
        C.box(1.15, .06, 1.15, M.plastic, x, 4.24, z, cleanroom);       // ULPA 濾網面
        const fan = C.group(x, 4.19, z, cleanroom);
        R(C.torus(.34, .035, M.steel, 0, 0, 0, fan), Math.PI / 2, 0, 0);
        const bl = C.group(0, 0, 0, fan);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const b = C.box(.26, .02, .1, M.alu, Math.cos(a) * .17, 0, Math.sin(a) * .17, bl); R(b, 0, -a, 0); }
        ffus.push(bl);
        if ((ix + iz) % 2 === 0) C.box(1.2, .05, .18, C.mat(0xfefce8, { emis: 0xfde68a }), x, 4.22, z + .55, cleanroom); // 黃光燈
      }
      [[-3.9, -2.7], [3.9, -2.7], [-3.9, 2.7], [3.9, 2.7]].forEach(p => C.box(.14, 4.35, .14, M.steel, p[0], 2.17, p[1], cleanroom));
      C.part('cleanroom', cleanroom, [0, 4.55, 1.2], [0, 1, 0]);
      // 層流下壓氣流光點
      [-2.6, -.9, .8, 2.5].forEach((x, i) => {
        C.flow([[x, 4.15, -.4 + (i % 2) * .9], [x, 2.6, -.4 + (i % 2) * .9], [x, 1.1, -.4 + (i % 2) * .9]], 0x7dd3fc, 1.1 + i * .15);
      });
      // 製程機台（中心蝕刻機，X 光看晶圓）
      const tool = C.group(.15, 0, .55);
      const chamber = C.box(1.9, 1.7, 1.5, M.white, 0, 1.25, 0, tool); C.xray(chamber);
      C.box(2.0, .4, 1.6, M.plastic, 0, .2, 0, tool);
      C.cyl(.52, .58, .3, M.steel, 0, .85, 0, tool);                    // 靜電吸盤
      const wafer = C.cyl(.46, .46, .035, C.mat(0x2b4a7a, { metal: .85, rough: .12, emis: 0x1e3a8a }), 0, 1.08, 0, tool);
      R(C.torus(.46, .02, M.cyan, 0, 1.1, 0, tool), Math.PI / 2, 0, 0);
      C.cyl(.16, .16, .55, M.dark, 0, 1.85, 0, tool);                   // 電漿源
      C.led(-.7, 1.95, .78, 0x14b8a6, tool); C.led(-.45, 1.95, .78, 0x22c55e, tool);
      const foup = C.box(.75, .85, .75, M.orange, 1.55, .85, .35, tool); C.xray(foup); // FOUP 晶圓盒
      for (let i = 0; i < 5; i++) C.cyl(.3, .3, .03, M.steel, 1.55, .55 + i * .15, .35, tool);
      C.box(.9, .5, .9, M.plastic, 1.55, .25, .35, tool);

      // --- part: gaschem 特氣櫃 + VMB（左）---
      const gaschem = C.group(-3.0, 0, .9); R(gaschem, 0, .4, 0);
      const cab = C.box(1.25, 2.5, .85, M.steel, 0, 1.25, 0, gaschem); C.xray(cab);
      [[-.32, M.cyan], [.05, M.gold], [.4, M.green]].forEach(p => {     // 氣體鋼瓶
        C.cyl(.17, .17, 1.7, p[1], p[0], 1.05, 0, gaschem);
        C.sph(.17, p[1], p[0], 1.9, 0, gaschem);
        C.cyl(.05, .05, .22, M.dark, p[0], 2.12, 0, gaschem);
        R(C.torus(.09, .025, M.red, p[0], 2.24, 0, gaschem), Math.PI / 2, 0, 0); // 閥門手輪
      });
      C.box(1.1, .5, .1, M.dark, 0, 2.62, .3, gaschem);
      C.led(-.35, 2.62, .37, 0x22c55e, gaschem); C.led(0, 2.62, .37, 0x22c55e, gaschem); C.led(.35, 2.62, .37, 0xfacc15, gaschem);
      const vmb = C.group(1.05, 1.55, -.55, gaschem);                   // 閥門分流箱
      C.box(.95, 1.15, .4, M.white, 0, 0, 0, vmb);
      for (let i = 0; i < 4; i++) {
        C.cyl(.045, .045, .5, M.steel, -.33 + i * .22, .78, 0, vmb);
        R(C.torus(.07, .02, i % 2 ? M.blue : M.red, -.33 + i * .22, .35, .24, vmb), 0, 0, 0);
        C.led(-.33 + i * .22, -.32, .22, 0x22c55e, vmb);
      }
      C.part('gaschem', gaschem, [-3.0, 2.5, 1.4], [-.8, .3, .6]);

      // --- part: hookup 管線橋架（上方+機台二次配）---
      const hookup = C.group(0, 0, 0);
      const pipeCols = [M.steel, M.cyan, M.gold, M.green, M.orange];
      for (let i = 0; i < 5; i++) {
        const z = -1.75 + i * .3, y = 3.55 - (i % 2) * .22;
        C.tube([[-3.6, y, z], [0, y, z], [3.6, y, z]], .065, pipeCols[i], hookup);
      }
      for (let ix = 0; ix < 6; ix++) {                                  // 橋架吊桿/橫樑
        C.box(.09, .09, 1.7, M.plastic, -3.3 + ix * 1.32, 3.78, -1.15, hookup);
        C.cyl(.025, .025, .55, M.steel, -3.3 + ix * 1.32, 4.05, -1.15, hookup);
      }
      // 下引管到機台 + 閥門
      [[-.5, M.cyan], [.15, M.gold], [.8, M.orange]].forEach(p => {
        C.tube([[p[0], 3.5, -1.45], [p[0], 2.9, -0.9], [p[0], 2.25, .1]], .055, p[1], hookup);
        R(C.torus(.1, .03, M.red, p[0], 2.75, -.72, hookup), Math.PI / 2.6, 0, 0);
        C.sph(.09, M.steel, p[0], 2.6, -.5, hookup);
      });
      // Sub-fab 地面管溝
      for (let i = 0; i < 3; i++) C.tube([[-3.4, .28 + i * .17, -1.5 + i * .28], [0, .28 + i * .17, -1.5 + i * .28], [3.4, .28 + i * .17, -1.5 + i * .28]], .07, pipeCols[i + 1], hookup);
      C.cyl(.3, .34, .8, M.dark, -1.7, .4, -1.35, hookup);              // 真空泵浦
      C.cyl(.3, .34, .8, M.plastic, 1.9, .4, -1.35, hookup);
      C.led(-1.7, .85, -1.35, 0x14b8a6, hookup); C.led(1.9, .85, -1.35, 0x14b8a6, hookup);
      C.part('hookup', hookup, [1.8, 3.7, -1.2], [.4, .8, -.6]);
      C.flow([[-2.6, 2.5, .6], [-1.4, 3.1, -.7], [-.4, 3.5, -1.45], [.15, 2.6, -.3], [.15, 2.15, .4]], 0xfacc15, 1.6); // 特氣輸送

      // --- part: scrubber 尾氣處理（右）---
      const scrubber = C.group(3.05, 0, .75); R(scrubber, 0, -.35, 0);
      C.cyl(.62, .68, 2.3, M.steel, 0, 1.35, 0, scrubber);              // 洗滌塔
      R(C.torus(.64, .05, M.cyan, 0, 2.05, 0, scrubber), Math.PI / 2, 0, 0);
      R(C.torus(.66, .05, M.plastic, 0, .75, 0, scrubber), Math.PI / 2, 0, 0);
      C.cyl(.3, .42, .7, M.orange, 0, 2.85, 0, scrubber);               // 燃燒/電漿分解段
      C.cyl(.16, .16, 1.1, M.dark, 0, 3.7, 0, scrubber);               // 排氣煙囪
      C.box(1.15, .85, .9, M.white, 0, .43, .85, scrubber);             // 水回收槽
      C.box(.95, .12, .7, M.cyan, 0, .9, .85, scrubber);
      for (let i = 0; i < 4; i++) C.led(-.36 + i * .24, .55, 1.32, i === 3 ? 0xfacc15 : 0x22c55e, scrubber);
      C.tube([[-.55, 2.2, 0], [-1.3, 2.5, -.3], [-2.2, 2.3, -.5]], .09, M.plastic, scrubber); // 尾氣進管
      C.part('scrubber', scrubber, [3.05, 3.1, 1.1], [.8, .5, .5]);
      C.flow([[.9, 2.0, .3], [1.9, 2.45, .45], [2.55, 2.3, .7]], 0xfb7185, 1.5);   // 尾氣入 scrubber
      C.flow([[3.05, 4.25, .75], [3.15, 4.8, .7]], 0xa7f3d0, .8);                  // 潔淨排氣
      C.anim((t, dt) => {
        ffus.forEach(f => { f.rotation.y += dt * 9; });
        wafer.rotation.y += dt * 1.8;
        wafer.position.y = 1.08 + Math.sin(t * 1.6) * .05;
      });
    }
  };
})();
// tech-map 3D scenes, batch C: fnd / osat / mem / sub / waf
(function () {
  window.TM_SCENES = window.TM_SCENES || {};

  // shared palette builder (materials are created per-scene through C)
  function pal(C) {
    return {
      alu:   C.mat(0xc7d0da, { metal: .92, rough: .32 }),
      dark:  C.mat(0x2a3342, { metal: .6,  rough: .45 }),
      black: C.mat(0x161d29, { metal: .5,  rough: .5 }),
      steel: C.mat(0x8fa3ba, { metal: .95, rough: .25 }),
      gold:  C.mat(0xd9a441, { metal: 1,   rough: .28 }),
      copper:C.mat(0xc07a3e, { metal: 1,   rough: .3 }),
      chip:  C.mat(0x1c2a44, { metal: .7,  rough: .35 }),
      chip2: C.mat(0x27395e, { metal: .7,  rough: .35 }),
      pcb:   C.mat(0x14503c, { metal: .25, rough: .5 }),
      pcbB:  C.mat(0x14365e, { metal: .25, rough: .5 }),
      silicon:C.mat(0x9fc6e8, { metal: .85, rough: .18 }),
      waferBlue:C.mat(0x5f8fd0, { metal: .9, rough: .15 }),
      white: C.mat(0xe8eef6, { metal: .1,  rough: .4 }),
      amber: C.mat(0xf59e0b, { metal: .4,  rough: .35, emis: 0x8a5200 }),
      cyan:  C.mat(0x38b6ff, { metal: .3,  rough: .3,  emis: 0x0a5f9e }),
      violet:C.mat(0x9b7bff, { metal: .4,  rough: .3,  emis: 0x3d249e }),
      green: C.mat(0x2ee66b, { metal: .3,  rough: .35, emis: 0x0c7a34 }),
      red:   C.mat(0xff5a4e, { metal: .3,  rough: .35, emis: 0x9e1a10 }),
      glass: C.glass(0x9fd0ff),
    };
  }
  // upright wafer disc facing camera (+z), with rim ring and die grid lines
  function uprightWafer(C, M, r, mat, x, y, z, parent, gridMat) {
    const g = C.group(x, y, z, parent);
    const disc = C.cyl(r, r, .07, mat, 0, 0, 0, g); disc.rotation.x = Math.PI / 2;
    const rim = C.torus(r, .035, M.steel, 0, 0, .02, g);
    if (gridMat) {
      for (let i = -3; i <= 3; i++) {
        const w = Math.sqrt(Math.max(0, r * r - (i * r / 3.6) ** 2)) * 1.92;
        C.box(w, .018, .012, gridMat, 0, i * r / 3.6, .045, g);
        C.box(.018, w, .012, gridMat, i * r / 3.6, 0, .045, g);
      }
    }
    return g;
  }
  function stand(C, M, x, z, h, parent) {
    C.box(.12, h, .12, M.dark, x, h / 2, z, parent);
    C.box(.7, .08, .5, M.black, x, .04, z, parent);
  }

  /* ================= fnd 晶圓代工：EUV 光路 + 晶圓台 + GAA 放大 + 化合物 ================= */
  window.TM_SCENES.fnd = {
    cam: [7.5, 4.6, 9.5], target: [0, 1.7, 0],
    build(C) {
      const M = pal(C); C.floor();
      // EUV enclosure shell (x-ray-able) + frame pillars
      const shell = C.box(7.6, 4.4, 3.4, M.glass, 0, 2.2, -0.9); C.xray(shell);
      [[-3.8, -2.6], [3.8, -2.6], [-3.8, 0.8], [3.8, 0.8]].forEach(p =>
        C.box(.16, 4.4, .16, M.dark, p[0], 2.2, p[1]));
      C.box(7.8, .18, 3.6, M.dark, 0, 4.45, -0.9);
      C.box(7.8, .22, 3.6, M.black, 0, .11, -0.9);

      // --- station: euv — source, collector, mirror zig-zag, reticle ---
      const euv = C.group(-0.4, 2.6, -0.9);
      const src = C.sph(.34, M.amber, -3.1, 1.15, 0, euv);            // tin-plasma source
      C.sph(.16, M.white, -3.1, 1.15, 0, euv);
      const coll = C.cone(.62, .55, M.steel, -2.45, 1.15, 0, euv);    // collector mirror
      coll.rotation.z = Math.PI / 2;
      const mirrors = [[-1.55, .35], [-.55, 1.25], [.5, .3], [1.35, 1.05]];
      mirrors.forEach((p, i) => {
        const m = C.cyl(.42, .42, .09, i % 2 ? M.silicon : M.alu, p[0], p[1], 0, euv);
        m.rotation.x = Math.PI / 2.6; m.rotation.z = i % 2 ? .5 : -.5;
        C.box(.09, .7, .09, M.dark, p[0], p[1] - .55, -.15, euv);
      });
      C.box(1.15, .08, .95, M.chip2, 2.25, .55, 0, euv);             // reticle / mask
      C.box(.9, .03, .7, M.cyan, 2.25, .49, 0, euv);
      C.box(.14, 1.1, .14, M.dark, 2.25, 1.15, 0, euv);
      C.led(-3.1, 1.62, .3, 0xffb02e, euv); C.led(2.25, .72, .5, 0x38b6ff, euv);
      C.part('euv', euv, [-0.4, 2.6, -0.9], [-0.9, 1.0, -0.7]);
      // EUV light path: source -> mirrors -> reticle -> wafer
      C.flow([[-3.5, 3.75, -0.9], [-2.85, 3.75, -0.9], [-1.95, 2.95, -0.9],
              [-0.95, 3.85, -0.9], [0.1, 2.9, -0.9], [0.95, 3.65, -0.9],
              [1.85, 3.1, -0.9], [1.85, 1.35, 0.55]], 0xffc94d, 1.6);

      // --- station: wafer — 12" wafer on scanning stage ---
      const wafer = C.group(1.85, 0, 0.85);
      C.box(2.5, .5, 2.5, M.dark, 0, .25, 0, wafer);                 // stage base
      C.box(2.1, .22, 2.1, M.steel, 0, .61, 0, wafer);
      const chuck = C.group(0, .82, 0, wafer);
      C.cyl(1.32, 1.38, .16, M.black, 0, 0, 0, chuck);
      const wdisc = C.cyl(1.24, 1.24, .05, M.waferBlue, 0, .11, 0, chuck);
      for (let i = -3; i <= 3; i++) {                                 // die grid
        const w = Math.sqrt(Math.max(0, 1.24 ** 2 - (i * .34) ** 2)) * 1.94;
        C.box(w, .012, .02, M.cyan, 0, .145, i * .34, chuck);
        C.box(.02, .012, w, M.cyan, i * .34, .145, 0, chuck);
      }
      C.torus(1.24, .025, M.steel, 0, .13, 0, chuck).rotation.x = Math.PI / 2;
      C.anim(t => { chuck.position.x = Math.sin(t * .9) * .22;        // scan motion
                    chuck.position.z = Math.cos(t * .45) * .18; });
      C.part('wafer', wafer, [1.85, 0, 0.85], [0.7, -0.1, 1.3]);

      // --- station: gaa — magnified nanosheet transistor cutaway ---
      const gaa = C.group(-2.85, 0, 1.15);
      stand(C, M, 0, -.1, .55, gaa);
      const gIn = C.group(0, 1.35, 0, gaa); gIn.rotation.y = .35;
      C.box(1.9, .3, 1.0, M.chip, 0, -.62, 0, gIn);                   // substrate
      C.box(1.9, .1, .3, M.copper, 0, -.82, 0, gIn);                  // backside power rail
      C.box(.42, .85, .8, M.amber, -.72, -.05, 0, gIn);               // source
      C.box(.42, .85, .8, M.amber, .72, -.05, 0, gIn);                // drain
      for (let i = 0; i < 3; i++)                                     // nanosheets
        C.box(1.15, .13, .55, M.silicon, 0, -.32 + i * .3, 0, gIn);
      C.box(.55, 1.05, .95, M.violet, 0, -.02, 0, gIn);               // wrap-around gate
      C.box(.55, .16, .95, M.gold, 0, .58, 0, gIn);
      C.cyl(.07, .07, .5, M.gold, -.72, .62, 0, gIn);
      C.cyl(.07, .07, .5, M.gold, .72, .62, 0, gIn);
      C.flow([[-3.75, .95, 1.35], [-2.85, 1.15, 1.15], [-1.95, .95, .95]], 0x9b7bff, 1.2);
      C.part('gaa', gaa, [-2.85, 0, 1.15], [-1.2, .5, 1.0]);

      // --- station: compound — GaAs/InP/SiC wafer stack ---
      const comp = C.group(3.35, 0, -1.5);
      stand(C, M, 0, 0, .8, comp);
      const cIn = C.group(0, 1.75, 0, comp); cIn.rotation.x = -.28; cIn.rotation.y = -.4;
      [[.95, M.red, -.16], [.88, M.amber, 0], [.8, M.green, .16]].forEach(L => {
        const d = C.cyl(L[0], L[0], .07, L[1], 0, L[2], 0, cIn);
      });
      C.torus(.95, .03, M.steel, 0, -.16, 0, cIn).rotation.x = Math.PI / 2;
      for (let i = 0; i < 6; i++) {                                   // RF / laser dies
        const a = i / 6 * Math.PI * 2;
        C.box(.2, .1, .2, M.chip, Math.cos(a) * .5, .26, Math.sin(a) * .5, cIn);
        C.led(Math.cos(a) * .5, .34, Math.sin(a) * .5, 0xff5a4e, cIn);
      }
      C.anim(t => { cIn.rotation.y = -.4 + Math.sin(t * .6) * .25; });
      C.part('compound', comp, [3.35, 0, -1.5], [1.1, .7, -.8]);
    }
  };

  /* ================= osat 封測：CoWoS 剖面層疊 + C4 凸塊 + MEMS 探針卡 ================= */
  window.TM_SCENES.osat = {
    cam: [7, 4.5, 9.5], target: [0, 1.8, 0],
    build(C) {
      const M = pal(C); C.floor();
      C.box(6.4, .18, 3.6, M.black, -0.7, .09, 0);                    // bench
      const X = -0.85;                                                // package centre x

      // --- station: c4bump — ABF substrate + C4 bump array + underfill ---
      const c4 = C.group(X, 0, 0);
      for (let i = 0; i < 4; i++)
        C.box(4.5 - i * .12, .13, 2.9 - i * .08, i % 2 ? M.pcbB : M.pcb, 0, .32 + i * .14, 0, c4);
      for (let i = 0; i < 10; i++)                                    // BGA balls under substrate
        for (let j = 0; j < 6; j++)
          C.sph(.085, M.steel, -2 + i * .44, .16, -1.15 + j * .46, c4);
      const bumpG = C.group(0, 1.02, 0, c4);
      for (let i = 0; i < 12; i++)                                    // C4 bumps
        for (let j = 0; j < 7; j++)
          C.sph(.09, M.gold, -2.05 + i * .37, 0, -1.1 + j * .37, bumpG);
      const uf = C.box(4.35, .2, 2.7, C.glass(0xffd9a8), 0, 1.02, 0, c4); C.xray(uf);
      C.part('c4bump', c4, [X, 0, 0], [0, -.35, .9]);

      // --- station: interposer — silicon interposer / LSI bridges / RDL ---
      const itp = C.group(X, 1.32, 0);
      C.box(4.4, .22, 2.8, M.silicon, 0, 0, 0, itp);
      for (let i = 0; i < 9; i++)                                     // RDL traces
        C.box(4.1, .025, .05, M.copper, 0, .125, -1.15 + i * .29, itp);
      [-1.35, 0, 1.35].forEach(x => {                                 // LSI silicon bridges
        C.box(.85, .1, 1.5, M.cyan, x, .15, 0, itp);
        C.led(x, .24, .6, 0x38b6ff, itp); C.led(x, .24, -.6, 0x38b6ff, itp);
      });
      C.part('interposer', itp, [X, 1.32, 0], [-.9, .55, -.5]);
      C.flow([[X - 1.9, 1.62, .9], [X, 1.62, .9], [X + 1.9, 1.62, .9]], 0x38b6ff, 1.8);
      C.flow([[X + 1.9, 1.62, -.9], [X, 1.62, -.9], [X - 1.9, 1.62, -.9]], 0xf59e0b, 1.8);

      // --- station: topdie — GPU logic die + HBM stacks, micro-bumps ---
      const top = C.group(X, 1.95, 0);
      for (let i = 0; i < 14; i++)                                    // micro-bump rows
        for (let j = 0; j < 8; j++)
          C.sph(.045, M.steel, -1.95 + i * .3, -.32, -1.05 + j * .3, top);
      C.box(1.9, .34, 1.9, M.chip, 0, 0, 0, top);                     // GPU die
      C.box(1.55, .1, 1.55, M.chip2, 0, .22, 0, top);
      for (let i = 0; i < 4; i++) C.box(1.3, .03, .09, M.cyan, 0, .29, -.5 + i * .33, top);
      C.box(2.15, .14, 2.15, M.copper, 0, .42, 0, top);               // cold plate / lid
      for (let i = 0; i < 7; i++) C.box(2.0, .12, .07, M.copper, 0, .55, -.85 + i * .28, top);
      [-1, 1].forEach(s => {                                          // HBM stacks both sides
        for (let k = -1; k <= 1; k++) {
          const h = C.group(s * 1.62, -.18, k * .82, top);
          for (let l = 0; l < 6; l++)
            C.box(.78, .085, .68, l % 2 ? M.chip2 : M.chip, 0, l * .095, 0, h);
          C.box(.6, .04, .5, M.violet, 0, .6, 0, h);
        }
      });
      C.part('topdie', top, [X, 1.95, 0], [0, 1.25, 0]);

      // --- station: ate — MEMS probe card pressing onto wafer ---
      const ate = C.group(2.85, 0, 0.55);
      C.box(1.9, .5, 1.9, M.dark, 0, .25, 0, ate);                    // prober chuck base
      C.cyl(.78, .82, .12, M.black, 0, .56, 0, ate);
      const pw = C.cyl(.72, .72, .04, M.waferBlue, 0, .64, 0, ate);
      C.box(.14, 2.9, .14, M.dark, -.85, 1.45, -.85, ate);            // gantry posts
      C.box(.14, 2.9, .14, M.dark, .85, 1.45, -.85, ate);
      C.box(1.95, .16, .3, M.dark, 0, 2.95, -.85, ate);
      const head = C.group(0, 2.15, 0, ate);                          // probe head (animated)
      C.box(1.7, .22, 1.7, M.pcb, 0, .35, 0, head);                   // probe-card PCB
      C.cyl(.62, .68, .3, M.alu, 0, .08, 0, head);                    // stiffener ring housing
      for (let i = 0; i < 9; i++)                                     // MEMS needles
        for (let j = 0; j < 9; j++) {
          const n = C.cyl(.008, .02, .62, M.gold, -.52 + i * .13, -.38, -.52 + j * .13, head);
        }
      C.box(.5, .3, .5, M.chip, 0, .62, 0, head);                     // tester interface
      C.led(-.7, .5, .87, 0x2ee66b, head); C.led(0, .5, .87, 0xffb02e, head);
      C.led(.7, .5, .87, 0x2ee66b, head);
      C.anim(t => { head.position.y = 2.15 - (Math.sin(t * 1.6) * .5 + .5) * .62; });
      C.part('ate', ate, [2.85, 0, 0.55], [1.2, .6, .9]);
    }
  };

  /* ================= mem 記憶體：HBM 堆疊 + TSV + 邏輯基底 + eSSD 機架 ================= */
  window.TM_SCENES.mem = {
    cam: [7, 4.6, 9.5], target: [0, 1.9, 0],
    build(C) {
      const M = pal(C); C.floor();
      C.box(3.6, .2, 3.0, M.black, -1.45, .1, 0);                     // interposer platform
      C.box(3.3, .14, 2.7, M.silicon, -1.45, .27, 0);
      // neighbour GPU die for context (not a station)
      C.box(1.25, .3, 1.9, M.chip, -2.85, .5, 0);
      C.box(1.0, .08, 1.6, M.cyan, -2.85, .69, 0);

      // --- station: basedie — logic base die ---
      const base = C.group(-1.15, .62, 0);
      C.box(1.85, .3, 2.15, M.chip2, 0, 0, 0, base);
      for (let i = 0; i < 5; i++) C.box(1.55, .03, .08, M.cyan, 0, .17, -.8 + i * .4, base);
      for (let i = 0; i < 6; i++) C.box(.08, .03, 1.8, M.violet, -.7 + i * .28, .17, 0, base);
      for (let i = 0; i < 8; i++)                                     // micro-bumps under base die
        for (let j = 0; j < 9; j++)
          C.sph(.04, M.gold, -.8 + i * .23, -.2, -1 + j * .25, base);
      C.part('basedie', base, [-1.15, .62, 0], [-.4, -.3, 1.1]);

      // --- station: hbmstack — 12 DRAM layers, breathing apart ---
      const stack = C.group(-1.15, .95, 0);
      const layers = [];
      for (let l = 0; l < 12; l++) {
        const g = C.group(0, l * .21, 0, stack);
        C.box(1.7, .16, 2.0, l % 2 ? M.chip : M.chip2, 0, 0, 0, g);
        C.box(1.45, .03, .5, l % 3 ? M.steel : M.violet, 0, .09, -.6, g);
        C.box(.5, .03, 1.7, M.dark, -.5, .09, .1, g);
        layers.push(g);
      }
      C.box(1.78, .12, 2.08, M.alu, 0, 12 * .21 + .02, 0, stack);     // top cap
      C.anim(t => { const s = 1 + Math.sin(t * 1.1) * .16;
                    layers.forEach((g, l) => g.position.y = l * .21 * s); });
      C.part('hbmstack', stack, [-1.15, .95, 0], [-1.0, 1.0, -.6]);

      // --- station: tsv — glowing through-silicon vias (cutaway column) ---
      const tsv = C.group(0.55, .35, 0.95);
      const tIn = C.group(0, 0, 0, tsv); tIn.rotation.y = -.5;
      for (let l = 0; l < 6; l++)                                     // sliced DRAM slabs
        C.box(1.15, .15, .85, l % 2 ? M.chip : M.chip2, 0, .35 + l * .42, 0, tIn);
      const viaPts = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const x = -.42 + i * .28, z = -.26 + j * .26;
        C.cyl(.045, .045, 2.65, M.copper, x, 1.55, z, tIn);           // copper TSV
        C.cyl(.02, .02, 2.65, M.amber, x, 1.55, z, tIn);             // glowing core
        C.sph(.06, M.gold, x, 2.92, z, tIn);
      }
      C.flow([[0.25, .5, 1.25], [0.55, 1.8, .95], [0.85, 3.15, .65]], 0xffc94d, 2.0);
      C.flow([[0.85, 3.15, .35], [0.55, 1.8, .65], [0.25, .5, .95]], 0x38b6ff, 2.0);
      C.part('tsv', tsv, [0.55, .35, 0.95], [.9, .7, 1.1]);

      // --- station: ssd — eSSD rack, one tray pulled out ---
      const ssd = C.group(2.75, 0, -0.35);
      const shell = C.box(2.0, 3.5, 2.2, M.glass, 0, 1.75, 0, ssd); C.xray(shell);
      [[-1, -1.1], [1, -1.1], [-1, 1.1], [1, 1.1]].forEach(p =>
        C.box(.12, 3.5, .12, M.dark, p[0], 1.75, p[1], ssd));
      C.box(2.1, .14, 2.3, M.dark, 0, 3.55, 0, ssd);
      let trayOut = null;
      for (let i = 0; i < 5; i++) {
        const y = .45 + i * .62;
        const tray = C.group(0, y, 0, ssd);
        C.box(1.8, .42, 2.0, M.black, 0, 0, 0, tray);
        C.box(1.65, .3, .06, M.alu, 0, 0, 1.02, tray);
        for (let k = 0; k < 5; k++)
          C.led(-.65 + k * .3, .06, 1.07, k === 4 ? 0xffb02e : 0x2ee66b, tray);
        C.box(1.2, .05, .03, M.cyan, 0, -.1, 1.06, tray);
        if (i === 2) {                                                // pulled-out eSSD
          trayOut = tray;
          C.box(1.5, .07, 1.7, M.pcbB, 0, .26, .1, tray);
          for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++)
            C.box(.4, .09, .55, M.chip, -.48 + a * .48, .34, -.35 + b * .75, tray); // NAND
          C.box(.42, .1, .42, M.violet, .45, .35, .62, tray);         // controller
          C.box(.9, .04, .18, M.gold, 0, .3, -.92, tray);             // PCIe fingers
        }
      }
      C.anim(t => { trayOut.position.z = .55 + Math.sin(t * .8) * .3; });
      C.part('ssd', ssd, [2.75, 0, -0.35], [1.2, .5, .6]);
    }
  };

  /* ================= sub 載板：ABF 剖面 + 銅箔卷 + 玻纖布卷 + BT 載板 ================= */
  window.TM_SCENES.sub = {
    cam: [7.5, 4.6, 9.5], target: [0, 1.7, 0],
    build(C) {
      const M = pal(C); C.floor();

      // --- station: abf — build-up layer stack, cut corner showing vias ---
      const abf = C.group(0, 1.55, -0.55);
      const abfIn = C.group(0, 0, 0, abf); abfIn.rotation.x = .16;
      const layers = [];
      C.box(3.6, .34, 2.5, M.pcb, 0, -.75, 0, abfIn);                 // core
      for (let i = 0; i < 6; i++) {
        const s = i < 3 ? 1 : -1, k = i % 3;
        const g = C.group(0, s * (.32 + k * .3), 0, abfIn);
        C.box(3.6 - k * .18, .2, 2.5 - k * .14, k % 2 ? M.pcbB : C.mat(0x1a6e57, { metal: .25, rough: .45 }), 0, 0, 0, g);
        for (let tI = 0; tI < 6; tI++)                                // copper traces
          C.box(3.2 - k * .2, .03, .07, M.copper, 0, s * .115, -.95 + tI * .38, g);
        layers.push({ g, y: s * (.32 + k * .3) });
      }
      for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) {       // micro-vias + top pads
        C.cyl(.035, .035, 1.9, M.gold, -1.5 + i * .5, 0, -.95 + j * .48, abfIn);
        C.cyl(.09, .09, .04, M.gold, -1.5 + i * .5, 1.02, -.95 + j * .48, abfIn);
      }
      C.box(1.5, .22, 1.5, M.chip, 0, 1.18, 0, abfIn);                // die on top
      C.box(1.15, .07, 1.15, M.cyan, 0, 1.32, 0, abfIn);
      C.anim(t => { const s = 1 + Math.sin(t * 1.0) * .13;
                    layers.forEach(L => L.g.position.y = L.y * s); });
      C.flow([[-1.7, 2.35, .35], [0, 2.5, .5], [1.7, 2.35, .35]], 0xffc94d, 1.6);
      C.part('abf', abf, [0, 1.55, -0.55], [0, 1.0, -.8]);

      // --- station: foil — HVLP copper foil roll unrolling ---
      const foil = C.group(-2.95, 0, 1.05);
      stand(C, M, 0, -.55, 1.15, foil);
      const roll = C.group(0, 1.55, -.55, foil);
      const rc = C.cyl(.72, .72, 1.5, M.copper, 0, 0, 0, roll); rc.rotation.x = Math.PI / 2;
      [.78, -.78].forEach(z => {
        const ring = C.torus(.72, .045, M.gold, 0, 0, z, roll);
        const hub = C.cyl(.16, .16, .1, M.dark, 0, 0, z, roll); hub.rotation.x = Math.PI / 2;
      });
      for (let i = 0; i < 5; i++) {                                   // unrolled sheet, curling down
        const seg = C.box(1.45, .025, .62, M.copper, .85 + i * .5, -.28 - i * i * .055, -.55, foil);
        seg.rotation.z = -.12 - i * .16;
      }
      C.anim(t => { roll.rotation.z = t * .7; });
      C.part('foil', foil, [-2.95, 0, 1.05], [-1.1, .6, 1.0]);

      // --- station: glass — Low-Dk glass-cloth roll + woven sheet ---
      const glass = C.group(2.95, 0, 1.05);
      stand(C, M, 0, -.55, 1.15, glass);
      const groll = C.group(0, 1.55, -.55, glass);
      const cloth = C.mat(0xdfe9d8, { metal: .05, rough: .7 });
      const gc = C.cyl(.68, .68, 1.45, cloth, 0, 0, 0, groll); gc.rotation.x = Math.PI / 2;
      [.75, -.75].forEach(z => C.torus(.68, .04, M.white, 0, 0, z, groll));
      const sheet = C.group(-.8, 1.28, -.55, glass); sheet.rotation.z = .18;
      C.box(1.9, .02, 1.4, cloth, -.75, 0, 0, sheet);
      for (let i = 0; i < 9; i++) {                                   // weave grid
        C.box(1.9, .012, .03, M.green, -.75, .02, -.63 + i * .16, sheet);
        C.box(.03, .012, 1.4, M.green, -1.62 + i * .22, .02, 0, sheet);
      }
      C.anim(t => { groll.rotation.z = -t * .6; });
      C.part('glass', glass, [2.95, 0, 1.05], [1.1, .6, 1.0]);

      // --- station: core — BT substrate with memory packages ---
      const core = C.group(0, .32, 1.55);
      C.box(2.7, .3, 1.7, C.mat(0x7a4a21, { metal: .2, rough: .5 }), 0, 0, 0, core); // BT resin
      C.box(2.7, .06, 1.7, M.pcb, 0, .18, 0, core);
      [-.75, .75].forEach(x => {                                      // memory packages
        C.box(1.15, .24, 1.15, M.chip, x, .34, 0, core);
        C.box(.85, .05, .85, M.violet, x, .49, 0, core);
        for (let i = 0; i < 6; i++) {
          C.box(.07, .05, .16, M.gold, x - .45 + i * .18, .2, .66, core);
          C.box(.07, .05, .16, M.gold, x - .45 + i * .18, .2, -.66, core);
        }
      });
      for (let i = 0; i < 12; i++)                                    // gold fingers
        C.box(.13, .04, .3, M.gold, -1.2 + i * .22, .1, .95, core);
      C.part('core', core, [0, .32, 1.55], [0, -.15, 1.4]);
    }
  };

  /* ================= waf 矽晶圓：晶棒切片 + 磊晶 / SOI / 再生晶圓立式展示 ================= */
  window.TM_SCENES.waf = {
    cam: [7.5, 4.4, 9.5], target: [0, 1.8, 0],
    build(C) {
      const M = pal(C); C.floor();
      C.box(7.8, .16, 2.6, M.black, 0, .08, .1);                      // display plinth

      // --- station: ingot — CZ ingot with wire-saw slicing ---
      const ingot = C.group(-2.95, 0, -0.25);
      C.cyl(.85, .95, .3, M.dark, 0, .3, 0, ingot);                   // crucible base
      const rod = C.cyl(.58, .58, 2.5, M.waferBlue, 0, 1.85, 0, ingot);
      C.sph(.58, M.waferBlue, 0, 3.1, 0, ingot).scale.y = .45;        // seed cone top
      for (let i = 0; i < 6; i++)                                     // slice grooves
        C.torus(.585, .018, M.cyan, 0, .95 + i * .36, 0, ingot).rotation.x = Math.PI / 2;
      const slice = C.cyl(.6, .6, .06, M.silicon, 0, 2.62, 0, ingot); // wafer being sliced off
      const wire = C.box(1.5, .02, .02, M.amber, 0, 2.55, .62, ingot);
      C.box(.1, 2.6, .1, M.dark, -.85, 1.6, .62, ingot);
      C.box(.1, 2.6, .1, M.dark, .85, 1.6, .62, ingot);
      C.anim(t => { const k = Math.sin(t * 1.3) * .5 + .5;
                    slice.position.y = 2.62 + k * .38;
                    slice.rotation.z = k * .12;
                    wire.position.x = Math.sin(t * 9) * .08; });      // wire vibration
      C.part('ingot', ingot, [-2.95, 0, -0.25], [-1.1, .8, -.6]);

      // --- station: epi — epitaxial wafer, glowing epi layer peeling up ---
      const epi = C.group(-0.95, 0, 0.55);
      stand(C, M, 0, -.15, .75, epi);
      const epiIn = C.group(0, 1.95, 0, epi); epiIn.rotation.y = .3;
      uprightWafer(C, M, 1.05, M.waferBlue, 0, 0, 0, epiIn, M.cyan);
      const epiLayer = uprightWafer(C, M, .98, M.amber, 0, 0, .22, epiIn, null);
      C.led(.6, .75, .3, 0xffb02e, epiIn); C.led(-.6, -.75, .3, 0xffb02e, epiIn);
      C.anim(t => { epiLayer.position.z = .22 + (Math.sin(t * 1.2) * .5 + .5) * .3; });
      C.part('epi', epi, [-0.95, 0, 0.55], [-.5, .9, 1.0]);

      // --- station: soi — Si / oxide / handle three-layer wafer ---
      const soi = C.group(1.05, 0, 0.55);
      stand(C, M, 0, -.15, .75, soi);
      const soiIn = C.group(0, 1.95, 0, soi); soiIn.rotation.y = -.3;
      uprightWafer(C, M, 1.05, M.chip2, 0, 0, -.3, soiIn, null);      // handle wafer
      uprightWafer(C, M, 1.0, M.white, 0, 0, 0, soiIn, null);         // buried oxide
      uprightWafer(C, M, .95, M.violet, 0, 0, .3, soiIn, M.cyan);     // device Si + waveguides
      C.flow([[.35, 1.35, 1.05], [1.05, 1.95, 1.15], [1.75, 2.55, 1.05]], 0x9b7bff, 1.6);
      C.part('soi', soi, [1.05, 0, 0.55], [.5, .9, 1.0]);

      // --- station: reclaim — FOUP cassette, wafer sliding out to recycle ---
      const rec = C.group(3.0, 0, -0.25);
      const foup = C.box(1.7, 2.5, 1.7, M.glass, 0, 1.55, 0, rec); C.xray(foup);
      [[-.85, -.85], [.85, -.85], [-.85, .85], [.85, .85]].forEach(p =>
        C.box(.1, 2.5, .1, M.dark, p[0], 1.55, p[1], rec));
      C.box(1.8, .14, 1.8, M.dark, 0, 2.87, 0, rec);
      C.box(1.8, .3, 1.8, M.black, 0, .3, 0, rec);
      let slide = null;
      for (let i = 0; i < 7; i++) {
        const w = C.cyl(.72, .72, .045, i === 3 ? M.green : M.silicon, 0, .75 + i * .3, 0, rec);
        if (i === 3) slide = w;
        C.box(1.5, .04, .08, M.steel, 0, .68 + i * .3, .8, rec);      // slot rails
      }
      const arrow = C.torus(.42, .05, M.green, 0, 3.45, 0, rec);      // recycle loop
      arrow.rotation.x = .5;
      const head = C.cone(.14, .3, M.green, .42, 3.45, .1, rec); head.rotation.z = -1.9;
      C.anim(t => { slide.position.z = (Math.sin(t * .9) * .5 + .5) * .85;
                    arrow.rotation.z = t * 1.4; });
      C.part('reclaim', rec, [3.0, 0, -0.25], [1.1, .7, .7]);
    }
  };
})();
// tech-map 3D scenes, batch D: cpo / icd / pas / mat / pwr
// Engine API: C.mat/glass/box/cyl/sph/torus/cone/group/tube/part/xray/anim/flow/led/floor
window.TM_SCENES = window.TM_SCENES || {};

/* ================= CPO:矽光子光學引擎 + FAU + ELS + BGA/IHS ================= */
TM_SCENES.cpo = {
  cam: [7, 4.5, 9], target: [0, 1.3, 0],
  build(C) {
    C.floor();
    const dark  = C.mat(0x1a2332, { metal: .6, rough: .4 });
    const steel = C.mat(0x9fb3c8, { metal: .85, rough: .3 });
    const gold  = C.mat(0xd4a017, { metal: .9, rough: .25 });
    const pcb   = C.mat(0x0d4d3a, { rough: .6 });
    const sub2  = C.mat(0x14665a, { rough: .5 });
    const silicon = C.mat(0x243b6b, { metal: .7, rough: .3 });
    const cyan  = C.mat(0x22d3ee, { emis: 0x0e7490 });
    const mag   = C.mat(0xf0abfc, { emis: 0xa21caf });
    const amber = C.mat(0xfbbf24, { emis: 0xb45309 });

    // 測試座底盤
    C.box(6.9, .35, 4.3, dark, 0, .18, 0);
    C.box(6.2, .3, 3.7, C.mat(0x111827, { metal: .5, rough: .5 }), 0, .5, 0);
    [[-3.2, -1.9], [3.2, -1.9], [-3.2, 1.9], [3.2, 1.9]].forEach(p =>
      C.cyl(.09, .09, .1, steel, p[0], .4, p[1]));

    // ---- test:BGA 錫球陣列 + 矽中介層基板 + IHS 鍍金蓋框 + 探針臂 ----
    const test = C.group(0, 0, 0);
    C.box(6.4, .22, 3.7, pcb, 0, 1.02, 0, test);
    C.box(6.0, .12, 3.3, sub2, 0, 1.18, 0, test);
    for (let x = -2.7; x <= 2.71; x += .45)
      for (let z = -1.35; z <= 1.36; z += .45)
        C.sph(.09, steel, x, .82, z, test);
    // IHS 蓋框(圍中央 ASIC)
    C.box(2.5, .18, .28, gold, .25, 1.52, -1.12, test);
    C.box(2.5, .18, .28, gold, .25, 1.52, 1.12, test);
    C.box(.28, .18, 2.0, gold, -.86, 1.52, 0, test);
    C.box(.28, .18, 2.0, gold, 1.36, 1.52, 0, test);
    // 雙面探針臂(後方)
    [-1.8, 1.9].forEach(x => {
      const arm = C.box(.16, .16, 1.5, steel, x, 2.05, -1.55, test);
      arm.rotation.x = .5;
      C.cyl(.05, .02, .7, gold, x, 1.6, -1.05, test);
      C.box(.4, .9, .4, dark, x, 1.1, -2.0, test);
    });
    C.part('test', test, [0, 1.7, -1.3], [0, .9, -1.3]);

    // 中央交換器 ASIC(裝飾主體)
    C.box(1.9, .32, 1.9, silicon, .25, 1.4, 0);
    C.box(1.5, .06, 1.5, C.mat(0x1e3a8a, { metal: .6, rough: .35 }), .25, 1.59, 0);
    [-.45, 0, .45].forEach(o => {
      C.box(1.4, .03, .05, cyan, .25, 1.63, o);
      C.box(.05, .03, 1.4, mag, .25 + o, 1.63, 0);
    });

    // ---- oe:矽光子光學引擎 PIC(玻璃)+ EIC 堆疊 + 微透鏡 + 金線 ----
    const oe = C.group(-2.05, 1.24, 0);
    C.box(1.5, .22, 2.2, C.glass(0x67e8f9), 0, .11, 0, oe);
    [-.65, 0, .65].forEach((z, i) =>
      C.box(1.45, .035, .07, i === 1 ? mag : cyan, 0, .24, z, oe));
    C.box(1.1, .24, 1.5, C.mat(0x312e81, { metal: .6, rough: .35 }), -.12, .38, 0, oe);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++)
      C.box(.24, .05, .24, i % 2 ? cyan : mag, -.45 + i * .34, .53, -.55 + j * .37, oe);
    for (let z = -.9; z <= .91; z += .3)
      C.sph(.075, C.glass(0xa5f3fc), .72, .22, z, oe);
    [-.6, 0, .6].forEach(z =>
      C.tube([[.35, .5, z], [.95, .92, z], [1.42, .38, z]], .02, gold, oe));
    C.part('oe', oe, [-2.05, 2.1, 0], [-1.2, .9, 0]);

    // ---- fau:V-Groove 光纖陣列 + 彩色保偏光纖束 ----
    const fau = C.group(2.35, 1.24, 0);
    C.box(.9, .36, 2.0, steel, 0, .18, 0, fau);
    for (let z = -.8; z <= .81; z += .23)
      C.box(.85, .04, .06, dark, 0, .38, z, fau);
    C.box(.35, .5, 1.75, dark, .58, .25, 0, fau);
    const fiberMats = [cyan, mag, amber, C.mat(0x4ade80, { emis: 0x15803d })];
    for (let i = 0; i < 8; i++) {
      const z = -.77 + i * .22;
      C.tube([[.72, .3, z], [1.15, .42, z * 1.15], [1.62, .55, z * 1.35]],
        .035, fiberMats[i % 4], fau);
    }
    C.box(.9, .04, .1, cyan, -.85, .3, -.3, fau);
    C.box(.9, .04, .1, mag, -.85, .3, .3, fau);
    C.part('fau', fau, [2.7, 1.9, 0], [1.3, .7, 0]);

    // ---- els:外置 CW 雷射光源盒(前方地面)----
    const els = C.group(-2.3, 0, 2.95);
    els.rotation.y = .28;
    C.box(2.0, .85, 1.05, C.mat(0x334155, { metal: .7, rough: .35 }), 0, .45, 0, els);
    C.box(1.8, .6, .06, dark, 0, .45, .54, els);
    for (let i = 0; i < 7; i++)
      C.box(.1, .3, .9, steel, -.78 + i * .26, 1.02, 0, els);
    const lid = C.box(2.05, .08, 1.1, steel, .12, .92, -.1, els);
    lid.rotation.z = .07;
    C.xray(lid);
    for (let i = 0; i < 4; i++) {
      const d = C.cyl(.09, .09, .3, mag, -.6 + i * .4, .5, .5, els);
      d.rotation.x = Math.PI / 2;
    }
    const port = C.cyl(.14, .14, .25, gold, .78, .35, .55, els);
    port.rotation.x = Math.PI / 2;
    C.led(-.85, .78, .58, 0x22ff88, els);
    C.part('els', els, [-2.3, 1.4, 2.95], [-.6, .8, 1.0]);

    // 光路流動:ELS → 光學引擎 → ASIC → FAU → 光纖出
    C.flow([[-2.3, 1.0, 2.55], [-2.25, 1.55, 1.4], [-2.05, 1.6, .45]], 0xf0abfc, 1.2);
    C.flow([[-1.35, 1.6, -.3], [.25, 1.72, -.3], [1.7, 1.6, -.3], [2.9, 1.62, -.3], [3.95, 1.85, -.45]], 0x22d3ee, 1.5);
    C.flow([[3.95, 1.95, .5], [2.9, 1.72, .35], [1.7, 1.68, .35], [.25, 1.8, .35], [-1.35, 1.7, .35]], 0xf0abfc, 1.3);
  }
};

/* ================= ICD:AI ASIC 剖面 + HBM + 224G SerDes + PMIC ================= */
TM_SCENES.icd = {
  cam: [6.5, 5, 8.5], target: [0, 1.3, 0],
  build(C) {
    C.floor();
    const dark  = C.mat(0x1a2332, { metal: .6, rough: .4 });
    const steel = C.mat(0x9fb3c8, { metal: .85, rough: .3 });
    const gold  = C.mat(0xd4a017, { metal: .9, rough: .25 });
    const copper = C.mat(0xb87333, { metal: .85, rough: .35 });
    const pcb   = C.mat(0x123a5c, { rough: .55 });
    const silicon = C.mat(0x2b3a67, { metal: .7, rough: .3 });
    const cyan  = C.mat(0x22d3ee, { emis: 0x0e7490 });
    const violet = C.mat(0xa78bfa, { emis: 0x6d28d9 });
    const orange = C.mat(0xfb923c, { emis: 0xc2410c });

    // 載板 PCB + 支架 + 走線
    C.box(5.6, .5, 3.4, dark, 0, .25, 0);
    C.box(7.0, .25, 4.4, pcb, 0, .75, 0);
    for (let i = 0; i < 7; i++)
      C.box(6.6, .02, .05, gold, 0, .89, -1.8 + i * .6);
    [[-3.3, -2.0], [3.3, -2.0], [-3.3, 2.0], [3.3, 2.0]].forEach(p =>
      C.cyl(.1, .1, .08, steel, p[0], .92, p[1]));
    C.led(3.25, .95, 1.7, 0x22ff88);

    // ---- npu:張量核心陣列剖面(半邊蓋板切開露核心格)----
    const npu = C.group(-.35, .88, -.35);
    C.box(3.0, .18, 2.6, C.mat(0x14532d, { rough: .5 }), 0, .09, 0, npu);
    C.box(2.2, .22, 1.9, silicon, 0, .29, 0, npu);
    C.box(1.05, .18, 1.9, steel, -.58, .49, 0, npu);           // 剖面保留的半邊 IHS
    C.box(.95, .05, 1.7, C.mat(0x1e3a8a, { metal: .6, rough: .3 }), .58, .42, 0, npu);
    const tiles = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 6; j++)
      tiles.push(C.box(.24, .09, .24, (i + j) % 2 ? violet : cyan,
        .28 + i * .31, .49, -.78 + j * .31, npu));
    [-1.08, 1.08].forEach(z => C.box(2.2, .14, .3, violet, 0, .45, z, npu)); // SRAM 條
    for (let x = -1.35; x <= 1.36; x += .3) {
      C.box(.12, .06, .12, gold, x, .2, -1.22, npu);
      C.box(.12, .06, .12, gold, x, .2, 1.22, npu);
    }
    C.part('npu', npu, [-.35, 2.0, -.35], [0, 1.1, -.6]);
    C.anim(t => tiles.forEach((m, i) => { m.scale.y = 1 + .45 * Math.sin(t * 4 + i * .7); }));

    // ---- hbmctrl:HBM 堆疊 x2 + 寬頻控制器 PHY 條 ----
    const hbm = C.group(0, .88, 0);
    [-2.6, 1.95].forEach(cx => {
      for (let i = 0; i < 8; i++)
        C.box(.95, .13, 1.9, C.mat(i % 2 ? 0x4c1d95 : 0x5b21b6, { metal: .5, rough: .35 }),
          cx, .1 + i * .15, -.35, hbm);
      C.box(1.0, .1, 1.95, steel, cx, 1.32, -.35, hbm);
      C.box(.5, .04, 1.2, violet, cx, 1.4, -.35, hbm);
    });
    [-1.98, 1.32].forEach(x => {
      C.box(.34, .3, 1.9, C.mat(0x0e7490, { metal: .6, rough: .35 }), x, .25, -.35, hbm);
      for (let z = -1.15; z <= .46; z += .27)
        C.box(.1, .08, .14, cyan, x, .44, z, hbm);
    });
    C.part('hbmctrl', hbm, [1.95, 2.5, -.35], [0, 1.0, 0]);

    // ---- serdes:224G PHY 列 + 金手指 + 高速線纜 ----
    const ser = C.group(0, .88, 1.72);
    for (let i = 0; i < 8; i++) {
      const x = -2.8 + i * .6;
      C.box(.45, .36, .55, dark, x, .2, 0, ser);
      C.box(.34, .08, .3, cyan, x, .42, 0, ser);
      C.box(.4, .05, .22, gold, x, .05, .38, ser);
    }
    C.box(.85, .3, .7, silicon, 2.35, .18, 0, ser);            // Retimer
    C.box(.6, .06, .45, violet, 2.35, .36, 0, ser);
    [-2.2, -.8, .6, 2.35].forEach((x, i) =>
      C.tube([[x, .25, .35], [x + .15, .05, 1.0], [x + .3, -.55, 1.55]],
        .06, i % 2 ? cyan : violet, ser));
    C.part('serdes', ser, [0, 1.7, 1.9], [0, .6, 1.2]);

    // ---- pmic:多相電源控制器 + 電感列 + 電容 ----
    const pmic = C.group(2.65, .88, 1.3);
    pmic.rotation.y = -.2;
    C.box(1.7, .12, 1.3, C.mat(0x14532d, { rough: .5 }), 0, .06, 0, pmic);
    C.box(.8, .26, .8, dark, -.35, .25, -.1, pmic);
    C.box(.55, .05, .55, orange, -.35, .4, -.1, pmic);
    for (let i = 0; i < 4; i++) {
      C.box(.3, .34, .3, C.mat(0x374151, { metal: .5, rough: .45 }), .55, .29, -.48 + i * .34, pmic);
      C.box(.34, .1, .34, copper, .55, .42, -.48 + i * .34, pmic);
    }
    [-.65, -.15].forEach(x => C.cyl(.14, .14, .45, steel, x, .34, .42, pmic));
    C.led(.72, .2, .55, 0xffaa22, pmic);
    C.part('pmic', pmic, [2.65, 1.8, 1.3], [1.0, .8, .8]);

    // 訊號/供電流動
    C.flow([[.2, 1.35, 1.7], [-.1, 1.45, .8], [-.3, 1.55, .1]], 0x22d3ee, 1.6);
    C.flow([[.55, 1.55, -.35], [1.32, 1.65, -.35], [1.95, 1.95, -.35]], 0xa78bfa, 1.8);
    C.flow([[-2.6, 1.95, -.35], [-1.98, 1.65, -.35], [-1.25, 1.55, -.35]], 0xa78bfa, 1.8);
    C.flow([[2.35, 1.35, 1.15], [1.2, 1.3, .55], [.25, 1.45, -.1]], 0xfb923c, 1.2);
  }
};

/* ================= PAS:被動元件電路板 ================= */
TM_SCENES.pas = {
  cam: [6, 5.5, 8], target: [0, 1.1, 0],
  build(C) {
    C.floor();
    const dark  = C.mat(0x1a2332, { metal: .6, rough: .4 });
    const steel = C.mat(0xc7d2e0, { metal: .9, rough: .25 });
    const copper = C.mat(0xb87333, { metal: .85, rough: .35 });
    const pcb   = C.mat(0x0b5d3b, { rough: .55 });
    const trace = C.mat(0xd9a441, { metal: .8, rough: .35 });
    const tanA  = C.mat(0xd6b25e, { rough: .5 });
    const tanB  = C.mat(0xc49a4a, { rough: .5 });

    C.box(5.4, .5, 3.2, dark, 0, .25, 0);
    C.box(7.0, .25, 4.5, pcb, 0, .8, 0);
    // 銅走線 + 白色絲印框
    for (let i = 0; i < 6; i++) C.box(6.7, .02, .06, trace, 0, .94, -1.9 + i * .76);
    for (let i = 0; i < 8; i++) C.box(.06, .02, 4.2, trace, -3.1 + i * .89, .94, 0);
    C.box(2.9, .02, .07, C.mat(0xf8fafc, { rough: .6 }), 0, .95, -2.05);
    C.led(-3.25, 1.0, 2.0, 0x22ff88);

    // 中央 GPU / OAM 模組(裝飾)
    C.box(2.6, .18, 1.7, C.mat(0x14532d, { rough: .5 }), 0, 1.02, -1.15);
    C.box(1.5, .28, 1.2, C.mat(0x243b6b, { metal: .7, rough: .3 }), 0, 1.25, -1.15);
    for (let i = 0; i < 9; i++)
      C.box(.08, .5, 1.35, steel, -.95 + i * .24, 1.55, -1.15);
    [-2.55, 2.55].forEach(x => {
      C.cyl(.22, .22, .7, C.mat(0x1e40af, { metal: .5, rough: .4 }), x, 1.28, -1.5);
      C.cyl(.22, .22, .06, steel, x, 1.66, -1.5);
    });

    // ---- mlcc:MLCC 陣列(陶體 + 銀端電極)----
    const mlcc = C.group(-1.95, .93, .85);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const x = -1.2 + i * .48, z = -.63 + j * .42;
      C.box(.34, .22, .2, (i + j) % 2 ? tanA : tanB, x, .11, z, mlcc);
      C.box(.08, .23, .21, steel, x - .19, .11, z, mlcc);
      C.box(.08, .23, .21, steel, x + .19, .11, z, mlcc);
    }
    C.part('mlcc', mlcc, [-1.95, 1.7, .85], [-1.1, .9, .5]);

    // ---- inductor:TLVR 一體成形功率電感列 ----
    const ind = C.group(1.35, .93, -.15);
    for (let i = 0; i < 5; i++) {
      const x = -1.44 + i * .72;
      C.box(.62, .55, .62, C.mat(0x2f3542, { metal: .45, rough: .5 }), x, .28, 0, ind);
      C.box(.66, .16, .66, copper, x, .42, 0, ind);
      C.box(.4, .03, .12, C.mat(0xf8fafc, { rough: .6 }), x, .57, 0, ind);
    }
    C.part('inductor', ind, [1.35, 2.0, -.15], [.7, 1.0, -.3]);

    // ---- tantalum:導電高分子鉭電容 ----
    const tan = C.group(2.35, .93, 1.15);
    const orange = C.mat(0xea580c, { rough: .45 });
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
      const x = -.7 + i * .7, z = -.32 + j * .64;
      C.box(.55, .4, .42, orange, x, .2, z, tan);
      C.box(.56, .1, .43, dark, x, .36, z, tan);
      C.box(.12, .41, .43, C.mat(0xf8fafc, { rough: .6 }), x + .2, .2, z, tan);
    }
    C.part('tantalum', tan, [2.35, 1.8, 1.15], [1.1, .8, .7]);

    // ---- resistor:電流感測合金電阻 + TVS 保護 ----
    const res = C.group(-.1, .93, 1.88);
    for (let i = 0; i < 6; i++) {
      const x = -1.9 + i * .76;
      C.box(.55, .16, .3, steel, x, .08, 0, res);
      C.box(.3, .18, .32, dark, x, .09, 0, res);
      if (i < 5) C.box(.22, .22, .22, C.mat(0x111827, { rough: .5 }), x + .38, .11, 0, res);
    }
    C.part('resistor', res, [-.1, 1.6, 1.88], [0, .8, 1.1]);

    // 電流沿走線流動
    C.flow([[2.35, 1.55, 1.15], [2.0, 1.55, .4], [1.7, 1.65, -.15]], 0xfb923c, 1.3);
    C.flow([[1.35, 1.7, -.15], [.7, 1.6, -.7], [0, 1.65, -1.05]], 0xfacc15, 1.6);
    C.flow([[-1.95, 1.35, .85], [-1.25, 1.3, -.2], [-.55, 1.45, -.95]], 0x22d3ee, 1.4);
    C.flow([[-2.1, 1.25, 1.88], [0, 1.25, 1.88], [2.0, 1.25, 1.88]], 0xfacc15, 1.1);
  }
};

/* ================= MAT:半導體材料(晶圓 / CMP / 特化特氣 / FOUP) ================= */
TM_SCENES.mat = {
  cam: [6.5, 5, 8.5], target: [0, 1.4, 0],
  build(C) {
    C.floor();
    const dark  = C.mat(0x1a2332, { metal: .6, rough: .4 });
    const steel = C.mat(0x9fb3c8, { metal: .85, rough: .3 });
    const bench = C.mat(0xd7dee8, { metal: .4, rough: .45 });
    const cyan  = C.mat(0x22d3ee, { emis: 0x0e7490 });

    // 無塵室工作台
    C.box(7.2, .25, 4.2, bench, 0, .75, 0);
    [[-3.3, -1.8], [3.3, -1.8], [-3.3, 1.8], [3.3, 1.8]].forEach(p =>
      C.box(.18, .65, .18, steel, p[0], .33, p[1]));
    C.box(6.8, .08, 3.8, C.mat(0xb8c4d4, { metal: .4, rough: .5 }), 0, .18, 0);

    // ---- wafer:12 吋矽晶圓(旋轉)+ 晶粒格線 ----
    const wafer = C.group(-1.15, .88, -.2);
    C.cyl(1.38, 1.45, .2, dark, 0, .1, 0, wafer);
    const spin = C.group(0, .24, 0, wafer);
    C.cyl(1.25, 1.25, .05, C.mat(0x6366f1, { metal: .85, rough: .18 }), 0, 0, 0, spin);
    [-.75, -.38, 0, .38, .75].forEach(o => {
      const len = 2 * Math.sqrt(1.25 * 1.25 - o * o) - .12;
      C.box(len, .02, .035, cyan, 0, .04, o, spin);
      C.box(.035, .02, len, C.mat(0xc084fc, { emis: 0x7e22ce }), o, .04, 0, spin);
    });
    const rim = C.torus(1.25, .03, C.mat(0xa5b4fc, { metal: .8, rough: .25 }), 0, .02, 0, spin);
    rim.rotation.x = Math.PI / 2;
    C.part('wafer', wafer, [-1.15, 1.8, -.2], [-.8, 1.0, -.4]);

    // ---- cmp:研磨台(反向旋轉)+ 鑽石碟修整臂 + 研磨液 ----
    const cmp = C.group(1.95, .88, -.4);
    C.cyl(1.18, 1.28, .3, dark, 0, .15, 0, cmp);
    const platen = C.group(0, .36, 0, cmp);
    C.cyl(1.08, 1.08, .13, C.mat(0xe7d8b7, { rough: .8 }), 0, 0, 0, platen);
    [.4, .7, .95].forEach(r => {
      const g = C.torus(r, .018, C.mat(0xb45309, { rough: .7 }), 0, .07, 0, platen);
      g.rotation.x = Math.PI / 2;
    });
    C.cyl(.09, .11, 1.35, steel, 1.12, .68, -.9, cmp);
    const arm = C.box(1.35, .12, .2, steel, .55, 1.38, -.62, cmp);
    arm.rotation.y = .68;
    const disc = C.group(.18, 1.05, -.25, cmp);
    C.cyl(.05, .05, .35, steel, 0, .2, 0, disc);
    C.cyl(.34, .34, .1, C.mat(0x78716c, { metal: .8, rough: .35 }), 0, 0, 0, disc);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      C.sph(.045, cyan, Math.cos(a) * .26, -.06, Math.sin(a) * .26, disc);
    }
    C.tube([[1.12, 1.3, -.9], [.85, 1.15, -.45], [.55, .75, -.1]], .04, steel, cmp);
    C.cone(.09, .3, C.glass(0xfde68a), .55, .55, -.1, cmp);
    C.part('cmp', cmp, [1.95, 2.5, -.4], [1.0, .9, -.4]);
    C.anim(t => {
      spin.rotation.y = t * .6;
      platen.rotation.y = -t * .95;
      disc.rotation.y = t * 2.4;
    });

    // ---- chem:特氣鋼瓶 + EUV 光阻瓶 ----
    const chem = C.group(-2.95, .88, -1.15);
    [[-.35, 0x0f766e], [.32, 0x64748b]].forEach((cfg, i) => {
      const x = cfg[0];
      C.cyl(.32, .32, 1.95, C.mat(cfg[1], { metal: .75, rough: .3 }), x, .98, -.25, chem);
      C.sph(.32, C.mat(cfg[1], { metal: .75, rough: .3 }), x, 1.95, -.25, chem);
      C.cyl(.33, .33, .18, i ? C.mat(0xfacc15, { rough: .5 }) : cyan, x, 1.55, -.25, chem);
      C.cyl(.07, .07, .28, steel, x, 2.32, -.25, chem);
      const wheel = C.torus(.13, .03, C.mat(0xdc2626, { rough: .5 }), x, 2.48, -.25, chem);
      wheel.rotation.x = Math.PI / 2;
    });
    [-.55, 0, .55].forEach((x, i) => {
      C.cyl(.26, .26, .78, C.mat(0x92400e, { metal: .2, rough: .35 }), x, .39, .62, chem);
      C.cyl(.13, .13, .18, dark, x, .87, .62, chem);
      C.box(.34, .34, .03, C.mat(0xf8fafc, { rough: .6 }), x, .42, .89, chem);
      C.box(.24, .07, .035, i === 1 ? cyan : C.mat(0xf59e0b, { emis: 0x92400e }), x, .5, .9, chem);
    });
    C.tube([[.32, 2.35, -.25], [1.0, 1.9, .1], [1.55, 1.0, .7]], .04, steel, chem);
    C.part('chem', chem, [-2.95, 3.6, -1.15], [-1.1, .7, -.7]);

    // ---- carrier:FOUP 載具(門半開)+ 內部晶圓 + EUV POD ----
    const carrier = C.group(2.15, .88, 1.45);
    const shell = C.box(1.7, 1.5, 1.5, C.glass(0xbae6fd), 0, .85, 0, carrier);
    C.xray(shell);
    [[-.85, -.75], [.85, -.75], [-.85, .75], [.85, .75]].forEach(p =>
      C.box(.09, 1.55, .09, dark, p[0], .85, p[1], carrier));
    C.box(1.8, .12, 1.6, dark, 0, 1.66, 0, carrier);
    C.box(1.8, .14, 1.6, dark, 0, .07, 0, carrier);
    for (let i = 0; i < 6; i++)
      C.cyl(.62, .62, .04, C.mat(i % 2 ? 0x818cf8 : 0x38bdf8, { metal: .8, rough: .2 }),
        0, .38 + i * .19, 0, carrier);
    const door = C.group(-.85, .85, .78, carrier);
    C.box(1.7, 1.5, .08, C.mat(0xe2e8f0, { metal: .4, rough: .4 }), .85, 0, 0, door);
    C.box(1.1, .85, .04, C.glass(0x7dd3fc), .85, .08, .06, door);
    C.box(.1, .55, .1, dark, 1.58, 0, .1, door);
    door.rotation.y = -.72;
    const handle = C.torus(.34, .045, dark, 0, 1.92, 0, carrier);
    handle.rotation.z = 0;
    C.box(.95, .55, .8, dark, -1.6, .28, .25, carrier);        // EUV 光罩 POD
    C.box(.97, .12, .82, C.mat(0xf97316, { emis: 0x9a3412 }), -1.6, .5, .25, carrier);
    C.led(.72, 1.45, .8, 0x22ff88, carrier);
    C.part('carrier', carrier, [2.15, 3.0, 1.45], [.9, .8, 1.0]);
    C.anim(t => { door.rotation.y = -.72 + Math.sin(t * .8) * .14; });

    C.flow([[-2.63, 3.2, -1.4], [-1.95, 2.6, -.9], [-1.45, 1.5, -.35]], 0x22d3ee, 1.1);
    C.flow([[3.07, 2.2, -1.3], [2.7, 1.9, -.85], [2.5, 1.5, -.5]], 0xfde68a, 1.0);
  }
};

/* ================= PWR:變電站場景 ================= */
TM_SCENES.pwr = {
  cam: [7.5, 4.8, 9.5], target: [0, 1.5, 0],
  build(C) {
    C.floor();
    const dark  = C.mat(0x1a2332, { metal: .6, rough: .4 });
    const steel = C.mat(0x9fb3c8, { metal: .85, rough: .3 });
    const galv  = C.mat(0x8fa3b8, { metal: .7, rough: .45 });
    const tank  = C.mat(0x3f5a52, { metal: .55, rough: .45 });
    const brown = C.mat(0x7c4a2d, { rough: .55 });
    const copper = C.mat(0xb87333, { metal: .85, rough: .35 });
    const conc  = C.mat(0x9aa3ad, { rough: .85 });

    // 混凝土地坪 + 後方圍籬
    [[-2.15, -.35, 3.0, 2.4], [.35, -1.25, 3.2, 1.8], [2.55, -1.15, 3.4, 1.9],
     [-.75, 1.55, 2.4, 2.0], [2.35, 1.55, 3.4, 2.0]].forEach(p =>
      C.box(p[2], .1, p[3], conc, p[0], .05, p[1]));
    for (let x = -3.9; x <= 3.91; x += .78)
      C.cyl(.035, .035, 1.15, galv, x, .58, -2.45);
    [.45, .95].forEach(y => C.box(8.0, .05, .05, galv, 0, y, -2.45));

    // 輸電鐵塔(左後裝飾)+ 架空線
    const tower = C.group(-3.35, 0, -1.85);
    [[-.55, -.55], [.55, -.55], [-.55, .55], [.55, .55]].forEach(p =>
      C.tube([[p[0], 0, p[1]], [p[0] * .28, 3.3, p[1] * .28]], .045, galv, tower));
    [.9, 1.8, 2.7].forEach(y => {
      const s = .55 - y * .115;
      C.box(s * 2, .06, .06, galv, 0, y, -s, tower);
      C.box(s * 2, .06, .06, galv, 0, y, s, tower);
      C.box(.06, .06, s * 2, galv, -s, y, 0, tower);
      C.box(.06, .06, s * 2, galv, s, y, 0, tower);
    });
    C.box(2.0, .1, .12, galv, 0, 3.45, 0, tower);
    C.box(1.5, .1, .12, galv, 0, 3.85, 0, tower);
    [-.85, 0, .85].forEach(x => {
      for (let i = 0; i < 4; i++) C.cyl(.09, .09, .07, brown, x, 3.32 - i * .11, 0, tower);
    });
    C.tube([[-4.2, 3.3, -1.85], [-3.2, 3.05, -1.2], [-2.75, 2.95, -.35]], .025, dark);
    C.tube([[-3.35, 3.85, -1.85], [-1.6, 3.6, -1.9], [.4, 3.3, -1.6]], .025, dark);

    // ---- xfmr:超高壓電力變壓器 ----
    const xfmr = C.group(-2.15, 0, -.35);
    C.box(1.9, 1.7, 1.4, tank, 0, 1.05, 0, xfmr);
    C.box(2.05, .14, 1.55, galv, 0, 1.97, 0, xfmr);
    for (let i = 0; i < 7; i++) {
      C.box(.1, 1.35, .34, tank, -.84 + i * .28, 1.0, .86, xfmr);   // 前散熱器片群
      C.box(.1, 1.35, .34, tank, -.84 + i * .28, 1.0, -.86, xfmr);
    }
    const oil = C.cyl(.32, .32, 1.5, tank, 0, 2.45, -.42, xfmr);   // 油枕
    oil.rotation.z = Math.PI / 2;
    [-.55, .55].forEach(x => C.box(.1, .45, .1, galv, x, 2.18, -.42, xfmr));
    [-.6, 0, .6].forEach(x => {                                     // 高壓套管
      C.cyl(.13, .17, .3, steel, x, 2.15, .3, xfmr);
      for (let i = 0; i < 5; i++)
        C.cyl(.16 - i * .018, .16 - i * .018, .07, brown, x, 2.36 + i * .13, .3, xfmr);
      C.sph(.07, copper, x, 3.05, .3, xfmr);
    });
    C.box(.55, .8, .18, galv, .62, .95, .8, xfmr);                  // 控制箱
    C.led(.62, 1.2, .92, 0x22ff88, xfmr);
    [-.7, .7].forEach(x => {
      const w = C.cyl(.2, .2, .12, dark, x, .2, .55, xfmr);
      w.rotation.x = Math.PI / 2;
    });
    C.part('xfmr', xfmr, [-2.15, 3.5, -.35], [-1.0, .7, -.5]);

    // ---- gis:氣體絕緣開關設備 ----
    const gis = C.group(.35, 0, -1.25);
    [-.95, 0, .95].forEach(x => {
      C.cyl(.36, .36, 1.5, galv, x, 1.05, 0, gis);
      C.sph(.36, galv, x, 1.8, 0, gis);
      const fl = C.cyl(.44, .44, .1, steel, x, .55, 0, gis);
      C.box(.5, .35, .5, dark, x, .18, 0, gis);
      for (let i = 0; i < 4; i++)
        C.cyl(.13 - i * .015, .13 - i * .015, .07, brown, x, 2.0 + i * .12, .42, gis);
      C.tube([[x, 1.75, .1], [x, 1.95, .35], [x, 2.05, .42]], .07, galv, gis);
    });
    const bus = C.cyl(.24, .24, 2.7, steel, 0, 1.85, -.45, gis);    // 水平母線筒
    bus.rotation.z = Math.PI / 2;
    C.box(.7, 1.15, .4, C.mat(0xd7dee8, { metal: .4, rough: .45 }), 1.55, .62, .35, gis);
    C.led(1.55, .95, .57, 0xffaa22, gis);
    C.part('gis', gis, [.35, 3.0, -1.25], [0, .9, -1.0]);

    // ---- cable:海纜/電力電纜卷盤 ----
    const cable = C.group(-.75, 0, 1.55);
    [[-.55, -.5], [.55, -.5], [-.55, .5], [.55, .5]].forEach(p => {
      const leg = C.box(.12, 1.25, .12, galv, p[0], .55, p[1], cable);
      leg.rotation.z = p[0] > 0 ? .35 : -.35;
    });
    const reel = C.group(0, 1.12, 0, cable);
    [-.48, .48].forEach(z => {
      const fl = C.cyl(.98, .98, .12, C.mat(0x8a6d4b, { rough: .75 }), 0, 0, z, reel);
      fl.rotation.x = Math.PI / 2;
    });
    const core = C.cyl(.45, .45, .9, dark, 0, 0, 0, reel);
    core.rotation.x = Math.PI / 2;
    [-.28, 0, .28].forEach(z => C.torus(.68, .17, C.mat(0x22262e, { rough: .6 }), 0, 0, z, reel));
    C.torus(.68, .07, copper, 0, 0, .42, reel);
    [0, Math.PI / 2].forEach(a => {
      const spoke = C.box(1.75, .13, .06, galv, 0, 0, .56, reel);
      spoke.rotation.z = a;
    });
    C.tube([[.45, .45, .3], [1.3, .12, .75], [2.4, .1, .35], [3.1, .35, -.9]],
      .09, C.mat(0x22262e, { rough: .6 }), cable);
    C.part('cable', cable, [-.75, 2.5, 1.55], [-.6, .7, 1.1]);
    C.anim(t => { reel.rotation.z = t * .28; });

    // ---- energy:儲能櫃 + SOFC 現場發電 ----
    const energy = C.group(2.55, 0, -1.15);
    [-.95, 0, .95].forEach((x, i) => {
      C.box(.85, 1.9, .8, C.mat(0xe8edf3, { metal: .35, rough: .45 }), x, 1.0, 0, energy);
      C.box(.7, 1.55, .04, galv, x, 1.0, .42, energy);
      for (let j = 0; j < 5; j++)
        C.box(.55, .05, .03, dark, x, .45 + j * .16, .45, energy);
      C.box(.6, .22, .55, steel, x, 2.06, 0, energy);
      C.led(x + .28, 1.72, .46, i === 1 ? 0xffaa22 : 0x22ff88, energy);
    });
    C.box(1.25, .8, .75, C.mat(0x475569, { metal: .6, rough: .4 }), 0, .45, 1.05, energy);
    C.cyl(.11, .13, .85, steel, .42, 1.25, 1.05, energy);
    C.box(.9, .08, .5, C.mat(0x38bdf8, { emis: 0x0369a1 }), 0, .68, 1.44, energy);
    C.part('energy', energy, [2.55, 2.7, -1.15], [1.0, .8, -.7]);

    // ---- solar:太陽能模組陣列 ----
    const solar = C.group(2.35, 0, 1.55);
    [-1.08, 0, 1.08].forEach(x => {
      const panel = C.group(x, .78, 0, solar);
      panel.rotation.x = -.52;
      C.box(1.02, .06, 1.38, steel, 0, 0, 0, panel);
      C.box(.94, .035, 1.3, C.mat(0x1d4ed8, { metal: .65, rough: .22 }), 0, .045, 0, panel);
      [-.32, 0, .32].forEach(o => C.box(.03, .02, 1.3, C.mat(0xbfdbfe, { metal: .6, rough: .3 }), o, .07, 0, panel));
      [-.43, 0, .43].forEach(o => C.box(.94, .02, .03, C.mat(0xbfdbfe, { metal: .6, rough: .3 }), 0, .07, o, panel));
      C.cyl(.05, .05, .75, galv, x - .38, .38, .32, solar);
      C.cyl(.05, .05, .75, galv, x + .38, .38, .32, solar);
      C.cyl(.05, .05, 1.15, galv, x, .58, -.42, solar);
    });
    C.part('solar', solar, [2.35, 1.8, 1.55], [.9, .7, 1.0]);

    // 電力流動:鐵塔 → 變壓器 → GIS → 電纜;太陽能 → 儲能
    C.flow([[-3.35, 3.45, -1.85], [-2.85, 3.15, -1.0], [-2.15, 3.05, -.05]], 0xfacc15, 1.4);
    C.flow([[-1.45, 2.3, -.7], [-.45, 2.35, -1.2], [.35, 2.1, -1.25]], 0xfacc15, 1.5);
    C.flow([[.35, 1.2, -.75], [-.1, .6, .55], [-.6, .7, 1.45]], 0xfb923c, 1.2);
    C.flow([[2.35, 1.15, 1.25], [2.5, 1.05, .2], [2.55, 1.3, -.65]], 0x4ade80, 1.1);
  }
};
