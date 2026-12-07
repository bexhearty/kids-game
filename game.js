// 1. Settings for the game: size, background color, and which functions to use.
const config = {
  type: Phaser.AUTO,          // Let Phaser pick the best way to draw
  width: 800,
  height: 600,
  backgroundColor: '#ffffff', // A blank white screen
  parent: 'game',             // Put the game inside the <div id="game">
  scale: {
    mode: Phaser.Scale.FIT,             // Shrink or grow the game to fit the screen (great for iPads)
    autoCenter: Phaser.Scale.CENTER_BOTH
  },
  input: {
    activePointers: 4         // Let up to 4 fingers touch the screen at once
  },
  scene: { create: create, update: update }
};

const speed = 200;     // How fast the characters move (pixels per second)
const turboSpeed = 2;  // Hold your Shift key to go this many times faster
const maxPlayers = 4;  // How many people can play at once

// How the F-16 flies. Like a real jet, it can never stop - it always flies forward.
const jetCruise = 350;      // Normal flying speed (pixels per second)
const jetMinSpeed = 220;    // Slowest it can fly (any slower and a real jet would fall!)
const jetMaxSpeed = 500;    // Fastest it can fly with the throttle all the way up
const afterburner = 1.5;    // Shift = afterburner: this many times faster
const jetTurnRate = 2.6;    // How fast it can turn (radians per second - about 150 degrees)

// Every new player gets a different shirt color, so you can tell who is who.
// Player 1 is blue, player 2 is red, player 3 is green, player 4 is orange.
const shirtColors = [0x3366ff, 0xee3333, 0x33aa44, 0xff9900];

let players = [];       // Everyone who is playing
let scene;              // The game scene, so we can add new players later
let arrowKeys;          // Player 1's keys: the arrow keys
let wasdKeys;           // Player 2's keys: W A S D
let shiftHeld = { ShiftLeft: false, ShiftRight: false }; // Which Shift keys are held down
let jetKeys = {};       // The keys that turn players into a jet: Enter for player 1, E for player 2

// 2. create() runs once at the start. We set things up here.
function create() {
  scene = this;

  // Player 1 is there from the start, in the middle of the screen.
  addPlayer(400, 300);

  // Ask Phaser to watch the keyboard for us.
  // (Some tablets have no keyboard, so we check first.)
  if (this.input.keyboard) {
    arrowKeys = this.input.keyboard.createCursorKeys();
    wasdKeys = this.input.keyboard.addKeys('W,A,S,D');
    jetKeys = this.input.keyboard.addKeys('ENTER,E');
  }
  players[0].keys = arrowKeys;
  players[0].turboKey = 'ShiftRight'; // Player 1 uses the right Shift key (next to the arrows)

  // Watch the left and right Shift keys separately, so each player has their own turbo.
  window.addEventListener('keydown', function (e) {
    if (e.code in shiftHeld) shiftHeld[e.code] = true;
  });
  window.addEventListener('keyup', function (e) {
    if (e.code in shiftHeld) shiftHeld[e.code] = false;
  });
  window.addEventListener('blur', function () {
    shiftHeld.ShiftLeft = shiftHeld.ShiftRight = false; // Forget Shift if you switch windows
  });

  // Touch controls: every finger controls its own character.
  this.input.on('pointerdown', function (finger) {
    const who = pickPlayerForFinger(finger);
    if (!who) return; // Already 4 players, all busy
    who.fingerId = finger.id;

    // Double-tap right on your character to turn into a jet (or back into a person).
    // (We check the second tap is near the first one, because a flying jet won't stay still!)
    const onCharacter = Phaser.Math.Distance.Between(finger.worldX, finger.worldY, who.character.x, who.character.y) < (who.isJet ? 55 : 45);
    const nearLastTap = Phaser.Math.Distance.Between(finger.worldX, finger.worldY, who.lastTapX, who.lastTapY) < 60;
    const now = Date.now();
    if (nearLastTap && now - who.lastTapTime < 350) {
      transform(who);
      who.lastTapTime = 0;
      who.target = null;
      return;
    }
    who.lastTapTime = onCharacter ? now : 0;
    who.lastTapX = finger.worldX;
    who.lastTapY = finger.worldY;

    setTarget(who, finger);
  });
  this.input.on('pointermove', function (finger) {
    if (!finger.isDown) return;
    const who = players.find(function (pl) { return pl.fingerId === finger.id; });
    if (who) setTarget(who, finger);
  });
  this.input.on('pointerup', function (finger) {
    const who = players.find(function (pl) { return pl.fingerId === finger.id; });
    if (who) who.fingerId = null; // Let go - the character still finishes walking to the spot
  });
}

// Build a new character out of simple shapes, and add them to the game.
function addPlayer(x, y) {
  const skin = 0xffcc99;
  const shirt = shirtColors[players.length]; // The next color in the list
  const pants = 0x444444;
  const s = scene;

  // Each shape's position is measured from the character's center (0, 0).
  // Legs and arms hang from the top (setOrigin(0.5, 0)), so they swing from the hip and shoulder.
  const legLeft  = s.add.rectangle(-5, 12, 7, 20, pants).setOrigin(0.5, 0);   // left leg
  const legRight = s.add.rectangle(5, 12, 7, 20, pants).setOrigin(0.5, 0);    // right leg
  const armLeft  = s.add.rectangle(-14, -13, 6, 22, skin).setOrigin(0.5, 0);  // left arm
  const armRight = s.add.rectangle(14, -13, 6, 22, skin).setOrigin(0.5, 0);   // right arm
  const body     = s.add.rectangle(0, 0, 20, 26, shirt);     // shirt
  const head     = s.add.circle(0, -22, 12, skin);           // head
  const eyeLeft  = s.add.circle(-4, -24, 2, 0x000000);       // left eye
  const eyeRight = s.add.circle(4, -24, 2, 0x000000);        // right eye
  const mouth    = s.add.rectangle(0, -17, 8, 2, 0x993333);  // mouth

  // A "container" groups all the shapes together, so they move as one character.
  // Shapes listed later are drawn on top of earlier ones.
  const person = s.add.container(0, 0, [
    legLeft, legRight, armLeft, armRight, body, head, eyeLeft, eyeRight, mouth
  ]);

  // The F-16 jet, made of shapes too. It points to the right, and we turn it to face where it's flying.
  const jet = buildJet(shirt);
  jet.group.setVisible(false); // Start as a person, not a jet

  // The character holds both the person and the jet. Only one is shown at a time.
  const character = s.add.container(clampX(x), clampY(y), [person, jet.group]);

  const newPlayer = {
    character: character,
    person: person,
    jet: jet.group,
    flame: jet.flame,
    shadow: jet.shadow,
    isJet: false,    // true when they've turned into an F-16
    lastTapTime: 0,  // When they last tapped on themselves (to spot a double-tap)
    lastTapX: 0, lastTapY: 0, // Where that tap was
    plane: jet.plane,
    jetSpeedNow: jetCruise, // How fast the jet is flying right now
    throttle: jetCruise,    // How fast the pilot wants to fly
    bank: 0,                // How much the jet is tilting into a turn (-1 to 1)
    targetTime: 0,          // How long the jet has been chasing a tapped spot
    legs: { left: legLeft, right: legRight },
    arms: { left: armLeft, right: armRight },
    walkTime: 0,     // How long they've been walking (used to time the steps)
    target: null,    // Where they're walking to after a tap (null = nowhere)
    fingerId: null,  // Which finger is controlling them right now (null = none)
    keys: null,      // Which keyboard keys move them (null = none)
    turboKey: null   // Which Shift key gives them turbo
  };
  players.push(newPlayer);
  return newPlayer;
}

// The outline of an F-16, seen from above, with the nose pointing right.
// These are the corners of the top half (x = forward/back, y = out toward the left wingtip).
// We flip them to make the bottom half, because the jet is the same on both sides.
const f16TopHalf = [
  [48, 0],                                          // tip of the nose
  [40, -1.6], [30, -3.2], [20, -4.6], [10, -5.6],   // nose and cockpit getting wider
  [4, -6.6], [-2, -8.6], [-7, -11],                 // the "strake" that blends into the wing
  [-22, -28],                                       // front edge of the wing, swept back
  [-29, -28],                                       // the clipped wingtip
  [-28, -9],                                        // back edge of the wing
  [-33, -8.5],                                      // body between wing and tail
  [-43, -19], [-48, -19],                           // tail wing (stabilator)
  [-46, -6], [-46, -4.6],                           // back of the tail wing
  [-52, -4]                                         // engine nozzle
];

// Make the whole outline: the top half, then the bottom half going back the other way.
// "size" makes it bigger, and (ox, oy) moves it.
function f16Outline(size, ox, oy) {
  const top = f16TopHalf.map(function (p) { return { x: ox + p[0] * size, y: oy + p[1] * size }; });
  const bottom = f16TopHalf.slice(1, -1).reverse().map(function (p) { return { x: ox + p[0] * size, y: oy - p[1] * size }; });
  return top.concat([{ x: ox - 52 * size, y: oy + 4 * size }]).concat(bottom);
}

// Draw a picture of an F-16 once, and save it as a "texture" so we can use it over and over.
// We draw it 3 times bigger than we need, then shrink it, so it looks sharp on iPad screens.
const jetDetail = 3;
function makeJetPictures(playerColor) {
  const key = 'f16-' + playerColor;
  if (scene.textures.exists(key)) return key; // Already made this one

  const k = jetDetail;
  const ox = 56 * k, oy = 34 * k;              // The middle of the picture
  const w = 112 * k, h = 68 * k;               // How big the picture is
  const P = function (x, y) { return { x: ox + x * k, y: oy + y * k }; };
  const g = scene.make.graphics({ x: 0, y: 0, add: false });

  const grey      = 0x9ba4ab;  // The F-16's light grey paint
  const darkGrey  = 0x7c858c;  // Darker grey on the wings and tail
  const lightGrey = 0xb9c1c7;  // Shine along the top of the body
  const line      = 0x5f676d;  // Panel lines

  // Missiles on the wingtips (drawn first, so the wing sits on top).
  [-1, 1].forEach(function (side) {
    const my = side * 28.4;                                            // right at the wingtip
    g.fillStyle(0xe6e6e6);
    g.fillRect(ox - 31 * k, oy + (my - 0.8) * k, 22 * k, 1.6 * k);    // missile body
    g.fillStyle(0x777777);
    g.fillTriangle(P(-9, my - 0.8).x, P(-9, my - 0.8).y,
                   P(-9, my + 0.8).x, P(-9, my + 0.8).y,
                   P(-6, my).x, P(-6, my).y);                         // missile nose
    g.fillRect(ox - 31 * k, oy + (my - 1.8) * k, 2 * k, 3.6 * k);     // fins at the back
    g.fillRect(ox - 13 * k, oy + (my - 1.4) * k, 1.4 * k, 2.8 * k);   // fins at the front
  });

  // The whole jet shape in light grey.
  g.fillStyle(grey);
  g.fillPoints(f16Outline(k, ox, oy), true);

  // Darker grey on the wings and tail wings, so they look like separate parts.
  [-1, 1].forEach(function (side) {
    g.fillStyle(darkGrey);
    g.fillPoints([P(-12, side * 13), P(-22, side * 28), P(-29, side * 28), P(-28, side * 9.5), P(-20, side * 9.5)], true);
    g.fillPoints([P(-37, side * 9), P(-43, side * 19), P(-48, side * 19), P(-46, side * 6)], true);
  });

  // A shiny stripe along the top of the body.
  g.fillStyle(lightGrey);
  g.fillPoints([P(36, 0), P(20, -2), P(-30, -2.2), P(-44, 0), P(-30, 2.2), P(20, 2)], true);

  // Panel lines, like the real metal plates on the jet.
  g.lineStyle(0.35 * k, line, 0.8);
  g.strokePoints(f16Outline(k, ox, oy), true);
  [-1, 1].forEach(function (side) {
    g.lineBetween(P(-20, side * 9.5).x, P(-20, side * 9.5).y, P(-12, side * 13).x, P(-12, side * 13).y); // flap line
    g.lineBetween(P(-28, side * 9.5).x, P(-28, side * 9.5).y, P(-20, side * 9.5).x, P(-20, side * 9.5).y);
    g.lineBetween(P(6, side * 4).x, P(6, side * 4).y, P(-34, side * 4).x, P(-34, side * 4).y);             // body seams
  });
  g.lineBetween(P(10, -5.6).x, P(10, -5.6).y, P(10, 5.6).x, P(10, 5.6).y); // behind the cockpit

  // The engine nozzle at the back.
  g.fillStyle(0x3d3d3d);
  g.fillRect(ox - 52 * k, oy - 4 * k, 6 * k, 8 * k);
  g.fillStyle(0x222222);
  g.fillRect(ox - 52 * k, oy - 2.6 * k, 2 * k, 5.2 * k);

  // The tall tail fin. From above it looks like a thin strip. It's painted in YOUR color!
  g.fillStyle(playerColor);
  g.fillPoints([P(-27, 0), P(-31, -0.9), P(-49, -0.8), P(-49, 0.8), P(-31, 0.9)], true);

  // The bubble canopy where the pilot sits: dark gold glass with a shine.
  g.fillStyle(0x4a4630);
  g.fillEllipse(ox + 22 * k, oy, 18 * k, 6.4 * k);
  g.fillStyle(0x8a8050);
  g.fillEllipse(ox + 24 * k, oy - 1 * k, 9 * k, 2.2 * k);
  g.fillStyle(0xffffff, 0.7);
  g.fillEllipse(ox + 26 * k, oy - 1.4 * k, 4 * k, 1 * k);

  g.generateTexture(key, w, h);
  g.destroy();

  // The shadow: the same shape, but see-through black.
  if (!scene.textures.exists('f16-shadow')) {
    const sg = scene.make.graphics({ x: 0, y: 0, add: false });
    sg.fillStyle(0x000000, 0.22);
    sg.fillPoints(f16Outline(k, ox, oy), true);
    sg.generateTexture('f16-shadow', w, h);
    sg.destroy();
  }
  return key;
}

// Build an F-16 fighter jet, pointing to the right.
function buildJet(playerColor) {
  const s = scene;
  const key = makeJetPictures(playerColor);

  // The afterburner: layers of fire coming out of the engine, hottest in the middle.
  const flameOuter = s.add.triangle(0, 0, 0, -4.5, 0, 4.5, -26, 0, 0xff5500).setOrigin(0, 0).setAlpha(0.75);
  const flameMid   = s.add.triangle(0, 0, 0, -3.2, 0, 3.2, -18, 0, 0xffaa22).setOrigin(0, 0);
  const flameCore  = s.add.triangle(0, 0, 0, -1.8, 0, 1.8, -9, 0, 0xfff4cc).setOrigin(0, 0);
  const flame = s.add.container(-51, 0, [flameOuter, flameMid, flameCore]);

  // The shadow on the ground, a little below and to the right (like the sun is up and to the left).
  const shadow = s.add.image(0, 0, 'f16-shadow').setScale(1 / jetDetail * 0.9);

  // The jet picture itself.
  const plane = s.add.image(0, 0, key).setScale(1 / jetDetail);

  const group = s.add.container(0, 0, [shadow, flame, plane]);
  return { group: group, flame: flame, shadow: shadow, plane: plane };
}

// Turn a player into an F-16 jet, or back into a person.
function transform(pl) {
  pl.isJet = !pl.isJet;
  pl.person.setVisible(!pl.isJet);
  pl.jet.setVisible(pl.isJet);

  // Make sure they still fit on the screen in their new shape.
  pl.character.x = clampX(pl.character.x, pl);
  pl.character.y = clampY(pl.character.y, pl);
  if (pl.target) pl.target = { x: clampX(pl.target.x, pl), y: clampY(pl.target.y, pl) };

  if (pl.isJet) {
    // Take off at normal speed, pointing the way the jet last pointed.
    pl.throttle = pl.jetSpeedNow = jetCruise;
    pl.bank = 0;
    pl.targetTime = 0;
  }

  // A little "pop!" so you can see the change happen.
  pl.character.setScale(1.4);
  scene.tweens.add({ targets: pl.character, scale: 1, duration: 200 });
}

// When a finger touches the screen, decide which character it controls.
function pickPlayerForFinger(finger) {
  // Characters that no other finger is holding right now.
  const free = players.filter(function (pl) { return pl.fingerId === null; });

  // Everyone is busy? Then a new person is joining! Make them a new character right where they touched.
  if (free.length === 0) {
    if (players.length >= maxPlayers) return null;
    return addPlayer(finger.worldX, finger.worldY);
  }

  // Otherwise, the finger grabs the closest free character.
  let closest = free[0];
  let closestDistance = Infinity;
  free.forEach(function (pl) {
    const d = Phaser.Math.Distance.Between(finger.worldX, finger.worldY, pl.character.x, pl.character.y);
    if (d < closestDistance) { closest = pl; closestDistance = d; }
  });
  return closest;
}

// Remember where the finger touched, but keep it inside the area a character can reach.
function setTarget(pl, finger) {
  pl.target = { x: clampX(finger.worldX, pl), y: clampY(finger.worldY, pl) };
}

// Keep a character inside the screen.
// The person reaches about 17 pixels left/right, 34 up, and 32 down from their center.
// The jet can point any way, and reaches about 50 pixels from its center (nose to engine).
function clampX(x, pl) {
  if (pl && pl.isJet) return Phaser.Math.Clamp(x, 50, 750);
  return Phaser.Math.Clamp(x, 17, 783);
}
function clampY(y, pl) {
  if (pl && pl.isJet) return Phaser.Math.Clamp(y, 50, 550);
  return Phaser.Math.Clamp(y, 34, 568);
}

// Is any of these keys being pressed?
function anyKeyDown(up, down, left, right) {
  return up.isDown || down.isDown || left.isDown || right.isDown;
}

// 3. update() runs about 60 times every second. We move the characters here.
function update(time, delta) {
  // Player 2 joins the first time someone presses W A S D.
  if (wasdKeys && anyKeyDown(wasdKeys.W, wasdKeys.S, wasdKeys.A, wasdKeys.D)) {
    const wasdPlayer = players.find(function (pl) { return pl.keys === wasdKeys; });
    if (!wasdPlayer && players.length < maxPlayers) {
      const p2 = addPlayer(200, 300);
      p2.keys = wasdKeys;
      p2.turboKey = 'ShiftLeft'; // Player 2 uses the left Shift key (next to W A S D)
    }
  }

  // Press Enter (player 1) or E (player 2) to turn into a jet, or back into a person.
  // JustDown means "was just pressed", so holding the key down only changes you once.
  if (jetKeys.ENTER && Phaser.Input.Keyboard.JustDown(jetKeys.ENTER)) {
    const p1 = players.find(function (pl) { return pl.keys === arrowKeys; });
    if (p1) transform(p1);
  }
  if (jetKeys.E && Phaser.Input.Keyboard.JustDown(jetKeys.E)) {
    const p2 = players.find(function (pl) { return pl.keys === wasdKeys; });
    if (p2) transform(p2);
  }

  players.forEach(function (pl) {
    movePlayer(pl, delta);
  });
}

// Move one character, and swing their legs if they moved.
function movePlayer(pl, delta) {
  const c = pl.character;

  // Turbo: holding your Shift key makes your character go faster.
  // If player 1 is the only one using the keyboard, either Shift key works.
  const someoneElseHasKeys = players.some(function (other) { return other !== pl && other.keys; });
  let turboOn = pl.turboKey && shiftHeld[pl.turboKey];
  if (pl.turboKey && !someoneElseHasKeys) turboOn = shiftHeld.ShiftLeft || shiftHeld.ShiftRight;
  const turbo = turboOn ? turboSpeed : 1;

  // Jets fly in a different way - see flyJet() below.
  if (pl.isJet) {
    flyJet(pl, delta, turboOn);
    return;
  }

  // delta = milliseconds since the last frame, so movement is smooth on any computer.
  const step = speed * turbo * (delta / 1000);

  // Remember where we started this frame, so we can tell if the character moved.
  const startX = c.x;
  const startY = c.y;

  // Keyboard: arrow keys for player 1, W A S D for player 2.
  if (pl.keys) {
    let up, down, left, right;
    if (pl.keys === wasdKeys) {
      up = pl.keys.W; down = pl.keys.S; left = pl.keys.A; right = pl.keys.D;
    } else {
      up = pl.keys.up; down = pl.keys.down; left = pl.keys.left; right = pl.keys.right;
    }
    if (anyKeyDown(up, down, left, right)) pl.target = null; // Keys cancel any tap destination

    if (left.isDown)  c.x -= step;
    if (right.isDown) c.x += step;
    if (up.isDown)    c.y -= step;
    if (down.isDown)  c.y += step;
  }

  // Walk toward the spot that was tapped, and stop when we get there.
  if (pl.target) {
    const dx = pl.target.x - c.x;
    const dy = pl.target.y - c.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= step) {
      c.x = pl.target.x;
      c.y = pl.target.y;
      pl.target = null;
    } else {
      c.x += (dx / distance) * step;
      c.y += (dy / distance) * step;
    }
  }

  c.x = clampX(c.x, pl);
  c.y = clampY(c.y, pl);

  const moved = c.x !== startX || c.y !== startY;

  // 4. Make the legs move!
  if (moved) {
    // Swing back and forth like a pendulum. Math.sin goes smoothly from -1 to 1 and back.
    pl.walkTime += delta * turbo; // In turbo, the legs swing faster too
    const swing = Math.sin(pl.walkTime / 80) * 0.5; // 0.5 = how far they swing (in radians)
    pl.legs.left.rotation  =  swing;
    pl.legs.right.rotation = -swing;  // The other leg goes the opposite way
    pl.arms.left.rotation  = -swing;  // Arms swing opposite to the legs, like a real walk
    pl.arms.right.rotation =  swing;
  } else {
    // Standing still: legs and arms go back to hanging straight down.
    pl.walkTime = 0;
    pl.legs.left.rotation = pl.legs.right.rotation = 0;
    pl.arms.left.rotation = pl.arms.right.rotation = 0;
  }
}

// Fly the F-16 like a real jet: always moving forward, turning in smooth curves.
function flyJet(pl, delta, afterburnerOn) {
  const c = pl.character;
  const seconds = delta / 1000;
  let turn = 0; // -1 = turn left as hard as you can, 0 = straight, 1 = turn right as hard as you can

  // Keyboard: left/right to turn, up/down to speed up or slow down.
  if (pl.keys) {
    let up, down, left, right;
    if (pl.keys === wasdKeys) {
      up = pl.keys.W; down = pl.keys.S; left = pl.keys.A; right = pl.keys.D;
    } else {
      up = pl.keys.up; down = pl.keys.down; left = pl.keys.left; right = pl.keys.right;
    }
    if (anyKeyDown(up, down, left, right)) pl.target = null; // Keys cancel any tap destination
    if (left.isDown)  turn -= 1;
    if (right.isDown) turn += 1;
    if (up.isDown)    pl.throttle += 300 * seconds;
    if (down.isDown)  pl.throttle -= 300 * seconds;
    pl.throttle = Phaser.Math.Clamp(pl.throttle, jetMinSpeed, jetMaxSpeed);
  }

  // Touch: turn toward the spot you tapped (or your finger, if you're holding it down).
  if (pl.target) {
    const dx = pl.target.x - c.x;
    const dy = pl.target.y - c.y;
    const wantAngle = Math.atan2(dy, dx);
    // How far we need to turn: Angle.Wrap keeps it between -180 and 180 degrees.
    const turnNeeded = Phaser.Math.Angle.Wrap(wantAngle - pl.jet.rotation);
    turn = Phaser.Math.Clamp(turnNeeded * 2, -1, 1);

    if (pl.fingerId === null) {
      // After a tap: we're done when we fly over the spot.
      // (If it's too close to turn to, give up after 3 seconds, like a real pilot would.)
      pl.targetTime += delta;
      if (Math.sqrt(dx * dx + dy * dy) < 30 || pl.targetTime > 3000) pl.target = null;
    } else {
      pl.targetTime = 0; // Holding a finger down: keep circling around it
    }
  } else {
    pl.targetTime = 0;
  }

  // Don't fly off the screen! If the jet is about to leave, the pilot turns back toward the middle.
  const lookAhead = 90;
  const aheadX = c.x + Math.cos(pl.jet.rotation) * lookAhead;
  const aheadY = c.y + Math.sin(pl.jet.rotation) * lookAhead;
  if (aheadX < 50 || aheadX > 750 || aheadY < 50 || aheadY > 550) {
    const toMiddle = Phaser.Math.Angle.Wrap(Math.atan2(300 - c.y, 400 - c.x) - pl.jet.rotation);
    turn = toMiddle > 0 ? 1 : -1;
  }

  // Turn the jet. It can only turn so fast, so it flies in curves.
  pl.jet.rotation = Phaser.Math.Angle.Wrap(pl.jet.rotation + turn * jetTurnRate * seconds);

  // Speed up or slow down smoothly (jets can't change speed instantly either).
  const wantSpeed = pl.throttle * (afterburnerOn ? afterburner : 1);
  pl.jetSpeedNow += (wantSpeed - pl.jetSpeedNow) * Math.min(1, 2 * seconds);

  // Fly forward, in the direction the nose is pointing.
  c.x += Math.cos(pl.jet.rotation) * pl.jetSpeedNow * seconds;
  c.y += Math.sin(pl.jet.rotation) * pl.jetSpeedNow * seconds;
  c.x = clampX(c.x, pl);
  c.y = clampY(c.y, pl);

  // Bank (tilt) into turns. From above, a tilted jet's wings look shorter.
  pl.bank += (turn - pl.bank) * Math.min(1, 5 * seconds);
  const squash = 1 - 0.3 * Math.abs(pl.bank);
  pl.plane.scaleY = squash / jetDetail;
  pl.shadow.scaleY = squash * 0.9 / jetDetail;

  // The engine fire: longer when flying faster, and it flickers.
  pl.flame.setVisible(true);
  pl.flame.scaleX = (pl.jetSpeedNow / jetCruise) * (0.75 + Math.random() * 0.4);
  pl.flame.scaleY = 0.9 + Math.random() * 0.2;

  // Keep the shadow down and to the right on the screen, whichever way the jet is pointing.
  // (The shadow is inside the turning jet, so we turn its position backwards to cancel that out.)
  const r = -pl.jet.rotation;
  pl.shadow.x = 10 * Math.cos(r) - 14 * Math.sin(r);
  pl.shadow.y = 10 * Math.sin(r) + 14 * Math.cos(r);
}

// 5. Start the game! (This goes last, so everything above is ready first.)
const game = new Phaser.Game(config);
