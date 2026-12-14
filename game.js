// JET ISLAND - a 3D island where you can walk around, climb into an F-16, and fly it from the cockpit.
// Made with three.js (the "THREE" library loaded in index.html).

// ===================================================================================
// 1. SETTINGS - change these numbers to change how the game feels
// ===================================================================================
const walkSpeed = 4.5;        // Walking speed (meters per second)
const runSpeed = 10;          // Running speed (hold Shift, or push the joystick all the way)
const runwayHeight = 12;      // How high the runway is above the sea (meters)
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
const lagoon = { x: -450, z: 560, inner: 110, outer: 200, depth: -9 };   // Water in the middle, sloping up to sand and grass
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
  const flatLand = h + (runwayHeight - h) * flat;
  // A sheltered lagoon (a harbor) near the hangar, with a sandy beach, for the patrol boat
  const bowl = 1 - smoothstep(lagoon.inner, lagoon.outer, Math.hypot(x - lagoon.x, z - lagoon.z));
  return flatLand + (lagoon.depth - flatLand) * bowl;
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

// The aircraft carrier floats out at sea. Its deck is flat and counts as "ground", so you can land and walk on it.
const carrier = { x: -840, z: 2000, halfLength: 160, halfWidth: 35, deck: 18, towerHeight: 20 };
// How high the carrier is at a spot (x, z), or null if the spot is not on the carrier.
function carrierHeight(x, z) {
  const dx = x - carrier.x, dz = z - carrier.z;
  if (Math.abs(dz) > carrier.halfLength || Math.abs(dx) > carrier.halfWidth) return null;
  if (dx > 22 && dz > -5 && dz < 25) return carrier.deck + carrier.towerHeight;   // The control tower is solid
  return carrier.deck;
}

// Find the ground height anywhere, by blending the 4 nearest grid corners.
function groundHeight(x, z) {
  const onShip = carrierHeight(x, z);
  if (onShip !== null) return onShip;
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

// A hangar (a big building with a round roof). The big door faces the runway, and you can walk inside!
const hangarX = -135, hangarZ = 520;           // The middle of the hangar
const hangarFront = hangarX + 30, hangarBack = hangarX - 30, hangarHalfWidth = 22, hangarDoorHalf = 15;
const hangarMat = new THREE.MeshLambertMaterial({ color: 0x9aa1a6, side: THREE.DoubleSide });

// The end walls: a rectangle with a half-circle on top. The front one has a big doorway cut out.
function hangarEnd(x, withDoor) {
  const shape = new THREE.Shape();
  shape.moveTo(-hangarHalfWidth, 0);
  shape.lineTo(hangarHalfWidth, 0);
  shape.lineTo(hangarHalfWidth, 8);
  shape.absarc(0, 8, hangarHalfWidth, 0, Math.PI, false);
  shape.lineTo(-hangarHalfWidth, 0);
  if (withDoor) {
    const hole = new THREE.Path();
    hole.moveTo(-hangarDoorHalf, 0); hole.lineTo(-hangarDoorHalf, 18); hole.lineTo(hangarDoorHalf, 18); hole.lineTo(hangarDoorHalf, 0);
    shape.holes.push(hole);
  }
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), hangarMat);
  wall.rotation.y = Math.PI / 2;
  wall.position.set(x, runwayHeight, hangarZ);
  scene.add(wall);
}
hangarEnd(hangarFront, true);
hangarEnd(hangarBack, false);
[-1, 1].forEach(function (side) {                                               // the long side walls
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(60, 8), hangarMat);
  wall.position.set(hangarX, runwayHeight + 4, hangarZ + side * hangarHalfWidth);
  scene.add(wall);
});
const roof = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 60, 24, 1, true, 0, Math.PI),
  new THREE.MeshLambertMaterial({ color: 0x8c949a, side: THREE.DoubleSide }));
roof.rotation.z = Math.PI / 2;                                                  // Lay the half-tube on its side
roof.position.set(hangarX, runwayHeight + 8, hangarZ);
scene.add(roof);
flatPaint(59, 43, 0x6a6d70, hangarX, hangarZ, runwayHeight + 0.06);            // smooth concrete floor
flatPaint(14, 14, 0xd9b030, hangarX - 2, hangarZ, runwayHeight + 0.08);        // yellow display spot
const hangarLight = new THREE.PointLight(0xfff2dd, 0.8, 60);                    // lights inside
hangarLight.position.set(hangarX, runwayHeight + 20, hangarZ);
scene.add(hangarLight);

// Are you inside the hangar?
function inHangar(x, z) {
  return x > hangarBack + 0.6 && x < hangarFront && Math.abs(z - hangarZ) < hangarHalfWidth - 0.6;
}
// Walls stop you, except at the big doorway.
function hangarBlocks(oldX, oldZ, newX, newZ) {
  if (inHangar(oldX, oldZ) === inHangar(newX, newZ)) return false;    // Not going through a wall
  const atDoor = Math.abs(newZ - hangarZ) < hangarDoorHalf - 0.5 && Math.max(oldX, newX) > hangarFront - 1.5;
  return !atDoor;
}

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
// 3b. THE AIRCRAFT CARRIER (a big ship with a flat deck you can land on)
// ===================================================================================
(function buildCarrier() {
  const D = carrier.deck, cx = carrier.x, cz = carrier.z;
  const navy = paint(0x7c8388), deckGrey = paint(0x4b5156), towerGrey = paint(0x8a9096), dark = paint(0x2a2d30);
  // The hull under the deck: pointy at the front (the front points south, +Z), square at the back
  const hull = flatPart(mirrorOutline([[0, 165], [10, 145], [18, 110], [22, 60], [22, -150], [16, -162], [0, -162]]), D - 2 + 8, navy);
  hull.position.set(cx, -8, cz);
  scene.add(hull);
  // The flat deck on top (wider than the hull, like a real carrier)
  const slab = new THREE.Mesh(new THREE.BoxGeometry(carrier.halfWidth * 2, 2, carrier.halfLength * 2), deckGrey);
  slab.position.set(cx, D - 1, cz);
  scene.add(slab);
  // Paint on the deck: edge lines, a dashed middle line, and a landing circle with an H for helicopters
  const paintY = D + 0.06;
  [-1, 1].forEach(function (side) { flatPaint(0.8, 300, 0xe8d44a, cx + side * 32.5, cz, paintY); });
  for (let z = -140; z <= 140; z += 24) flatPaint(0.7, 12, 0xffffff, cx - 4, cz + z, paintY);
  const pad = new THREE.Mesh(new THREE.RingGeometry(8, 9.2, 40), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(cx - 16, paintY, cz + 105);
  scene.add(pad);
  flatPaint(1.3, 10, 0xffffff, cx - 19, cz + 105, paintY);
  flatPaint(1.3, 10, 0xffffff, cx - 13, cz + 105, paintY);
  flatPaint(6, 1.3, 0xffffff, cx - 16, cz + 105, paintY);
  // The control tower, with a bridge, a mast and a radar
  const base = box(12, carrier.towerHeight - 4, 30, 0x8a9096, cx + 28.5, D + (carrier.towerHeight - 4) / 2, cz + 10);
  const bridge = box(14, 4, 24, 0x8a9096, cx + 27.5, D + carrier.towerHeight - 2, cz + 10);
  const windows = box(14.2, 1.4, 22, 0x1d2b36, cx + 27.5, D + carrier.towerHeight - 2, cz + 10);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 14, 8), dark);
  mast.position.set(cx + 28.5, D + carrier.towerHeight + 7, cz + 14);
  scene.add(mast);
  const radar = new THREE.Mesh(new THREE.BoxGeometry(0.6, 3, 9), dark);
  radar.position.set(cx + 28.5, D + carrier.towerHeight + 12, cz + 8);
  scene.add(radar);
  // Two lifts (big square hatches in the deck)
  flatPaint(14, 20, 0x3a3f44, cx + 2, cz - 70, paintY);
  flatPaint(14, 20, 0x3a3f44, cx + 2, cz + 55, paintY);
})();

// ===================================================================================
// 4. YOU! (the person)
// ===================================================================================
// Built from blocks, just like in the old flat game: blue shirt, grey trousers.
function buildPerson(shirtColor) {
  const skin = new THREE.MeshLambertMaterial({ color: 0xffcc99 });
  const shirt = new THREE.MeshLambertMaterial({ color: shirtColor || 0x3366ff });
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
  return { group: group, legL: legL, legR: legR, armL: armL, armR: armR, shirt: shirt };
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

  addCockpit(group, new THREE.Vector3(0, 0.9, -2.95));

  return { group: group, flame: flame, gear: gear, canopy: canopy };
}


// Inside every cockpit: a dashboard with glowing screens and dials, and the cockpit sides.
// "eye" is where the pilot's eyes are, and everything is placed in front of that.
function addCockpit(group, eye, wide) {
  const w = wide || 1;
  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.95 * w, 0.32, 0.2), new THREE.MeshLambertMaterial({ color: 0x2a2d30 }));
  dash.position.set(eye.x, eye.y - 0.38, eye.z - 0.8);
  group.add(dash);
  [[-0.27, 0x2a9a4a], [0.27, 0x2a6ab0]].forEach(function (s) {   // two screens
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.18), new THREE.MeshBasicMaterial({ color: s[1] }));
    screen.position.set(eye.x + s[0] * w, eye.y - 0.37, eye.z - 0.69);
    group.add(screen);
  });
  [-0.06, 0.06].forEach(function (x) {                             // two round dials
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.045, 16), new THREE.MeshBasicMaterial({ color: 0xdddddd }));
    dial.position.set(eye.x + x, eye.y - 0.32, eye.z - 0.69);
    group.add(dial);
  });
  [-1, 1].forEach(function (side) {                                // the sides of the cockpit
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 2.2), new THREE.MeshLambertMaterial({ color: 0x3a3f44 }));
    rail.position.set(eye.x + side * 0.5 * w, eye.y - 0.28, eye.z + 0.05);
    group.add(rail);
  });
}

// A simple set of wheels. Each wheel is [sideways, forward]; "drop" is how far below the middle they reach.
function addWheels(group, spots, drop, size) {
  const gear = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x5c646a, roughness: 0.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  spots.forEach(function (w) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * size, 0.07 * size, drop - 0.3 * size, 6), metal);
    strut.position.set(w[0], -(drop - 0.3 * size) / 2, w[1]);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * size, 0.3 * size, 0.22 * size, 12), rubber);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(w[0], -drop + 0.3 * size, w[1]);
    gear.add(strut, wheel);
  });
  group.add(gear);
  return gear;
}

// Spin an outline into a round body (forward = -Z). Each point is [radius, forward].
// The body is only painted on the outside, so when you sit inside it you can still see out.
function roundBody(points, material, segments) {
  const sorted = points.slice().sort(function (a, b) { return a[1] - b[1]; });
  const geo = new THREE.LatheGeometry(sorted.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), segments || 16);
  geo.rotateX(-Math.PI / 2);
  const outsideOnly = material.clone();
  outsideOnly.side = THREE.FrontSide;
  return new THREE.Mesh(geo, outsideOnly);
}

// Mirror half an outline (the left side) to make the whole thing. Points are [sideways, back].
function mirrorOutline(half) {
  const other = half.slice(1, -1).reverse().map(function (p) { return [-p[0], p[1]]; });
  return half.concat(other).map(function (p) { return [p[0], -p[1]]; });
}

// A flat shape seen from above, made thick (forward = -Z). Each point is [sideways, forward].
function flatPart(points, thickness, material) {
  const shape = new THREE.Shape();
  points.forEach(function (p, i) { if (i === 0) shape.moveTo(p[0], p[1]); else shape.lineTo(p[0], p[1]); });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

// A fin standing up (forward = -Z). Each point is [forward, up].
function finPart(points, thickness, material) {
  const shape = new THREE.Shape();
  points.forEach(function (p, i) { if (i === 0) shape.moveTo(p[0], p[1]); else shape.lineTo(p[0], p[1]); });
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-thickness / 2, 0, 0);
  return new THREE.Mesh(geo, material);
}

function paint(color, shiny) {
  return new THREE.MeshStandardMaterial({ color: color, roughness: shiny ? 0.35 : 0.6, metalness: 0.25, flatShading: true, side: THREE.DoubleSide });
}

// ---- A small propeller plane, with the wing on top (a bit like the planes people learn to fly in) ----
function buildPropPlane() {
  const group = new THREE.Group();
  const red = paint(0xd8342c), white = paint(0xf2f2f2), dark = paint(0x222222);
  group.add(roundBody([[0, -4.0], [0.4, -3.7], [0.62, -2.8], [0.68, -1.0], [0.6, 0.6], [0.35, 2.6], [0.16, 4.2], [0, 4.3]].map(function (p) { return [p[0], -p[1]]; }), white));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.18, 5.5), red);
  stripe.position.set(0, -0.05, 0.6);
  group.add(stripe);
  const windows = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.5, 1.8), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.6 }));
  windows.position.set(0, 0.32, -1.3);
  group.add(windows);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.16, 1.5), red);   // wing on top
  wing.position.set(0, 0.75, -1.0);
  group.add(wing);
  [-1, 1].forEach(function (side) {                                        // wing struts
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 6), dark);
    strut.position.set(side * 1.6, 0.05, -0.9);
    strut.rotation.z = side * 1.05;
    group.add(strut);
  });
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 0.9), red);
  tail.position.set(0, 0.1, 3.7);
  group.add(tail);
  group.add(finPart([[3.0, 0.1], [4.3, 0.1], [4.3, 1.5], [3.8, 1.5]].map(function (p) { return [-p[0], p[1]]; }), 0.1, red));
  // The propeller: it spins when the engine runs!
  const prop = new THREE.Group();
  prop.position.set(0, 0, -4.05);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 12), dark);
  spinner.rotation.x = -Math.PI / 2;
  prop.add(spinner);
  [0, Math.PI].forEach(function (a) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.04), dark);
    blade.position.y = 0.45;
    const holder = new THREE.Group();
    holder.rotation.z = a;
    holder.add(blade);
    prop.add(holder);
  });
  group.add(prop);
  const gear = addWheels(group, [[0, -2.8], [-1.1, 0.0], [1.1, 0.0]], 1.25, 0.8);
  addCockpit(group, new THREE.Vector3(0, 0.42, -1.25), 1.1);
  return { group: group, gear: gear, prop: prop, canopy: windows };
}

// ---- An F-18 Hornet: a navy fighter with two engines and two tail fins that lean outward ----
function buildF18() {
  const group = new THREE.Group();
  const grey = paint(0x8a949c), darkGrey = paint(0x5c646a), white = paint(0xe8e8e8), black = paint(0x1c1c1c);
  // The round body (spun from an outline, like the F-16's)
  const profile = [[0, 8.5], [0.3, 7.5], [0.6, 6.0], [0.85, 4.5], [1.0, 3.0], [1.05, 0], [1.0, -3.0], [0.9, -6.0], [0.8, -8.0]]
    .map(function (p) { return new THREE.Vector2(p[0], p[1]); });
  const bodyGeo = new THREE.LatheGeometry(profile, 14);
  bodyGeo.rotateX(-Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, grey);
  body.scale.set(1.25, 0.75, 1);
  group.add(body);
  // The wings: the front edge starts thin near the cockpit and sweeps out to the tips
  const wings = flatPart(mirrorOutline([[0, -6.0], [1.3, -3.2], [1.9, -1.2], [6.2, 1.6], [6.2, 2.8], [1.6, 4.2], [0, 4.2]]), 0.2, grey);
  wings.position.y = -0.2;
  group.add(wings);
  // The small back wings
  const stabs = flatPart(mirrorOutline([[0, 5.2], [3.5, 6.6], [3.5, 7.5], [0, 7.5]]), 0.14, grey);
  stabs.position.y = -0.1;
  group.add(stabs);
  // Two tail fins, leaning outward
  [-1, 1].forEach(function (side) {
    const fin = finPart([[-3.8, 0], [-7.2, 0], [-7.4, 3.2], [-6.0, 3.2]], 0.12, grey);
    fin.position.set(side * 1.3, 0.4, 0);
    fin.rotation.z = -side * 0.4;
    group.add(fin);
  });
  // Two air intakes beside the cockpit
  [-1, 1].forEach(function (side) {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 2.6), darkGrey);
    intake.position.set(side * 1.15, -0.25, -1.6);
    group.add(intake);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.05), black);
    hole.position.set(side * 1.15, -0.25, -2.92);
    group.add(hole);
  });
  // Two engine nozzles at the back, with fire coming out of both
  [-0.6, 0.6].forEach(function (x) {
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.1, 14, 1, true), darkGrey);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(x, 0, 8.2);
    group.add(nozzle);
  });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = new THREE.Group();     // Turned to point backward, like the other planes' flames
  [-0.6, 0.6].forEach(function (x) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.38, 3.6, 12, 1, true), flameMat);
    cone.geometry.translate(0, -1.8, 0);
    cone.position.x = x;
    flame.add(cone);
  });
  flame.material = flameMat;
  flame.rotation.x = -Math.PI / 2;
  flame.position.z = 8.7;
  group.add(flame);
  // Missiles on the wingtips
  [-1, 1].forEach(function (side) {
    const missile = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.0, 8), white);
    missile.rotation.x = Math.PI / 2;
    missile.position.set(side * 6.4, -0.05, 0.6);
    group.add(missile);
  });
  // The bubble canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12),
    new THREE.MeshStandardMaterial({ color: 0x6b5a2a, roughness: 0.15, metalness: 0.7, transparent: true, opacity: 0.75 }));
  canopy.scale.set(1.1, 0.85, 2.8);
  canopy.position.set(0, 0.6, -3.5);
  group.add(canopy);
  const gear = addWheels(group, [[0, -5.0], [-1.5, 1.0], [1.5, 1.0]], 1.7, 1);
  addCockpit(group, new THREE.Vector3(0, 0.95, -3.3));
  return { group: group, gear: gear, flame: flame, canopy: canopy };
}

// ---- A C-17: a giant gray cargo plane with four engines, a wing on top, and a tall T-shaped tail ----
function buildC17() {
  const group = new THREE.Group();
  const grey = paint(0x8d969c), darkGrey = paint(0x5c646a), dark = paint(0x2a2a2a);
  // The fat round body (nose is -Z)
  group.add(roundBody([[0, -21], [1.1, -20.4], [1.9, -19], [2.4, -16], [2.6, -12], [2.6, 10], [2.3, 14], [1.5, 18], [0.5, 21]]
    .map(function (p) { return [p[0], -p[1]]; }), grey, 20));
  const windows = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 1.6), dark);   // cockpit windows
  windows.position.set(0, 1.75, -17.5);
  windows.rotation.x = 0.35;
  group.add(windows);
  // The wing sits on top of the body (a "high wing"), and sweeps back a little
  const wings = flatPart(mirrorOutline([[0, -4], [16, 3.5], [16, 6.5], [0, 7]]), 0.45, grey);
  wings.position.y = 1.2;
  group.add(wings);
  [-1, 1].forEach(function (side) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 1.8), grey);     // little upturned wingtips
    tip.position.set(side * 16.4, 2.4, 5.0);
    group.add(tip);
  });
  // Four big engines under the wings
  [[-9.5, 1.0], [-4.5, -1.4], [4.5, -1.4], [9.5, 1.0]].forEach(function (e) {
    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.85, 4.0, 16, 1, true), darkGrey);
    engine.rotation.x = Math.PI / 2;
    engine.position.set(e[0], 0.1, e[1]);
    group.add(engine);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), dark);
    fan.position.set(e[0], 0.1, e[1] - 2.02);
    fan.rotation.y = Math.PI;
    group.add(fan);
  });
  // The tall T-shaped tail: a big fin with small wings on top
  group.add(finPart([[-11, 1.5], [-20, 1.5], [-21.2, 10.5], [-18, 10.5]], 0.4, grey));
  const stabs = flatPart(mirrorOutline([[0, 17.5], [7.5, 20], [7.5, 21.5], [0, 21.5]]), 0.3, grey);
  stabs.position.y = 10.2;
  group.add(stabs);
  // Bumps on the sides of the body, where the wheels fold away
  [-1, 1].forEach(function (side) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.5, 8), darkGrey);
    bump.position.set(side * 2.5, -1.8, 4);
    group.add(bump);
  });
  const gear = addWheels(group, [[0, -13], [-2.6, 3], [2.6, 3], [-2.6, 5.5], [2.6, 5.5]], 4.2, 1.8);
  addCockpit(group, new THREE.Vector3(0, 1.6, -16.8), 1.6);
  return { group: group, gear: gear, canopy: windows };
}

// ---- An Abrams tank: a heavy green tank with a round turret and a long gun. You DRIVE it on the ground. ----
function buildTank() {
  const group = new THREE.Group();
  const green = paint(0x5b6b3c), darkGreen = paint(0x3d4a29), metal = paint(0x4a4f52), black = paint(0x1c1c1c), grey = paint(0x6d7378);
  // The hull (the big body): a side outline that is pulled out wide. The front slopes up and back.
  group.add(finPart([[-3.8, -0.3], [3.2, -0.3], [3.9, 0.2], [2.4, 0.85], [-3.8, 0.85]], 3.0, green));
  // The two tracks (the belts it drives on), with round ends and wheels
  [-1, 1].forEach(function (side) {
    const track = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 7.6), black);
    track.position.set(side * 1.7, -0.5, 0);
    group.add(track);
    [-3.8, 3.8].forEach(function (z) {
      const end = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 14), black);
      end.rotation.z = Math.PI / 2;
      end.position.set(side * 1.7, -0.5, z);
      group.add(end);
    });
    for (let k = 0; k < 6; k++) {                                             // six road wheels
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.12, 12), grey);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 2.18, -0.55, -3.0 + k * 1.2);
      group.add(wheel);
    }
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 6.6), darkGreen);   // side armor
    skirt.position.set(side * 2.1, -0.1, 0.3);
    group.add(skirt);
  });
  // The engine grille at the back
  const grille = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 1.7), black);
  grille.position.set(0, 0.88, 2.4);
  group.add(grille);
  // The turret (the round part that holds the gun)
  const turret = finPart([[-2.4, 0.85], [2.4, 0.85], [2.8, 1.15], [2.0, 1.75], [-1.6, 1.8], [-2.6, 1.4]], 2.7, green);
  turret.position.z = 0.3;
  group.add(turret);
  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.75, 0.5), darkGreen);       // where the gun comes out
  mantlet.position.set(0, 1.35, -2.7);
  group.add(mantlet);
  // The long gun
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 5.0, 12), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.35, -5.0);
  group.add(barrel);
  const extractor = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.8, 10), metal);
  extractor.rotation.x = Math.PI / 2;
  extractor.position.set(0, 1.35, -5.8);
  group.add(extractor);
  // Hatches, a little machine gun, and an antenna
  [[0.7, 0.8], [-0.7, 1.0]].forEach(function (h) {
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 12), darkGreen);
    hatch.position.set(h[0], 1.85, h[1]);
    group.add(hatch);
  });
  const mg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.0), black);
  mg.position.set(0.7, 2.05, 0.4);
  group.add(mg);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6), black);
  antenna.position.set(-1.1, 3.0, 1.9);
  group.add(antenna);
  // Headlights
  [-1, 1].forEach(function (side) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.1), new THREE.MeshBasicMaterial({ color: 0xfff2a0 }));
    light.position.set(side * 1.2, 0.3, -3.85);
    group.add(light);
  });
  return { group: group, gear: new THREE.Group(), canopy: turret };
}

// ---- A UH-60 Black Hawk helicopter: dark green-black, with a big spinning rotor on top ----
function buildBlackHawk() {
  const group = new THREE.Group();
  const fuselage = new THREE.Group();     // The cabin part. It is hidden when you look out from inside the cockpit.
  group.add(fuselage);
  const body = paint(0x2b3027), dark = paint(0x16191a);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.1, metalness: 0.7, side: THREE.DoubleSide });
  function blob(sx, sy, sz, x, y, z, mat) {   // A squashed ball: the soft round parts of the helicopter
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    fuselage.add(m);
  }
  blob(1.4, 1.3, 3.6, 0, 0, 0, body);          // the cabin
  blob(1.15, 1.0, 1.7, 0, -0.15, -3.3, body);  // the nose
  blob(1.1, 0.7, 2.4, 0, 1.15, 0.6, body);     // the engines on the roof
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 0.08), glass);
  windshield.position.set(0, 0.62, -4.15);
  windshield.rotation.x = 0.7;
  fuselage.add(windshield);
  [-1, 1].forEach(function (side) {            // Side windows
    [[-2.2, 1.0], [0.4, 1.3]].forEach(function (w) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, w[1]), glass);
      win.position.set(side * 1.22, 0.35, w[0]);
      fuselage.add(win);
    });
  });
  // The long tail, with a tall fin and small back wings
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, 6.2, 12), body);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 0.45, 5.7);
  group.add(boom);
  group.add(finPart([[-6.4, 0.5], [-8.8, 0.5], [-9.2, 2.9], [-8.0, 2.9]], 0.16, body));
  const stabs = flatPart(mirrorOutline([[0, 7.2], [1.9, 7.9], [1.9, 8.6], [0, 8.6]]), 0.1, body);
  stabs.position.y = 0.55;
  group.add(stabs);
  // The big rotor on top: four long blades that spin
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.9, 10), dark);
  mast.position.set(0, 2.05, -0.2);
  group.add(mast);
  const rotor = new THREE.Group();
  rotor.position.set(0, 2.5, -0.2);
  rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10), dark));
  for (let k = 0; k < 4; k++) {
    const holder = new THREE.Group();
    holder.rotation.y = k * Math.PI / 2;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.05, 0.5), dark);
    blade.position.x = 3.7;
    holder.add(blade);
    rotor.add(holder);
  }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(7.2, 32),             // A see-through blur when it spins fast
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2;
  rotor.add(disc);
  group.add(rotor);
  // The little rotor on the tail
  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.32, 2.2, 8.95);
  for (let k = 0; k < 2; k++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.0, 0.12), dark);
    blade.rotation.x = k * Math.PI / 2;
    tailRotor.add(blade);
  }
  group.add(tailRotor);
  const gear = addWheels(group, [[-1.5, 0.9], [1.5, 0.9], [0, 7.9]], 1.9, 1.0);
  addCockpit(group, new THREE.Vector3(0, 0.9, -3.0), 1.3);
  return { group: group, gear: gear, canopy: fuselage, rotor: rotor, tailRotor: tailRotor, disc: disc };
}

// ---- A patrol boat: a fast gray boat with a cabin, a radar and a machine gun on the front. You DRIVE it on the water. ----
function buildPatrolBoat() {
  const group = new THREE.Group();
  const hullGrey = paint(0x6f7a80), deckGrey = paint(0x9aa1a6), cabinGrey = paint(0x818a90), dark = paint(0x1c1c1c);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.1, metalness: 0.7, side: THREE.DoubleSide });
  // The hull: pointy at the front, flat at the back. It sits low, so part of it is under the water.
  const hull = flatPart(mirrorOutline([[0, -7.2], [1.0, -5.6], [2.0, -2.5], [2.1, 2.0], [1.9, 6.6], [0, 6.6]]), 1.6, hullGrey);
  hull.position.y = -1.1;
  group.add(hull);
  const deck = flatPart(mirrorOutline([[0, -7.0], [0.9, -5.5], [1.85, -2.5], [1.95, 2.0], [1.75, 6.4], [0, 6.4]]), 0.1, deckGrey);
  deck.position.y = 0.5;
  group.add(deck);
  // The cabin, with windows
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.4, 4.2), cabinGrey);
  cabin.position.set(0, 1.3, 1.4);
  group.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.12, 4.5), dark);
  roof.position.set(0, 2.05, 1.4);
  group.add(roof);
  const front = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.06), glass);
  front.position.set(0, 1.6, -0.72);
  group.add(front);
  [-1, 1].forEach(function (side) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 2.6), glass);
    win.position.set(side * 1.52, 1.6, 1.2);
    group.add(win);
  });
  // A mast with a spinning radar
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 8), dark);
  mast.position.set(0, 3.2, 2.2);
  group.add(mast);
  const radar = new THREE.Group();
  radar.position.set(0, 4.4, 2.2);
  radar.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.3), dark));
  group.add(radar);
  // The machine gun on the front
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 0.6, 10), dark);
  stand.position.set(0, 0.85, -3.9);
  group.add(stand);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.9), cabinGrey);
  housing.position.set(0, 1.3, -4.0);
  group.add(housing);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 8), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 1.3, -5.2);
  group.add(barrel);
  // Two engines at the back
  [-0.8, 0.8].forEach(function (x) {
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), dark);
    engine.position.set(x, 0.1, 6.85);
    group.add(engine);
  });
  // The white foamy wake behind the boat. It gets longer when you go faster.
  const wakeShape = new THREE.Shape();
  wakeShape.moveTo(-1.6, 0); wakeShape.lineTo(1.6, 0); wakeShape.lineTo(5.5, -26); wakeShape.lineTo(-5.5, -26);
  const wakeGeo = new THREE.ShapeGeometry(wakeShape);
  wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
  wake.position.set(0, -0.3, 6.6);
  wake.visible = false;
  group.add(wake);
  return { group: group, gear: new THREE.Group(), canopy: cabin, wake: wake, radar: radar };
}

// ---- All the planes you can choose in the hangar, and how each one flies ----
// thrust = engine power, burner = extra afterburner power (0 = none), drag = how much the air slows it,
// takeoff / stall = speeds in meters per second, pitch / roll / turn = how quickly it moves,
// wheels = how high its middle is above the ground, eye = where you sit, chase = where the outside camera goes,
// reach = how close you must be to get in, sound = what the engine sounds like.
const PLANES = {
  f16: {
    name: 'F-16 Fighter', icon: '✈️', about: 'Fast and nimble',
    build: buildJet, thrust: 8, burner: 5, drag: 0.000151, takeoff: 65, stall: 55,
    pitch: 1.0, roll: 2.2, turn: 0.65, wheels: 1.7, eye: [0, 0.9, -2.95], chase: [0, 4.5, 22],
    length: 16, reach: 12, bump: 3.5, sound: 'jet'
  },
  prop: {
    name: 'Propeller Plane', icon: '🛩️', about: 'Slow and easy - great for learning',
    build: buildPropPlane, thrust: 4, burner: 0, drag: 0.0008, takeoff: 30, stall: 22,
    pitch: 0.9, roll: 1.6, turn: 0.8, wheels: 1.25, eye: [0, 0.42, -1.25], chase: [0, 3.2, 14],
    length: 9, reach: 9, bump: 3, sound: 'prop'
  },
  f18: {
    name: 'F-18 Hornet', icon: '🦅', about: 'Quick and strong',
    build: buildF18, thrust: 8.5, burner: 5, drag: 0.000145, takeoff: 62, stall: 52,
    pitch: 1.1, roll: 2.4, turn: 0.7, wheels: 1.7, eye: [0, 0.95, -3.3], chase: [0, 4.5, 23],
    length: 17, reach: 12, bump: 3.5, sound: 'jet'
  },
  c17: {
    name: 'C-17 Cargo', icon: '🛬', about: 'Giant cargo plane',
    build: buildC17, thrust: 5, burner: 0, drag: 0.00009, takeoff: 70, stall: 58,
    pitch: 0.5, roll: 0.8, turn: 0.45, wheels: 4.2, eye: [0, 1.6, -16.8], chase: [0, 12, 72],
    length: 42, reach: 24, bump: 7, sound: 'airliner'
  },
  tank: {
    name: 'Abrams Tank', icon: '🪖', about: 'Drive it on the ground!',
    vehicle: true, build: buildTank, wheels: 1.0, eye: [0, 2, 0], chase: [0, 6, 15],
    maxSpeed: 13, reverseSpeed: 6, turn: 0.9,     // How fast it drives (meters per second), and how fast it turns
    length: 11, reach: 9, bump: 5, sound: 'tank'
  },
  boat: {
    name: 'Patrol Boat', icon: '🚤', about: 'Drive it on the water!',
    vehicle: true, boat: true, build: buildPatrolBoat, wheels: 0.35, previewRaise: 0.75, eye: [0, 2, 0], chase: [0, 6, 16],
    maxSpeed: 24, reverseSpeed: 7, turn: 0.9,      // How fast it goes (meters per second), and how fast it turns
    length: 14, reach: 20, bump: 5, sound: 'boat'
  },
  heli: {
    name: 'UH-60 Black Hawk', icon: '🚁', about: 'Lifts straight up and hovers!',
    heli: true, build: buildBlackHawk, wheels: 1.9, eye: [0, 0.9, -3.0], chase: [0, 5, 22],
    maxSpeed: 60, reverseSpeed: 15, climb: 12, descend: 12, turn: 1.2,   // How fast it goes forward / back (meters per second), up / down, and how fast it turns
    length: 15, reach: 12, bump: 5, sound: 'heli'
  }
};

let tankPitch = 0, tankRoll = 0;        // How much the tank is tilted by hills
let heliVy = 0, heliPitch = 0, heliRoll = 0, rotorSpin = 0;   // The helicopter: how fast it goes up, how much it tilts, how fast the rotor spins
let place = 'island';                  // Where you are: 'island' or 'carrier'
try { if (localStorage.getItem('jetIslandPlace') === 'carrier') place = 'carrier'; } catch (e) {}
let planeType = 'f16';
try { const saved = localStorage.getItem('jetIslandPlane'); if (saved && PLANES[saved]) planeType = saved; } catch (e) {}
let plane = PLANES[planeType];
let jetParts = null;
let jetGearHeight = plane.wheels;              // How high the middle of the plane is above the ground on its wheels
let pilotEye = new THREE.Vector3();            // Where your eyes are, inside the cockpit

// Swap to a different plane: remove the old one and build the new one.
function usePlane(type) {
  if (jetParts) scene.remove(jetParts.group);
  planeType = type;
  plane = PLANES[type];
  jetParts = plane.build();
  scene.add(jetParts.group);
  jetGearHeight = plane.wheels;
  pilotEye.set(plane.eye[0], plane.eye[1], plane.eye[2]);
  try { localStorage.setItem('jetIslandPlane', type); } catch (e) {}
}
usePlane(planeType);

const jet = {
  speed: 0,          // meters per second
  throttle: 0,       // 0 = engine idle, 1 = full power
  onGround: true,
  heading: 0,        // Which way it points while on the ground (0 = north)
  groundPitch: 0,    // How much the nose is lifted while rolling on the runway
  view: 'cockpit'    // 'cockpit' or 'chase' (outside, behind the jet)
};

// Park the jet at the south end of the runway, pointing north.
// Where the patrol boat waits: in the lagoon beside the beach, or in the water beside the carrier
const boatDocks = {
  island: { x: -316, z: 544.5, heading: 1.686 },
  carrier: { x: carrier.x + 48, z: carrier.z - 120, heading: Math.PI }
};
function parkJet() {
  if (plane.boat) {
    const dock = boatDocks[place];
    jet.speed = 0; jet.throttle = 0; jet.onGround = true; jet.heading = dock.heading; jet.groundPitch = 0;
    jetParts.group.position.set(dock.x, plane.wheels, dock.z);
    jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, dock.heading, 0, 'YXZ'));
    jetParts.group.visible = true;
    if (jetParts.wake) jetParts.wake.visible = false;
    return;
  }
  if (place === 'carrier') {            // On the carrier, your aircraft waits at the back of the deck, pointing along it
    jet.speed = 0;
    jet.throttle = plane.heli ? 0.5 : 0;
    heliVy = 0; heliPitch = 0; heliRoll = 0; tankPitch = 0; tankRoll = 0;
    jet.onGround = true;
    jet.heading = Math.PI;
    jet.groundPitch = 0;
    jetParts.group.position.set(carrier.x - 12, carrier.deck + jetGearHeight, carrier.z - 135);
    jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, Math.PI, 0, 'YXZ'));
    jetParts.group.visible = true;
    return;
  }
  if (plane.vehicle) {                  // A tank waits on the parking area beside the hangar, not on the runway
    jet.speed = 0; jet.throttle = 0; jet.onGround = true; jet.heading = 0; jet.groundPitch = 0;
    tankPitch = 0; tankRoll = 0;
    jetParts.group.position.set(-60, runwayHeight + jetGearHeight, 540);
    jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, 0, 0, 'YXZ'));
    jetParts.group.visible = true;
    return;
  }
  jet.speed = 0;
  jet.throttle = plane.heli ? 0.5 : 0;     // A helicopter's slider rests in the middle: that means "hover"
  heliVy = 0; heliPitch = 0; heliRoll = 0;
  jet.onGround = true;
  jet.heading = 0;
  jet.groundPitch = 0;
  jetParts.group.position.set(0, runwayHeight + jetGearHeight, 760);
  jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, 0, 0, 'YXZ'));
  jetParts.group.visible = true;
}
// Put you on the ground right beside your parked aircraft, facing the same way
function putPersonByAircraft() {
  const g = jetParts.group.position, d = plane.bump + 3;
  const spot = plane.boat ? boatExitSpot() : null;                    // A boat is in the water, so you stand on the beach (or the carrier)
  if (spot) person.group.position.set(spot.x, spot.h, spot.z);
  else person.group.position.set(g.x + d, groundHeight(g.x + d, g.z), g.z);
  me.heading = jet.heading;
  me.vy = 0;
  me.onFloor = true;
  person.group.visible = true;
}
parkJet();
if (place === 'carrier') putPersonByAircraft();

// ===================================================================================
// 6. CONTROLS: keyboard, joystick, throttle and buttons
// ===================================================================================
const keys = {};
window.addEventListener('keydown', function (e) {
  if (e.target && e.target.tagName === 'INPUT') return;     // Typing the game code? Don't fly the plane!
  if (!keys[e.code]) {                        // Only when first pressed, not while held down
    if (e.code === 'Enter' || e.code === 'KeyE') pressAction();
    if (e.code === 'KeyC') toggleView();
    if (e.code === 'Space') { jump(); dropBomb(); fireShell(); }   // Space jumps when walking, drops a bomb when flying, and fires the tank gun when driving
    if (e.code === 'KeyF') { dropBomb(); fireShell(); }
    if (e.code === 'KeyM') fireMissile();
    if (e.code === 'KeyL') toggleLock();
  }
  keys[e.code] = true;
  if (e.code.indexOf('Arrow') === 0 || e.code === 'Space') e.preventDefault(); // Don't scroll the page
});
window.addEventListener('keyup', function (e) { if (e.target && e.target.tagName === 'INPUT') return; keys[e.code] = false; });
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
const switchBtn = document.getElementById('switchBtn');
switchBtn.addEventListener('pointerdown', function (e) { if (mode === 'walk' || canSwitch()) switchOpen = !switchOpen; e.preventDefault(); });
const lockBtn = document.getElementById('lockBtn');
lockBtn.addEventListener('pointerdown', function (e) { toggleLock(); e.preventDefault(); });
const travelBtn = document.getElementById('travel');
travelBtn.addEventListener('pointerdown', function (e) { travel(); e.preventDefault(); });
const bombBtn = document.getElementById('bomb');
bombBtn.addEventListener('pointerdown', function (e) { dropBomb(); fireShell(); if (mode === 'drive' && plane.boat) gunHeld = true; e.preventDefault(); });   // (hold it down: the boat's machine gun keeps firing)
const gunBtn = document.getElementById('gun');          // Hold it down to keep shooting
gunBtn.addEventListener('pointerdown', function (e) { gunHeld = true; e.preventDefault(); });
['pointerup', 'pointercancel'].forEach(function (ev) { window.addEventListener(ev, function () { gunHeld = false; }); });
window.addEventListener('blur', function () { gunHeld = false; });
const missileBtn = document.getElementById('missile');
missileBtn.addEventListener('pointerdown', function (e) { fireMissile(); e.preventDefault(); });

const hint = document.getElementById('hint'), message = document.getElementById('message');
let messageTimer = 0;
function showMessage(text, seconds) { message.textContent = text; messageTimer = seconds; }

// ===================================================================================
// 6b. THE PLANE PICKER (inside the hangar)
// ===================================================================================
const pickerBox = document.getElementById('picker');
let preview = null;   // A copy of your chosen plane, on display in the hangar

function showPreview() {
  if (preview) scene.remove(preview);
  const parts = plane.build();
  preview = parts.group;
  if (parts.flame) parts.flame.visible = false;
  const size = Math.min(1, 24 / plane.length);   // Shrink big planes so they fit in the hangar
  preview.scale.setScalar(size);
  preview.position.set(hangarX - 2, runwayHeight + (plane.wheels + (plane.previewRaise || 0)) * size, hangarZ);   // (a boat is lifted so it does not sink into the floor)
  scene.add(preview);
}

// Make a button for every plane
Object.keys(PLANES).forEach(function (type) {
  const p = PLANES[type];
  const card = document.createElement('button');
  card.className = 'planeCard';
  card.dataset.type = type;
  card.innerHTML = '<span class="planeIcon">' + p.icon + '</span><b>' + p.name + '</b><small>' + p.about + '</small>';
  card.addEventListener('click', function (e) {          // (a click, not a touch-down, so you can swipe the strip sideways)
    e.preventDefault();
    if (type === planeType) return;
    if (mode !== 'walk') { switchVehicle(type); return; }          // (switching while you sit in a vehicle)
    usePlane(type);
    parkJet();
    switchOpen = false;
    showPicker(false);
    showPreview();
    markChosen();
    sfx.clunk();
    showMessage(p.icon + ' ' + p.name + ' is waiting on the runway!', 2.5);
  });
  pickerBox.appendChild(card);
});
function markChosen() {
  pickerBox.querySelectorAll('.planeCard').forEach(function (c) { c.classList.toggle('chosen', c.dataset.type === planeType); });
}
function showPicker(on) { pickerBox.classList.toggle('hidden', !on); }

// ---- Switch vehicles without walking back: stop, tap 🔄 Switch, pick a new one, and it appears right where you are ----
let switchOpen = false;
function canSwitch() { return (mode === 'fly' || mode === 'drive') && actionReady === 'out'; }   // (only when you are stopped)
function switchVehicle(type) {
  if (!canSwitch() || type === planeType || !PLANES[type]) return;
  const wasBoat = !!plane.boat;
  const x = jetParts.group.position.x, z = jetParts.group.position.z, heading = jet.heading;
  usePlane(type);
  parkJet();                                                      // (the usual waiting spot, if we can't use this one)
  const spot = groundHeight(x, z);
  const here = wasBoat === !!plane.boat && !plane.boat && spot > 0.5;   // Land vehicles can swap on land; the boat must stay in the water
  if (here) {
    jet.heading = heading;
    jetParts.group.position.set(x, spot + jetGearHeight, z);
    jetParts.group.quaternion.setFromEuler(new THREE.Euler(0, heading, 0, 'YXZ'));
  }
  mode = plane.vehicle ? 'drive' : 'fly';
  jet.view = plane.heli ? 'chase' : 'cockpit';
  switchOpen = false;
  showPicker(false);
  showPreview();
  markChosen();
  sfx.clunk();
  showMessage(here ? plane.icon + ' Now in the ' + plane.name + '!' : plane.icon + ' The ' + plane.name + ' is waiting ' + (plane.boat ? 'at the dock!' : 'on the runway!'), 2.5);
}

// ===================================================================================
// 7. WALKING, GETTING IN AND OUT
// ===================================================================================
let mode = 'walk';      // 'walk', 'fly', 'drive' (in the tank) or 'crashed'
let actionReady = null; // What the big button does right now: 'in', 'out' or null

function pressAction() {
  if (actionReady === 'in') {
    mode = plane.vehicle ? 'drive' : 'fly';
    person.group.visible = false;
    jet.view = plane.heli ? 'chase' : 'cockpit';
    showMessage(plane.boat ? 'You are driving the boat! 🚤' : plane.vehicle ? 'You are driving the tank! 🪖' : plane.heli ? 'You are the pilot! 🚁' : 'You are the pilot! ✈️', 2);
    sfx.clunk();
  } else if (actionReady === 'eject') {
    eject();
  } else if (actionReady === 'out') {
    // Climb out on the left side of the jet (or onto the beach, from a boat)
    const side = new THREE.Vector3(-5, 0, 0).applyQuaternion(jetParts.group.quaternion);
    const p = jetParts.group.position;
    const spot = plane.boat ? boatExitSpot() : null;
    if (spot) person.group.position.set(spot.x, spot.h, spot.z);
    else person.group.position.set(p.x + side.x, groundHeight(p.x + side.x, p.z + side.z), p.z + side.z);
    me.heading = jet.heading;
    me.vy = 0;
    person.group.visible = true;
    mode = 'walk';
    sfx.clunk();
  }
  actionReady = null;
}

// ---- Parachute! In the air, press Enter (or the 🪂 button): you jump out, the aircraft blows up, and you float down ----
const chuteMesh = new THREE.Group();
(function () {
  const cloth = new THREE.MeshLambertMaterial({ color: 0xff5a2a, side: THREE.DoubleSide });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), cloth);
  dome.position.y = 4.4;
  chuteMesh.add(dome);
  const stripe = new THREE.Mesh(new THREE.SphereGeometry(3.22, 16, 8, 0, Math.PI / 4, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  stripe.position.y = 4.4;
  chuteMesh.add(stripe);
  [-1, 1].forEach(function (side) {
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(side * 1.5, 2.7, 0);
    line.rotation.z = side * 0.4;
    chuteMesh.add(line);
  });
  chuteMesh.visible = false;
  person.group.add(chuteMesh);
})();
const chuteFall = 5;       // How slowly you float down (meters per second)

function eject() {
  if (mode !== 'fly' || jet.onGround) return;
  const g = jetParts.group, p = g.position.clone();
  const heading = new THREE.Euler().setFromQuaternion(g.quaternion, 'YXZ').y;
  explode(p.x, p.z, true, p.y);                                   // The empty aircraft goes BOOM
  parkJet();                                                      // A new one waits for you at its parking spot
  person.group.position.copy(p);
  me.heading = heading;
  me.vy = 0;
  me.onFloor = false;
  me.chute = true;
  chuteMesh.visible = true;
  person.group.visible = true;
  mode = 'walk';
  actionReady = null;
  sfx.clunk();
  showMessage('Parachute! 🪂', 2.5);
}

// Travel between the island and the aircraft carrier. You and your aircraft go together.
function travel() {
  if (mode !== 'walk') return;
  place = place === 'carrier' ? 'island' : 'carrier';
  try { localStorage.setItem('jetIslandPlace', place); } catch (e) {}
  parkJet();
  putPersonByAircraft();
  const p = person.group.position;
  camera.position.set(p.x + Math.sin(me.heading) * 7, p.y + 3.2, p.z + Math.cos(me.heading) * 7);   // Jump the camera over too
  actionReady = null;
  sfx.clunk();
  showMessage(place === 'carrier' ? 'Welcome to the carrier! 🚢' : 'Back on the island! 🏝️', 2.5);
}

function jump() {
  if (mode === 'walk' && me.onFloor) { me.vy = 6; me.onFloor = false; sfx.jump(); }
}

// ---- Bombs! Drop them from the plane while flying. They fall down and go BOOM ----
const bombGravity = 25;      // How fast a bomb falls
const bombDelay = 0.5;       // Seconds you must wait between bombs
const bombBlast = 28;        // Towers this close to where a bomb lands get knocked down (meters)
const bombs = [];
const bombShape = new THREE.SphereGeometry(0.6, 12, 8);
const bombColor = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.6 });
const bombFinShape = new THREE.BoxGeometry(0.9, 0.08, 0.5);
let bombWait = 0;

function buildBomb() {
  const b = new THREE.Group();
  const body = new THREE.Mesh(bombShape, bombColor);
  body.scale.set(1, 1, 2.2);                                    // Long, like a bomb
  b.add(body);
  [0, Math.PI / 2].forEach(function (a) {                       // Two tail fins (they make a cross)
    const fin = new THREE.Mesh(bombFinShape, bombColor);
    fin.position.z = 1.4;
    fin.rotation.z = a;
    b.add(fin);
  });
  return b;
}

function dropBomb() {
  if (mode !== 'fly' || bombWait > 0) return;
  if (jet.onGround) { showMessage('Take off first! ✈️', 1.5); return; }
  bombWait = bombDelay;
  const g = jetParts.group;
  const bomb = buildBomb();
  const under = new THREE.Vector3(0, -plane.wheels * 0.6, 0).applyQuaternion(g.quaternion);   // Just under the plane
  bomb.position.copy(g.position).add(under);
  bomb.quaternion.copy(g.quaternion);
  scene.add(bomb);
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion).multiplyScalar(jet.speed);  // It keeps going forward, like the plane
  bombs.push({ mesh: bomb, vel: forward, age: 0, home: lock.target });
  sendShot('d', bomb.position, forward);
  sfx.drop();
}

function updateBombs(dt) {
  bombWait -= dt;
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i], p = b.mesh.position;
    b.vel.y -= bombGravity * dt;
    steerShot(b.vel, p, b.home, 'd', dt);
    const ox = p.x, oy = p.y, oz = p.z;
    p.addScaledVector(b.vel, dt);
    b.age += dt;
    b.mesh.lookAt(p.x + b.vel.x, p.y + b.vel.y, p.z + b.vel.z);   // The nose tips down as it falls
    const hitThing = hitTarget(ox, oy, oz, p.x, p.y, p.z);
    const hitGround = p.y < Math.max(0, groundHeight(p.x, p.z));
    const hitPlayer = hitPlayers(ox, oy, oz, p.x, p.y, p.z, -1);
    if (hitThing || hitGround || hitPlayer) {
      if (hitPlayer) explode(hitPlayer.x, hitPlayer.z, true, hitPlayer.y); else explode(p.x, p.z, true);
      blastTargets(p.x, p.z, bombBlast);                          // Knock down every tower close by
      scene.remove(b.mesh);
      bombs.splice(i, 1);
    } else if (b.age > 20) {                                      // Fell for too long: take it away
      scene.remove(b.mesh);
      bombs.splice(i, 1);
    }
  }
}

// ---- Missiles! They are fast, and they fly straight ----
const missileSpeed = 260;    // How fast a missile leaves the plane (meters per second, on top of the plane's own speed)
const missileDelay = 1;      // Seconds you must wait between missiles
const missiles = [];
const missileWhite = new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.4, metalness: 0.3 });
const missileRed = new THREE.MeshStandardMaterial({ color: 0xd8342c, roughness: 0.4, metalness: 0.3 });
const missileFire = new THREE.MeshBasicMaterial({ color: 0xff9a30 });
let missileWait = 0;

function buildMissile() {
  const m = new THREE.Group();
  // Everything is built pointing forward (the front of the plane is -Z)
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3, 10), missileWhite);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 10), missileRed);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.6, 8), missileFire);
  body.rotation.x = nose.rotation.x = -Math.PI / 2;   // Lay them down so they point forward
  flame.rotation.x = Math.PI / 2;                      // The flame points backward
  nose.position.z = -1.95;                             // Nose at the front
  flame.position.z = 2.2;                              // Flame at the back
  m.add(body, nose, flame);
  return m;
}

function fireMissile() {
  if (mode !== 'fly' || missileWait > 0) return;
  missileWait = missileDelay;
  const g = jetParts.group;
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
  const m = buildMissile();
  m.quaternion.copy(g.quaternion);
  m.position.copy(g.position).addScaledVector(nose, plane.length * 0.5 + 4);
  scene.add(m);
  missiles.push({ mesh: m, vel: nose.multiplyScalar(missileSpeed + jet.speed), age: 0, home: lock.target });
  sendShot('m', m.position, missiles[missiles.length - 1].vel);
  sfx.rocket();
}

function updateMissiles(dt) {
  missileWait -= dt;
  for (let i = missiles.length - 1; i >= 0; i--) {
    const b = missiles[i], p = b.mesh.position;
    if (steerShot(b.vel, p, b.home, 'm', dt)) b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), b.vel.clone().normalize());   // (the nose turns to follow)
    const ox = p.x, oy = p.y, oz = p.z;
    p.addScaledVector(b.vel, dt);
    b.age += dt;
    const hitThing = hitTarget(ox, oy, oz, p.x, p.y, p.z);
    if (hitThing) { knockDown(hitThing); scene.remove(b.mesh); missiles.splice(i, 1); continue; }
    const hitPlayer = hitPlayers(ox, oy, oz, p.x, p.y, p.z, -1);
    if (hitPlayer) { explode(hitPlayer.x, hitPlayer.z, true, hitPlayer.y); scene.remove(b.mesh); missiles.splice(i, 1); continue; }
    const hitGround = p.y < Math.max(0, groundHeight(p.x, p.z));
    if (hitGround || b.age > 8) {            // It landed (or flew too far): take it away
      if (hitGround) explode(p.x, p.z, true);
      scene.remove(b.mesh);
      missiles.splice(i, 1);
    }
  }
}

// ---- Booms! A fireball and puffs of smoke (or a splash in the sea) where a shot lands ----
const blasts = [];
const blastShape = new THREE.SphereGeometry(1, 10, 8);

function explode(x, z, big, atY) {
  const ground = groundHeight(x, z);
  const splash = atY === undefined && ground < 0.3;                       // Landed in the sea?
  const y = atY !== undefined ? atY : Math.max(0, ground) + 0.5;
  const size = big ? 2 : 1;                          // Missiles make a bigger boom
  const bits = [];
  if (!splash) bits.push({ color: 0xff7a20, grow: 9 * size, rise: 1, life: 0.5, opacity: 0.95, spread: 0 });  // fireball
  const puffs = big ? 8 : 5;
  for (let i = 0; i < puffs; i++) {
    bits.push({ color: splash ? 0xdfefff : 0x444444, grow: (2.5 + Math.random() * 3) * size,
                rise: 3 + Math.random() * 5, life: 1.6, opacity: 0.7, spread: 2 * size });
  }
  bits.forEach(function (b) {
    const mesh = new THREE.Mesh(blastShape, new THREE.MeshBasicMaterial({ color: b.color, transparent: true, opacity: b.opacity }));
    mesh.position.set(x + (Math.random() - 0.5) * b.spread, y, z + (Math.random() - 0.5) * b.spread);
    mesh.scale.setScalar(0.5);
    scene.add(mesh);
    blasts.push({ mesh: mesh, grow: b.grow, rise: b.rise, life: b.life, age: 0, start: b.opacity });
  });
  // A boom that is quieter when it is far away
  const dist = Math.hypot(x - camera.position.x, z - camera.position.z);
  sfx.impact(Math.max(0.15, Math.min(1, 300 / (dist + 100))) * (big ? 1 : 0.7), splash);
}

function updateBlasts(dt) {
  for (let i = blasts.length - 1; i >= 0; i--) {
    const b = blasts[i];
    b.age += dt;
    b.mesh.scale.addScalar(b.grow * dt);
    b.mesh.position.y += b.rise * dt;
    b.mesh.material.opacity = Math.max(0, b.start * (1 - b.age / b.life));
    if (b.age >= b.life) {                          // All faded away: clean up
      scene.remove(b.mesh);
      b.mesh.material.dispose();
      blasts.splice(i, 1);
    }
  }
}

// ---- Targets! Red and white towers on the island. Shoot them all! ----
const targetCount = 12;
const targets = [];
let targetsHit = 0;
const scores = [0, 0, 0, 0, 0];   // Towers each player knocked down (index 0 is the host, or you when playing alone)
const kills = [0, 0, 0, 0, 0];    // Players each one shot down
let targetResetTimer = 0;
const scoreBox = document.getElementById('score');
const targetRed = new THREE.MeshLambertMaterial({ color: 0xd8342c });
const targetWhite = new THREE.MeshLambertMaterial({ color: 0xf4f4f4 });
const targetYellow = new THREE.MeshLambertMaterial({ color: 0xffd21f });
const ringShape = new THREE.CylinderGeometry(6, 6, 3, 16);
const targetRadius = 8, targetHeight = 20;   // How big the "hit zone" of a target is (meters)

function showScore() { scoreBox.textContent = '🎯 ' + targetsHit + ' / ' + targetCount; }

function buildTarget(x, z) {
  const g = new THREE.Group();
  for (let k = 0; k < 5; k++) {                                   // Five rings stacked up: red, white, red, white, red
    const ring = new THREE.Mesh(ringShape, k % 2 ? targetWhite : targetRed);
    ring.position.y = 1.5 + k * 3;
    g.add(ring);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 6, 6), targetWhite);
  pole.position.y = 18;
  g.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(4, 2.4, 0.15), targetYellow);
  flag.position.set(2, 19.5, 0);
  g.add(flag);
  const ground = groundHeight(x, z);
  g.position.set(x, ground, z);
  scene.add(g);
  return { group: g, x: x, z: z, ground: ground, alive: true };
}

// Put the targets on the land, away from the runway and the steep mountains.
function placeTargets() {
  targets.forEach(function (t) { if (t.alive) scene.remove(t.group); });
  targets.length = 0;
  targetsHit = 0;
  let s = 777;                                                    // Our own number maker, so the island stays the same
  function rnd() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
  for (let tries = 0; tries < 2000 && targets.length < targetCount; tries++) {
    const angle = rnd() * Math.PI * 2, dist = 500 + rnd() * 1000;
    const x = Math.cos(angle) * dist, z = Math.sin(angle) * dist;
    const ground = groundHeight(x, z);
    if (Math.abs(x) < 400 && Math.abs(z) < 1150) continue;        // Not near the runway
    if (ground < 4 || ground > 80) continue;                      // Only flat-ish land
    if (targets.some(function (t) { return Math.hypot(t.x - x, t.z - z) < 150; })) continue;  // Spread them out
    targets.push(buildTarget(x, z));
  }
  showScore();
}

// Did a shot hit a target on its way from the old spot to the new one?
function hitTarget(x0, y0, z0, x1, y1, z1) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 4));   // Check every few meters, so fast shots can't skip through
  for (let k = 1; k <= steps; k++) {
    const f = k / steps, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f, z = z0 + (z1 - z0) * f;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (t.alive && Math.hypot(x - t.x, z - t.z) < targetRadius && y > t.ground - 1 && y < t.ground + targetHeight) return t;
    }
  }
  return null;
}

// "by" is the player who did it (leave it out when it was you)
function knockDown(t, by) {
  if (!t.alive) return;
  t.alive = false;
  scene.remove(t.group);
  explode(t.x, t.z, true);          // A big boom
  targetsHit++;
  const mine = by === undefined;
  const who = mine ? online.myIndex : by;
  scores[who]++;
  if (mine) sendEvent({ t: 'k', n: targets.indexOf(t) });          // Tell the others which tower fell
  showScore();
  if (targetsHit >= targetCount) { showMessage(online.role ? 'All the towers are down! 🎉' : 'You hit them all! 🎉', 4); targetResetTimer = 6; }
  else showMessage(mine ? '🎯 Hit!' : playerDots[who] + ' Player ' + (who + 1) + ' hit a tower! 🎯', 1);
}

// Knock down every tower within "radius" meters of a boom.
function blastTargets(x, z, radius) {
  targets.forEach(function (t) {
    if (t.alive && Math.hypot(t.x - x, t.z - z) < radius) knockDown(t);
  });
}

function updateTargets(dt) {
  if (targetResetTimer > 0) {
    targetResetTimer -= dt;
    if (targetResetTimer <= 0) { placeTargets(); showMessage('New targets! 🎯', 2); }
  }
}
placeTargets();

// ---- Bullets! Hold the button and the plane's machine gun goes brrrrt ----
const bulletSpeed = 320;     // How fast a bullet leaves the plane (meters per second, on top of the plane's own speed)
const bulletGravity = 6;     // Bullets drop just a tiny bit
const gunDelay = 0.07;       // Seconds between bullets while you hold the button
const bullets = [];
const bulletShape = new THREE.BoxGeometry(0.14, 0.14, 1.4);
const bulletColor = new THREE.MeshBasicMaterial({ color: 0xffe14a });
let gunWait = 0, gunSide = 1, gunHeld = false;

// On foot: you fire a gun too. It points where you face, and helps you aim a little at other players in front of you.
function shootFromPerson() {
  const p = person.group.position;
  const from = new THREE.Vector3(p.x, p.y + 1.3, p.z);
  let dir = new THREE.Vector3(-Math.sin(me.heading), 0, -Math.cos(me.heading));
  let best = null, bestAngle = 0.45;
  for (const k in online.remotes) {
    const t = targetPos(Number(k));
    if (!t) continue;
    const to = t.sub(from), flat = new THREE.Vector3(to.x, 0, to.z);
    if (to.length() > 1500 || flat.lengthSq() < 4) continue;
    const ang = dir.angleTo(flat.normalize());
    if (ang < bestAngle) { bestAngle = ang; best = to.normalize(); }
  }
  if (best) dir = best;
  const bullet = new THREE.Mesh(bulletShape, bulletColor);
  bullet.position.copy(from).addScaledVector(dir, 1.2);
  const spread = 0.012;
  const vel = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)).multiplyScalar(bulletSpeed);
  bullet.lookAt(bullet.position.clone().add(vel));
  scene.add(bullet);
  bullets.push({ mesh: bullet, vel: vel, age: 0, home: null });
  sendShot('u', bullet.position, vel);
  sfx.gun();
}

function shootBullet() {
  if (mode === 'walk') { shootFromPerson(); return; }
  const g = jetParts.group;
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
  gunSide = -gunSide;                                                       // Bullets come out of the left and right side, one after the other
  const side = new THREE.Vector3(plane.boat ? 0 : gunSide * 1.2, plane.boat ? 1.3 : -0.3, 0).applyQuaternion(g.quaternion);   // (the boat's gun is on the front, in the middle)
  const bullet = new THREE.Mesh(bulletShape, bulletColor);
  bullet.position.copy(g.position).addScaledVector(nose, plane.length * 0.5 + 2).add(side);
  const spread = 0.006;                                                     // A tiny wobble, so it looks like a real gun
  const vel = nose.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread))
    .multiplyScalar(bulletSpeed + jet.speed);
  bullet.lookAt(bullet.position.clone().add(vel));
  scene.add(bullet);
  bullets.push({ mesh: bullet, vel: vel, age: 0, home: lock.target });
  sendShot('u', bullet.position, vel);
  sfx.gun();
}

// A little puff of dust (or a tiny splash in the sea) where a bullet lands
function dust(x, z) {
  const splash = groundHeight(x, z) < 0.3;
  const y = Math.max(0, groundHeight(x, z)) + 0.3;
  for (let i = 0; i < 2; i++) {
    const mesh = new THREE.Mesh(blastShape, new THREE.MeshBasicMaterial({ color: splash ? 0xdfefff : 0xb59b6a, transparent: true, opacity: 0.6 }));
    mesh.position.set(x + (Math.random() - 0.5) * 1.5, y, z + (Math.random() - 0.5) * 1.5);
    mesh.scale.setScalar(0.3);
    scene.add(mesh);
    blasts.push({ mesh: mesh, grow: 3, rise: 2, life: 0.5, age: 0, start: 0.6 });
  }
}

function updateBullets(dt) {
  gunWait -= dt;
  const boatFiring = mode === 'drive' && plane.boat && (keys.KeyB || keys.Space || keys.KeyF || gunHeld);
  const onFoot = mode === 'walk' && (keys.KeyB || gunHeld);
  if ((mode === 'fly' && (keys.KeyB || gunHeld)) || boatFiring || onFoot) {
    const delay = mode === 'walk' ? 0.12 : gunDelay;                  // (the hand gun is a bit slower)
    for (let n = 0; n < 3 && gunWait <= 0; n++) { shootBullet(); gunWait += delay; }
  } else {
    gunWait = Math.max(gunWait, 0);
  }
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i], p = b.mesh.position;
    b.vel.y -= bulletGravity * dt;
    steerShot(b.vel, p, b.home, 'u', dt);
    const ox = p.x, oy = p.y, oz = p.z;
    p.addScaledVector(b.vel, dt);
    b.age += dt;
    const hitThing = hitTarget(ox, oy, oz, p.x, p.y, p.z);
    if (hitThing) { knockDown(hitThing); scene.remove(b.mesh); bullets.splice(i, 1); continue; }
    const hitPlayer = hitPlayers(ox, oy, oz, p.x, p.y, p.z, -1);
    if (hitPlayer) { spark(hitPlayer.x, hitPlayer.y, hitPlayer.z); scene.remove(b.mesh); bullets.splice(i, 1); continue; }
    const hitGround = p.y < Math.max(0, groundHeight(p.x, p.z));
    if (hitGround || b.age > 3) {              // It landed (or flew too far): take it away
      if (hitGround) dust(p.x, p.z);
      scene.remove(b.mesh);
      bullets.splice(i, 1);
    }
  }
}

// ---- The tank gun! Big shells that arc through the air and go BOOM ----
const shellSpeed = 200;      // How fast a shell leaves the gun (meters per second)
const shellGravity = 8;      // How fast a shell drops
const shellElevation = 0.04; // The gun points up a tiny bit, so shells fly a long way
const shellDelay = 1.0;      // Seconds you must wait between shots
const shellBlast = 14;       // Towers this close to where a shell lands get knocked down (meters)
const shells = [];
let shellWait = 0;

function fireShell() {
  if (mode !== 'drive' || plane.boat || shellWait > 0) return;     // (the boat has a machine gun instead)
  shellWait = shellDelay;
  const g = jetParts.group;
  g.updateMatrixWorld();
  const dir = new THREE.Vector3(0, Math.sin(shellElevation), -Math.cos(shellElevation)).applyQuaternion(g.quaternion);
  const muzzle = new THREE.Vector3(0, 1.4, -7.6).applyMatrix4(g.matrixWorld);          // The end of the gun
  const shell = new THREE.Mesh(bombShape, bombColor);
  shell.scale.set(0.6, 0.6, 1.6);
  shell.position.copy(muzzle);
  shell.lookAt(muzzle.clone().add(dir));
  scene.add(shell);
  shells.push({ mesh: shell, vel: dir.clone().multiplyScalar(shellSpeed), age: 0, home: lock.target });
  sendShot('s', muzzle, shells[shells.length - 1].vel);
  // A flash of fire at the end of the gun
  const flash = new THREE.Mesh(blastShape, new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9 }));
  flash.position.copy(muzzle);
  flash.scale.setScalar(0.4);
  scene.add(flash);
  blasts.push({ mesh: flash, grow: 10, rise: 0, life: 0.2, age: 0, start: 0.9 });
  sfx.cannon();
}

function updateShells(dt) {
  shellWait -= dt;
  for (let i = shells.length - 1; i >= 0; i--) {
    const b = shells[i], p = b.mesh.position;
    b.vel.y -= shellGravity * dt;
    steerShot(b.vel, p, b.home, 's', dt);
    const ox = p.x, oy = p.y, oz = p.z;
    p.addScaledVector(b.vel, dt);
    b.age += dt;
    b.mesh.lookAt(p.x + b.vel.x, p.y + b.vel.y, p.z + b.vel.z);
    const hitThing = hitTarget(ox, oy, oz, p.x, p.y, p.z);
    const hitGround = p.y < Math.max(0, groundHeight(p.x, p.z));
    const hitPlayer = hitPlayers(ox, oy, oz, p.x, p.y, p.z, -1);
    if (hitThing || hitGround || hitPlayer) {
      if (hitPlayer) explode(hitPlayer.x, hitPlayer.z, true, hitPlayer.y); else explode(p.x, p.z, true);
      blastTargets(p.x, p.z, shellBlast);
      scene.remove(b.mesh);
      shells.splice(i, 1);
    } else if (b.age > 8) {                     // Flew too far: take it away
      scene.remove(b.mesh);
      shells.splice(i, 1);
    }
  }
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
  const intoJet = newDist < plane.bump && newDist < oldDist;
  const stepUp = groundHeight(nx, nz) - groundHeight(p.x, p.z);        // Walls (like the carrier's tower) are too tall to climb
  if (me.chute || (groundHeight(nx, nz) > 0.3 && stepUp < 3 && !intoJet && !hangarBlocks(p.x, p.z, nx, nz))) { p.x = nx; p.z = nz; }   // (under a parachute you can drift over the sea)

  // Jumping and falling
  const floor = groundHeight(p.x, p.z);
  me.vy -= 20 * dt;
  if (me.chute && me.vy < -chuteFall) me.vy = -chuteFall;          // The parachute holds you up
  p.y += me.vy * dt;
  if (p.y <= floor) {
    p.y = floor; me.vy = 0; me.onFloor = true;
    if (me.chute) {                                                // Landed!
      me.chute = false;
      chuteMesh.visible = false;
      if (floor < 0.3) { showMessage('Splash! You swam back 🌊', 2.5); parkJet(); putPersonByAircraft(); }
      else showMessage('Safe landing! 🎉', 2);
    }
  }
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
  const nearJet = oldDist < plane.reach && jet.onGround;
  actionReady = nearJet ? 'in' : null;
  const inside = inHangar(p.x, p.z);
  if (inside) hint.textContent = 'Tap ✈️ New plane to choose a ride! 🛠️';
  else if (nearJet) hint.textContent = '';
  else hint.textContent = place === 'carrier' ? 'Walk to your ride ✈️🪖🚁  (the hangar 🛠️ is on the island)' : 'Walk to your ride ✈️🪖🚁  or into the hangar 🛠️ to change it';

  // Inside the hangar, the plane you picked spins slowly on the yellow spot
  if (preview) preview.rotation.y += dt * 0.5;
}

// ===================================================================================
// 8. FLYING THE JET
// ===================================================================================
const tmpQ = new THREE.Quaternion();
const axisX = new THREE.Vector3(1, 0, 0), axisY = new THREE.Vector3(0, 1, 0), axisZ = new THREE.Vector3(0, 0, 1);

function burnerOn() {
  if (!plane.burner) return false;  // Only some planes have an afterburner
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
  // (Each plane has its own power and drag - see PLANES above.)
  const push = jet.throttle * plane.thrust + (burner ? plane.burner : 0);
  const airDrag = plane.drag * jet.speed * jet.speed;
  jet.speed += (push - airDrag) * dt;

  if (jet.onGround) {
    // ---- Rolling along the ground ----
    if (jet.throttle < 0.05) jet.speed -= (carrierHeight(p.x, p.z) !== null ? 30 : 6) * dt;   // Brakes when the engine is idle (much stronger on the carrier: catch wires!)
    jet.speed = Math.max(0, jet.speed - 0.3 * dt);
    // Steer with the nose wheel (you need to be moving to turn)
    jet.heading -= (rollIn + yawIn) * 0.6 * Math.min(1, jet.speed / 5) * dt;
    // Pull back to lift the nose, once you're going fast enough
    if (pitchIn > 0.2 && jet.speed > plane.takeoff) jet.groundPitch = Math.min(0.25, jet.groundPitch + 0.5 * dt);
    else jet.groundPitch = Math.max(0, jet.groundPitch - 0.5 * dt);

    p.x -= Math.sin(jet.heading) * jet.speed * dt;
    p.z -= Math.cos(jet.heading) * jet.speed * dt;
    const floor = groundHeight(p.x, p.z);
    p.y = Math.max(floor, 0) + jetGearHeight;
    g.quaternion.setFromEuler(new THREE.Euler(jet.groundPitch, jet.heading, 0, 'YXZ'));

    // Rolled into the sea, or onto a steep hill too fast? Crash!
    const bumpy = Math.abs(groundHeight(p.x + 8, p.z) - groundHeight(p.x - 8, p.z)) + Math.abs(groundHeight(p.x, p.z + 8) - groundHeight(p.x, p.z - 8));
    if (floor < 0.3) return crash('Splash! 🌊', true);
    if (bumpy > 4 && jet.speed > 20) {
      const nearShip = Math.abs(p.x - carrier.x) < carrier.halfWidth + 12 && Math.abs(p.z - carrier.z) < carrier.halfLength + 12;
      return crash(nearShip ? 'Off the edge of the ship! 🚢' : 'Bumped into a hill! 💥', false);
    }

    // Nose up and fast enough? Take off!
    if (jet.groundPitch > 0.12 && jet.speed > plane.takeoff) {
      jet.onGround = false;
      p.y += 0.5;
      showMessage('Take off! 🛫', 1.5);
    }
  } else {
    // ---- Flying in the air ----
    // Turn the jet around its own middle: pitch (nose up/down), roll (tilt), yaw (rudder)
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisX, pitchIn * plane.pitch * dt));
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisZ, -rollIn * plane.roll * dt));
    g.quaternion.multiply(tmpQ.setFromAxisAngle(axisY, -yawIn * 0.4 * dt));

    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
    const rightWing = new THREE.Vector3(1, 0, 0).applyQuaternion(g.quaternion);
    const bank = Math.asin(Math.max(-1, Math.min(1, -rightWing.y)));  // How much the wings tilt (right = positive)

    // When the wings tilt, the jet turns that way (that's how real planes turn!)
    g.quaternion.premultiply(tmpQ.setFromAxisAngle(axisY, -Math.sin(bank) * plane.turn * dt));
    // If you let go of the stick, the computer gently levels the wings (real F-16s help the pilot too)
    if (Math.abs(rollIn) < 0.1) g.quaternion.multiply(tmpQ.setFromAxisAngle(axisZ, bank * 1.0 * dt));

    // Climbing slows you down, diving speeds you up
    jet.speed -= 9.8 * nose.y * dt;
    jet.speed = Math.max(0, jet.speed);

    // Too slow? The wings stop lifting: the jet sinks and the nose drops (a "stall")
    const lift = Math.min(1, Math.max(0, (jet.speed - plane.stall * 0.65) / (plane.stall * 0.35)));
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
      showMessage(carrierHeight(p.x, p.z) !== null ? 'Landed on the carrier! 🚢 Throttle to zero to stop!' : 'Nice landing! 🛬', 2.5);
      sfx.land();
    }
  }

  // Wheels down near the ground, up when flying high
  // (The propeller plane's wheels don't fold away.)
  jetParts.gear.visible = plane.sound === 'prop' || jet.onGround || p.y - Math.max(0, groundHeight(p.x, p.z)) < 80;

  // Fire from the engine: bigger with more power
  if (jetParts.flame) {
    const fire = jet.throttle + (burner ? 1.2 : 0);
    const wide = 1;
    jetParts.flame.visible = fire > 0.05;
    jetParts.flame.scale.set((0.6 + fire * 0.3) * wide, 0.2 + fire * (0.9 + Math.random() * 0.3), 0.6 + fire * 0.3);
    if (planeType === 'f16' || planeType === 'f18') jetParts.flame.material.color.setHex(burner ? 0xff8a30 : 0xffc070);
  }
  // Spin the propeller
  if (jetParts.prop) jetParts.prop.rotation.z += (8 + jet.throttle * 50) * dt;

  // The camera: inside the cockpit, or behind the jet
  g.updateMatrixWorld();
  jetParts.canopy.visible = jet.view !== 'cockpit'; // Don't draw the glass when you're inside it
  if (jet.view === 'cockpit') {
    camera.position.copy(pilotEye).applyMatrix4(g.matrixWorld);
    camera.quaternion.copy(g.quaternion);
  } else {
    const want = new THREE.Vector3(plane.chase[0], plane.chase[1], plane.chase[2]).applyMatrix4(g.matrixWorld);
    want.y = Math.max(want.y, Math.max(0, groundHeight(want.x, want.z)) + 2);
    camera.position.lerp(want, 1 - Math.exp(-5 * dt));
    camera.lookAt(new THREE.Vector3(0, plane.chase[1] * 0.3, -plane.length * 0.6).applyMatrix4(g.matrixWorld));
  }

  // Can you climb out? Only when stopped on the ground.
  actionReady = jet.onGround ? (jet.speed < 3 ? 'out' : null) : 'eject';       // In the air, the big button is the parachute button
  if (jet.onGround && jet.speed < 1 && jet.throttle < 0.1) hint.textContent = 'Slide the throttle up ⬆️ to go';
  else if (jet.onGround && jet.speed < plane.takeoff) hint.textContent = 'Faster... then pull back to take off!';
  else if (jet.onGround) hint.textContent = 'Pull back! ⬇️';
  else hint.textContent = '';
}

// ===================================================================================
// 8b. DRIVING THE TANK
// ===================================================================================
const tankAccel = 8;   // How quickly the tank speeds up (meters per second, every second)

function updateDriving(dt) {
  const g = jetParts.group, p = g.position;

  // Which way do you want to go? (keyboard or joystick)
  let forward = 0, turn = 0;
  if (keys.ArrowUp || keys.KeyW) forward += 1;
  if (keys.ArrowDown || keys.KeyS) forward -= 1;
  if (keys.ArrowLeft || keys.KeyA) turn += 1;
  if (keys.ArrowRight || keys.KeyD) turn -= 1;
  forward -= joy.y;
  turn -= joy.x;
  forward = Math.max(-1, Math.min(1, forward));
  turn = Math.max(-1, Math.min(1, turn));

  // Speed up or slow down smoothly. A tank is heavy!
  const wanted = forward > 0 ? forward * plane.maxSpeed : forward * plane.reverseSpeed;
  const change = Math.max(-tankAccel * dt, Math.min(tankAccel * dt, wanted - jet.speed));
  jet.speed += change;
  jet.heading += turn * plane.turn * dt;                 // A tank can even turn while standing still

  // Where would we be next? Stop at the sea, steep hills, the hangar and towers.
  const nx = p.x - Math.sin(jet.heading) * jet.speed * dt;
  const nz = p.z - Math.cos(jet.heading) * jet.speed * dt;
  const step = Math.hypot(nx - p.x, nz - p.z);
  const here = groundHeight(p.x, p.z), there = groundHeight(nx, nz);
  let blocked = there < 0.6;                                              // The sea
  if (step > 0.001 && Math.abs(there - here) > 0.75 * step) blocked = true;  // Too steep
  if (inHangar(nx, nz) || hangarBlocks(p.x, p.z, nx, nz)) blocked = true;
  for (let i = 0; i < targets.length; i++) {
    if (targets[i].alive && Math.hypot(nx - targets[i].x, nz - targets[i].z) < 8) blocked = true;
  }
  if (blocked) jet.speed = 0;
  else { p.x = nx; p.z = nz; }

  // Sit on the ground and tilt with the hills
  const fx = -Math.sin(jet.heading), fz = -Math.cos(jet.heading);        // The way it points
  const rx = Math.cos(jet.heading), rz = -Math.sin(jet.heading);         // To its right
  const hFront = groundHeight(p.x + fx * 3.5, p.z + fz * 3.5), hBack = groundHeight(p.x - fx * 3.5, p.z - fz * 3.5);
  const hRight = groundHeight(p.x + rx * 1.8, p.z + rz * 1.8), hLeft = groundHeight(p.x - rx * 1.8, p.z - rz * 1.8);
  const ease = 1 - Math.exp(-8 * dt);
  tankPitch += (Math.atan2(hFront - hBack, 7) - tankPitch) * ease;
  tankRoll += (Math.atan2(hRight - hLeft, 3.6) - tankRoll) * ease;
  p.y = (hFront + hBack + hRight + hLeft) / 4 + jetGearHeight;
  g.quaternion.setFromEuler(new THREE.Euler(tankPitch, jet.heading, tankRoll, 'YXZ'));

  // The camera follows from behind and above
  const want = new THREE.Vector3(p.x - fx * plane.chase[2], p.y + plane.chase[1], p.z - fz * plane.chase[2]);
  want.y = Math.max(want.y, groundHeight(want.x, want.z) + 2);
  camera.position.lerp(want, 1 - Math.exp(-5 * dt));
  camera.lookAt(p.x + fx * 8, p.y + 1.5, p.z + fz * 8);

  // Can you climb out? Only when the tank has (nearly) stopped.
  actionReady = Math.abs(jet.speed) < 3 ? 'out' : null;
  hint.textContent = Math.abs(jet.speed) < 1 ? 'Drive with the joystick 🕹️  Shoot with the 💥 button' : '';
}

// ===================================================================================
// 8b2. DRIVING THE PATROL BOAT
// ===================================================================================
const boatAccel = 6;     // How quickly the boat speeds up (meters per second, every second)
let waveTime = 0;        // Keeps the little waves bobbing

// A spot of land (the beach, or the carrier's deck) close to the boat where you can step out. Or null if there is none.
function boatExitSpot() {
  const p = jetParts.group.position;
  for (const r of [7, 11, 16, 22]) {
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const h = groundHeight(x, z), ship = carrierHeight(x, z);
      if (h > 0.5 && (ship === null || ship <= carrier.deck)) return { x: x, z: z, h: h };   // (not the tower: it is a wall)
    }
  }
  return null;
}

function updateBoat(dt) {
  const g = jetParts.group, p = g.position;
  waveTime += dt;

  // Which way do you want to go? (keyboard or joystick)
  let forward = 0, turn = 0;
  if (keys.ArrowUp || keys.KeyW) forward += 1;
  if (keys.ArrowDown || keys.KeyS) forward -= 1;
  if (keys.ArrowLeft || keys.KeyA) turn += 1;
  if (keys.ArrowRight || keys.KeyD) turn -= 1;
  forward -= joy.y;
  turn -= joy.x;
  forward = Math.max(-1, Math.min(1, forward));
  turn = Math.max(-1, Math.min(1, turn));

  // Speed up smoothly. A boat glides for a while when you let go.
  const wanted = forward > 0 ? forward * plane.maxSpeed : forward * plane.reverseSpeed;
  const rate = (forward === 0 ? 2.5 : boatAccel) * dt;
  jet.speed += Math.max(-rate, Math.min(rate, wanted - jet.speed));
  const grip = 0.25 + 0.75 * Math.min(1, Math.abs(jet.speed) / 8);      // A boat turns better when it is moving
  jet.heading += turn * plane.turn * grip * dt;

  // Where would we be next? Stay in the water: stop at the beach and at the carrier.
  const dirX = -Math.sin(jet.heading), dirZ = -Math.cos(jet.heading);
  const nx = p.x + dirX * jet.speed * dt, nz = p.z + dirZ * jet.speed * dt;
  const lead = jet.speed >= 0 ? 5 : -5;                                  // The front of the boat (or the back, when going backward)
  const blocked = groundHeight(nx, nz) > -0.4 || groundHeight(nx + dirX * lead, nz + dirZ * lead) > -0.2;
  if (blocked) jet.speed = 0;
  else { p.x = nx; p.z = nz; }

  // Bob on the waves; the front lifts when you go fast, and the boat leans into turns
  const fast = Math.min(1, Math.abs(jet.speed) / plane.maxSpeed);
  p.y = plane.wheels + Math.sin(waveTime * 1.6) * 0.07 + fast * 0.05;
  const pitch = 0.06 * fast + Math.sin(waveTime * 1.3) * 0.012;
  const roll = 0.16 * turn * grip * fast + Math.sin(waveTime * 1.1) * 0.02;
  g.quaternion.setFromEuler(new THREE.Euler(pitch, jet.heading, roll, 'YXZ'));
  if (jetParts.wake) {
    jetParts.wake.visible = jet.speed > 1;
    jetParts.wake.scale.set(1 + 0.3 * fast, 1, 0.3 + 0.7 * fast);
  }

  // The camera follows from behind and above
  const want = new THREE.Vector3(p.x - dirX * plane.chase[2], p.y + plane.chase[1], p.z - dirZ * plane.chase[2]);
  camera.position.lerp(want, 1 - Math.exp(-5 * dt));
  camera.lookAt(p.x + dirX * 10, p.y + 1.5, p.z + dirZ * 10);

  // Can you step out? Only when stopped, and only if there is land (the beach or the carrier) close by.
  const canExit = Math.abs(jet.speed) < 3 && boatExitSpot() !== null;
  actionReady = canExit ? 'out' : null;
  if (Math.abs(jet.speed) < 1) hint.textContent = canExit ? '' : 'Drive with the joystick 🕹️  Hold 🔫 to shoot  Beach 🏖️ to get out';
  else hint.textContent = '';
}

// ===================================================================================
// 8c. FLYING THE HELICOPTER
// ===================================================================================
// Joystick (or arrow keys): up = go forward, down = go back, left / right = turn.
// Throttle slider: the middle is HOVER, higher goes UP, lower goes DOWN. (W and S also go up and down.)
function updateHeli(dt) {
  const g = jetParts.group, p = g.position;

  // Read the controls
  let forward = 0, turn = 0, lift = 0;
  if (keys.ArrowUp) forward += 1;
  if (keys.ArrowDown) forward -= 1;
  if (keys.ArrowLeft || keys.KeyA) turn += 1;
  if (keys.ArrowRight || keys.KeyD) turn -= 1;
  if (keys.KeyW) lift += 1;
  if (keys.KeyS) lift -= 1;
  forward -= joy.y;
  turn -= joy.x;
  const slider = jet.throttle - 0.5;
  if (Math.abs(slider) > 0.05) lift += slider * 2;        // A little gap in the middle, so hovering is easy
  forward = Math.max(-1, Math.min(1, forward));
  turn = Math.max(-1, Math.min(1, turn));
  lift = Math.max(-1, Math.min(1, lift));

  // Going up and down
  const wantedVy = lift > 0 ? lift * plane.climb : lift * plane.descend;
  heliVy += Math.max(-8 * dt, Math.min(8 * dt, wantedVy - heliVy));

  // Going forward and back (a helicopter on the ground can't drive, so it stops)
  const wantedSpeed = jet.onGround ? 0 : (forward > 0 ? forward * plane.maxSpeed : forward * plane.reverseSpeed);
  jet.speed += Math.max(-14 * dt, Math.min(14 * dt, wantedSpeed - jet.speed));
  if (jet.onGround) jet.speed *= Math.exp(-5 * dt);
  jet.heading += turn * plane.turn * dt;
  p.x -= Math.sin(jet.heading) * jet.speed * dt;
  p.z -= Math.cos(jet.heading) * jet.speed * dt;
  p.y += heliVy * dt;

  // The ground (or the sea)
  const was = jet.onGround;
  const ground = groundHeight(p.x, p.z);
  const floor = Math.max(0, ground) + jetGearHeight;
  const touching = p.y <= floor + 0.05;                   // Are the wheels on the ground?
  if (touching) {
    if (!was) {                                           // Just touched down!
      if (ground < 0.3) return crash('Splash! 🌊', true);
      if (heliVy < -8 || Math.abs(jet.speed) > 30) return crash('Crash! 💥', false);   // Too fast
      if (heliVy < -1.5) sfx.land();
    }
    p.y = Math.max(p.y, floor);
    heliVy = Math.max(0, heliVy);
  }
  jet.onGround = touching;

  // Tilt: nose down when going forward, lean into turns
  const slow = jet.onGround ? 0 : 1;
  const ease = 1 - Math.exp(-4 * dt);
  heliPitch += (-0.3 * (jet.speed / plane.maxSpeed) * slow - heliPitch) * ease;
  heliRoll += (0.3 * turn * slow * (0.3 + Math.min(0.7, Math.abs(jet.speed) / 30)) - heliRoll) * ease;
  g.quaternion.setFromEuler(new THREE.Euler(heliPitch, jet.heading, heliRoll, 'YXZ'));

  // The camera: inside the cockpit, or behind the helicopter
  g.updateMatrixWorld();
  jetParts.canopy.visible = jet.view !== 'cockpit';
  if (jet.view === 'cockpit') {
    camera.position.copy(pilotEye).applyMatrix4(g.matrixWorld);
    camera.quaternion.copy(g.quaternion);
  } else {
    const want = new THREE.Vector3(plane.chase[0], plane.chase[1], plane.chase[2]).applyMatrix4(g.matrixWorld);
    want.y = Math.max(want.y, Math.max(0, groundHeight(want.x, want.z)) + 2);
    camera.position.lerp(want, 1 - Math.exp(-5 * dt));
    camera.lookAt(new THREE.Vector3(0, 1, -plane.length * 0.6).applyMatrix4(g.matrixWorld));
  }

  // Can you climb out? Only when landed and stopped.
  actionReady = jet.onGround ? (Math.abs(jet.speed) < 3 ? 'out' : null) : 'eject';
  if (jet.onGround) hint.textContent = 'Slide the throttle up ⬆️ to lift off!  (W on a keyboard)';
  else hint.textContent = '';
}

// Spin the rotors: fast when you are flying, slowing down when you are not.
function updateRotors(dt) {
  const on = mode === 'fly' && plane.heli;
  rotorSpin += ((on ? 28 : 0) - rotorSpin) * (1 - Math.exp(-(on ? 1.5 : 0.6) * dt));
  if (jetParts.radar) jetParts.radar.rotation.y += 2.5 * dt;
  if (jetParts.rotor) {
    jetParts.rotor.rotation.y += rotorSpin * dt;
    jetParts.tailRotor.rotation.x += rotorSpin * 1.8 * dt;
    jetParts.disc.material.opacity = Math.min(0.14, rotorSpin / 28 * 0.14);
  }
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
  const back = new THREE.Vector3(0, 12, 30 + plane.length).applyQuaternion(jetParts.group.quaternion);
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
    mode = plane.vehicle || plane.boat ? 'drive' : 'fly';
    jet.view = 'cockpit';
    refillHealth();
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

  // The helicopter's "whup-whup-whup": a deep noise whose volume pulses on and off, over and over
  const chopSource = noiseSource(), chopFilter = audio.createBiquadFilter();
  chopFilter.type = 'lowpass'; chopFilter.frequency.value = 260;
  const chopPulse = audio.createGain(); chopPulse.gain.value = 0.5;
  const chopVolume = audio.createGain(); chopVolume.gain.value = 0;
  chopSource.connect(chopFilter); chopFilter.connect(chopPulse); chopPulse.connect(chopVolume); chopVolume.connect(snd.master);
  const pulser = tone('sine', 10), pulseSize = audio.createGain();
  pulseSize.gain.value = 0.5;
  pulser.connect(pulseSize); pulseSize.connect(chopPulse.gain);     // The pulser makes the volume go up and down
  chopSource.start(); pulser.start();
  snd.chop = { volume: chopVolume, pulser: pulser };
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
  drop: function () { blip({ tone: 'sine', from: 1000, to: 300, volume: 0.25, time: 0.7 }); blip({ freq: 400, volume: 0.3, time: 0.15 }); },   // A falling whistle
  impact: function (loud, splash) {
    if (splash) { blip({ filter: 'highpass', freq: 700, volume: 0.6 * loud, time: 0.8 }); return; }
    blip({ freq: 500, volume: 0.9 * loud, time: 0.9 });                       // The BOOM
    blip({ tone: 'sine', from: 100, to: 35, volume: 0.8 * loud, time: 0.6 }); // Deep thump
  },
  gun: function () { blip({ filter: 'bandpass', freq: 1800, volume: 0.22, time: 0.06 }); blip({ tone: 'square', from: 220, to: 90, volume: 0.06, time: 0.05 }); },
  cannon: function () { blip({ freq: 450, volume: 1.0, time: 0.7 }); blip({ tone: 'sine', from: 140, to: 35, volume: 0.9, time: 0.5 }); },
  rocket: function () { blip({ filter: 'bandpass', freq: 1500, volume: 0.6, time: 0.8 }); blip({ tone: 'sawtooth', from: 220, to: 90, volume: 0.35, time: 0.7 }); },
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
  let chopLoud = 0;
  if (mode === 'fly') {
    const t = jet.throttle, fast = Math.min(1, jet.speed / 300);
    const inside = jet.view === 'cockpit' ? 0.6 : 1;  // Sounds a bit muffled inside the cockpit
    if (plane.sound === 'prop') {
      // A propeller engine: a buzzy "brrrrr" that gets higher with more power
      slide(snd.roar.gain.gain, 0.08 + 0.12 * t);
      slide(snd.roar.filter.frequency, (300 + 600 * t) * inside);
      slide(snd.rumble.gain.gain, 0.16 + 0.14 * t);
      slide(snd.rumble.source.frequency, 38 + 75 * t);
      slide(snd.whine.gain.gain, 0);
    } else if (plane.sound === 'airliner') {
      // Big quiet fans: a soft roar and a lower whine
      slide(snd.roar.gain.gain, 0.15 + 0.3 * t);
      slide(snd.roar.filter.frequency, (200 + 900 * t) * inside);
      slide(snd.rumble.gain.gain, 0.05 + 0.06 * t);
      slide(snd.rumble.source.frequency, 45 + 40 * t);
      slide(snd.whine.gain.gain, 0.01 + 0.015 * t);
      slide(snd.whine.source.frequency, 800 + 900 * t);
    } else if (plane.sound === 'heli') {
      // A helicopter: the "whup-whup-whup" of the rotor, and a soft engine whine
      const v = Math.abs(jet.throttle - 0.5) * 2;
      chopLoud = 1.1 * inside * Math.min(1, rotorSpin / 20);
      slide(snd.chop.pulser.frequency, 4 + 9 * (rotorSpin / 28));
      slide(snd.roar.gain.gain, 0.08 + 0.08 * v);
      slide(snd.roar.filter.frequency, 300 + 400 * v);
      slide(snd.rumble.gain.gain, 0.08);
      slide(snd.rumble.source.frequency, 50);
      slide(snd.whine.gain.gain, 0.012 + 0.01 * v);
      slide(snd.whine.source.frequency, 1200 + 600 * v);
    } else {
      // A fighter jet: loud roar and a high whine
      slide(snd.roar.gain.gain, 0.22 + 0.4 * t);
      slide(snd.roar.filter.frequency, (250 + 1500 * t) * inside);
      slide(snd.rumble.gain.gain, 0.10 + 0.10 * t);
      slide(snd.rumble.source.frequency, 55 + 70 * t);
      slide(snd.whine.gain.gain, 0.012 + 0.02 * t);
      slide(snd.whine.source.frequency, 1700 + 2000 * t);
    }
    slide(snd.burner.gain.gain, burnerOn() ? 0.7 : 0);
    slide(snd.wind.gain.gain, 0.4 * fast * inside);
    slide(snd.wind.filter.frequency, 500 + 1500 * fast);

    // Warning beeps when stalling or about to hit the ground
    const g = jetParts.group.position;
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(jetParts.group.quaternion);
    const aboveGround = g.y - jetGearHeight - Math.max(0, groundHeight(g.x, g.z));
    const danger = !plane.heli && !jet.onGround && (jet.speed < plane.stall || (aboveGround < 150 && nose.y * jet.speed < -15));
    beepTimer -= dt;
    if (danger && beepTimer <= 0) { sfx.beep(); beepTimer = 0.6; }
  } else if (mode === 'drive') {
    // The tank engine: a low, rumbly "brrrrr" that gets louder as you go faster
    const s = Math.min(1, Math.abs(jet.speed) / plane.maxSpeed);
    const boat = plane.boat;           // A boat engine is higher and louder, with the rushing of the water
    slide(snd.roar.gain.gain, boat ? 0.1 + 0.2 * s : 0.05 + 0.1 * s);
    slide(snd.roar.filter.frequency, boat ? 250 + 900 * s : 150 + 350 * s);
    slide(snd.rumble.gain.gain, boat ? 0.12 + 0.12 * s : 0.2 + 0.12 * s);
    slide(snd.rumble.source.frequency, boat ? 40 + 60 * s : 26 + 34 * s);
    slide(snd.whine.gain.gain, 0);
    slide(snd.burner.gain.gain, 0);
    slide(snd.wind.gain.gain, boat ? 0.03 + 0.12 * s : 0.02);
    slide(snd.wind.filter.frequency, 400);
  } else {
    // Walking (or crashed): engine off, just a gentle breeze
    slide(snd.roar.gain.gain, 0);
    slide(snd.rumble.gain.gain, 0);
    slide(snd.whine.gain.gain, 0);
    slide(snd.burner.gain.gain, 0);
    slide(snd.wind.gain.gain, mode === 'walk' ? 0.04 : 0);
    slide(snd.wind.filter.frequency, 400);
  }
  slide(snd.chop.volume.gain, chopLoud);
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
  ctx.fillText(plane.heli ? (jet.throttle > 0.55 ? 'LIFT UP' : jet.throttle < 0.45 ? 'LIFT DOWN' : 'HOVER') : 'PWR ' + Math.round(jet.throttle * 100) + '%' + (burnerOn() ? '  BURNER' : ''), cx - u * 150, cy + u * 40);

  // Warnings
  ctx.textAlign = 'center';
  const flash = Math.floor(performance.now() / 300) % 2 === 0;
  const aboveGround = g.position.y - jetGearHeight - Math.max(0, groundHeight(g.position.x, g.position.z));
  if (!plane.heli && !jet.onGround && jet.speed < plane.stall && flash) {
    ctx.fillStyle = 'rgba(255,80,60,0.95)';
    ctx.fillText('STALL - NOSE DOWN!', cx, cy + u * 60);
  } else if (!plane.heli && !jet.onGround && aboveGround < 150 && nose.y * jet.speed < -15 && flash) {
    ctx.fillStyle = 'rgba(255,80,60,0.95)';
    ctx.fillText('PULL UP!', cx, cy + u * 60);
  }

  // Update the throttle slider on screen
  throttleFill.style.height = (jet.throttle * 100) + '%';
  throttleLabel.textContent = plane.heli ? (jet.throttle > 0.55 ? 'UP ⬆️' : jet.throttle < 0.45 ? 'DOWN ⬇️' : 'HOVER') : Math.round(jet.throttle * 100) + '%';
}

// ===================================================================================
// 10b. PLAY TOGETHER: up to 5 players, each on their own device, joined with a secret code.
// It uses PeerJS (loaded in index.html) to connect the devices. One player is the "host" and makes the code.
// The others "join" with it. Everybody sends where they are about 10 times a second, and the host passes it on.
// No names, no chat, no pictures: just where your plane is, and which colour you are.
// ===================================================================================
const maxPlayers = 5;
const playerColors = [0xe8453c, 0x3c8de8, 0x3cc46a, 0xf2c230, 0xb15be8];
const playerDots = ['🔴', '🔵', '🟢', '🟡', '🟣'];
const codeLetters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';    // No 0, O, 1, I or L, so codes are easy to read out loud
const online = { peer: null, role: null, code: '', myIndex: 0, hostConn: null, guests: {}, remotes: {}, sendTimer: 0, time: 0, joinTimer: null };

const mpBtn = document.getElementById('mpBtn'), mpPanel = document.getElementById('mpPanel');
const mpIntro = document.getElementById('mpIntro'), mpGame = document.getElementById('mpGame');
const mpStatus = document.getElementById('mpStatus'), mpCodeInput = document.getElementById('mpCodeInput');
const mpCodeShow = document.getElementById('mpCodeShow'), mpPlayers = document.getElementById('mpPlayers');
function say(text) { mpStatus.textContent = text; }
function playerCount() { return 1 + (online.role === 'host' ? Object.keys(online.guests).length : Object.keys(online.remotes).length); }

function updateOnlineUI() {
  const on = !!online.role;
  mpBtn.textContent = on ? '🌐 ' + online.code + ' · ' + playerCount() + '/' + maxPlayers : '🌐 Play together';
  mpIntro.classList.toggle('hidden', on);
  mpGame.classList.toggle('hidden', !on);
  mpCodeShow.textContent = online.code;
  mpPlayers.textContent = '';
  if (!on) return;
  const here = [online.myIndex].concat(Object.keys(online.remotes).map(Number)).sort();
  here.forEach(function (i) {
    const row = document.createElement('div');
    row.textContent = playerDots[i] + ' Player ' + (i + 1) + (i === online.myIndex ? ' (you)' : '');
    mpPlayers.appendChild(row);
  });
}

mpBtn.addEventListener('click', function () { mpPanel.classList.toggle('hidden'); updateOnlineUI(); });
document.getElementById('mpClose').addEventListener('click', function () { mpPanel.classList.add('hidden'); });
document.getElementById('mpStart').addEventListener('click', function () { hostGame(0); });
document.getElementById('mpJoin').addEventListener('click', function () { joinGame(mpCodeInput.value); });
document.getElementById('mpLeave').addEventListener('click', function () { leaveGame('You left the game.'); });

// ---- Other players, as we see them ----
function makeRemote(index) {
  const color = playerColors[index];
  const person = buildPerson(color);
  person.group.visible = false;
  scene.add(person.group);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 160, 10, 1, true),    // A tall coloured beam, so you can spot your friends from far away
    new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  beam.geometry.translate(0, 80, 0);
  beam.visible = false;
  scene.add(beam);
  let label = null;
  try {                                                                                  // A little "P2" sign above them
    const canvas = document.createElement('canvas');
    canvas.width = 128; canvas.height = 64;
    const c = canvas.getContext('2d');
    c.fillStyle = '#' + ('000000' + color.toString(16)).slice(-6);
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#ffffff';
    c.font = 'bold 44px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('P' + (index + 1), 64, 34);
    label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
    label.visible = false;
    scene.add(label);
  } catch (e) { label = null; }
  return { index: index, type: null, vehicle: null, parts: null, person: person, beam: beam, label: label,
           tp: new THREE.Vector3(), tq: new THREE.Quaternion(), tv: false, walking: false, pp: new THREE.Vector3(), ph: 0,
           walkTime: 0, fresh: true, seen: online.time };
}

function setRemoteVehicle(r, type) {
  if (r.vehicle) scene.remove(r.vehicle);
  r.type = type;
  r.parts = PLANES[type].build();
  r.vehicle = r.parts.group;
  r.vehicle.visible = false;
  scene.add(r.vehicle);
}

function removeRemote(index) {
  const r = online.remotes[index];
  if (!r) return;
  [r.vehicle, r.person.group, r.beam, r.label].forEach(function (o) { if (o) scene.remove(o); });
  delete online.remotes[index];
  updateOnlineUI();
}

// Is this a number we can trust? (Messages come from other people's devices, so we check everything.)
function goodNumber(n) { return typeof n === 'number' && isFinite(n) && Math.abs(n) < 20000; }
function readState(d) {
  if (!d || typeof d !== 'object' || d.t !== 's' || typeof d.ty !== 'string' || !Object.prototype.hasOwnProperty.call(PLANES, d.ty)) return null;
  if (!Array.isArray(d.v) || d.v.length !== 8 || !d.v.every(goodNumber)) return null;
  let w = null;
  if (d.w !== null && d.w !== undefined) {
    if (!Array.isArray(d.w) || d.w.length !== 4 || !d.w.every(goodNumber)) return null;
    w = d.w.slice();
  }
  return { ty: d.ty, v: d.v.slice(), w: w };
}

function applyRemoteState(index, s) {
  let r = online.remotes[index];
  if (!r) {
    r = online.remotes[index] = makeRemote(index);
    showMessage(playerDots[index] + ' Player ' + (index + 1) + ' is here!', 2.5);
    updateOnlineUI();
  }
  if (r.type !== s.ty) setRemoteVehicle(r, s.ty);
  r.seen = online.time;
  r.tp.set(s.v[0], s.v[1], s.v[2]);
  r.tq.set(s.v[3], s.v[4], s.v[5], s.v[6]);
  if (r.tq.lengthSq() < 0.0001) r.tq.identity(); else r.tq.normalize();
  r.tv = s.v[7] === 1;
  r.walking = !!s.w;
  if (s.w) { r.pp.set(s.w[0], s.w[1], s.w[2]); r.ph = s.w[3]; }
  if (r.fresh) {                                              // The first time, just appear there
    r.fresh = false;
    r.vehicle.position.copy(r.tp); r.vehicle.quaternion.copy(r.tq);
    r.person.group.position.copy(r.pp); r.person.group.rotation.y = r.ph;
  }
}

function updateRemotes(dt) {
  const ease = 1 - Math.exp(-10 * dt);
  for (const k in online.remotes) {
    const r = online.remotes[k];
    if (online.time - r.seen > 8) { removeRemote(Number(k)); continue; }      // Gone quiet for a while: they left
    if (r.vehicle.position.distanceTo(r.tp) > 300) r.vehicle.position.copy(r.tp);   // Far away: jump there
    r.vehicle.position.lerp(r.tp, ease);
    r.vehicle.quaternion.slerp(r.tq, ease);
    r.vehicle.visible = r.tv;
    const before = r.person.group.position.clone();
    if (before.distanceTo(r.pp) > 300) r.person.group.position.copy(r.pp);
    r.person.group.position.lerp(r.pp, ease);
    const turn = Math.atan2(Math.sin(r.ph - r.person.group.rotation.y), Math.cos(r.ph - r.person.group.rotation.y));
    r.person.group.rotation.y += turn * ease;
    r.person.group.visible = r.walking;
    // Walking: swing the arms and legs
    const pace = r.walking && dt > 0 ? before.distanceTo(r.person.group.position) / dt : 0;
    if (pace > 0.5) {
      r.walkTime += dt * pace * 1.6;
      const swing = Math.sin(r.walkTime) * 0.6;
      r.person.legL.rotation.x = swing; r.person.legR.rotation.x = -swing; r.person.armL.rotation.x = -swing; r.person.armR.rotation.x = swing;
    } else {
      r.person.legL.rotation.x = r.person.legR.rotation.x = r.person.armL.rotation.x = r.person.armR.rotation.x = 0;
    }
    if (r.parts && !r.walking && r.tv) {                                      // Spin their rotors and radar
      if (r.parts.rotor) { r.parts.rotor.rotation.y += 25 * dt; r.parts.tailRotor.rotation.x += 45 * dt; }
      if (r.parts.radar) r.parts.radar.rotation.y += 2.5 * dt;
    }
    // The coloured beam and the sign follow them
    const focus = r.walking ? r.person.group.position : r.vehicle.position;
    const shown = r.walking || r.tv;
    r.beam.visible = shown;
    r.beam.position.copy(focus);
    if (r.label) {
      r.label.visible = shown;
      r.label.position.set(focus.x, focus.y + (r.walking ? 3.2 : 7 + PLANES[r.type].length * 0.2), focus.z);
      const size = Math.max(3, camera.position.distanceTo(focus) * 0.03);       // Bigger when far away, so you can still read it
      r.label.scale.set(size * 2, size, 1);
    }
  }
}

// ---- Sending where we are ----
function round(n, places) { const m = Math.pow(10, places); return Math.round(n * m) / m; }
function myState() {
  const g = jetParts.group, p = g.position, q = g.quaternion, pp = person.group.position;
  return { t: 's', i: online.myIndex, ty: planeType,
           v: [round(p.x, 2), round(p.y, 2), round(p.z, 2), round(q.x, 3), round(q.y, 3), round(q.z, 3), round(q.w, 3), g.visible ? 1 : 0],
           w: person.group.visible ? [round(pp.x, 2), round(pp.y, 2), round(pp.z, 2), round(me.heading, 3)] : null };
}
function sendTo(conn, data) { try { if (conn && conn.open) conn.send(data); } catch (e) {} }

function updateOnline(dt) {
  online.time += dt;
  if (!online.role) return;
  online.sendTimer += dt;
  if (online.sendTimer < 0.1) return;
  online.sendTimer = 0;
  const state = myState();
  if (online.role === 'host') { for (const k in online.guests) sendTo(online.guests[k], state); }
  else sendTo(online.hostConn, state);
}

// ---- Starting, joining and leaving ----
function leaveGame(why) {
  if (online.joinTimer) { clearTimeout(online.joinTimer); online.joinTimer = null; }
  try { if (online.hostConn) online.hostConn.close(); } catch (e) {}
  for (const k in online.guests) { try { online.guests[k].close(); } catch (e) {} }
  try { if (online.peer) online.peer.destroy(); } catch (e) {}
  for (const k in online.remotes) removeRemote(Number(k));
  clearRemoteShots();
  for (let i = 0; i < maxPlayers; i++) { scores[i] = 0; kills[i] = 0; }
  online.peer = null; online.role = null; online.code = ''; online.myIndex = 0; online.hostConn = null; online.guests = {};
  person.shirt.color.setHex(0x3366ff);                           // Back to the normal blue shirt
  updateOnlineUI();
  say(why || '');
}
function fail(text) { leaveGame(); say(text); }

function makeCode() { let c = ''; for (let i = 0; i < 4; i++) c += codeLetters[Math.floor(Math.random() * codeLetters.length)]; return c; }

function hostGame(tries) {
  if (online.role || (tries === 0 && online.peer)) return;       // (already starting a game)
  if (typeof Peer === 'undefined') { say("Can't reach the connection tool. Check the internet and reload. 🌐"); return; }
  const code = makeCode();
  say('Making your game...');
  let peer;
  try { peer = new Peer('jetisland-' + code); } catch (e) { say("This device can't play together. 😕"); return; }
  online.peer = peer;
  peer.on('open', function () {
    online.role = 'host'; online.code = code; online.myIndex = 0; online.guests = {};
    person.shirt.color.setHex(playerColors[0]);
    updateOnlineUI();
    say('Tell your friends this code. Up to 5 can play! 🎉');
  });
  peer.on('connection', function (conn) {
    if (conn.open) onGuestConnected(conn); else conn.on('open', function () { onGuestConnected(conn); });
  });
  peer.on('disconnected', function () { try { peer.reconnect(); } catch (e) {} });
  peer.on('error', function (err) {
    if (err && err.type === 'unavailable-id' && !online.role && tries < 6) { online.peer = null; try { peer.destroy(); } catch (e) {} hostGame(tries + 1); return; }
    if (!online.role) fail('Could not start a game (' + ((err && err.type) || 'error') + '). Check the internet. 🌐');
  });
}

function onGuestConnected(conn) {
  let idx = 1;
  while (idx < maxPlayers && online.guests[idx]) idx++;
  if (idx >= maxPlayers) {                                         // Already 5 players
    sendTo(conn, { t: 'full' });
    setTimeout(function () { try { conn.close(); } catch (e) {} }, 400);
    return;
  }
  conn._idx = idx;
  online.guests[idx] = conn;
  sendTo(conn, { t: 'welcome', you: idx });
  const down = [];
  targets.forEach(function (t, n) { if (!t.alive) down.push(n); });
  sendTo(conn, { t: 'sync', down: down, sc: scores.slice(), kl: kills.slice() });   // So the new player sees the same fallen towers and scores
  conn.on('data', function (d) {
    if (d && (d.t === 'k' || d.t === 'd')) {                       // A tower fell, or somebody was shot down
      if (applyEvent(idx, d)) relayEvent(idx, d);
      return;
    }
    if (d && d.t === 'f') {                                        // A shot from this player
      const f = readShot(d);
      if (f) { spawnRemoteShot(idx, f); relayShot(idx, f); }
      return;
    }
    const s = readState(d);
    if (!s) return;
    applyRemoteState(idx, s);                                      // (we decide who they are, not them)
    const out = { t: 's', i: idx, ty: s.ty, v: s.v, w: s.w };
    for (const k in online.guests) if (Number(k) !== idx) sendTo(online.guests[k], out);   // Pass it on to everybody else
  });
  const gone = function () {
    if (online.guests[idx] !== conn) return;
    delete online.guests[idx];
    removeRemote(idx);
    for (const k in online.guests) sendTo(online.guests[k], { t: 'left', i: idx });
    updateOnlineUI();
    showMessage(playerDots[idx] + ' Player ' + (idx + 1) + ' left', 2.5);
  };
  conn.on('close', gone);
  conn.on('error', gone);
  updateOnlineUI();
}

function joinGame(text) {
  if (online.role || online.peer) return;                         // (already joining a game)
  const code = String(text || '').trim().toUpperCase();
  if (!/^[A-Z2-9]{4}$/.test(code)) { say('Type the 4-letter code first. ✏️'); return; }
  if (typeof Peer === 'undefined') { say("Can't reach the connection tool. Check the internet and reload. 🌐"); return; }
  say('Joining...');
  let peer;
  try { peer = new Peer(); } catch (e) { say("This device can't play together. 😕"); return; }
  online.peer = peer;
  online.joinTimer = setTimeout(function () { fail("Couldn't reach that game. Check the code and the internet. 🌐"); }, 15000);
  peer.on('open', function () {
    const conn = peer.connect('jetisland-' + code, { reliable: true, serialization: 'json' });
    conn.on('data', function (d) { onGuestData(conn, code, d); });
    const lost = function () { if (online.hostConn === conn) leaveGame('The host left the game. 👋'); };
    conn.on('close', lost);
    conn.on('error', lost);
    online.hostConn = conn;
  });
  peer.on('error', function (err) {
    if (err && err.type === 'peer-unavailable') fail('No game with that code. Check it and try again. 🔎');
    else if (!online.role) fail('Could not join (' + ((err && err.type) || 'error') + '). Check the internet. 🌐');
  });
}

function onGuestData(conn, code, d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'welcome') {
    if (!Number.isInteger(d.you) || d.you < 1 || d.you >= maxPlayers) return;
    if (online.joinTimer) { clearTimeout(online.joinTimer); online.joinTimer = null; }
    online.role = 'guest'; online.code = code; online.myIndex = d.you;
    person.shirt.color.setHex(playerColors[d.you]);
    updateOnlineUI();
    say('You are ' + playerDots[d.you] + ' Player ' + (d.you + 1) + '. Have fun! 🎉');
    mpPanel.classList.add('hidden');
  } else if (d.t === 'full') {
    fail('That game is full (5 players). 😕');
  } else if (d.t === 'left') {
    if (Number.isInteger(d.i) && d.i >= 0 && d.i < maxPlayers) removeRemote(d.i);
  } else if ((d.t === 'k' || d.t === 'd') && online.role === 'guest') {
    if (!Number.isInteger(d.i) || d.i < 0 || d.i >= maxPlayers || d.i === online.myIndex) return;
    applyEvent(d.i, d);
  } else if (d.t === 'sync' && online.role === 'guest') {                  // Catch up: which towers are down, and the scores
    if (Array.isArray(d.down)) d.down.forEach(function (n) {
      if (Number.isInteger(n) && n >= 0 && n < targets.length && targets[n].alive) { targets[n].alive = false; scene.remove(targets[n].group); targetsHit++; }
    });
    [['sc', scores], ['kl', kills]].forEach(function (pair) {
      const a = d[pair[0]];
      if (Array.isArray(a) && a.length === maxPlayers && a.every(function (n) { return Number.isInteger(n) && n >= 0 && n < 100000; })) a.forEach(function (n, i) { pair[1][i] = n; });
    });
    showScore();
  } else if (d.t === 'f' && online.role === 'guest') {
    if (!Number.isInteger(d.i) || d.i < 0 || d.i >= maxPlayers || d.i === online.myIndex) return;
    const f = readShot(d);
    if (f) spawnRemoteShot(d.i, f);
  } else if (d.t === 's' && online.role === 'guest') {
    if (!Number.isInteger(d.i) || d.i < 0 || d.i >= maxPlayers || d.i === online.myIndex) return;
    const s = readState(d);
    if (s) applyRemoteState(d.i, s);
  }
}

// ===================================================================================
// 10c. SHOOTING EACH OTHER: everybody sees everybody's shots, and shots take away health.
// When you fire, your device tells the others "a bomb left HERE going THAT way". Each device then flies the
// shot by itself. Every player's own device decides if THEY got hit (so nobody can cheat to hurt you).
// ===================================================================================
const maxHealth = 100;
let health = maxHealth, hurtFlash = 0, healWait = 0, safeTime = 0;
// What each shot is like: gravity, how long it flies, damage, and how big its boom is (0 = bullet, only a direct hit hurts)
const shotKinds = {
  u: { grav: 6,  life: 3,  damage: 4,  blast: 0 },     // machine gun bullet
  d: { grav: 25, life: 20, damage: 40, blast: 25 },    // bomb
  m: { grav: 0,  life: 8,  damage: 45, blast: 16 },    // missile
  s: { grav: 8,  life: 8,  damage: 35, blast: 12 }     // tank shell
};
const remoteShots = [];
const healthBox = document.getElementById('health'), healthBar = document.getElementById('healthBar'), hurtBox = document.getElementById('hurt');

function shotMesh(kind) {
  if (kind === 'd') return buildBomb();
  if (kind === 'm') return buildMissile();
  if (kind === 's') { const m = new THREE.Mesh(bombShape, bombColor); m.scale.set(0.6, 0.6, 1.6); return m; }
  return new THREE.Mesh(bulletShape, bulletColor);
}

// A tiny flash where a bullet hits something
function spark(x, y, z) {
  const mesh = new THREE.Mesh(blastShape, new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9 }));
  mesh.position.set(x, y, z);
  mesh.scale.setScalar(0.3);
  scene.add(mesh);
  blasts.push({ mesh: mesh, grow: 6, rise: 0, life: 0.25, age: 0, start: 0.9 });
}

// Where is a player, and how big is the "hit zone" around them?
function hitZone(r) {
  if (r.walking) return { p: r.person.group.position, y: 1, rad: 1.6 };
  if (r.tv && r.type) return { p: r.vehicle.position, y: 0, rad: Math.max(3, PLANES[r.type].length * 0.4) };
  return null;
}
function myHitZone() {
  if (mode === 'walk') return { p: person.group.position, y: 1, rad: 1.6 };
  if (mode === 'fly' || mode === 'drive') return { p: jetParts.group.position, y: 0, rad: Math.max(3, plane.length * 0.4) };
  return null;
}
// Does the line from the old spot to the new spot go through a ball? Gives back the spot, or null.
function lineHitsBall(ox, oy, oz, x, y, z, cx, cy, cz, rad) {
  const dx = x - ox, dy = y - oy, dz = z - oz, len2 = dx * dx + dy * dy + dz * dz;
  let t = len2 > 0 ? ((cx - ox) * dx + (cy - oy) * dy + (cz - oz) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = ox + dx * t, py = oy + dy * t, pz = oz + dz * t;
  return Math.hypot(px - cx, py - cy, pz - cz) < rad ? { x: px, y: py, z: pz } : null;
}
// Did a shot hit one of the OTHER players (not "skip")? Only for show: they decide for themselves if they lost health.
function hitPlayers(ox, oy, oz, x, y, z, skip) {
  for (const k in online.remotes) {
    if (Number(k) === skip) continue;
    const zone = hitZone(online.remotes[k]);
    if (!zone) continue;
    const hit = lineHitsBall(ox, oy, oz, x, y, z, zone.p.x, zone.p.y + zone.y, zone.p.z, zone.rad);
    if (hit) return hit;
  }
  return null;
}

// ---- Telling the others about my shots ----
function sendShot(kind, pos, vel) {
  if (!online.role) return;
  const msg = { t: 'f', i: online.myIndex, k: kind, p: [round(pos.x, 1), round(pos.y, 1), round(pos.z, 1)], v: [round(vel.x, 1), round(vel.y, 1), round(vel.z, 1)] };
  if (lock.target !== null) msg.h = lock.target;                    // (who it is chasing)
  if (online.role === 'host') { for (const k in online.guests) sendTo(online.guests[k], msg); }
  else sendTo(online.hostConn, msg);
}
// Events everybody must know about: a tower fell ('k'), or somebody was shot down ('d')
function sendEvent(msg) {
  if (!online.role) return;
  msg.i = online.myIndex;
  if (online.role === 'host') { for (const k in online.guests) sendTo(online.guests[k], msg); }
  else sendTo(online.hostConn, msg);
}
// Returns true if it was a good event (so the host can pass it on)
function applyEvent(from, d) {
  if (d.t === 'k') {
    if (!Number.isInteger(d.n) || d.n < 0 || d.n >= targets.length || !targets[d.n].alive) return false;
    knockDown(targets[d.n], from);
    return true;
  }
  if (d.t === 'd') {
    if (!Number.isInteger(d.by) || d.by < 0 || d.by >= maxPlayers || d.by === from) return false;
    kills[d.by]++;
    if (d.by === online.myIndex) showMessage('You shot down ' + playerDots[from] + ' Player ' + (from + 1) + '! 🎉', 2.5);
    else showMessage(playerDots[d.by] + ' Player ' + (d.by + 1) + ' shot down ' + playerDots[from] + ' Player ' + (from + 1) + '!', 2.5);
    return true;
  }
  return false;
}
function relayEvent(from, d) {
  const msg = d.t === 'k' ? { t: 'k', i: from, n: d.n } : { t: 'd', i: from, by: d.by };
  for (const k in online.guests) if (Number(k) !== from) sendTo(online.guests[k], msg);
}

function relayShot(from, f) {                                      // (the host passes a guest's shot on to the other guests)
  const msg = { t: 'f', i: from, k: f.k, p: f.p, v: f.v };
  if (f.h !== null) msg.h = f.h;
  for (const k in online.guests) if (Number(k) !== from) sendTo(online.guests[k], msg);
}
function readShot(d) {
  if (!d || typeof d.k !== 'string' || !Object.prototype.hasOwnProperty.call(shotKinds, d.k)) return null;
  if (!Array.isArray(d.p) || d.p.length !== 3 || !d.p.every(goodNumber)) return null;
  if (!Array.isArray(d.v) || d.v.length !== 3 || !d.v.every(goodNumber)) return null;
  if (Math.hypot(d.v[0], d.v[1], d.v[2]) > 1000) return null;       // Nothing flies that fast
  const h = Number.isInteger(d.h) && d.h >= 0 && d.h < maxPlayers ? d.h : null;     // Who it chases (or nobody)
  return { k: d.k, p: d.p.slice(), v: d.v.slice(), h: h };
}

function spawnRemoteShot(from, f) {
  if (remoteShots.length >= 150) return;                           // Too many at once: ignore the extras
  const mesh = shotMesh(f.k);
  mesh.position.set(f.p[0], f.p[1], f.p[2]);
  const vel = new THREE.Vector3(f.v[0], f.v[1], f.v[2]);
  if (vel.lengthSq() > 0) mesh.lookAt(mesh.position.clone().add(vel));
  scene.add(mesh);
  remoteShots.push({ mesh: mesh, vel: vel, kind: f.k, from: from, age: 0, home: f.h === from ? null : f.h });
  if (f.h === online.myIndex && f.k !== 'u') showMessage('⚠️ Something is chasing you!', 1.5);
  if (f.k === 'u') return;
  const dist = Math.hypot(f.p[0] - camera.position.x, f.p[2] - camera.position.z);      // Hear it, quieter when far away
  if (dist < 400) { if (f.k === 'm') sfx.rocket(); else if (f.k === 's') sfx.cannon(); else sfx.drop(); }
}

function updateRemoteShots(dt) {
  for (let i = remoteShots.length - 1; i >= 0; i--) {
    const b = remoteShots[i], p = b.mesh.position, kind = shotKinds[b.kind];
    b.vel.y -= kind.grav * dt;
    if (steerShot(b.vel, p, b.home, b.kind, dt) && b.kind === 'm') b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), b.vel.clone().normalize());
    const ox = p.x, oy = p.y, oz = p.z;
    p.addScaledVector(b.vel, dt);
    b.age += dt;
    if (b.kind !== 'u' && b.kind !== 'm') b.mesh.lookAt(p.x + b.vel.x, p.y + b.vel.y, p.z + b.vel.z);
    let at = null, hitMe = false;
    const mine = myHitZone();
    if (mine && safeTime <= 0) {
      at = lineHitsBall(ox, oy, oz, p.x, p.y, p.z, mine.p.x, mine.p.y + mine.y, mine.p.z, mine.rad);
      hitMe = !!at;
    }
    if (!at) at = hitPlayers(ox, oy, oz, p.x, p.y, p.z, b.from);      // Hit somebody else? (just for show)
    const hitGround = !at && p.y < Math.max(0, groundHeight(p.x, p.z));
    if (at || hitGround) {
      const x = at ? at.x : p.x, y = at ? at.y : Math.max(0, groundHeight(p.x, p.z)) + 0.5, z = at ? at.z : p.z;
      if (b.kind === 'u') { if (at) spark(x, y, z); else dust(x, z); }
      else explode(x, z, true, at ? y : undefined);
      if (b.kind === 'u') { if (hitMe) hurtMe(kind.damage, b.from); }
      else {
        const m = myHitZone();                                         // A boom hurts if you are close to it
        if (m && Math.hypot(x - m.p.x, y - (m.p.y + m.y), z - m.p.z) < kind.blast + m.rad) hurtMe(kind.damage, b.from);
      }
      scene.remove(b.mesh);
      remoteShots.splice(i, 1);
    } else if (b.age > kind.life) {
      scene.remove(b.mesh);
      remoteShots.splice(i, 1);
    }
  }
}
function clearRemoteShots() { remoteShots.forEach(function (b) { scene.remove(b.mesh); }); remoteShots.length = 0; }

// ---- Lock on! Press L (or tap 🎯 Lock) while an opponent is in front of you. Every shot you fire then chases them. ----
const lock = { target: null, marker: null };
const lockRange = 2500;                      // How far away you can lock on (meters)
const lockCone = 0.6;                        // How far off-center they can be (about 35 degrees)
const homeTurn = { u: 1.8, d: 1.4, m: 3.5, s: 1.6 };    // How fast each kind of shot can turn (radians per second): missiles turn best
const homeMinSpeed = { d: 90 };              // A chasing bomb gets pushed along so it can reach them

// Where is player number "idx" right now? (For chasing.) Gives a Vector3, or null if they aren't here.
function targetPos(idx) {
  if (idx === null || idx === undefined) return null;
  let zone = null;
  if (online.role && idx === online.myIndex) zone = myHitZone();
  else if (online.remotes[idx]) zone = hitZone(online.remotes[idx]);
  return zone ? new THREE.Vector3(zone.p.x, zone.p.y + zone.y, zone.p.z) : null;
}

// Turn a shot's speed a little toward its target. Gives back true if it is chasing.
function steerShot(vel, pos, idx, kind, dt) {
  if (idx === null || idx === undefined) return false;
  const t = targetPos(idx);
  const speed = vel.length();
  if (!t || speed < 1) return false;
  const want = t.sub(pos);
  if (want.lengthSq() < 1) return false;
  want.normalize();
  const dir = vel.clone().multiplyScalar(1 / speed);
  const ang = dir.angleTo(want);
  if (ang > 1.8) return false;                                     // It already flew past them: no U-turns
  if (ang > 1e-4) dir.lerp(want, Math.min(1, homeTurn[kind] * dt / ang)).normalize();
  vel.copy(dir.multiplyScalar(Math.max(speed, homeMinSpeed[kind] || 0)));
  return true;
}

function toggleLock() {
  if (lock.target !== null) { lock.target = null; showMessage('Lock off', 1); return; }
  if (!online.role) { showMessage('Lock on needs other players! 🌐', 2); return; }
  if (mode !== 'fly' && mode !== 'drive') return;
  const g = jetParts.group;
  const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
  let best = null, bestAngle = lockCone;
  for (const k in online.remotes) {
    const t = targetPos(Number(k));
    if (!t) continue;
    const to = t.sub(g.position), dist = to.length();
    if (dist > lockRange || dist < 1) continue;
    const ang = nose.angleTo(to.normalize());
    if (ang < bestAngle) { bestAngle = ang; best = Number(k); }
  }
  if (best === null) { showMessage('Nobody in front of you 🎯', 1.5); return; }
  lock.target = best;
  sfx.clunk();
  showMessage('🎯 Locked on ' + playerDots[best] + ' Player ' + (best + 1) + '!', 1.5);
}

function updateLock(dt) {
  if (lock.target !== null) {
    const t = targetPos(lock.target);
    if (!t || (mode !== 'fly' && mode !== 'drive') || t.distanceTo(jetParts.group.position) > lockRange * 1.5) {
      lock.target = null;
      if (mode === 'fly' || mode === 'drive') showMessage('Lost them 👀', 1.5);
    }
  }
  lockBtn.classList.toggle('hidden', !online.role || (mode !== 'fly' && mode !== 'drive'));
  lockBtn.textContent = lock.target !== null ? '🎯 Locked ' + playerDots[lock.target] : '🎯 Lock';
  if (!lock.marker) {                                              // A red box that sits on whoever you locked
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const c = canvas.getContext('2d');
      c.strokeStyle = '#ff2a2a'; c.lineWidth = 6;
      c.strokeRect(6, 6, 52, 52);
      lock.marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthTest: false }));
      lock.marker.visible = false;
      scene.add(lock.marker);
    } catch (e) { lock.marker = { visible: false, position: new THREE.Vector3(), scale: new THREE.Vector3() }; }
  }
  const at = lock.target !== null ? targetPos(lock.target) : null;
  lock.marker.visible = !!at;
  if (at) {
    lock.marker.position.copy(at);
    const size = Math.max(8, camera.position.distanceTo(at) * 0.06);
    lock.marker.scale.set(size, size, 1);
  }
}

// ---- The scoreboard: towers 🎯 and players shot down 💥 for each player ----
const boardBox = document.getElementById('board');
let boardText = null;
function updateBoard() {
  let text = '';
  if (online.role) {
    const here = [online.myIndex].concat(Object.keys(online.remotes).map(Number)).sort();
    text = here.map(function (i) {
      const row = playerDots[i] + ' ' + scores[i] + '🎯 ' + kills[i] + '💥';
      return i === online.myIndex ? '[ ' + row + ' ]' : row;
    }).join('   ');
  }
  if (text !== boardText) { boardText = text; boardBox.textContent = text; boardBox.style.display = text ? '' : 'none'; }
}

// ---- Health ----
function refillHealth() { health = maxHealth; safeTime = 2; healWait = 0; }

function hurtMe(amount, by) {
  if (mode === 'crashed' || safeTime > 0) return;
  health = Math.max(0, health - amount);
  hurtFlash = 0.35;
  healWait = 5;                                                    // Health starts coming back after 5 quiet seconds
  if (health > 0) return;
  const killer = Number.isInteger(by) && by !== online.myIndex ? by : null;
  if (killer !== null) { kills[killer]++; sendEvent({ t: 'd', by: killer }); }        // Count it, and tell everybody who shot us down
  const who = killer === null ? '' : ' by ' + playerDots[killer] + ' Player ' + (killer + 1);
  if (mode === 'walk') {                                           // Knocked out while walking: back to your aircraft
    showMessage('Knocked out' + who + '! 💫', 2.5);
    parkJet();
    putPersonByAircraft();
    refillHealth();
  } else {
    crash('Shot down' + who + '! 💥', false);                                 // (you start again after the crash, with full health)
  }
}

function updateHealth(dt) {
  safeTime -= dt;
  hurtFlash = Math.max(0, hurtFlash - dt);
  if (!online.role) { healthBox.style.display = 'none'; hurtBox.style.opacity = 0; if (health < maxHealth) health = maxHealth; return; }
  if (mode !== 'crashed' && health < maxHealth) {
    healWait -= dt;
    if (healWait <= 0) health = Math.min(maxHealth, health + 4 * dt);   // Slowly feel better
  }
  healthBox.style.display = '';
  healthBar.style.width = Math.round(health) + '%';
  healthBar.style.background = health > 60 ? '#3cc46a' : health > 30 ? '#f2c230' : '#e8453c';
  hurtBox.style.opacity = hurtFlash > 0 ? hurtFlash / 0.35 * 0.5 : 0;
}

// ===================================================================================
// 11. THE GAME LOOP: runs about 60 times every second
// ===================================================================================
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); // Seconds since the last frame
  last = now;

  if (mode === 'walk') updateWalking(dt);
  else if (mode === 'fly') { if (plane.heli) updateHeli(dt); else updateFlying(dt); }
  else if (mode === 'drive') { if (plane.boat) updateBoat(dt); else updateDriving(dt); }
  else updateCrash(dt);

  // Show only the buttons you can use right now
  throttleBox.classList.toggle('hidden', mode !== 'fly');
  document.getElementById('abZone').style.display = plane.burner ? '' : 'none';
  const canNew = mode === 'walk' || canSwitch();            // The ✈️ New plane button: while walking, or when stopped in a vehicle
  if (!canNew) switchOpen = false;
  switchBtn.classList.toggle('hidden', !canNew);
  switchBtn.textContent = switchOpen ? '✖ Close' : '✈️ New plane';
  showPicker(switchOpen);
  viewBtn.classList.toggle('hidden', mode !== 'fly');
  bombBtn.classList.toggle('hidden', mode !== 'fly' && mode !== 'drive');
  bombBtn.textContent = mode === 'drive' ? (plane.boat ? '🔫 Fire' : '💥 Fire') : '💣 Bomb';
  missileBtn.classList.toggle('hidden', mode !== 'fly');
  gunBtn.classList.toggle('hidden', mode !== 'fly' && mode !== 'walk');
  updateRotors(dt);
  updateBombs(dt);
  updateMissiles(dt);
  updateBullets(dt);
  updateShells(dt);
  updateBlasts(dt);
  updateTargets(dt);
  updateOnline(dt);
  updateRemotes(dt);
  updateRemoteShots(dt);
  updateLock(dt);
  updateBoard();
  updateHealth(dt);
  jumpBtn.classList.toggle('hidden', mode !== 'walk');
  travelBtn.classList.toggle('hidden', mode !== 'walk');
  travelBtn.textContent = place === 'carrier' ? '🏝️ Go to island' : '🚢 Go to carrier';
  actionBtn.classList.toggle('hidden', !actionReady);
  actionBtn.textContent = actionReady === 'in' ? (plane.boat ? 'Get in 🚤' : plane.vehicle ? 'Get in 🪖' : plane.heli ? 'Get in 🚁' : 'Get in ✈️') : actionReady === 'eject' ? 'Eject 🪂' : 'Get out 🚶';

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

showPreview();
markChosen();
showMessage(place === 'carrier' ? 'You are on the carrier! 🚢' : 'Find the aircraft carrier 🚢 to the south-west!', 5);
camera.position.set(person.group.position.x + Math.sin(me.heading) * 7, person.group.position.y + 3.2, person.group.position.z + Math.cos(me.heading) * 7);
requestAnimationFrame(frame);
