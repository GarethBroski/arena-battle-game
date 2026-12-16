class Player {
  constructor(camera, domElement, world) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;

    this.walkSpeed = 7;
    this.sprintSpeed = 12;
    this.jumpForce = 12;
    this.gravity = 25;
    this.flySpeed = 10;
    this.waterBuoyancy = 0.5;
    this.waterSurface = SEA_LEVEL;

    this.velocity = new THREE.Vector3(0,0,0);
    this.onGround = false;
    this.width = 0.6; this.height = 1.8; this.eyeHeight = 1.6;

    this.lookSpeed = 0.002;
    this.euler = new THREE.Euler(0,0,0,'YXZ');

    this.flyMode = false;

    this.defaultBinds = {
      forward: 'KeyW', backward: 'KeyS', left: 'KeyA', right: 'KeyD',
      jump: 'Space', sprint: 'ShiftLeft'
    };
    this.binds = this.loadBinds();
    this.keys = { forward:false, backward:false, left:false, right:false, jump:false, sprint:false };

    this.initPointerLock();
    this.initKeyboard();
  }

  loadBinds() {
    const saved = localStorage.getItem('voxelBinds');
    return saved ? JSON.parse(saved) : Object.assign({}, this.defaultBinds);
  }
  saveBinds() { localStorage.setItem('voxelBinds', JSON.stringify(this.binds)); }
  updateBind(action, code) { this.binds[action] = code; this.saveBinds(); this.removeListeners(); this.initKeyboard(); }
  resetBinds() { this.binds = Object.assign({}, this.defaultBinds); this.saveBinds(); this.removeListeners(); this.initKeyboard(); }
  getBind(action) { return this.binds[action]; }

  initPointerLock() {
    this.domElement.addEventListener('click', () => {
      if (!this.isPaused) this.domElement.requestPointerLock();
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === this.domElement && !this.isPaused) {
        document.addEventListener('mousemove', this.onMouseMove);
      } else document.removeEventListener('mousemove', this.onMouseMove);
    });
    this.onMouseMove = (e) => {
      if (this.isPaused) return;
      this.euler.setFromQuaternion(this.camera.quaternion);
      this.euler.y -= e.movementX * this.lookSpeed;
      this.euler.x -= e.movementY * this.lookSpeed;
      this.euler.x = Math.max(-Math.PI/2, Math.min(Math.PI/2, this.euler.x));
      this.camera.quaternion.setFromEuler(this.euler);
    };
  }

  initKeyboard() {
    this._keydown = (e) => {
      if (this.isPaused) return;
      for (const [action, code] of Object.entries(this.binds)) {
        if (e.code === code) { this.keys[action] = true; e.preventDefault(); }
      }
    };
    this._keyup = (e) => {
      for (const [action, code] of Object.entries(this.binds)) {
        if (e.code === code) { this.keys[action] = false; e.preventDefault(); }
      }
    };
    window.addEventListener('keydown', this._keydown);
    window.addEventListener('keyup', this._keyup);
  }
  removeListeners() {
    window.removeEventListener('keydown', this._keydown);
    window.removeEventListener('keyup', this._keyup);
  }

  setPaused(paused) {
    this.isPaused = paused;
    if (paused) {
      if (document.pointerLockElement === this.domElement) document.exitPointerLock();
      for (const k in this.keys) this.keys[k] = false;
    }
  }

  inWater() {
    const feetY = this.position.y;
    const block = this.world.getBlock(Math.floor(this.position.x), Math.floor(feetY), Math.floor(this.position.z));
    return block === BLOCK_WATER || block === BLOCK_FLOWING_WATER;
  }

  update(delta) {
    if (this.isPaused) return;

    if (this.flyMode) {
      const speed = this.flySpeed;
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
      const right = new THREE.Vector3();
      right.crossVectors(forward, this.camera.up).normalize();

      const moveDir = new THREE.Vector3(0,0,0);
      if (this.keys.forward) moveDir.add(forward);
      if (this.keys.backward) moveDir.sub(forward);
      if (this.keys.left) moveDir.sub(right);
      if (this.keys.right) moveDir.add(right);
      if (moveDir.lengthSq() > 0) moveDir.normalize();

      this.velocity.x = moveDir.x * speed;
      this.velocity.z = moveDir.z * speed;
      this.velocity.y = 0;
      if (this.keys.jump) this.velocity.y = speed;
      if (this.keys.sprint) this.velocity.y = -speed;

      this.moveWithCollision(delta);
      this.camera.position.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
      return;
    }

    const water = this.inWater();
    const speed = this.keys.sprint ? this.sprintSpeed : this.walkSpeed;

    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
    const right = new THREE.Vector3();
    right.crossVectors(forward, this.camera.up).normalize();

    const moveDir = new THREE.Vector3(0,0,0);
    if (this.keys.forward) moveDir.add(forward);
    if (this.keys.backward) moveDir.sub(forward);
    if (this.keys.left) moveDir.sub(right);
    if (this.keys.right) moveDir.add(right);
    if (moveDir.lengthSq() > 0) moveDir.normalize();

    if (water) {
      this.velocity.x = moveDir.x * speed * 0.4;
      this.velocity.z = moveDir.z * speed * 0.4;
      const depth = this.waterSurface - this.position.y;
      this.velocity.y = depth * this.waterBuoyancy;
      if (this.keys.jump) this.velocity.y += 5;
      if (this.keys.sprint) this.velocity.y -= 5;
    } else {
      this.velocity.x = moveDir.x * speed;
      this.velocity.z = moveDir.z * speed;
      this.velocity.y -= this.gravity * delta;
      if (this.onGround && this.keys.jump) {
        this.velocity.y = this.jumpForce;
        this.onGround = false;
      }
    }

    this.moveWithCollision(delta);
    this.camera.position.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  moveWithCollision(delta) {
    const pos = this.position.clone();
    const vel = this.velocity.clone().multiplyScalar(delta);
    for (const axis of ['x','y','z']) {
      const newPos = pos.clone();
      newPos[axis] += vel[axis];
      if (!this.checkCollisionAt(newPos)) pos[axis] = newPos[axis];
      else {
        if (axis === 'y') {
          if (vel[axis] < 0) this.onGround = true;
          this.velocity[axis] = 0;
        } else {
          this.velocity[axis] = 0;
        }
      }
    }
    this.position.copy(pos);
  }

  checkCollisionAt(pos) {
    const minX = pos.x - this.width/2, maxX = pos.x + this.width/2;
    const minY = pos.y, maxY = pos.y + this.height;
    const minZ = pos.z - this.width/2, maxZ = pos.z + this.width/2;
    for (let bx = Math.floor(minX); bx <= Math.floor(maxX); bx++)
      for (let by = Math.floor(minY); by <= Math.floor(maxY); by++)
        for (let bz = Math.floor(minZ); bz <= Math.floor(maxZ); bz++)
          if (this.world.getBlock(bx, by, bz) !== BLOCK_AIR &&
              this.world.getBlock(bx, by, bz) !== BLOCK_WATER &&
              this.world.getBlock(bx, by, bz) !== BLOCK_FLOWING_WATER)
            return true;
    return false;
  }

  get position() {
    if (!this._pos) this._pos = new THREE.Vector3(0,50,0);
    return this._pos;
  }
  set position(v) { this._pos = v; }
}