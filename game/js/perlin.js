class Perlin {
  constructor() {
    this.perm = new Uint8Array(512);
    this.grad3 = [
      [1,1,0], [-1,1,0], [1,-1,0], [-1,-1,0],
      [1,0,1], [-1,0,1], [1,0,-1], [-1,0,-1],
      [0,1,1], [0,-1,1], [0,1,-1], [0,-1,-1]
    ];
    this.seed(Math.random());
  }

  seed(seed) {
    if (seed > 0 && seed < 1) seed *= 65536;
    seed = Math.floor(seed);
    if (seed < 256) seed |= seed << 8;
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = (seed * (i + 1)) & 0xFF;
      [p[i], p[j]] = [p[j], p[i]];
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }

  dot(g, x, y, z) { return g[0]*x + g[1]*y + g[2]*z; }

  noise3D(x, y, z) {
    let X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = this.fade(x), v = this.fade(y), w = this.fade(z);
    const p = this.perm;
    const A = p[X]+Y, AA = p[A]+Z, AB = p[A+1]+Z;
    const B = p[X+1]+Y, BA = p[B]+Z, BB = p[B+1]+Z;

    return this.lerp(w,
      this.lerp(v,
        this.lerp(u, this.dot(this.grad3[p[AA]%12], x, y, z),   this.dot(this.grad3[p[BA]%12], x-1, y, z)),
        this.lerp(u, this.dot(this.grad3[p[AB]%12], x, y-1, z), this.dot(this.grad3[p[BB]%12], x-1, y-1, z))
      ),
      this.lerp(v,
        this.lerp(u, this.dot(this.grad3[p[AA+1]%12], x, y, z-1),   this.dot(this.grad3[p[BA+1]%12], x-1, y, z-1)),
        this.lerp(u, this.dot(this.grad3[p[AB+1]%12], x, y-1, z-1), this.dot(this.grad3[p[BB+1]%12], x-1, y-1, z-1))
      )
    );
  }

  fade(t) { return t*t*t*(t*(t*6-15)+10); }
  lerp(t, a, b) { return a + t*(b-a); }
}