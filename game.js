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
const jetSpeed = 2;    // An F-16 jet flies this many times faster than walking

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
    const onCharacter = Phaser.Math.Distance.Between(finger.worldX, finger.worldY, who.character.x, who.character.y) < 45;
    const now = Date.now();
    if (onCharacter && now - who.lastTapTime < 350) {
      transform(who);
      who.lastTapTime = 0;
      who.target = null;
      return;
    }
    who.lastTapTime = onCharacter ? now : 0;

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
    isJet: false,    // true when they've turned into an F-16
    lastTapTime: 0,  // When they last tapped on themselves (to spot a double-tap)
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

// Build an F-16 fighter jet out of shapes, pointing to the right.
// The stripe on the tail is the player's color, so you still know who is who.
function buildJet(playerColor) {
  const s = scene;
  const grey = 0xa7b0b8;      // Main body color
  const darkGrey = 0x7d868f;  // Wings and edges

  // Triangles are made of 3 corner points: (x1, y1, x2, y2, x3, y3).
  // setOrigin(0, 0) means those points are measured from the jet's center.
  const flame     = s.add.triangle(0, 0, -36, -5, -36, 5, -52, 0, 0xff8800).setOrigin(0, 0); // engine fire
  const wingTop   = s.add.triangle(0, 0, 8, -4, -14, -4, -14, -26, darkGrey).setOrigin(0, 0);  // top wing
  const wingBot   = s.add.triangle(0, 0, 8, 4, -14, 4, -14, 26, darkGrey).setOrigin(0, 0);     // bottom wing
  const tailTop   = s.add.triangle(0, 0, -24, -3, -34, -3, -34, -14, darkGrey).setOrigin(0, 0); // tail wing
  const tailBot   = s.add.triangle(0, 0, -24, 3, -34, 3, -34, 14, darkGrey).setOrigin(0, 0);    // tail wing
  const body      = s.add.rectangle(-4, 0, 60, 10, grey);                                       // long body
  const nose      = s.add.triangle(0, 0, 26, -5, 26, 5, 40, 0, grey).setOrigin(0, 0);           // pointy nose
  const engine    = s.add.rectangle(-35, 0, 4, 8, 0x555555);                                    // engine nozzle
  const fin       = s.add.rectangle(-28, 0, 12, 3, playerColor);                                // tail fin in your color
  const cockpit   = s.add.ellipse(14, 0, 14, 6, 0x66ccff);                                      // bubble canopy

  const group = s.add.container(0, 0, [
    flame, wingTop, wingBot, tailTop, tailBot, body, nose, engine, fin, cockpit
  ]);
  return { group: group, flame: flame };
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
// The jet can point any way, and reaches about 40 pixels from its center (nose to flame).
function clampX(x, pl) {
  if (pl && pl.isJet) return Phaser.Math.Clamp(x, 40, 760);
  return Phaser.Math.Clamp(x, 17, 783);
}
function clampY(y, pl) {
  if (pl && pl.isJet) return Phaser.Math.Clamp(y, 40, 560);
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

  // delta = milliseconds since the last frame, so movement is smooth on any computer.
  const fly = pl.isJet ? jetSpeed : 1; // Jets are faster!
  const step = speed * turbo * fly * (delta / 1000);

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

  // If they're a jet, point it the way it's flying, and show the engine fire.
  if (pl.isJet) {
    if (moved) {
      // Math.atan2 works out the angle from how far we moved left/right and up/down.
      const wantAngle = Math.atan2(c.y - startY, c.x - startX);
      // Turn smoothly toward that angle instead of snapping (0.2 = how quickly it turns).
      pl.jet.rotation = Phaser.Math.Angle.RotateTo(pl.jet.rotation, wantAngle, 0.2);
      pl.flame.setVisible(true);
      pl.flame.scaleX = 0.8 + Math.random() * 0.4; // Flicker!
    } else {
      pl.flame.setVisible(false); // Engine off when standing still
    }
    return; // Jets don't have legs to swing
  }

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

// 5. Start the game! (This goes last, so everything above is ready first.)
const game = new Phaser.Game(config);
