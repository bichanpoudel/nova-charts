/**
 * Block-decomposed range min/max over two columns (e.g. low/high).
 * O(n / B + B) queries, O(B) incremental updates of the live bar. NaN values are ignored.
 */
export class RangeMinMax {
  static readonly BLOCK = 64;
  private blockMin = new Float64Array(0);
  private blockMax = new Float64Array(0);
  private validBlocks = 0;
  private minCol: Float64Array = new Float64Array(0);
  private maxCol: Float64Array = new Float64Array(0);
  private length = 0;

  /**
   * Point at the columns; invalidates blocks from `fromIndex`. New arrays invalidate everything
   * unless `sameHistory` says their values before `fromIndex` equal the previous ones.
   */
  sync(minCol: Float64Array, maxCol: Float64Array, length: number, fromIndex: number, sameHistory = false): void {
    if (!sameHistory && (minCol !== this.minCol || maxCol !== this.maxCol)) fromIndex = 0;
    this.minCol = minCol;
    this.maxCol = maxCol;
    this.length = length;
    const B = RangeMinMax.BLOCK;
    const blocks = Math.ceil(length / B);
    if (this.blockMin.length < blocks) {
      const cap = Math.max(blocks, Math.ceil(this.blockMin.length * 1.5) + 16);
      const nmin = new Float64Array(cap);
      const nmax = new Float64Array(cap);
      nmin.set(this.blockMin);
      nmax.set(this.blockMax);
      this.blockMin = nmin;
      this.blockMax = nmax;
    }
    this.validBlocks = Math.min(this.validBlocks, Math.floor(Math.max(0, fromIndex) / B));
  }

  private buildUpTo(block: number): void {
    const B = RangeMinMax.BLOCK;
    for (let b = this.validBlocks; b <= block; b++) {
      let mn = Infinity;
      let mx = -Infinity;
      const end = Math.min(this.length, (b + 1) * B);
      for (let i = b * B; i < end; i++) {
        const lo = this.minCol[i]!;
        const hi = this.maxCol[i]!;
        if (lo < mn) mn = lo;
        if (hi > mx) mx = hi;
      }
      this.blockMin[b] = mn;
      this.blockMax[b] = mx;
    }
    // The last (partial) block must be rebuilt when more data arrives.
    const lastFull = Math.floor(this.length / B);
    this.validBlocks = Math.min(block + 1, lastFull);
  }

  /** Min/max over the inclusive index range. Returns [Infinity, -Infinity] when empty. */
  query(from: number, to: number, out: [number, number] = [0, 0]): [number, number] {
    from = Math.max(0, from);
    to = Math.min(this.length - 1, to);
    let mn = Infinity;
    let mx = -Infinity;
    if (from > to) {
      out[0] = mn;
      out[1] = mx;
      return out;
    }
    const B = RangeMinMax.BLOCK;
    const bFrom = Math.floor(from / B);
    const bTo = Math.floor(to / B);
    const scan = (a: number, b: number): void => {
      for (let i = a; i <= b; i++) {
        const lo = this.minCol[i]!;
        const hi = this.maxCol[i]!;
        if (lo < mn) mn = lo;
        if (hi > mx) mx = hi;
      }
    };
    if (bTo - bFrom < 2) {
      scan(from, to);
    } else {
      scan(from, (bFrom + 1) * B - 1);
      scan(bTo * B, to);
      if (this.validBlocks < bTo) this.buildUpTo(bTo - 1);
      for (let b = bFrom + 1; b < bTo; b++) {
        const lo = this.blockMin[b]!;
        const hi = this.blockMax[b]!;
        if (lo < mn) mn = lo;
        if (hi > mx) mx = hi;
      }
    }
    out[0] = mn;
    out[1] = mx;
    return out;
  }
}
