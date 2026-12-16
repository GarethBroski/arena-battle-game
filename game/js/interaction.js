const BLOCK_TYPES = [BLOCK_GRASS, BLOCK_DIRT, BLOCK_STONE, BLOCK_WOOD, BLOCK_LEAVES, BLOCK_WATER];
let selectedBlock = BLOCK_STONE;

class Interaction {
  constructor(scene, camera, world, domElement) {
    this.scene = scene;
    this.camera = camera;
    this.world = world;
    this.domElement = domElement;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 8;
    this.initMouse();
    this.initHotbar();
  }

  initMouse() {
    window.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement !== this.domElement) return;
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      const intersects = this.raycaster.intersectObjects(this.scene.children, true);
      if (intersects.length > 0) {
        const intersect = intersects[0];
        const point = intersect.point;
        const normal = intersect.face.normal.clone();
        const inside = point.clone().addScaledVector(normal, -0.5);
        const blockPos = new THREE.Vector3(Math.floor(inside.x), Math.floor(inside.y), Math.floor(inside.z));
        const targetBlock = this.world.getBlock(blockPos.x, blockPos.y, blockPos.z);

        if (e.button === 0) { // break
          if (targetBlock === BLOCK_WATER || targetBlock === BLOCK_FLOWING_WATER) return;
          this.world.setBlock(blockPos.x, blockPos.y, blockPos.z, BLOCK_AIR);
          // flow water into the empty space
          this.world.flowWaterFrom(blockPos.x, blockPos.y, blockPos.z);
        } else if (e.button === 2) { // place
          const placePos = blockPos.clone().add(normal);
          const replaceBlock = this.world.getBlock(placePos.x, placePos.y, placePos.z);
          if (replaceBlock === BLOCK_WATER || replaceBlock === BLOCK_FLOWING_WATER) return;
          this.world.setBlock(placePos.x, placePos.y, placePos.z, selectedBlock);
          // if we placed water, trigger flow
          if (selectedBlock === BLOCK_WATER) {
            this.world.flowWaterFrom(placePos.x, placePos.y, placePos.z);
          }
        }
      }
    });
    window.addEventListener('contextmenu', e => e.preventDefault());
  }

  initHotbar() {
    const slots = document.querySelectorAll('#hotbar .slot');

    function update(idx) {
      selectedBlock = BLOCK_TYPES[idx];
      slots.forEach((s, i) => s.classList.toggle('selected', i === idx));
    }

    slots.forEach((slot) => {
      slot.addEventListener('click', () => {
        const slotIndex = parseInt(slot.dataset.block) - 1;
        update(slotIndex);
      });
    });

    window.addEventListener('keydown', (e) => {
      if (e.code >= 'Digit1' && e.code <= 'Digit6') {
        const idx = parseInt(e.code.replace('Digit', '')) - 1;
        update(idx);
      }
    });

    window.addEventListener('wheel', (e) => {
      let currentIdx = BLOCK_TYPES.indexOf(selectedBlock);
      if (currentIdx === -1) currentIdx = 0;
      const newIdx = (currentIdx + Math.sign(e.deltaY) + BLOCK_TYPES.length) % BLOCK_TYPES.length;
      update(newIdx);
    });
  }
}