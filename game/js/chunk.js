const CHUNK_SIZE = 16;
const CHUNK_HEIGHT = 64;

// Block types
const BLOCK_AIR = 0;
const BLOCK_GRASS = 1;
const BLOCK_DIRT = 2;
const BLOCK_STONE = 3;
const BLOCK_WOOD = 4;
const BLOCK_LEAVES = 5;
const BLOCK_WATER = 6;           // water source
const BLOCK_FLOWING_WATER = 7;   // flowing water

const SEA_LEVEL = 18;

// UV mapping (pixel coords on 32×16 atlas, 4×2 tiles)
const TILE_UVS = {
  [BLOCK_GRASS + '_top']:    [0, 8, 8, 0],
  [BLOCK_GRASS + '_side']:   [8, 8, 16, 0],
  [BLOCK_GRASS + '_bottom']: [16, 8, 24, 0],
  [BLOCK_DIRT]:              [16, 8, 24, 0],
  [BLOCK_STONE]:             [24, 8, 32, 0],
  [BLOCK_WOOD]:              [0, 16, 8, 8],
  [BLOCK_LEAVES]:            [8, 16, 16, 8],
  [BLOCK_WATER]:             [16, 16, 24, 8],
  [BLOCK_FLOWING_WATER]:     [24, 16, 32, 8],
};

class Chunk {
  constructor(world, cx, cz) {
    this.world = world;
    this.cx = cx;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    this.mesh = null;
    this.animals = []; // compatibility, not used
  }

  index(x, y, z) { return y * CHUNK_SIZE * CHUNK_SIZE + z * CHUNK_SIZE + x; }

  getBlock(x, y, z) {
    if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE)
      return this.world.getBlock(this.cx * CHUNK_SIZE + x, y, this.cz * CHUNK_SIZE + z);
    return this.blocks[this.index(x, y, z)];
  }

  setBlock(x, y, z, type) {
    if (x < 0 || x >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT || z < 0 || z >= CHUNK_SIZE) return;
    this.blocks[this.index(x, y, z)] = type;
  }

  generate(perlin) {
    // Terrain
    const heightMap = new Int8Array(CHUNK_SIZE * CHUNK_SIZE);
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = this.cx * CHUNK_SIZE + x;
        const wz = this.cz * CHUNK_SIZE + z;
        const h = Math.floor(
          20 + perlin.noise3D(wx * 0.05, 0, wz * 0.05) * 15 +
          perlin.noise3D(wx * 0.02, 0, wz * 0.02) * 10
        );
        let surfaceY = -1;
        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          if (y === 0) {
            this.setBlock(x, y, z, BLOCK_STONE);
            surfaceY = 0;
          } else if (y < h - 3) {
            this.setBlock(x, y, z, BLOCK_STONE);
            surfaceY = y;
          } else if (y < h) {
            this.setBlock(x, y, z, BLOCK_DIRT);
            surfaceY = y;
          } else if (y === h) {
            this.setBlock(x, y, z, BLOCK_GRASS);
            surfaceY = y;
          } else {
            this.setBlock(x, y, z, BLOCK_AIR);
          }
        }
        heightMap[x + z * CHUNK_SIZE] = surfaceY;
      }
    }

    // Water fill (source blocks)
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const surfaceY = heightMap[x + z * CHUNK_SIZE];
        for (let y = surfaceY + 1; y < SEA_LEVEL; y++) {
          if (y < CHUNK_HEIGHT && this.getBlock(x, y, z) === BLOCK_AIR) {
            this.setBlock(x, y, z, BLOCK_WATER);
          }
        }
      }
    }

    // Trees (only on grass, not in water)
    const treeCount = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < treeCount; i++) {
      const tx = Math.floor(Math.random() * CHUNK_SIZE);
      const tz = Math.floor(Math.random() * CHUNK_SIZE);
      let ty = CHUNK_HEIGHT - 1;
      while (ty >= 0 && this.getBlock(tx, ty, tz) !== BLOCK_GRASS) ty--;
      if (ty < 0) continue;
      const groundY = ty;
      if (groundY + 1 >= CHUNK_HEIGHT || this.getBlock(tx, groundY + 1, tz) !== BLOCK_AIR) continue;

      const trunkHeight = 3 + Math.floor(Math.random() * 3);
      for (let h = 1; h <= trunkHeight; h++) {
        if (groundY + h < CHUNK_HEIGHT) this.setBlock(tx, groundY + h, tz, BLOCK_WOOD);
      }
      const leafBase = groundY + trunkHeight - 1;
      for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 2; dz++) {
          for (let dy = 0; dy <= 3; dy++) {
            if (dx === 0 && dz === 0 && dy <= 1) continue;
            if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && dy >= 2) continue;
            const lx = tx + dx, ly = leafBase + dy, lz = tz + dz;
            if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || ly < 0 || ly >= CHUNK_HEIGHT) continue;
            if (this.getBlock(lx, ly, lz) === BLOCK_AIR) this.setBlock(lx, ly, lz, BLOCK_LEAVES);
          }
        }
      }
    }
  }

  buildMesh() {
    const geometry = new THREE.BufferGeometry();
    const positions = [], uvs = [], indices = [];
    let vertexCount = 0;

    const faces = [
      { dir: [0,0,1],  verts: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
      { dir: [0,0,-1], verts: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
      { dir: [1,0,0],  verts: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
      { dir: [-1,0,0], verts: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
      { dir: [0,1,0],  verts: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
      { dir: [0,-1,0], verts: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] }
    ];

    const ATLAS_W = 32, ATLAS_H = 16;

    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let y = 0; y < CHUNK_HEIGHT; y++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          const block = this.getBlock(x, y, z);
          if (block === BLOCK_AIR) continue;

          for (const face of faces) {
            const nx = x + face.dir[0], ny = y + face.dir[1], nz = z + face.dir[2];
            const neighbor = this.getBlock(nx, ny, nz);

            // For water (both types), show face if neighbor is not water
            if (block === BLOCK_WATER || block === BLOCK_FLOWING_WATER) {
              if (neighbor === BLOCK_WATER || neighbor === BLOCK_FLOWING_WATER) continue;
            } else {
              if (neighbor !== BLOCK_AIR) continue;
            }

            let tile;
            if (block === BLOCK_GRASS) {
              if (face.dir[1] === 1) tile = TILE_UVS[BLOCK_GRASS + '_top'];
              else if (face.dir[1] === -1) tile = TILE_UVS[BLOCK_GRASS + '_bottom'];
              else tile = TILE_UVS[BLOCK_GRASS + '_side'];
            } else {
              tile = TILE_UVS[block];
            }
            if (!tile) continue;

            const u0 = tile[0] / ATLAS_W, u1 = tile[2] / ATLAS_W;
            const v0 = 1.0 - tile[3] / ATLAS_H, v1 = 1.0 - tile[1] / ATLAS_H;

            const offset = [x, y, z];
            const baseIdx = vertexCount;
            for (const v of face.verts) {
              positions.push(offset[0] + v[0], offset[1] + v[1], offset[2] + v[2]);
              vertexCount++;
            }
            uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
            indices.push(baseIdx, baseIdx+1, baseIdx+2, baseIdx, baseIdx+2, baseIdx+3);
          }
        }
      }
    }

    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const material = new THREE.MeshLambertMaterial({
      map: this.world.textureAtlas,
      side: THREE.DoubleSide,   // WATER VISIBLE FROM INSIDE
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.position.set(this.cx * CHUNK_SIZE, 0, this.cz * CHUNK_SIZE);
    return this.mesh;
  }
}