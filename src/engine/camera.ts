/** Pinhole camera. World axes as in core/types. */
export class Camera {
  x = 0; y = 0; z = 0; f = 1000; cx = 192; cy = 0;
  private dx = 0; private dy = -1; private dz = 0; private rx = -1; private ry = 0; private ux = 0; private uy = 0; private uz = 1;
  yaw = 0; pitch = 0;
  /** yaw 0 looks along -y (from the bowler to the batter); pitch > 0 looks down. */
  set(x: number, y: number, z: number, yaw: number, pitch: number, f: number, cx = 192, cy = 108): this {
    this.x = x; this.y = y; this.z = z; this.f = f; this.cx = cx; this.cy = cy; this.yaw = yaw; this.pitch = pitch;
    const c = Math.cos(pitch), s = Math.sin(pitch), hx = -Math.sin(yaw), hy = -Math.cos(yaw);
    this.dx = hx * c; this.dy = hy * c; this.dz = -s; this.rx = hy; this.ry = -hx; // right = d x up
    this.ux = hx * s; this.uy = hy * s; this.uz = c; return this;
  }
  /** aim from a point at a target */
  look(x: number, y: number, z: number, tx: number, ty: number, tz: number, f: number, cx = 192, cy = 108): this {
    const ex = tx - x, ey = ty - y, ez = tz - z, h = Math.hypot(ex, ey); return this.set(x, y, z, Math.atan2(-ex, -ey), Math.atan2(-ez, h), f, cx, cy);
  }
  depth(x: number, y: number, z: number) { return (x - this.x) * this.dx + (y - this.y) * this.dy + (z - this.z) * this.dz; }
  /** writes sx, sy, depth */
  p(x: number, y: number, z: number, o: number[] | Float32Array, i = 0): boolean {
    const a = x - this.x, b = y - this.y, c = z - this.z, d = a * this.dx + b * this.dy + c * this.dz;
    if (d < 0.5) { o[i + 2] = d; return false; }
    const k = this.f / d; o[i] = this.cx + (a * this.rx + b * this.ry) * k; o[i + 1] = this.cy - (a * this.ux + b * this.uy + c * this.uz) * k; o[i + 2] = d; return true;
  }
  scale(d: number) { return this.f / d; }
  /** ground point under a screen pixel, or null above the horizon */
  ground(sx: number, sy: number, o: number[]): boolean {
    const u = (sx - this.cx) / this.f, v = -(sy - this.cy) / this.f;
    const vx = this.dx + this.rx * u + this.ux * v, vy = this.dy + this.ry * u + this.uy * v, vz = this.dz + this.uz * v;
    if (vz > -1e-5) return false; const t = -this.z / vz; o[0] = this.x + vx * t; o[1] = this.y + vy * t; o[2] = t; return true;
  }
}
