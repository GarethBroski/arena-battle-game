// ==================== Scene ====================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const ambient = new THREE.AmbientLight(0x999999);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xfff5e6, 1.2);
sun.position.set(100, 200, 100);
sun.castShadow = true;
sun.shadow.mapSize.width = 2048; sun.shadow.mapSize.height = 2048;
sun.shadow.camera.near = 0.5; sun.shadow.camera.far = 500;
sun.shadow.camera.left = -100; sun.shadow.camera.right = 100;
sun.shadow.camera.top = 100; sun.shadow.camera.bottom = -100;
sun.shadow.bias = -0.0005;
scene.add(sun);

// ==================== World & Player ====================
const world = new World(scene);
const spawnX = 0, spawnZ = 0;
world.update(new THREE.Vector3(spawnX, 50, spawnZ));
const groundY = world.getGroundHeight(spawnX, spawnZ);

const player = new Player(camera, renderer.domElement, world);
player.position.set(spawnX, groundY, spawnZ);
camera.position.set(spawnX, groundY + player.eyeHeight, spawnZ);

const interaction = new Interaction(scene, camera, world, renderer.domElement);

// ==================== Animals ====================
const ANIMAL_COW = 'cow', ANIMAL_PIG = 'pig';
const MAX_ANIMALS = 30, SPAWN_RADIUS = 32;
let allAnimals = [];

class Animal {
  constructor(scene, type, footX, footY, footZ) {
    this.scene = scene; this.type = type;
    this.width = 0.6; this.height = 1.6; this.legOffset = 0.8; this.bodyHalfHeight = 0.3;
    const bodyY = footY + this.legOffset;
    this.position = new THREE.Vector3(footX, bodyY, footZ);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.onGround = false;
    this.wanderTimer = 2 + Math.random() * 3;
    this.wanderAngle = Math.random() * Math.PI * 2;
    this.speed = 1.2; this.jumpForce = 6; this.gravity = 15;
    this.lastPosition = new THREE.Vector3(footX, bodyY, footZ);
    this.stuckTimer = 0;

    const color = type === ANIMAL_COW ? 0x8B5A2B : 0xFFB6C1;
    const bodyGeom = new THREE.BoxGeometry(0.8, 0.6, 1.2);
    const bodyMat = new THREE.MeshLambertMaterial({ color });
    this.mesh = new THREE.Mesh(bodyGeom, bodyMat);
    this.mesh.castShadow = true; this.mesh.receiveShadow = true;

    const headGeom = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const headMat = new THREE.MeshLambertMaterial({ color });
    this.headMesh = new THREE.Mesh(headGeom, headMat);
    this.headMesh.position.set(0, 0.5, 0.7);
    this.headMesh.castShadow = true; this.mesh.add(this.headMesh);

    const legGeom = new THREE.BoxGeometry(0.2, 0.5, 0.2);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
    [[-0.35,-0.55,0.5],[0.35,-0.55,0.5],[-0.35,-0.55,-0.5],[0.35,-0.55,-0.5]].forEach(pos => {
      const leg = new THREE.Mesh(legGeom, legMat);
      leg.position.set(...pos); leg.castShadow = true; this.mesh.add(leg);
    });

    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.wanderAngle;
    scene.add(this.mesh);
  }

  update(delta, world) {
    this.wanderTimer -= delta;
    if (this.wanderTimer <= 0) {
      this.wanderTimer = 2 + Math.random() * 3;
      this.wanderAngle += (Math.random() - 0.5) * Math.PI * 0.8;
      this.speed = 0.5 + Math.random() * 1.5;
    }
    const feetX = this.position.x, feetY = this.position.y - this.legOffset, feetZ = this.position.z;
    const isInWater = world.getBlock(Math.floor(feetX), Math.floor(feetY), Math.floor(feetZ)) === BLOCK_WATER ||
                      world.getBlock(Math.floor(feetX), Math.floor(feetY), Math.floor(feetZ)) === BLOCK_FLOWING_WATER;

    const forward = new THREE.Vector3(Math.sin(this.wanderAngle), 0, Math.cos(this.wanderAngle));
    const spd = isInWater ? this.speed * 0.5 : this.speed;
    this.velocity.x = forward.x * spd; this.velocity.z = forward.z * spd;

    if (isInWater) {
      if (feetY < SEA_LEVEL) this.velocity.y = 3;
      else { this.velocity.y = 0; this.onGround = true; }
    } else {
      this.velocity.y -= this.gravity * delta;
      if (this.onGround && Math.random() < 0.01) {
        this.velocity.y = this.jumpForce * (0.5 + Math.random() * 0.5);
        this.onGround = false;
      }
    }

    this.moveWithCollision(delta, world);

    if (this.position.distanceToSquared(this.lastPosition) < 0.0001) this.stuckTimer += delta;
    else { this.stuckTimer = 0; this.lastPosition.copy(this.position); }
    if (this.stuckTimer > 2.0) {
      this.position.y += 10; this.velocity.y = 0; this.stuckTimer = 0;
      for (let y = Math.floor(this.position.y - this.legOffset); y >= 0; y--)
        if (world.getBlock(Math.floor(this.position.x), y, Math.floor(this.position.z)) !== BLOCK_AIR &&
            world.getBlock(Math.floor(this.position.x), y, Math.floor(this.position.z)) !== BLOCK_WATER &&
            world.getBlock(Math.floor(this.position.x), y, Math.floor(this.position.z)) !== BLOCK_FLOWING_WATER) {
          this.position.y = y + 1 + this.legOffset; break;
        }
    }

    if (isInWater) this.mesh.position.set(this.position.x, SEA_LEVEL + this.bodyHalfHeight, this.position.z);
    else this.mesh.position.copy(this.position);
    this.mesh.rotation.y = this.wanderAngle;
  }

  moveWithCollision(delta, world) {
    const pos = this.position.clone(), vel = this.velocity.clone().multiplyScalar(delta);
    for (const axis of ['y','x','z']) {
      const newPos = pos.clone(); newPos[axis] += vel[axis];
      if (axis === 'y') {
        if (!this.checkCollisionAt(newPos, world)) pos[axis] = newPos[axis];
        else { if (vel[axis] < 0) this.onGround = true; this.velocity[axis] = 0; }
      } else {
        if (!this.checkCollisionAt(newPos, world)) pos[axis] = newPos[axis];
        else {
          const stepPos = pos.clone(); stepPos.y += 1.0; stepPos[axis] += vel[axis];
          if (!this.checkCollisionAt(stepPos, world)) { pos.y += 1.0; pos[axis] = stepPos[axis]; }
          else this.velocity[axis] = 0;
        }
      }
    }
    this.position.copy(pos);
  }

  checkCollisionAt(pos, world) {
    const fX = pos.x, fY = pos.y - this.legOffset, fZ = pos.z;
    for (let bx = Math.floor(fX - this.width/2); bx <= Math.floor(fX + this.width/2); bx++)
      for (let by = Math.floor(fY); by <= Math.floor(fY + this.height); by++)
        for (let bz = Math.floor(fZ - this.width/2); bz <= Math.floor(fZ + this.width/2); bz++)
          if (world.getBlock(bx, by, bz) !== BLOCK_AIR &&
              world.getBlock(bx, by, bz) !== BLOCK_WATER &&
              world.getBlock(bx, by, bz) !== BLOCK_FLOWING_WATER) return true;
    return false;
  }
}

function spawnAnimalNear(playerPos, world, scene) {
  for (let i = 0; i < 10; i++) {
    const angle = Math.random() * Math.PI * 2, dist = Math.random() * SPAWN_RADIUS;
    const x = playerPos.x + Math.cos(angle) * dist, z = playerPos.z + Math.sin(angle) * dist;
    for (let y = 60; y >= 0; y--) {
      if (world.getBlock(Math.floor(x), y, Math.floor(z)) === BLOCK_GRASS) {
        const type = Math.random() < 0.5 ? ANIMAL_COW : ANIMAL_PIG;
        allAnimals.push(new Animal(scene, type, x, y + 1, z));
        return;
      }
    }
  }
}

function updateAnimalPopulation(playerPos, world, scene) {
  for (let i = allAnimals.length - 1; i >= 0; i--) {
    const a = allAnimals[i];
    if (Math.hypot(a.position.x - playerPos.x, a.position.z - playerPos.z) > SPAWN_RADIUS * 2) {
      a.scene.remove(a.mesh); allAnimals.splice(i, 1);
    }
  }
  while (allAnimals.length < MAX_ANIMALS) spawnAnimalNear(playerPos, world, scene);
}

// ==================== Menu ====================
const menuDiv = document.getElementById('menu');
const respawnBtn = document.getElementById('respawn-btn');
const closeMenuBtn = document.getElementById('close-menu-btn');
const keybindListDiv = document.getElementById('keybind-list');
let gamePaused = false;

function openMenu() {
  gamePaused = true; player.setPaused(true);
  menuDiv.classList.remove('hidden');
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  buildKeybindUI();
}
function closeMenu() { gamePaused = false; player.setPaused(false); menuDiv.classList.add('hidden'); }
function respawn() {
  const y = world.getGroundHeight(spawnX, spawnZ);
  player.position.set(spawnX, y, spawnZ);
  player.velocity.set(0,0,0); player.onGround = false;
  world.update(player.position); closeMenu();
}
function buildKeybindUI() {
  keybindListDiv.innerHTML = '';
  const actions = ['forward','backward','left','right','jump','sprint'];
  const labels = { forward:'Forward', backward:'Backward', left:'Left', right:'Right', jump:'Jump', sprint:'Sprint' };
  for (const a of actions) {
    const row = document.createElement('div'); row.className = 'keybind-row';
    const lbl = document.createElement('span'); lbl.textContent = labels[a];
    const inp = document.createElement('input'); inp.value = player.getBind(a); inp.readOnly = true;
    inp.addEventListener('keydown', e => {
      e.preventDefault(); const code = e.code; if (!code) return;
      for (const o of actions) if (o !== a && player.getBind(o) === code) { alert('Already bound'); return; }
      player.updateBind(a, code); inp.value = code; buildKeybindUI();
    });
    row.appendChild(lbl); row.appendChild(inp);
    keybindListDiv.appendChild(row);
  }
  const reset = document.createElement('button'); reset.textContent = 'Reset defaults';
  reset.addEventListener('click', () => { player.resetBinds(); buildKeybindUI(); });
  keybindListDiv.appendChild(reset);
}
window.addEventListener('keydown', e => { if (e.code === 'KeyU') { e.preventDefault(); gamePaused ? closeMenu() : openMenu(); } });
respawnBtn.addEventListener('click', respawn);
closeMenuBtn.addEventListener('click', closeMenu);
menuDiv.addEventListener('click', e => e.stopPropagation());

// ==================== Chat ====================
const chatDiv = document.getElementById('chat');
const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
let chatOpen = false;
function addMessage(t) { const d = document.createElement('div'); d.textContent = t; chatMessages.appendChild(d); chatMessages.scrollTop = chatMessages.scrollHeight; }
window.addEventListener('keydown', e => {
  if (e.code === 'KeyT' && !gamePaused && document.pointerLockElement === renderer.domElement) {
    e.preventDefault(); chatOpen = true; chatDiv.classList.remove('hidden'); chatInput.focus(); player.setPaused(true);
  }
  if (e.code === 'Escape' && chatOpen) closeChat();
});
function closeChat() { chatOpen = false; chatDiv.classList.add('hidden'); chatInput.value = ''; if (!gamePaused) player.setPaused(false); }
chatInput.addEventListener('keydown', e => {
  if (e.code === 'Enter') { const msg = chatInput.value.trim(); if (msg) { handleCommand(msg); addMessage('> '+msg); } closeChat(); }
  e.stopPropagation();
});
function handleCommand(msg) {
  if (msg.startsWith('/stuck')) { player.position.y += 5; player.velocity.y = 0; player.onGround = false; addMessage('Teleported up 5 blocks!'); }
  else if (msg.startsWith('/fly')) { player.flyMode = !player.flyMode; addMessage('Fly mode ' + (player.flyMode ? 'ON' : 'OFF')); }
  else addMessage('Unknown command. Try /stuck or /fly');
}

// ==================== Game loop ====================
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.1);
  if (!gamePaused && !chatOpen) {
    player.update(delta);
    world.update(player.position);
    for (const animal of allAnimals) animal.update(delta, world);
    updateAnimalPopulation(player.position, world, scene);

    // Underwater fog
    if (player.inWater()) {
      if (!scene.fog) scene.fog = new THREE.Fog(0x3388ff, 2, 15);
    } else {
      scene.fog = null;
    }
  }
  renderer.render(scene, camera);
}
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
animate();