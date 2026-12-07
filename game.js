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
  scene: { create: create, update: update }
};

// 2. Start the game with those settings.
const game = new Phaser.Game(config);

let player;   // Our character
let cursors;  // The arrow keys
let legs = {};      // The character's legs, so we can swing them
let arms = {};      // The character's arms, so we can swing them too
let walkTime = 0;   // How long the character has been walking (used to time the steps)
let target = null; // Where the character is walking to after a tap (null = nowhere)
const speed = 200; // How fast the character moves (pixels per second)
const turboSpeed = 2; // Hold Shift to go this many times faster
let shiftKey;         // The Shift key, for turbo

// 3. create() runs once at the start. We set things up here.
function create() {
  // Build the character out of simple shapes.
  // Each shape's position is measured from the character's center (0, 0).
  const skin = 0xffcc99;
  const shirt = 0x3366ff;
  const pants = 0x444444;

  // Legs and arms hang from the top (setOrigin(0.5, 0)), so they swing from the hip and shoulder.
  const legLeft  = this.add.rectangle(-5, 12, 7, 20, pants).setOrigin(0.5, 0);   // left leg
  const legRight = this.add.rectangle(5, 12, 7, 20, pants).setOrigin(0.5, 0);    // right leg
  const armLeft  = this.add.rectangle(-14, -13, 6, 22, skin).setOrigin(0.5, 0);  // left arm
  const armRight = this.add.rectangle(14, -13, 6, 22, skin).setOrigin(0.5, 0);   // right arm
  legs = { left: legLeft, right: legRight };
  arms = { left: armLeft, right: armRight };
  const body     = this.add.rectangle(0, 0, 20, 26, shirt);    // shirt
  const head     = this.add.circle(0, -22, 12, skin);          // head
  const eyeLeft  = this.add.circle(-4, -24, 2, 0x000000);      // left eye
  const eyeRight = this.add.circle(4, -24, 2, 0x000000);       // right eye
  const mouth    = this.add.rectangle(0, -17, 8, 2, 0x993333); // mouth

  // A "container" groups all the shapes together, so they move as one character.
  // Shapes listed later are drawn on top of earlier ones.
  player = this.add.container(400, 300, [
    legLeft, legRight, armLeft, armRight, body, head, eyeLeft, eyeRight, mouth
  ]);

  // Ask Phaser to watch the arrow keys for us.
  // (Some tablets have no keyboard, so we check first.)
  if (this.input.keyboard) {
    cursors = this.input.keyboard.createCursorKeys();
    shiftKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT); // Turbo button!
  }

  // Touch controls: tap the screen (or click) and the character walks there.
  // Holding and dragging your finger works too - the character follows it.
  this.input.on('pointerdown', function (p) {
    setTarget(p);
  });
  this.input.on('pointermove', function (p) {
    if (p.isDown) setTarget(p);
  });
}

// Remember where the finger touched, but keep it inside the area the character can reach.
function setTarget(p) {
  target = {
    x: Phaser.Math.Clamp(p.worldX, 17, 783),
    y: Phaser.Math.Clamp(p.worldY, 34, 568)
  };
}

// 4. update() runs about 60 times every second. We move the character here.
function update(time, delta) {
  // delta = milliseconds since the last frame, so movement is smooth on any computer.
  // Turbo: holding Shift makes the character go faster.
  const turbo = shiftKey && shiftKey.isDown ? turboSpeed : 1;
  const step = speed * turbo * (delta / 1000);

  // Remember where we started this frame, so we can tell if the character moved.
  const startX = player.x;
  const startY = player.y;

  if (cursors) {
    const usingKeys = cursors.left.isDown || cursors.right.isDown || cursors.up.isDown || cursors.down.isDown;
    if (usingKeys) target = null; // Arrow keys cancel any tap destination

    if (cursors.left.isDown)  player.x -= step;
    if (cursors.right.isDown) player.x += step;
    if (cursors.up.isDown)    player.y -= step;
    if (cursors.down.isDown)  player.y += step;
  }

  // Walk toward the spot that was tapped, and stop when we get there.
  if (target) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance <= step) {
      player.x = target.x;
      player.y = target.y;
      target = null;
    } else {
      player.x += (dx / distance) * step;
      player.y += (dy / distance) * step;
    }
  }

  // Keep the character inside the screen.
  // The person reaches about 17 pixels left/right, 34 up, and 32 down from their center.
  player.x = Phaser.Math.Clamp(player.x, 17, 783);
  player.y = Phaser.Math.Clamp(player.y, 34, 568);

  // 5. Make the legs move!
  const moved = player.x !== startX || player.y !== startY;
  if (moved) {
    // Swing back and forth like a pendulum. Math.sin goes smoothly from -1 to 1 and back.
    walkTime += delta * turbo; // In turbo, the legs swing faster too
    const swing = Math.sin(walkTime / 80) * 0.5; // 0.5 = how far they swing (in radians)
    legs.left.rotation  =  swing;
    legs.right.rotation = -swing;  // The other leg goes the opposite way
    arms.left.rotation  = -swing;  // Arms swing opposite to the legs, like a real walk
    arms.right.rotation =  swing;
  } else {
    // Standing still: legs and arms go back to hanging straight down.
    walkTime = 0;
    legs.left.rotation = legs.right.rotation = 0;
    arms.left.rotation = arms.right.rotation = 0;
  }
}
