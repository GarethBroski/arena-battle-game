// animals.js – guaranteed global + all features
window.allAnimals = window.allAnimals || [];

const ANIMAL_COW = 'cow';
const ANIMAL_PIG = 'pig';
const SEA_LEVEL = 18;
const MAX_ANIMALS = 30;
const SPAWN_RADIUS = 32;

// Safety: ensure block constants exist
if (typeof BLOCK_WATER === 'undefined' || typeof BLOCK_GRASS === 'undefined') {
  console.error('Block types missing. chunk.js must load before animals.js');
}

class Animal {
  constructor(scene, type, footX, footY, footZ) {
    this.scene = scene;
    this.type = type;

    this.width = 0.6;
    this.height = 1.6;
    this.legOffset = 0.8;
    this.bodyHalfHeight = 0.3;

    const bodyY = footY + this.legOffset;
    this.position = new THREE.Vector3(footX, bodyY, footZ);
    this.velocity = new THREE.Vector3(0, 0, 0);
    this.onGround = false;

    this.wanderTimer = 2 + Math.random() * 3;
    this.wanderAngle = Math.random() * Math.PI * 2;
    this.speed = 1.2;
    this.jumpForce = 6;
    this.gravity = 15;

    this.lastPosition = new THREE.Vector3(footX, bodyY, footZ);
    this.stuckTimer = 0;

    // Visuals
    const color = type === ANIMAL_COW ? 0x8B5A2B : 0xFFB6C1;
    const bodyGeom = new THREE.BoxGeometry(0.8, 0.6, 1.2);
    const bodyMat = new THREE.MeshLambertMaterial({ color });
    this.mesh = new THREE.Mesh(bodyGeom, bodyMat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;

    const headGeom = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    const headMat = new THREE.MeshLambertMaterial({ color });
    this.headMesh = new THREE.Mesh(headGeom, headMat);
    this.headMesh.position.set(0, 0.5, 0.7);
    this.headMesh.castShadow = true;
    this.mesh.add(this.headMesh);

    const legGeom = new THREE.BoxGeometry(0.2, 0.5, 0.2);
    const legMat = new THREE.MeshLambertMaterial({ color: 0x444444 });
    const legPositions = [
      [-0.35, -0.55, 0.5], [0.35, -0.55, 0.5],
      [-0.35, -0.55, -0.5], [0.35, -0.55, -0.5]
    ];
    for (const pos of legPositions) {
      const leg = new THREE.Mesh(legGeom, legMat);
      leg.position.set(...pos);
      leg.castShadow = true;
      this.mesh.add(leg);
    }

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

    const feetX = this.position.x;
    const feetY = this.position.y - this.legOffset;
    const feetZ = this.position.z;
    const feetBlock = world.getBlock(Math.floor(feetX), Math.floor(feetY), Math.floor(feetZ));
    const isInWater = feetBlock === BLOCK_WATER;

    const forward = new THREE.Vector3(Math.sin(this.wanderAngle), 0, Math.cos(this.wanderAngle));
    const moveSpeed = isInWater ? this.speed * 0.5 : this.speed;
    this.velocity.x = forward.x * moveSpeed;
    this.velocity.z = forward.z * moveSpeed;

    if (isInWater) {
      if (feetY < SEA_LEVEL) {
        this.velocity.y = 3;
      } else {
        this.velocity.y = 0;
        this.onGround = true;
      }
    } else {
      this.velocity.y -= this.gravity * delta;
      if (this.onGround && Math.random() < 0.01) {
        this.velocity.y = this.jumpForce * (0.5 + Math.random() * 0.5);
        this.onGround = false;
      }
    }

    this.moveWithCollision(delta, world);

    const moved = this.position.distanceToSquared(this.lastPosition);
    if (moved < 0.0001) {
      this.stuckTimer += delta;
    } else {
      this.stuckTimer = 0;
    }
    this.lastPosition.copy(this.position);

    if (this.stuckTimer > 2.0) {
      this.position.y += 10;
      this.velocity.y = 0;
      this.stuckTimer = 0;
      for (let y = Math.floor(this.position.y - this.legOffset); y >= 0; y--) {
        const block = world.getBlock(Math.floor(this.position.x), y, Math.floor(this.position.z));
        if (block !== BLOCK_AIR && block !== BLOCK_WATER) {
          this.position.y = y + 1 + this.legOffset;
          break;
        }
      }
    }

    if (isInWater) {
      const visualY = SEA_LEVEL + this.bodyHalfHeight;
      this.mesh.position.set(this.position.x, visualY, this.position.z);
    } else {
      this.mesh.position.copy(this.position);
    }
    this.mesh.rotation.y = this.wanderAngle;
  }

  moveWithCollision(delta, world) {
    const pos = this.position.clone();
    const vel = this.velocity.clone().multiplyScalar(delta);
    const stepHeight = 1.0;

    const axes = ['y', 'x', 'z'];
    for (const axis of axes) {
      const newPos = pos.clone();
      newPos[axis] += vel[axis];

      if (axis === 'y') {
        if (!this.checkCollisionAt(newPos, world)) {
          pos[axis] = newPos[axis];
        } else {
          if (vel[axis] < 0) this.onGround = true;
          this.velocity[axis] = 0;
        }
      } else {
        if (!this.checkCollisionAt(newPos, world)) {
          pos[axis] = newPos[axis];
        } else {
          const stepPos = pos.clone();
          stepPos.y += stepHeight;
          stepPos[axis] += vel[axis];
          if (!this.checkCollisionAt(stepPos, world)) {
            pos.y += stepHeight;
            pos[axis] = stepPos[axis];
          } else {
            this.velocity[axis] = 0;
          }
        }
      }
    }
    this.position.copy(pos);
  }

  checkCollisionAt(pos, world) {
    const feetX = pos.x;
    const feetY = pos.y - this.legOffset;
    const feetZ = pos.z;

    const minX = feetX - this.width / 2;
    const maxX = feetX + this.width / 2;
    const minY = feetY;
    const maxY = feetY + this.height;
    const minZ = feetZ - this.width / 2;
    const maxZ = feetZ + this.width / 2;

    for (let bx = Math.floor(minX); bx <= Math.floor(maxX); bx++) {
      for (let by = Math.floor(minY); by <= Math.floor(maxY); by++) {
        for (let bz = Math.floor(minZ); bz <= Math.floor(maxZ); bz++) {
          const block = world.getBlock(bx, by, bz);
          if (block !== BLOCK_AIR && block !== BLOCK_WATER) {
            return true;
          }
        }
      }
    }
    return false;
  }
}

// ---- Population management ----

function spawnAnimalNear(playerPos, world, scene) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * SPAWN_RADIUS;
    const x = playerPos.x + Math.cos(angle) * dist;
    const z = playerPos.z + Math.sin(angle) * dist;
    const ix = Math.floor(x);
    const iz = Math.floor(z);

    for (let y = 60; y >= 0; y--) {
      if (world.getBlock(ix, y, iz) === BLOCK_GRASS) {
        const footY = y + 1;
        const type = Math.random() < 0.5 ? ANIMAL_COW : ANIMAL_PIG;
        const animal = new Animal(scene, type, x, footY, z);
        window.allAnimals.push(animal);
        return;
      }
    }
  }
}

function updateAnimalPopulation(playerPos, world, scene) {
  // Remove far animals
  for (let i = window.allAnimals.length - 1; i >= 0; i--) {
    const animal = window.allAnimals[i];
    const dx = animal.position.x - playerPos.x;
    const dz = animal.position.z - playerPos.z;
    if (Math.sqrt(dx * dx + dz * dz) > SPAWN_RADIUS * 2) {
      animal.scene.remove(animal.mesh);
      window.allAnimals.splice(i, 1);
    }
  }

  // Spawn up to MAX_ANIMALS
  while (window.allAnimals.length < MAX_ANIMALS) {
    spawnAnimalNear(playerPos, world, scene);
  }
}

// Compatibility (not used)
function spawnAnimalsForChunk() {}