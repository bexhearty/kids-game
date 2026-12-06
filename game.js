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
let target = null; // Where the character is walking to after a tap (null = nowhere)
const speed = 200; // How fast the character moves (pixels per second)

// 3. create() runs once at the start. We set things up here.
function create() {
  // Build the character out of simple shapes.
  // Each shape's position is measured from the character's center (0, 0).
  const skin = 0xffcc99;
  const shirt = 0x3366ff;
  const pants = 0x444444;

  const legLeft  = this.add.rectangle(-5, 22, 7, 20, pants);   // left leg
  const legRight = this.add.rectangle(5, 22, 7, 20, pants);    // right leg
  const armLeft  = this.add.rectangle(-14, -2, 6, 22, skin);   // left arm
  const armRight = this.add.rectangle(14, -2, 6, 22, skin);    // right arm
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
  const step = speed * (delta / 1000);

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
}
