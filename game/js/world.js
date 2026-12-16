class World {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map();
    this.renderDistance = 6;
    this.perlin = new Perlin();
    this.animals = [];
    this.loadTexture();
  }

  loadTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');

    // Row 0 (y 0-7)
    ctx.fillStyle = '#7c9c4c'; ctx.fillRect(0,0,8,8);   // grass top
    ctx.fillStyle = '#5a7a3a'; ctx.fillRect(8,0,8,8);   // grass side
    ctx.fillStyle = '#8b5a2b'; ctx.fillRect(16,0,8,8);  // dirt
    ctx.fillStyle = '#7f8c8d'; ctx.fillRect(24,0,8,8);  // stone

    // Row 1 (y 8-15)
    ctx.fillStyle = '#6b4c2e'; ctx.fillRect(0,8,8,8);   // wood
    ctx.fillStyle = '#2d5a27'; ctx.fillRect(8,8,8,8);   // leaves
    ctx.fillStyle = '#3388ff'; ctx.fillRect(16,8,8,8);  // water source
    ctx.fillStyle = '#4499ff'; ctx.fillRect(24,8,8,8);  // flowing water

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    this.textureAtlas = texture;
  }

  getBlock(wx, wy, wz) {
    const cx = Math.floor(wx / CHUNK_SIZE), cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(`${cx},${cz}`);
    if (!chunk) return BLOCK_AIR;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    if (wy < 0 || wy >= CHUNK_HEIGHT) return BLOCK_AIR;
    return chunk.getBlock(lx, wy, lz);
  }

  setBlock(wx, wy, wz, type) {
    const cx = Math.floor(wx / CHUNK_SIZE), cz = Math.floor(wz / CHUNK_SIZE);
    const chunk = this.chunks.get(`${cx},${cz}`);
    if (!chunk) return;
    const lx = ((wx % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((wz % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    if (wy < 0 || wy >= CHUNK_HEIGHT) return;
    chunk.setBlock(lx, wy, lz, type);
    this.rebuildChunk(chunk);
  }

  isWater(wx, wy, wz) {
    const b = this.getBlock(wx, wy, wz);
    return b === BLOCK_WATER || b === BLOCK_FLOWING_WATER;
  }

  // Flow water: from start point, go straight down, then tiny puddle at bottom
  flowWaterFrom(startX, startY, startZ) {
    // If the start position is water already, make sure it's source
    if (this.isWater(startX, startY, startZ)) {
      if (this.getBlock(startX, startY, startZ) !== BLOCK_WATER) {
        this.setBlock(startX, startY, startZ, BLOCK_WATER);
      }
    } else if (this.getBlock(startX, startY, startZ) === BLOCK_AIR) {
      // If air but adjacent to water (e.g., after breaking a block next to water)
      if (this.isAdjacentToWater(startX, startY, startZ)) {
        this.setBlock(startX, startY, startZ, BLOCK_FLOWING_WATER);
      } else {
        return;
      }
    } else {
      return; // solid block, ignore
    }

    // Flow straight down from the initial water as far as possible
    let cx = startX, cy = startY, cz = startZ;
    while (cy > 0) {
      const below = this.getBlock(cx, cy - 1, cz);
      if (below === BLOCK_AIR && (this.isWater(cx, cy, cz) || this.getBlock(cx, cy, cz) === BLOCK_FLOWING_WATER)) {
        this.setBlock(cx, cy - 1, cz, BLOCK_FLOWING_WATER);
        cy--;
      } else if (this.isWater(cx, cy - 1, cz)) {
        // hit existing water, stop flowing further down
        break;
      } else {
        break;
      }
    }

    // At the bottom (cx,cy,cz), create a tiny puddle: the four horizontal neighbours
    const px = cx, py = cy, pz = cz;
    const dirs = [[1,0,0], [-1,0,0], [0,0,1], [0,0,-1]];
    for (const [dx, dy, dz] of dirs) {
      const nx = px + dx, ny = py, nz = pz + dz;
      if (this.getBlock(nx, ny, nz) === BLOCK_AIR) {
        // Only place if adjacent to water (it will be, from our column)
        this.setBlock(nx, ny, nz, BLOCK_FLOWING_WATER);
      }
    }
  }

  isAdjacentToWater(wx, wy, wz) {
    const dirs = [[1,0,0], [-1,0,0], [0,-1,0], [0,0,1], [0,0,-1]];
    for (const [dx, dy, dz] of dirs) {
      if (this.isWater(wx + dx, wy + dy, wz + dz)) return true;
    }
    return false;
  }

  createChunk(cx, cz) {
    const chunk = new Chunk(this, cx, cz);
    chunk.generate(this.perlin);
    this.chunks.set(`${cx},${cz}`, chunk);
    const mesh = chunk.buildMesh();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  rebuildChunk(chunk) {
    if (chunk.mesh) this.scene.remove(chunk.mesh);
    const mesh = chunk.buildMesh();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    chunk.mesh = mesh;
    this.scene.add(mesh);
  }

  update(playerPos) {
    const pcx = Math.floor(playerPos.x / CHUNK_SIZE);
    const pcz = Math.floor(playerPos.z / CHUNK_SIZE);
    const needed = new Set();
    for (let dx = -this.renderDistance; dx <= this.renderDistance; dx++)
      for (let dz = -this.renderDistance; dz <= this.renderDistance; dz++)
        needed.add(`${pcx+dx},${pcz+dz}`);

    for (const key of this.chunks.keys()) {
      if (!needed.has(key)) {
        const chunk = this.chunks.get(key);
        if (chunk.mesh) this.scene.remove(chunk.mesh);
        this.chunks.delete(key);
      }
    }
    for (const key of needed) {
      if (!this.chunks.has(key)) {
        const [cx, cz] = key.split(',').map(Number);
        this.createChunk(cx, cz);
      }
    }
  }

  getGroundHeight(wx, wz) {
    for (let y = CHUNK_HEIGHT - 1; y >= 0; y--) {
      const block = this.getBlock(wx, y, wz);
      if (block !== BLOCK_AIR && block !== BLOCK_WATER && block !== BLOCK_FLOWING_WATER)
        return y + 1;
    }
    return 20;
  }
}