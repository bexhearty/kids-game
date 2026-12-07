// JET ISLAND - a 3D island where you can walk around, climb into an F-16, and fly it from the cockpit.
// Made with three.js (the "THREE" library loaded in index.html).

// ===================================================================================
// 1. SETTINGS - change these numbers to change how the game feels
// ===================================================================================
const walkSpeed = 4.5;        // Walking speed (meters per second)
const runSpeed = 10;          // Running speed (hold Shift, or push the joystick all the way)
const runwayHeight = 12;      // How high the runway is above the sea (meters)
const takeoffSpeed = 65;      // The jet needs this speed (meters per second) to lift off (65 m/s = 234 km/h)
const stallSpeed = 55;        // Slower than this in the air and the wings stop lifting!
const pullBackToClimb = true; // Like a real jet: pull the stick back (down) to point the nose up.
                              // Change to false if you want "up = nose up".

// ===================================================================================
// 2. SET UP THE 3D SCENE
// ===================================================================================
const skyColor = 0x87bde8;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // Sharp on iPads, but not too slow
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.insertBefore(renderer.domElement, document.body.firstChild);

const scene = new THREE.Scene();
scene.background = new THREE.Color(skyColor);
scene.fog = new THREE.Fog(skyColor, 1500, 9000); // Far-away things fade into the sky

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 20000);

// Light: a sun, plus soft light from the sky and ground.
scene.add(new THREE.HemisphereLight(0xdfefff, 0x55663a, 0.75));
const sun = new THREE.DirectionalLight(0xffffff, 0.85);
sun.position.set(-1, 2, 1);
scene.add(sun);

// A tiny random number maker that gives the same numbers every time, so the island looks the same each visit.
let seed = 12345;
function random() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

// smoothstep: goes smoothly from 0 to 1 as x goes from a to b.
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ===================================================================================
// 3. THE ISLAND
// ===================================================================================
// How high the land is at any spot (x, z). Below 0 is under the sea.
function landShape(x, z) {
  // A wobbly round island
  const wobble = 260 * Math.sin(x * 0.0011 + 0.7) * Math.cos(z * 0.0013 - 0.4) + 120 * Math.sin(x * 0.0031 + z * 0.0023);
  const distance = Math.hypot(x, z) + wobble;
  const land = 1 - smoothstep(1500, 2200, distance);   // 1 on the island, 0 out at sea
  let h = land * 32 - 14;                               // Gentle land, sea floor deep under the water

  // Hills and mountains, made by adding wavy patterns together
  const waves = Math.sin(x * 0.0021 + 1.3) * Math.cos(z * 0.0018 + 0.2)
              + 0.5 * Math.sin(x * 0.0053 - z * 0.0041 + 2.0)
              + 0.25 * Math.sin(x * 0.011 + z * 0.013);
  const m = Math.max(0, waves - 0.35);
  h += m * m * 450 * smoothstep(0.5, 1, land);           // No mountains out at sea

  // Flatten the land around the runway (the runway runs north-south along x = 0)
  const dx = Math.max(0, Math.abs(x) - 130);
  const dz = Math.max(0, Math.abs(z) - 900);
  const flat = 1 - smoothstep(0, 250, Math.hypot(dx, dz));
  return h + (runwayHeight - h) * flat;
}

// Build the ground as a big grid of triangles, lifting each corner to the right height.
const worldSize = 6000, gridCells = 200, cellSize = worldSize / gridCells;
const heights = new Float32Array((gridCells + 1) * (gridCells + 1));
const groundGeo = new THREE.PlaneGeometry(worldSize, worldSize, gridCells, gridCells);
groundGeo.rotateX(-Math.PI / 2); // Lie flat
const corners = groundGeo.attributes.position;
const colors = [];
const tint = new THREE.Color();
for (let k = 0; k < corners.count; k++) {
  const x = corners.getX(k), z = corners.getZ(k);
  const h = landShape(x, z);
  corners.setY(k, h);
  const i = Math.round((x + worldSize / 2) / cellSize), j = Math.round((z + worldSize / 2) / cellSize);
  heights[j * (gridCells + 1) + i] = h;

  // Color the ground by height: sand, grass, forest, rock, snow
  const v = random() * 0.08;
  if (h < 2.5)       tint.setRGB(0.85 + v, 0.79 + v, 0.56);
  else if (h < 110)  tint.setRGB(0.33 + v, 0.58 + v, 0.24);
  else if (h < 260)  tint.setRGB(0.24 + v, 0.45 + v, 0.20);
  else if (h < 420)  tint.setRGB(0.52 + v, 0.50 + v, 0.47 + v);
  else               tint.setRGB(0.95, 0.96, 0.97);
  colors.push(tint.r, tint.g, tint.b);
}
groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
groundGeo.computeVertexNormals();
scene.add(new THREE.Mesh(groundGeo, new THREE.MeshLambertMaterial({ vertexColors: true })));

// Find the ground height anywhere, by blending the 4 nearest grid corners.
function groundHeight(x, z) {
  const gx = (x + worldSize / 2) / cellSize, gz = (z + worldSize / 2) / cellSize;
  if (gx < 0 || gz < 0 || gx >= gridCells || gz >= gridCells) return -14; // Far out at sea
  const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
  const row = gridCells + 1;
  const a = heights[j * row + i], b = heights[j * row + i + 1];
  const c = heights[(j + 1) * row + i], d = heights[(j + 1) * row + i + 1];
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}

// The sea: a huge flat blue sheet at height 0.
const sea = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000),
  new THREE.MeshPhongMaterial({ color: 0x2a78b8, shininess: 80, specular: 0x88aacc }));
sea.rotation.x = -Math.PI / 2;
scene.add(sea);

// Helpers for making flat painted areas and boxes
function flatPaint(w, l, color, x, z, y) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshLambertMaterial({ color: color }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}
function box(w, h, d, color, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: color }));
  m.position.set(x, y, z);
  scene.add(m);
  return m;
}

// The runway: dark grey, with white stripes.
flatPaint(46, 1700, 0x3a3a3c, 0, 0, runwayHeight + 0.05);
for (let z = -780; z <= 780; z += 60) flatPaint(1.2, 25, 0xffffff, 0, z, runwayHeight + 0.1); // middle stripes
for (let s = -18; s <= 18; s += 4.5) {                                                       // stripes at each end
  if (Math.abs(s) < 3) continue;
  flatPaint(2, 30, 0xffffff, s, 820, runwayHeight + 0.1);
  flatPaint(2, 30, 0xffffff, s, -820, runwayHeight + 0.1);
}
flatPaint(80, 120, 0x55575a, -65, 520, runwayHeight + 0.04);   // parking area by the hangar

// A hangar (a big building with a round roof), facing the runway
const hangarX = -135, hangarZ = 520;
box(60, 8, 44, 0x9aa1a6, hangarX, runwayHeight + 4, hangarZ);                  // walls
const roof = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 60, 24, 1, true, 0, Math.PI),
  new THREE.MeshLambertMaterial({ color: 0x8c949a, side: THREE.DoubleSide }));
roof.rotation.z = Math.PI / 2;                                                  // Lay the half-tube on its side
roof.position.set(hangarX, runwayHeight + 8, hangarZ);
scene.add(roof);
[-1, 1].forEach(function (end) {                                                // round ends
  const wall = new THREE.Mesh(new THREE.CircleGeometry(22, 24, 0, Math.PI),
    new THREE.MeshLambertMaterial({ color: 0x9aa1a6, side: THREE.DoubleSide }));
  wall.rotation.y = Math.PI / 2;
  wall.position.set(hangarX + end * 30, runwayHeight + 8, hangarZ);
  scene.add(wall);
});
const door = new THREE.Mesh(new THREE.PlaneGeometry(30, 18), new THREE.MeshLambertMaterial({ color: 0x2b2b2b }));
door.rotation.y = Math.PI / 2;
door.position.set(hangarX + 30.1, runwayHeight + 9, hangarZ);                  // big dark doorway
scene.add(door);

// A control tower
box(10, 30, 10, 0xd8d4c8, -95, runwayHeight + 15, 380);   // tower
box(14, 6, 14, 0x335566, -95, runwayHeight + 33, 380);    // windows
box(15, 1.5, 15, 0xffffff, -95, runwayHeight + 36.5, 380); // roof

// Trees: lots of them, all sharing one shape so the iPad can draw them quickly.
const treeCount = 700;
const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 10, 7), new THREE.MeshLambertMaterial({ color: 0x2f6b2a }), treeCount);
const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.6, 3, 6), new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), treeCount);
const placer = new THREE.Object3D();
let trees = 0;
for (let tries = 0; tries < 20000 && trees < treeCount; tries++) {
  const x = (random() - 0.5) * 5200, z = (random() - 0.5) * 5200;
  const h = groundHeight(x, z);
  if (h < 3 || h > 260) continue;                         // No trees on the beach or high mountains
  if (Math.abs(x) < 260 && Math.abs(z) < 1100) continue;  // Keep the airport clear
  const size = 0.7 + random() * 0.8;
  placer.scale.set(size, size, size);
  placer.position.set(x, h + 1.5 * size, z);
  placer.updateMatrix();
  trunks.setMatrixAt(trees, placer.matrix);
  placer.position.set(x, h + 7.5 * size, z);
  placer.updateMatrix();
  leaves.setMatrixAt(trees, placer.matrix);
  trees++;
}
leaves.count = trunks.count = trees;
scene.add(leaves, trunks);

// Fluffy clouds made of white blobs.
const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555555, flatShading: true });
const blob = new THREE.IcosahedronGeometry(1, 1);
for (let c = 0; c < 55; c++) {
  const cx = (random() - 0.5) * 10000, cz = (random() - 0.5) * 10000, cy = 650 + random() * 600;
  const puffs = 4 + Math.floor(random() * 4);
  for (let p = 0; p < puffs; p++) {
    const r = 30 + random() * 45;
    const puff = new THREE.Mesh(blob, cloudMat);
    puff.scale.set(r * 1.4, r * 0.8, r);
    puff.position.set(cx + (random() - 0.5) * 140, cy + (random() - 0.5) * 30, cz + (random() - 0.5) * 90);
    scene.add(puff);
  }
}

// ===================================================================================
// 4. YOU! (the person)
// ===================================================================================
// Built from blocks, just like in the old flat game: blue shirt, grey trousers.
function buildPerson() {
  const skin = new THREE.MeshLambertMaterial({ color: 0xffcc99 });
  const shirt = new THREE.MeshLambertMaterial({ color: 0x3366ff });
  const pants = new THREE.MeshLambertMaterial({ color: 0x444444 });
  const black = new THREE.MeshLambertMaterial({ color: 0x111111 });
  const group = new THREE.Group();

  // Legs and arms are inside a "pivot" at the hip or shoulder, so they swing from the top.
  function limb(w, h, mat, x, y) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    part.position.y = -h / 2;
    pivot.add(part);
    group.add(pivot);
    return pivot;
  }
  const legL = limb(0.2, 0.9, pants, -0.13, 0.9);
  const legR = limb(0.2, 0.9, pants, 0.13, 0.9);
  const armL = limb(0.14, 0.7, skin, -0.34, 1.48);
  const armR = limb(0.14, 0.7, skin, 0.34, 1.48);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), shirt);
  body.position.y = 1.2;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), skin);
  head.position.y = 1.74;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), black);
  eyeL.position.set(-0.08, 1.78, -0.2);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.08;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.025, 0.02), new THREE.MeshLambertMaterial({ color: 0x993333 }));
  mouth.position.set(0, 1.66, -0.21);
  group.add(body, head, eyeL, eyeR, mouth);
  return { group: group, legL: legL, legR: legR, armL: armL, armR: armR };
}

const person = buildPerson();
scene.add(person.group);
const me = {
  heading: -1.1,    // Which way you face (0 = north, along the runway). This starts you facing the jet.
  vy: 0,            // Up/down speed, for jumping
  onFloor: true,
  walkTime: 0
};
person.group.position.set(-13, runwayHeight, 767);

// ===================================================================================
// 5. THE F-16 JET
// ===================================================================================
// The jet points "forward" along -Z. Sizes are in meters (a real F-16 is 15m long, 10m wide).
const f16TopHalf = [  // The outline seen from above: [forward, sideways], from the nose to the tail
  [48, 0], [40, -1.6], [30, -3.2], [20, -4.6], [10, -5.6], [4, -6.6], [-2, -8.6], [-7, -11],
  [-22, -28], [-29, -28], [-28, -9], [-33, -8.5], [-43, -19], [-48, -19], [-46, -6], [-46, -4.6], [-52, -4]
];
const jetScale = 0.15; // Turns the outline numbers into meters

function buildJet() {
  const grey = new THREE.MeshStandardMaterial({ color: 0x9ba4ab, roughness: 0.6, metalness: 0.3, flatShading: true, side: THREE.DoubleSide });
  const darkGrey = new THREE.MeshStandardMaterial({ color: 0x5c646a, roughness: 0.7, metalness: 0.3, flatShading: true, side: THREE.DoubleSide });
  const black = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.5 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x3366ff, roughness: 0.6 });
  const group = new THREE.Group();

  // Wings and body seen from above, as one flat piece.
  const shape = new THREE.Shape();
  const all = f16TopHalf.concat(f16TopHalf.slice(1).reverse().map(function (p) { return [p[0], -p[1]]; }));
  all.forEach(function (p, i) {
    const sx = p[1] * jetScale, sy = p[0] * jetScale; // shape x = sideways, shape y = forward
    if (i === 0) shape.moveTo(sx, sy); else shape.lineTo(sx, sy);
  });
  const wingGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.22, bevelEnabled: false });
  wingGeo.rotateX(-Math.PI / 2); // Forward becomes -Z, thickness becomes up
  const wings = new THREE.Mesh(wingGeo, grey);
  wings.position.y = -0.15;
  group.add(wings);

  // The round body, made by spinning an outline (like a pot on a potter's wheel).
  const profile = [[0, 7.2], [0.32, 6.2], [0.55, 5.0], [0.72, 3.6], [0.8, 2.0], [0.82, -2.0], [0.75, -5.0], [0.62, -6.9], [0.55, -7.8]]
    .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
  const bodyGeo = new THREE.LatheGeometry(profile, 14);
  bodyGeo.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, grey);
  body.scale.y = 0.85;
  group.add(body);

  // The air intake under the body
  const intake = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.65, 3.2), grey);
  intake.position.set(0, -0.62, -0.8);
  group.add(intake);
  const intakeHole = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.5, 0.05), black);
  intakeHole.position.set(0, -0.62, -2.42);
  group.add(intakeHole);

  // The tall tail fin, with a blue tip
  const finShape = new THREE.Shape();
  finShape.moveTo(-4.2, 0.5); finShape.lineTo(-7.4, 0.5); finShape.lineTo(-7.7, 3.6); finShape.lineTo(-6.5, 3.6); finShape.lineTo(-4.2, 0.5);
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.12, bevelEnabled: false });
  finGeo.rotateY(Math.PI / 2); // Forward becomes -Z
  const fin = new THREE.Mesh(finGeo, grey);
  fin.position.x = -0.06;
  group.add(fin);
  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 1.3), blue);
  finTip.position.set(0, 3.35, 7.05);
  group.add(finTip);

  // Engine nozzle at the back
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.58, 1.2, 14, 1, true), darkGrey);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.position.z = 8.2;
  group.add(nozzle);

  // Afterburner fire coming out of the engine
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.45, 4, 12, 1, true), flameMat);
  flame.geometry.translate(0, -2, 0);  // Put the wide end at the nozzle
  flame.rotation.x = -Math.PI / 2;     // Point it backward
  flame.position.z = 8.7;
  group.add(flame);

  // Missiles on the wingtips
  [-1, 1].forEach(function (side) {
    const missile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.3, 8), white);
    missile.rotation.x = Math.PI / 2;
    missile.position.set(side * 4.26, -0.05, 2.8);
    group.add(missile);
  });

  // The bubble canopy where the pilot sits (dark gold glass)
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0x6b5a2a, roughness: 0.15, metalness: 0.7, transparent: true, opacity: 0.75 }));
  canopy.scale.set(1, 0.85, 2.6);
  canopy.position.set(0, 0.62, -3.1);
  group.add(canopy);

  // Wheels (landing gear)
  const gear = new THREE.Group();
  [[0, -4.6], [-1.2, 0.8], [1.2, 0.8]].forEach(function (w) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.1, 6), darkGrey);
    strut.position.set(w[0], -1.0, w[1]);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 12), black);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(w[0], -1.4, w[1]);
    gear.add(strut, wheel);
  });
  group.add(gear);

  // Inside the cockpit: the dashboard with glowing screens and dials, and the cockpit sides.
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.2), new THREE.MeshLambertMaterial({ color: 0x2a2d30 }));
  dash.position.set(0, 0.52, -3.75);
  group.add(dash);
  [[-0.27, 0x2a9a4a], [0.27, 0x2a6ab0]].forEach(function (s) {   // two screens
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.18), new THREE.MeshBasicMaterial({ color: s[1] }));
    screen.position.set(s[0], 0.53, -3.64);
    group.add(screen);
  });
  [-0.06, 0.06].forEach(function (x) {                             // two round dials
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: 0xdddddd }));
    dial.position.set(x, 0.58, -3.64);
    group.add(dial);
  });
  [-1, 1].forEach(function (side) {                                // the sides of the cockpit
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.2), new THREE.MeshLambertMaterial({ color: 0x3a3f44 }));
    rail.position.set(side * 0.5, 0.62, -2.9);
    group.add(rail);
  });

  return { group: group, flame: flame, gear: gear, canopy: canopy };
}

const jetParts = buildJet();
scene.add(jetParts.group);
const jetGearHeight = 1.7;  // How high the middle of the jet is above the ground when on its wheels
const pilotEye = new THREE.Vector3(0, 0.9, -2.95); // Where your eyes are, inside the cockpit

const jet = {
  speed: 0,          // meters per second
  throttle: 0,       // 0 = engine idle, 1 = full power
  onGround: true,
  heading: 0,        // Which way it points while on the ground (0 = north)
  groundPitch: 0,    // How much the nose is lifted while rolling on the runway
  view: 'cockpit'    // 'cockpit' or 'chase' (outside, behind the jet)
};

// Park the jet at the south end of the runway, pointing north.
function parkJet() {
  jet.speed = 0;
  jet.throttle = 0;
  jet.onGround = true;
  jet.heading = 0;
  jet.groundPitch = 0;
  jetParts.group.position.set(0, runwayHeight + jetGearHeight, 760);
  jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, 0, 0, 'YXZ'));
  jetParts.group.visible = true;
}
parkJet();

// ===================================================================================
// 6. CONTROLS: keyboard, joystick, throttle and buttons
// ===================================================================================
const keys = {};
window.addEventListener('keydown', function (e) {
  if (!keys[e.code]) {                        // Only when first pressed, not while held down
    if (e.code === 'Enter' || e.code === 'KeyE') pressAction();
    if (e.code === 'KeyC') toggleView();
    if (e.code === 'Space') jump();
  }
  keys[e.code] = true;
  if (e.code.indexOf('Arrow') === 0 || e.code === 'Space') e.preventDefault(); // Don't scroll the page
});
window.addEventListener('keyup', function (e) { keys[e.code] = false; });
window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; });

// The joystick: drag the knob. joy.x is left (-1) to right (1), joy.y is up (-1) to down (1).
const joy = { x: 0, y: 0 };
const joyBase = document.getElementById('joy'), knob = document.getElementById('knob');
let joyFinger = null;
function moveJoy(e) {
  const r = joyBase.getBoundingClientRect();
  const max = r.width / 2 - 15;
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const d = Math.hypot(dx, dy);
  if (d > max) { dx *= max / d; dy *= max / d; }
  joy.x = dx / max; joy.y = dy / max;
  knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
}
joyBase.addEventListener('pointerdown', function (e) {
  joyFinger = e.pointerId; joyBase.setPointerCapture(e.pointerId); moveJoy(e); e.preventDefault();
});
joyBase.addEventListener('pointermove', function (e) { if (e.pointerId === joyFinger) moveJoy(e); });
function releaseJoy(e) {
  if (e.pointerId !== joyFinger) return;
  joyFinger = null; joy.x = joy.y = 0; knob.style.transform = '';
}
joyBase.addEventListener('pointerup', releaseJoy);
joyBase.addEventListener('pointercancel', releaseJoy);

// The throttle slider: slide up for more engine power. It stays where you leave it, like a real one.
const throttleBox = document.getElementById('throttle');
const throttleFill = document.getElementById('throttleFill'), throttleLabel = document.getElementById('throttleLabel');
let throttleFinger = null;
function moveThrottle(e) {
  const r = throttleBox.getBoundingClientRect();
  jet.throttle = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height));
}
throttleBox.addEventListener('pointerdown', function (e) {
  throttleFinger = e.pointerId; throttleBox.setPointerCapture(e.pointerId); moveThrottle(e); e.preventDefault();
});
throttleBox.addEventListener('pointermove', function (e) { if (e.pointerId === throttleFinger) moveThrottle(e); });
throttleBox.addEventListener('pointerup', function () { throttleFinger = null; });
throttleBox.addEventListener('pointercancel', function () { throttleFinger = null; });

// Buttons
const actionBtn = document.getElementById('action'), jumpBtn = document.getElementById('jump'), viewBtn = document.getElementById('view');
actionBtn.addEventListener('pointerdown', function (e) { pressAction(); e.preventDefault(); });
jumpBtn.addEventListener('pointerdown', function (e) { jump(); e.preventDefault(); });
viewBtn.addEventListener('pointerdown', function (e) { toggleView(); e.preventDefault(); });

const hint = document.getElementById('hint'), message = document.getElementById('message');
let messageTimer = 0;
function showMessage(text, seconds) { message.textContent = text; messageTimer = seconds; }

// ===================================================================================
// 7. WALKING, GETTING IN AND OUT
// ===================================================================================
let mode = 'walk';      // 'walk', 'fly' or 'crashed'
let actionReady = null; // What the big button does right now: 'in', 'out' or null

function pressAction() {
  if (actionReady === 'in') {
    mode = 'fly';
    person.group.visible = false;
    jet.view = 'cockpit';
    showMessage('You are the pilot! ✈️', 2);
    sfx.clunk();
  } else if (actionReady === 'out') {
    // Climb out on the left side of the jet
    const side = new THREE.Vector3(-5, 0, 0).applyQuaternion(jetParts.group.quaternion);
    const p = jetParts.group.position;
    person.group.position.set(p.x + side.x, groundHeight(p.x + side.x, p.z + side.z), p.z + side.z);
    me.heading = jet.heading;
    me.vy = 0;
    person.group.visible = true;
    mode = 'walk';
    sfx.clunk();
  }
  actionReady = null;
}

function jump() {
  if (mode === 'walk' && me.onFloor) { me.vy = 6; me.onFloor = false; sfx.jump(); }
}

function toggleView() {
  if (mode === 'fly') jet.view = jet.view === 'cockpit' ? 'chase' : 'cockpit';
}

function updateWalking(dt) {
  const p = person.group.position;

  // Which way do you want to go? (keyboard or joystick)
  let forward = 0, turn = 0;
  if (keys.ArrowUp || keys.KeyW) forward += 1;
  if (keys.ArrowDown || keys.KeyS) forward -= 1;
  if (keys.ArrowLeft || keys.KeyA) turn += 1;
  if (keys.ArrowRight || keys.KeyD) turn -= 1;
  forward -= joy.y;
  turn -= joy.x * 0.9;
  forward = Math.max(-1, Math.min(1, forward));
  turn = Math.max(-1, Math.min(1, turn));

  // Run when holding Shift, or when the joystick is pushed nearly all the way
  const running = keys.ShiftLeft || keys.ShiftRight || Math.hypot(joy.x, joy.y) > 0.9;
  const speed = forward * (running ? runSpeed : walkSpeed);

  me.heading += turn * 2.4 * dt;
  const nx = p.x - Math.sin(me.heading) * speed * dt;
  const nz = p.z - Math.cos(me.heading) * speed * dt;

  // Don't walk into the sea, and don't walk through the jet.
  const jp = jetParts.group.position;
  const newDist = Math.hypot(nx - jp.x, nz - jp.z), oldDist = Math.hypot(p.x - jp.x, p.z - jp.z);
  const intoJet = newDist < 3.5 && newDist < oldDist;
  if (groundHeight(nx, nz) > 0.3 && !intoJet) { p.x = nx; p.z = nz; }

  // Jumping and falling
  const floor = groundHeight(p.x, p.z);
  me.vy -= 20 * dt;
  p.y += me.vy * dt;
  if (p.y <= floor) { p.y = floor; me.vy = 0; me.onFloor = true; }
  person.group.rotation.y = me.heading;

  // Swing the legs and arms while walking
  if (Math.abs(speed) > 0.1 && me.onFloor) {
    const before = Math.sin(me.walkTime);
    me.walkTime += dt * Math.abs(speed) * 1.6;
    const swing = Math.sin(me.walkTime) * 0.6;
    if ((before < 0) !== (swing < 0)) sfx.step(running); // A foot touches the ground: step sound!
    person.legL.rotation.x = swing;  person.legR.rotation.x = -swing;
    person.armL.rotation.x = -swing; person.armR.rotation.x = swing;
  } else {
    me.walkTime = 0;
    person.legL.rotation.x = person.legR.rotation.x = person.armL.rotation.x = person.armR.rotation.x = 0;
  }

  // The camera follows from behind you
  const want = new THREE.Vector3(p.x + Math.sin(me.heading) * 7, p.y + 3.2, p.z + Math.cos(me.heading) * 7);
  want.y = Math.max(want.y, groundHeight(want.x, want.z) + 1);
  camera.position.lerp(want, 1 - Math.exp(-6 * dt));
  camera.lookAt(p.x, p.y + 1.5, p.z);

  // Close to the jet? Then you can get in!
  const nearJet = oldDist < 12 && jet.onGround;
  actionReady = nearJet ? 'in' : null;
  hint.textContent = nearJet ? '' : 'Walk to the jet ✈️';
}

// ===================================================================================
// 8. FLYING THE JET
// ===================================================================================
const tmpQ = new THREE.Quaternion();
const axisX = new THREE.Vector3(1, 0, 0), axisY = new THREE.Vector3(0, 1, 0), axisZ = new THREE.Vector3(0, 0, 1);

function burnerOn() {
  return keys.ShiftLeft || keys.ShiftRight || jet.throttle > 0.88; // Afterburner!
}

function updateFlying(dt) {
  const g = jetParts.group;
  const p = g.position;

  // Read the controls.
  let pitchIn = 0, rollIn = 0, yawIn = 0;
  if (keys.ArrowDown) pitchIn += 1;   // Pull back = nose up
  if (keys.ArrowUp) pitchIn -= 1;     // Push forward = nose down
  if (keys.ArrowLeft) rollIn -= 1;
  if (keys.ArrowRight) rollIn += 1;
  if (keys.KeyA) yawIn -= 1;
  if (keys.KeyD) yawIn += 1;
  if (keys.KeyW) jet.throttle = Math.min(1, jet.throttle + 0.5 * dt);
  if (keys.KeyS) jet.throttle = Math.max(0, jet.throttle - 0.5 * dt);
  pitchIn += joy.y;   // Drag the joystick down = pull back
  rollIn += joy.x;
  if (!pullBackToClimb) pitchIn = -pitchIn;
  pitchIn = Math.max(-1, Math.min(1, pitchIn));
  rollIn = Math.max(-1, Math.min(1, rollIn));
  const burner = burnerOn();

  // Engine power pushes forward, air pushes back (more air push the faster you go).
  // (Top speed is about 830 km/h, or 1050 km/h with the afterburner.)
  const push = jet.throttle * 8 + (burner ? 5 : 0);
  const airDrag = 0.000151 * jet.speed * jet.speed;
  jet.speed += (push - airDrag) * dt;

  if (jet.onGround) {
    // ---- Rolling along the ground ----
    if (jet.throttle < 0.05) jet.speed -= 6 * dt;   // Brakes when the engine is idle
    jet.speed = Math.max(0, jet.speed - 0.3 * dt);
    // Steer with the nose wheel (you need to be moving to turn)
    jet.heading -= (rollIn + yawIn) * 0.6 * Math.min(1, jet.speed / 5) * dt;
    // Pull back to lift the nose, once you're going fast enough
    if (pitchIn > 0.2 && jet.speed > takeoffSpeed) jet.groundPitch = Math.min(0.25, jet.groundPitch + 0.5 * dt);
    else jet.groundPitch = Math.max(0, jet.groundPitch - 0.5 * dt);

    p.x -= Math.sin(jet.heading) * jet.speed * dt;
    p.z -= Math.cos(jet.heading) * jet.speed * dt;
    const floor = groundHeight(p.x, p.z);
    p.y = Math.max(floor, 0) + jetGearHeight;
    g.quaternion.setFromEuler(new THREE.Euler(jet.groundPitch, jet.heading, 0, 'YXZ'));

    // Rolled into the sea, or onto a steep hill too fast? Crash!
    const bumpy = Math.abs(groundHeight(p.x + 8, p.z) - groundHeight(p.x - 8, p.z)) + Math.abs(groundHeight(p.x, p.z + 8) - groundHeight(p.x, p.z - 8));
    if (floor < 0.3) return crash('Splash! 🌊', true);
    if (bumpy > 4 && jet.speed > 20) return crash('Bumped into a hill! 💥', false);

    // Nose up and fast enough? Take off!
    if (jet.groundPitch > 0.12 && jet.speed > takeoffSpeed) {
      jet.onGround = false;
      p.y += 0.5;
      showMessage('Take off! 🛫', 1.5);
    }
  } else {
    // ---- Flying in the air ----
    // Turn the jet around its own middle: pitch (nose up/down), roll (tilt), yaw (rudder)
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisX, pitchIn * 1.0 * dt));
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisZ, -rollIn * 2.2 * dt));
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisY, -yawIn * 0.4 * dt));

    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
    const rightWing = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
    const bank = Math.asin(Math.max(-1, Math.min(1, -rightWing.y)));  // How much the wings tilt (right = positive)

    // When the wings tilt, the jet turns that way (that's how real planes turn!)
    g.quaternion.premultiply(tmpQ.setFromAxisAngle(axisY, -Math.sin(bank) * 0.65 * dt));
    // If you let go of the stick, the computer gently levels the wings (real F-16s help the pilot too)
    if (Math.abs(rollIn) < 0.1) g.quaternion.multiply(tmpQ.setFromAxisAngle(axisZ, bank * 1.0 * dt));

    // Climbing slows you down, diving speeds you up
    jet.speed -= 9.8 * nose.y * dt;
    jet.speed = Math.max(0, jet.speed);

    // Too slow? The wings stop lifting: the jet sinks and the nose drops (a "stall")
    const lift = Math.min(1, Math.max(0, (jet.speed - 35) / (stallSpeed - 35)));
    if (lift < 1) g.quaternion.multiply(tmpQ.setFromAxisAngle(axisX, -(1 - lift) * 0.7 * dt));

    // Too far from the island? The jet turns back by itself.
    if (Math.hypot(p.x, p.z) > 6000) {
      const toIsland = Math.atan2(p.x, p.z);  // The heading that points back home
      const now = Math.atan2(-nose.x, -nose.z);
      const diff = Math.atan2(Math.sin(toIsland - now), Math.cos(toIsland - now));
      g.quaternion.premultiply(tmpQ.setFromAxisAngle(axisY, Math.sign(diff) * 0.5 * dt));
    }

    // Move forward, plus sink if stalling
    p.addScaledVector(nose, jet.speed * dt);
    p.y -= (1 - lift) * 25 * dt;
    p.y = Math.min(p.y, 5000);

    // Touching the ground (or the sea)?
    const floor = groundHeight(p.x, p.z);
    if (p.y - jetGearHeight <= Math.max(floor, 0)) {
      const sinking = -(nose.y * jet.speed) + (1 - lift) * 25;   // How fast we're coming down
      const pitchUp = Math.asin(Math.max(-1, Math.min(1, nose.y)));
      const smooth = Math.abs(groundHeight(p.x + 8, p.z) - groundHeight(p.x - 8, p.z)) < 1.5 &&
                     Math.abs(groundHeight(p.x, p.z + 8) - groundHeight(p.x, p.z - 8)) < 1.5;
      const gentle = sinking < 7 && Math.abs(bank) < 0.35 && pitchUp > -0.15 && pitchUp < 0.3;
      if (floor < 0.3) return crash('Splash! 🌊', true);
      if (!gentle || !smooth) return crash('Crash! 💥', false);
      // A good landing!
      jet.onGround = true;
      jet.heading = Math.atan2(-nose.x, -nose.z);
      jet.groundPitch = Math.max(0, pitchUp);
      jet.speed *= Math.cos(pitchUp);
      p.y = floor + jetGearHeight;
      showMessage('Nice landing! 🛬', 2.5);
      sfx.land();
    }
  }

  // Wheels down near the ground, up when flying high
  jetParts.gear.visible = jet.onGround || p.y - Math.max(0, groundHeight(p.x, p.z)) < 80;

  // Fire from the engine: bigger with more power
  const fire = jet.throttle + (burner ? 1.2 : 0);
  jetParts.flame.visible = fire > 0.05;
  jetParts.flame.scale.set(0.6 + fire * 0.3, 0.2 + fire * (0.9 + Math.random() * 0.3), 0.6 + fire * 0.3);
  jetParts.flame.material.color.setHex(burner ? 0xff8a30 : 0xffc070);

  // The camera: inside the cockpit, or behind the jet
  g.updateMatrixWorld();
  jetParts.canopy.visible = jet.view !== 'cockpit'; // Don't draw the glass when you're inside it
  if (jet.view === 'cockpit') {
    camera.position.copy(pilotEye).applyMatrix4(g.matrixWorld);
    camera.quaternion.copy(g.quaternion);
  } else {
    const want = new THREE.Vector3(0, 4.5, 22).applyMatrix4(g.matrixWorld);
    want.y = Math.max(want.y, Math.max(0, groundHeight(want.x, want.z)) + 2);
    camera.position.lerp(want, 1 - Math.exp(-5 * dt));
    camera.lookAt(new THREE.Vector3(0, 1.5, -10).applyMatrix4(g.matrixWorld));
  }

  // Can you climb out? Only when stopped on the ground.
  actionReady = jet.onGround && jet.speed < 3 ? 'out' : null;
  if (jet.onGround && jet.speed < 1 && jet.throttle < 0.1) hint.textContent = 'Slide the throttle up ⬆️ to go';
  else if (jet.onGround && jet.speed < takeoffSpeed) hint.textContent = 'Faster... then pull back to take off!';
  else if (jet.onGround) hint.textContent = 'Pull back! ⬇️';
  else hint.textContent = '';
}

// ===================================================================================
// 9. CRASHING (and trying again)
// ===================================================================================
let crashTime = 0;
const boom = [];

function crash(text, splash) {
  mode = 'crashed';
  sfx.crash(splash);
  crashTime = 2.5;
  showMessage(text, 2.5);
  const p = jetParts.group.position.clone();
  p.y = Math.max(p.y, Math.max(0, groundHeight(p.x, p.z)) + 1);
  jetParts.group.visible = false;
  hint.textContent = '';
  actionReady = null;

  // A ball of fire (or a big splash), and puffs of smoke
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: splash ? 0xffffff : 0xff7a20, transparent: true, opacity: 0.9 }));
  ball.position.copy(p);
  scene.add(ball);
  boom.push({ mesh: ball, grow: splash ? 14 : 22, rise: 0 });
  for (let i = 0; i < 10; i++) {
    const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshBasicMaterial({ color: splash ? 0xdfefff : 0x333333, transparent: true, opacity: 0.7 }));
    puff.position.set(p.x + (Math.random() - 0.5) * 10, p.y, p.z + (Math.random() - 0.5) * 10);
    scene.add(puff);
    boom.push({ mesh: puff, grow: 6 + Math.random() * 6, rise: 6 + Math.random() * 10 });
  }

  // Watch from outside
  const back = new THREE.Vector3(0, 12, 45).applyQuaternion(jetParts.group.quaternion);
  camera.position.copy(p).add(back);
  camera.position.y = Math.max(camera.position.y, p.y + 10);
  camera.lookAt(p);
}

function updateCrash(dt) {
  crashTime -= dt;
  boom.forEach(function (b) {
    b.mesh.scale.addScalar(b.grow * dt);
    b.mesh.position.y += b.rise * dt;
    b.mesh.material.opacity = Math.max(0, b.mesh.material.opacity - 0.35 * dt);
  });
  if (crashTime <= 0) {
    // Clean up and start again on the runway, still in the cockpit
    boom.forEach(function (b) { scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); });
    boom.length = 0;
    parkJet();
    mode = 'fly';
    jet.view = 'cockpit';
    showMessage('Try again! ✈️', 1.5);
  }
}

// ===================================================================================
// 9b. SOUND! All the sounds are made by the computer from scratch (no sound files needed)
// ===================================================================================
// Browsers only allow sound after you touch the screen or press a key, so we start it then.
const volumeLevels = [1, 0.5, 0.2, 0];          // Loud, medium, quiet, off
const volumeIcons = ['🔊', '🔉', '🔈', '🔇'];
let volumeIndex = 0;
try { const saved = localStorage.getItem('jetIslandVolume'); if (saved !== null) volumeIndex = Number(saved) % volumeLevels.length; } catch (e) {}
const volBtn = document.getElementById('vol');
volBtn.textContent = volumeIcons[volumeIndex];

let audio = null;   // The "sound engine" - made the first time you touch the screen
const snd = {};     // All the sounds that play all the time (engine, wind...)

function startAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return; // This browser can't make sounds
  audio = new AudioCtx();

  // The main volume knob - every sound goes through this
  snd.master = audio.createGain();
  snd.master.gain.value = volumeLevels[volumeIndex];
  snd.master.connect(audio.destination);

  // "Noise" is a hissing sound (like a TV with no channel). Filtering it makes roars, wind and booms.
  snd.noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
  const data = snd.noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  // A sound that keeps playing: a source -> a filter -> a volume control -> the main volume
  function loop(source, filterType, freq) {
    const filter = audio.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    const gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter); filter.connect(gain); gain.connect(snd.master);
    source.start();
    return { source: source, filter: filter, gain: gain };
  }
  function noiseSource() { const n = audio.createBufferSource(); n.buffer = snd.noise; n.loop = true; return n; }
  function tone(type, freq) { const o = audio.createOscillator(); o.type = type; o.frequency.value = freq; return o; }

  snd.roar = loop(noiseSource(), 'lowpass', 400);     // The jet engine's roar
  snd.rumble = loop(tone('sawtooth', 70), 'lowpass', 300); // Deep engine rumble
  snd.whine = loop(tone('sine', 2000), 'lowpass', 8000);  // The high "turbine" whine
  snd.burner = loop(noiseSource(), 'lowpass', 160);   // Afterburner thunder
  snd.wind = loop(noiseSource(), 'bandpass', 600);    // Wind
  snd.wind.filter.Q.value = 0.6;
}
['pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) { window.addEventListener(ev, startAudio); });

// The volume button: each tap goes loud -> medium -> quiet -> off -> loud...
volBtn.addEventListener('pointerdown', function (e) {
  e.preventDefault();
  volumeIndex = (volumeIndex + 1) % volumeLevels.length;
  volBtn.textContent = volumeIcons[volumeIndex];
  if (audio) snd.master.gain.setTargetAtTime(volumeLevels[volumeIndex], audio.currentTime, 0.05);
  try { localStorage.setItem('jetIslandVolume', String(volumeIndex)); } catch (err) {}
});

// Smoothly change a sound setting (so it doesn't click)
function slide(param, value) { param.setTargetAtTime(value, audio.currentTime, 0.12); }

// A short sound that plays once: noise or a tone, with a filter, fading away.
function blip(opts) {
  if (!audio || volumeLevels[volumeIndex] === 0) return;
  const t = audio.currentTime;
  let src;
  if (opts.tone) {
    src = audio.createOscillator();
    src.type = opts.tone;
    src.frequency.setValueAtTime(opts.from, t);
    src.frequency.exponentialRampToValueAtTime(opts.to || opts.from, t + opts.time);
  } else {
    src = audio.createBufferSource();
    src.buffer = snd.noise;
  }
  const filter = audio.createBiquadFilter();
  filter.type = opts.filter || 'lowpass';
  filter.frequency.value = opts.freq || 2000;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(opts.volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + opts.time);
  src.connect(filter); filter.connect(gain); gain.connect(snd.master);
  src.start(t, opts.tone ? undefined : Math.random());
  src.stop(t + opts.time + 0.05);
}

const sfx = {
  step: function (running) { blip({ freq: running ? 700 : 500, volume: running ? 0.35 : 0.25, time: 0.08 }); },
  jump: function () { blip({ tone: 'sine', from: 260, to: 620, volume: 0.25, time: 0.25 }); },
  clunk: function () { blip({ freq: 300, volume: 0.6, time: 0.15 }); blip({ tone: 'square', from: 120, to: 80, volume: 0.12, time: 0.1 }); },
  land: function () { blip({ filter: 'bandpass', freq: 1800, volume: 0.5, time: 0.25 }); blip({ freq: 200, volume: 0.6, time: 0.3 }); },
  beep: function () { blip({ tone: 'square', from: 950, volume: 0.08, time: 0.15 }); },
  crash: function (splash) {
    if (splash) {
      blip({ filter: 'highpass', freq: 700, volume: 0.9, time: 1.6 });
      blip({ freq: 400, volume: 0.8, time: 1.0 });
    } else {
      blip({ freq: 500, volume: 1.0, time: 2.2 });                       // The big BOOM
      blip({ tone: 'sine', from: 90, to: 30, volume: 0.9, time: 1.2 });  // Deep thump
      blip({ filter: 'highpass', freq: 2000, volume: 0.3, time: 0.4 });  // Crackle
    }
  }
};

// Every frame: make the engine and wind match what's happening.
let beepTimer = 0;
function updateSound(dt) {
  if (!audio) return;
  if (mode === 'fly') {
    const t = jet.throttle, fast = Math.min(1, jet.speed / 300);
    const inside = jet.view === 'cockpit' ? 0.6 : 1;  // Sounds a bit muffled inside the cockpit
    slide(snd.roar.gain.gain, 0.22 + 0.4 * t);
    slide(snd.roar.filter.frequency, (250 + 1500 * t) * inside);
    slide(snd.rumble.gain.gain, 0.10 + 0.10 * t);
    slide(snd.rumble.source.frequency, 55 + 70 * t);
    slide(snd.whine.gain.gain, 0.012 + 0.02 * t);
    slide(snd.whine.source.frequency, 1700 + 2000 * t);
    slide(snd.burner.gain.gain, burnerOn() ? 0.7 : 0);
    slide(snd.wind.gain.gain, 0.4 * fast * inside);
    slide(snd.wind.filter.frequency, 500 + 1500 * fast);

    // Warning beeps when stalling or about to hit the ground
    const g = jetParts.group.position;
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(jetParts.group.quaternion);
    const aboveGround = g.y - jetGearHeight - Math.max(0, groundHeight(g.x, g.z));
    const danger = !jet.onGround && (jet.speed < stallSpeed || (aboveGround < 150 && nose.y * jet.speed < -15));
    beepTimer -= dt;
    if (danger && beepTimer <= 0) { sfx.beep(); beepTimer = 0.6; }
  } else {
    // Walking (or crashed): engine off, just a gentle breeze
    slide(snd.roar.gain.gain, 0);
    slide(snd.rumble.gain.gain, 0);
    slide(snd.whine.gain.gain, 0);
    slide(snd.burner.gain.gain, 0);
    slide(snd.wind.gain.gain, mode === 'walk' ? 0.04 : 0);
    slide(snd.wind.filter.frequency, 400);
  }
}

// ===================================================================================
// 10. THE HUD: green flying information on the glass, like a real fighter jet
// ===================================================================================
const hud = document.getElementById('hud');
const ctx = hud.getContext('2d');
function sizeHud() {
  const r = Math.min(window.devicePixelRatio, 2);
  hud.width = window.innerWidth * r;
  hud.height = window.innerHeight * r;
}
sizeHud();

function drawHud() {
  ctx.clearRect(0, 0, hud.width, hud.height);
  if (mode !== 'fly') return;
  const W = hud.width, H = hud.height, u = Math.min(W, H) / 400; // "u" = a size unit that fits any screen
  const g = jetParts.group;
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
  const rightWing = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
  const pitchDeg = Math.asin(Math.max(-1, Math.min(1, nose.y))) * 180 / Math.PI;
  const bank = Math.atan2(-rightWing.y, up.y);
  const altitude = Math.round(g.position.y - jetGearHeight);
  const kmh = Math.round(jet.speed * 3.6);
  let headingDeg = Math.round(Math.atan2(nose.x, -nose.z) * 180 / Math.PI);
  if (headingDeg < 0) headingDeg += 360;

  ctx.strokeStyle = ctx.fillStyle = 'rgba(90,255,130,0.92)';
  ctx.lineWidth = Math.max(1.5, u * 0.7);
  ctx.font = 'bold ' + Math.round(u * 9) + 'px monospace';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = u * 2;

  const cx = W / 2, cy = H / 2;

  if (jet.view === 'cockpit') {
    // The pitch ladder: lines that show where the horizon is, every 10 degrees
    const pxPerDeg = H / camera.fov;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - u * 110, cy - u * 120, u * 220, u * 220);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(-bank);
    for (let a = -80; a <= 80; a += 10) {
      const y = (pitchDeg - a) * pxPerDeg;
      if (Math.abs(y) > u * 160) continue;
      const half = a === 0 ? u * 100 : u * 40;
      ctx.setLineDash(a < 0 ? [u * 5, u * 4] : []);
      ctx.beginPath();
      ctx.moveTo(-half, y); ctx.lineTo(-u * 14, y);
      ctx.moveTo(u * 14, y); ctx.lineTo(half, y);
      ctx.stroke();
      if (a !== 0) { ctx.textAlign = 'left'; ctx.fillText(String(a), half + u * 4, y); }
    }
    ctx.restore();
    ctx.setLineDash([]);

    // The little jet symbol in the middle
    ctx.beginPath();
    ctx.arc(cx, cy, u * 5, 0, Math.PI * 2);
    ctx.moveTo(cx - u * 18, cy); ctx.lineTo(cx - u * 5, cy);
    ctx.moveTo(cx + u * 5, cy); ctx.lineTo(cx + u * 18, cy);
    ctx.moveTo(cx, cy - u * 5); ctx.lineTo(cx, cy - u * 11);
    ctx.stroke();
  }

  // Speed on the left, height on the right, compass at the top
  ctx.textAlign = 'center';
  ctx.strokeRect(cx - u * 150, cy - u * 9, u * 62, u * 18);
  ctx.fillText(kmh + '', cx - u * 119, cy);
  ctx.fillText('KM/H', cx - u * 119, cy + u * 16);
  ctx.strokeRect(cx + u * 88, cy - u * 9, u * 62, u * 18);
  ctx.fillText(altitude + '', cx + u * 119, cy);
  ctx.fillText('ALT M', cx + u * 119, cy + u * 16);
  ctx.fillText(String(headingDeg).padStart(3, '0') + '°', cx, cy - u * 140);

  // Engine power
  ctx.textAlign = 'left';
  ctx.fillText('PWR ' + Math.round(jet.throttle * 100) + '%' + (burnerOn() ? '  BURNER' : ''), cx - u * 150, cy + u * 40);

  // Warnings
  ctx.textAlign = 'center';
  const flash = Math.floor(performance.now() / 300) % 2 === 0;
  const aboveGround = g.position.y - jetGearHeight - Math.max(0, groundHeight(g.position.x, g.position.z));
  if (!jet.onGround && jet.speed < stallSpeed && flash) {
    ctx.fillStyle = 'rgba(255,80,60,0.95)';
    ctx.fillText('STALL - NOSE DOWN!', cx, cy + u * 60);
  } else if (!jet.onGround && aboveGround < 150 && nose.y * jet.speed < -15 && flash) {
    ctx.fillStyle = 'rgba(255,80,60,0.95)';
    ctx.fillText('PULL UP!', cx, cy + u * 60);
  }

  // Update the throttle slider on screen
  throttleFill.style.height = (jet.throttle * 100) + '%';
  throttleLabel.textContent = Math.round(jet.throttle * 100) + '%';
}

// ===================================================================================
// 11. THE GAME LOOP: runs about 60 times every second
// ===================================================================================
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); // Seconds since the last frame
  last = now;

  if (mode === 'walk') updateWalking(dt);
  else if (mode === 'fly') updateFlying(dt);
  else updateCrash(dt);

  // Show only the buttons you can use right now
  throttleBox.classList.toggle('hidden', mode !== 'fly');
  viewBtn.classList.toggle('hidden', mode !== 'fly');
  jumpBtn.classList.toggle('hidden', mode !== 'walk');
  actionBtn.classList.toggle('hidden', !actionReady);
  actionBtn.textContent = actionReady === 'in' ? 'Get in ✈️' : 'Get out 🚶';

  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) message.textContent = '';
  }

  updateSound(dt);
  renderer.render(scene, camera);
  drawHud();
  requestAnimationFrame(frame);
}

// Keep everything the right size when the screen turns or the window changes
window.addEventListener('resize', function () {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  sizeHud();
});

camera.position.set(-13 + Math.sin(me.heading) * 7, runwayHeight + 3.2, 767 + Math.cos(me.heading) * 7);
requestAnimationFrame(frame);
