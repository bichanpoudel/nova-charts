/**
 * Growable batch of axis-aligned rectangles in DEVICE pixels.
 * Painters fill these, then the backend draws each batch in one call
 * (one path fill in Canvas 2D, one instanced draw in a future WebGL backend).
 */
export class RectBatch {
  x = new Float32Array(256);
  y = new Float32Array(256);
  w = new Float32Array(256);
  h = new Float32Array(256);
  count = 0;

  clear(): void {
    this.count = 0;
  }

  push(x: number, y: number, w: number, h: number): void {
    const n = this.count;
    if (n === this.x.length) this.grow();
    this.x[n] = x;
    this.y[n] = y;
    this.w[n] = w;
    this.h[n] = h;
    this.count = n + 1;
  }

  private grow(): void {
    const cap = this.x.length * 2;
    const g = (a: Float32Array): Float32Array => {
      const n = new Float32Array(cap);
      n.set(a);
      return n;
    };
    this.x = g(this.x);
    this.y = g(this.y);
    this.w = g(this.w);
    this.h = g(this.h);
  }
}

/** Growable list of points in CSS pixels (for polylines and areas). */
export class PointBuffer {
  xs = new Float32Array(1024);
  ys = new Float32Array(1024);
  count = 0;

  clear(): void {
    this.count = 0;
  }

  push(x: number, y: number): void {
    const n = this.count;
    if (n === this.xs.length) {
      const cap = n * 2;
      const nx = new Float32Array(cap);
      const ny = new Float32Array(cap);
      nx.set(this.xs);
      ny.set(this.ys);
      this.xs = nx;
      this.ys = ny;
    }
    this.xs[n] = x;
    this.ys[n] = y;
    this.count = n + 1;
  }
}
