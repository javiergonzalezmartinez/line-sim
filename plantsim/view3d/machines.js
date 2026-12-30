// Shapes of the 3D view: machines, vehicles, trucks and lots. Drawing only, the model knows nothing about them.
// A machine is a function (g, api) that adds meshes to the group g, with its front towards +z, about 3.8 wide and 3 deep.
// It may return {spin(t)} to move while it works and {paint: [meshes]} for the parts that take the colour of the product inside
// ({hide: true} when the lot is inside the vessel and is not drawn next to it).
const STEEL = "#c3c8d0", DARK = "#3a3e45", GLASS = "#8fc3dd", ORANGE = "#ff4f00", WHITE = "#ffffff", WOOD = "#b98a55";
const MAT = {}, GEO = {};
const mat = c => MAT[c] || (MAT[c] = new THREE.MeshLambertMaterial({ color: c }));
const glow = c => MAT["glow" + c] || (MAT["glow" + c] = new THREE.MeshBasicMaterial({ color: c }));

function box(g, w, h, d, c, x = 0, y = 0, z = 0, shadow = true) {
  const k = "b" + [w, h, d], m = new THREE.Mesh(GEO[k] || (GEO[k] = new THREE.BoxGeometry(w, h, d)), typeof c === "string" ? mat(c) : c);
  m.position.set(x, y + h / 2, z); m.castShadow = shadow; m.receiveShadow = true; g.add(m); return m;
}
function cyl(g, r, h, c, x = 0, y = 0, z = 0, top = r) {
  const k = "c" + [r, h, top], m = new THREE.Mesh(GEO[k] || (GEO[k] = new THREE.CylinderGeometry(top, r, h, 24)), typeof c === "string" ? mat(c) : c);
  m.position.set(x, y + h / 2, z); m.castShadow = true; g.add(m); return m;
}
function ball(g, r, c, x, y, z) {
  const k = "s" + r, m = new THREE.Mesh(GEO[k] || (GEO[k] = new THREE.SphereGeometry(r, 14, 10)), typeof c === "string" ? mat(c) : c);
  m.position.set(x, y, z); g.add(m); return m;
}
function person(g, x, z, c = "#2f6db5") { const p = new THREE.Group(); p.position.set(x, 0, z); g.add(p); cyl(p, .2, .95, c, 0, 0, 0, .26); ball(p, .2, "#e2b48c", 0, 1.17, 0); return p; }
function robot(g, x, z, y = 0) {                                   // base that turns, upper arm and forearm
  const a = new THREE.Group(); a.position.set(x, y, z); g.add(a);
  cyl(a, .34, .35, DARK); box(a, .28, 1.15, .28, ORANGE, 0, .3, 0); const f = new THREE.Group(); f.position.set(0, 1.4, 0); a.add(f); box(f, .2, .2, 1.15, ORANGE, 0, -.1, .5); box(f, .12, .4, .12, DARK, 0, -.45, 1.02);
  return { a, f };
}
function vessel(g, r, h, y, x = 0, z = -.7) {                      // steel tank: the lid and a level strip take the colour of the product
  for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, .12, y, .12, DARK, x + i * r * .6, 0, z + j * r * .6, false);
  cyl(g, r, h, STEEL, x, y, z); const lid = cyl(g, r * .86, .1, STEEL, x, y + h, z);
  const front = box(g, .22, h * .72, .06, STEEL, x, y + h * .14, z + r, false), side = box(g, .06, h * .72, .22, STEEL, x + r, y + h * .14, z, false);
  return [lid, front, side];
}

const MACHINES = {
  dock(g) { box(g, 2.6, .08, 3, DARK, 0, .02, 0, false); },
  tanker(g) { box(g, 2.6, .08, 3, DARK, 0, .02, 0, false); cyl(g, .28, .5, STEEL, 1, 0, -1.1); box(g, .7, .9, .5, STEEL, 1, 0, .9); },
  press(g) {
    box(g, 3, .7, 2, DARK, 0, 0, -.6); for (const x of [-1.25, 1.25]) box(g, .42, 3, 1.7, "#2f6db5", x, 0, -.6); box(g, 3.1, .8, 1.9, "#2f6db5", 0, 2.7, -.6);
    const ram = box(g, 1.95, .55, 1.4, STEEL, 0, 1.75, -.6); box(g, 1.7, .12, 1.2, STEEL, 0, .7, -.6);
    return { spin: t => { ram.position.y = 1.55 + .5 * Math.abs(Math.cos(t * 3)); } };
  },
  weld(g) {
    box(g, 1.6, .75, 1.1, DARK, 0, 0, -.5); box(g, 1.4, .1, .8, STEEL, 0, .75, -.5); const l = robot(g, -1.45, -.9), r = robot(g, 1.45, -.9);
    l.a.rotation.y = 1.3; r.a.rotation.y = -1.3; const sparks = [0, 1, 2, 3].map(i => { const s = ball(g, .09, glow("#ffd23f"), 0, 1, -.5); s.visible = false; return s; });
    return {
      spin: t => { l.a.rotation.y = 1.2 + .35 * Math.sin(t * 2.1); r.a.rotation.y = -1.2 + .35 * Math.cos(t * 1.7); l.f.rotation.x = .25 + .2 * Math.sin(t * 3); r.f.rotation.x = .25 + .2 * Math.cos(t * 2.6);
        sparks.forEach((s, i) => { const f = (t * 3 + i * .25) % 1; s.visible = Math.sin(t * 1.4) > -.4; s.position.set((i % 2 ? .4 : -.4) + (i - 1.5) * .35 * f, .95 + .7 * f - f * f, -.5 + .5 * f); }); },
      rest: () => sparks.forEach(s => { s.visible = false; }),
    };
  },
  metrology(g) {
    box(g, 2.8, .7, 1.5, "#4a4f58", 0, 0, -.6); const b = new THREE.Group(); g.add(b); for (const z of [-1.35, .15]) box(b, .25, 1.3, .2, WHITE, 0, .7, z); box(b, .35, .3, 1.75, "#2f8fe0", 0, 1.95, -.6); box(b, .1, .6, .1, DARK, 0, 1.4, -.5);
    return { spin: t => { b.position.x = Math.sin(t * 1.2) * 1.05; } };
  },
  ecoat(g) {
    box(g, 1.9, 1.1, 1.8, STEEL, -1, 0, -.6); const bath = box(g, 1.6, .06, 1.5, "#4c5a4e", -1, 1.08, -.6, false); box(g, 1.9, 2.3, 1.9, WHITE, 1.05, 0, -.6); const heat = box(g, 1.3, .7, .06, DARK, 1.05, .55, .37, false); cyl(g, .22, 1, STEEL, 1.4, 2.3, -.9);
    const hang = box(g, .9, .5, .5, STEEL, -1, 1.4, -.6); box(g, 4, .12, .12, DARK, 0, 2.55, -.6);
    return { spin: t => { hang.position.y = 1.35 + .55 * Math.sin(t * 1.5); heat.material = glow(ORANGE); bath.material = mat("#7f9c84"); }, rest: () => { heat.material = mat(DARK); } };
  },
  assembly(g) {
    box(g, 3.5, .8, .9, "#d9dce1", 0, 0, -.9); for (const x of [-1.7, 1.7]) box(g, .1, 2.3, .1, DARK, x, 0, -1.4); box(g, 3.5, .1, .1, DARK, 0, 2.3, -1.4);
    for (const x of [-1.1, 0, 1.1]) { box(g, .06, .9, .06, ORANGE, x, 1.4, -1.35, false); box(g, .5, .22, .4, "#2f6db5", x, .8, -1.1); } const p = [person(g, -.9, 0), person(g, .7, 0, "#e07a1f")];
    return { spin: t => { p[0].position.x = -.9 + .3 * Math.sin(t * 1.3); p[1].position.x = .7 + .3 * Math.cos(t * 1.1); } };
  },
  test(g) {
    box(g, 2.6, 1.9, 1.3, WHITE, 0, 0, -.8); const s = box(g, 1.5, .8, .05, DARK, -.3, .85, -.12, false); box(g, .3, .9, .05, ORANGE, .95, .7, -.12, false);
    return { spin: t => { s.material = glow(t % 1.4 < .7 ? "#35c46f" : "#2f8fe0"); }, rest: () => { s.material = mat(DARK); } };
  },
  silo(g) { return { paint: vessel(g, 1.15, 2.9, .5), hide: true }; },
  fermenter(g) {
    const paint = vessel(g, 1.2, 2.1, .6); cyl(g, 1.27, .5, "#9aa3b0", 0, 1.3, -.7); cyl(g, .22, .5, DARK, 0, 2.8, -.7); const a = box(g, .9, .08, .12, ORANGE, 0, 3.3, -.7);
    return { paint, hide: true, spin: t => { a.rotation.y = t * .8; } };
  },
  mixer(g) {
    const paint = vessel(g, 1.2, 1.5, .5); box(g, 3.2, .1, .8, DARK, 0, 1.2, .75, false); for (const x of [-1.5, 1.5]) box(g, .08, 1.2, .08, DARK, x, 0, 1.1, false);
    cyl(g, .07, .9, DARK, 0, 2.05, -.7); const a = box(g, 1.7, .1, .22, STEEL, 0, 2.14, -.7); cyl(g, .28, .45, ORANGE, 0, 2.9, -.7);
    return { paint, hide: true, spin: t => { a.rotation.y = t * 3; } };
  },
  pasteuriser(g) {
    for (const x of [-1.5, .5]) box(g, .16, 1.7, 1.1, "#2f6db5", x, 0, -.7); for (let i = 0; i < 9; i++) box(g, .1, 1.4, .9, STEEL, -1.28 + i * .2, .15, -.7); box(g, .7, 1.5, .6, WHITE, 1.4, 0, -.9); const s = box(g, .4, .3, .04, DARK, 1.4, .95, -.58, false);
    const coil = [0, 1, 2, 3].map(i => box(g, 1.3, .1, .1, ORANGE, -.5, 1.85 + i * .16, -.7));
    return { spin: t => { s.material = glow("#35c46f"); coil.forEach((c, i) => { c.material = (Math.floor(t * 4) + i) % 4 ? mat(ORANGE) : glow("#ffb38a"); }); }, rest: () => { s.material = mat(DARK); coil.forEach(c => { c.material = mat(ORANGE); }); } };
  },
  filler(g) {
    box(g, 4, .7, .55, DARK, 0, 0, 0); cyl(g, 1.05, .75, STEEL, 0, 0, -1); cyl(g, .3, 1.3, STEEL, 0, .75, -1); const cap = cyl(g, .95, .25, STEEL, 0, 1.75, -1); const ring = new THREE.Group(); ring.position.set(0, .75, -1); g.add(ring); const paint = [cap];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; paint.push(cyl(ring, .13, .42, WHITE, Math.cos(a) * .85, 0, Math.sin(a) * .85, .1)); }
    const row = [0, 1, 2, 3, 4, 5].map(i => { const m = cyl(g, .13, .42, WHITE, 0, .7, 0, .1); m.position.x = -1.9 + i * .66; paint.push(m); return m; });
    return { paint, spin: t => { ring.rotation.y = t * 1.6; row.forEach((m, i) => { m.position.x = -1.9 + (t * .9 + i * .66) % 3.9; }); } };
  },
  palletiser(g) {
    box(g, 2.6, .65, .8, DARK, -.7, 0, -.8); const cs = [0, 1, 2].map(() => box(g, .38, .38, .48, "#e8d2ac", 0, .65, -.8)), r = robot(g, 1.35, -1.1);
    return { spin: t => { cs.forEach((c, i) => { c.position.x = -1.9 + (t * .8 + i * .8) % 2.4; }); r.a.rotation.y = Math.sin(t * 1.8) * 1.1 - .3; r.f.rotation.x = .2 + .2 * Math.sin(t * 3.6); } };
  },
  packaging(g) { box(g, 1.3, 1.6, 1.2, STEEL, -1.3, .3, -.8); return MACHINES.palletiser(g); },
  dispensing(g) { box(g, 3.4, .7, 1.5, STEEL, 0, 0, -.7); box(g, 3.5, 2.4, .12, GLASS, 0, 0, -1.5); cyl(g, .25, .8, STEEL, -.7, .9, -.7, .8); box(g, .9, .1, .9, DARK, .8, .75, -.7); person(g, .9, .4); },
  granulator(g) {
    cyl(g, .8, 1.1, STEEL, -.9, .4, -.7); const m = box(g, 1.3, .12, .22, ORANGE, -.9, 1.55, -.7); cyl(g, .45, 1.2, STEEL, .9, 0, -.7, .95); cyl(g, .95, 1.7, GLASS, .9, 1.2, -.7); cyl(g, .95, .5, STEEL, .9, 2.9, -.7, .3);
    return { spin: t => { m.rotation.y = t * 5; } };
  },
  tablet_press(g) {
    box(g, 1.9, 1.1, 1.7, STEEL, 0, 0, -.6); cyl(g, .8, .9, GLASS, 0, 1.1, -.6); const m = box(g, 1.9, .18, .4, DARK, 0, 1.45, -.6); cyl(g, .95, .35, STEEL, 0, 2, -.6); cyl(g, .2, .7, STEEL, 0, 2.35, -.6, .55);
    return { spin: t => { m.rotation.y = t * 4; } };
  },
  coater(g) {
    box(g, 2.8, 2.5, .9, STEEL, 0, 0, -1.2); const d = cyl(g, .95, .7, DARK, 0, .8, -.5); d.rotation.x = Math.PI / 2; d.position.y = 1.35; const m = box(g, 1.6, .14, .1, WHITE, 0, 0, -.1); m.position.y = 1.35;
    return { spin: t => { m.rotation.z = t * 2; } };
  },
  lab(g) { box(g, 3.2, .8, 1.1, WHITE, 0, 0, -.9); box(g, 1.3, 1.2, .9, GLASS, -.8, .8, -.9); cyl(g, .14, .4, ORANGE, .4, .8, -.7); cyl(g, .14, .5, "#0a6ebd", .8, .8, -.9); cyl(g, .14, .35, "#e0559b", 1.15, .8, -.7); person(g, .5, .05, WHITE); },
  desk(g) { box(g, 2.4, .75, 1.1, "#d9b98a", 0, 0, -.9); box(g, .9, .6, .08, DARK, 0, .85, -1.1); box(g, .5, .1, .6, WHITE, .8, .75, -.8); person(g, 0, .05); },
  generic(g) { box(g, 2.8, 1.7, 1.5, STEEL, 0, 0, -.7); const s = box(g, .9, .6, .05, DARK, -.6, .8, .08, false); box(g, .7, .5, .7, "#2f6db5", .7, 1.7, -.7); return { spin: t => { s.material = glow(t % 1.2 < .6 ? "#35c46f" : "#2b8a56"); }, rest: () => { s.material = mat(DARK); } }; },
};
// For plants that do not say which machine a stage has
const GUESS = [[/dock|receipt|unload/i, "dock"], [/dispens|weigh|dosing/i, "dispensing"], [/granul|dryer|drying/i, "granulator"], [/compress|tablet/i, "tablet_press"], [/coating/i, "coater"], [/pack|pallet/i, "packaging"], [/review|record/i, "desk"],
  [/lab|sampling|QC|check|inspect/i, "lab"], [/press|stamp/i, "press"], [/weld/i, "weld"], [/assembl/i, "assembly"], [/test/i, "test"], [/mix|blend/i, "mixer"], [/fill|bottl/i, "filler"], [/ferment/i, "fermenter"], [/tank|silo/i, "silo"]];
const machineOf = s => (s.machine in MACHINES ? s.machine : (GUESS.find(([re]) => re.test(s.name)) || [0, "generic"])[1]);

const VEHICLE = {
  forklift() {
    const g = new THREE.Group(); box(g, 1.1, .7, 1.5, ORANGE, 0, .25, -.5); box(g, .9, .12, 1, "#222428", 0, 1.75, -.5); for (const x of [-.42, .42]) for (const z of [-.95, -.05]) box(g, .08, .85, .08, "#222428", x, .95, z, false);
    for (const x of [-.4, .4]) box(g, .12, 2, .12, "#222428", x, .1, .35); for (const x of [-.55, .55]) for (const z of [-1, .05]) { const w = cyl(g, .26, .2, "#222428", x, .16, z); w.rotation.z = Math.PI / 2; } for (const x of [-.3, .3]) box(g, .14, .07, 1.2, "#6b7078", x, .15, 1);
    return Object.assign(g, { reach: 1.1, high: .28 });
  },
  agv() { const g = new THREE.Group(); box(g, 1.5, .32, 1.9, "#2f8fe0", 0, .08, 0); box(g, 1.2, .08, 1.5, DARK, 0, .4, 0, false); for (const z of [-.97, .97]) box(g, 1.2, .1, .05, glow("#7ff0a8"), 0, .2, z, false); return Object.assign(g, { reach: 0, high: .5 }); },
};
function truck(kind) {
  const g = new THREE.Group(); if (kind === "tanker") { const c = cyl(g, 1.3, 6.2, STEEL); c.rotation.x = Math.PI / 2; c.position.set(0, 1.95, .1); box(g, 1.6, .3, 6.2, DARK, 0, .5, 0); } else box(g, 2.9, 2.7, 6.6, "#f4f5f6", 0, .7, 0);
  box(g, 2.6, 2.2, 1.8, "#33373d", 0, .5, -4.4); for (const x of [-1.2, 1.2]) for (const z of [-4.4, -1.6, 2.2]) { const w = cyl(g, .5, .4, "#17181a", x, .3, z); w.rotation.z = Math.PI / 2; } return g;
}

const LOAD = {                                                      // what a lot looks like; c = colour of the product
  pallet(g, c) { box(g, 1.35, .18, 1.35, WOOD); box(g, 1.2, .95, 1.2, c, 0, .18); box(g, 1.22, .16, 1.22, WHITE, 0, .62, 0, false); },
  cases(g, c) { box(g, 1.35, .18, 1.35, WOOD); for (let y = 0; y < 2; y++) for (const x of [-.31, .31]) for (const z of [-.31, .31]) { box(g, .58, .46, .58, WHITE, x, .18 + y * .49, z); box(g, .6, .16, .6, c, x, .3 + y * .49, z, false); } },
  coil(g, c) { box(g, 1.3, .2, 1.1, WOOD); const m = cyl(g, .62, .95, STEEL); m.rotation.z = Math.PI / 2; m.position.set(0, .82, 0); const b = cyl(g, .635, .2, c); b.rotation.z = Math.PI / 2; b.position.set(0, .82, 0); const h = cyl(g, .22, .97, DARK); h.rotation.z = Math.PI / 2; h.position.set(0, .82, 0); },
  rack(g, c) { for (const x of [-.6, .6]) for (const z of [-.6, .6]) box(g, .1, 1.25, .1, DARK, x, 0, z, false); box(g, 1.3, .1, 1.3, DARK, 0, .05, 0); for (let i = 0; i < 5; i++) box(g, 1.05, .1, 1.05, c, 0, .25 + i * .19, 0, i === 4); },
  ibc(g, c) { box(g, 1.3, .16, 1.3, DARK); box(g, 1.12, .75, 1.12, c, 0, .16); box(g, 1.14, .3, 1.14, WHITE, 0, .88); cyl(g, .18, .1, DARK, 0, 1.18, 0); },
  tank(g, c) { box(g, 1.1, .12, 1.1, DARK, 0, .1, 0); cyl(g, .55, .95, STEEL, 0, .22, 0); cyl(g, .57, .22, c, 0, .55, 0); cyl(g, .5, .08, c, 0, 1.17, 0); },
};
