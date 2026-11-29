import { lex, PapayaError, type Tok } from './lexer';

export interface Pos {
  line: number;
  col: number;
}

export type Expr = Pos &
  (
    | { k: 'num'; v: number }
    | { k: 'str'; v: string }
    | { k: 'bool'; v: boolean }
    | { k: 'na' }
    | { k: 'color'; v: string }
    | { k: 'id'; name: string }
    | { k: 'call'; callee: string; args: Expr[]; named: Record<string, Expr>; id: number }
    | { k: 'index'; obj: Expr; idx: Expr; id: number }
    | { k: 'unary'; op: string; e: Expr }
    | { k: 'bin'; op: string; a: Expr; b: Expr }
    | { k: 'tern'; c: Expr; a: Expr; b: Expr }
    | { k: 'tuple'; items: Expr[] }
    | { k: 'if'; cond: Expr; then: Stmt[]; els: Stmt[] | null }
    | { k: 'for'; v: string; from: Expr; to: Expr; by: Expr | null; body: Stmt[] }
    | { k: 'forin'; v: string; idx: string | null; arr: Expr; body: Stmt[] }
    | { k: 'while'; cond: Expr; body: Stmt[] }
    | { k: 'switch'; subject: Expr | null; cases: Array<{ when: Expr | null; body: Stmt[] }> }
  );

export type Stmt = Pos &
  (
    | { k: 'decl'; name: string; e: Expr; isVar: boolean }
    | { k: 'tdecl'; names: string[]; e: Expr }
    | { k: 'assign'; name: string; op: string; e: Expr }
    | { k: 'func'; name: string; params: Array<{ name: string; def: Expr | null }>; body: Stmt[] }
    | { k: 'expr'; e: Expr }
    | { k: 'break' }
    | { k: 'continue' }
  );

const TYPES = new Set(['int', 'float', 'bool', 'string', 'color', 'line', 'label', 'box', 'table', 'linefill', 'polyline']);
const QUALIFIERS = new Set(['series', 'simple', 'const', 'input']);

export class Parser {
  private p = 0;
  private nextId = 1;
  constructor(private readonly toks: Tok[]) {}

  static parse(src: string): { body: Stmt[]; nodes: number } {
    const ps = new Parser(lex(src));
    const body = ps.program();
    return { body, nodes: ps.nextId };
  }

  private get cur(): Tok {
    return this.toks[this.p]!;
  }
  /** Current token type (a call, so TypeScript does not narrow it across cursor moves). */
  private tt(): Tok['t'] {
    return this.toks[this.p]!.t;
  }
  private peek(o = 1): Tok {
    return this.toks[Math.min(this.p + o, this.toks.length - 1)]!;
  }
  private err(msg: string, t: Tok = this.cur): never {
    throw new PapayaError(msg, t.line, t.col);
  }
  private is(v: string, t: Tok = this.cur): boolean {
    return (t.t === 'op' || t.t === 'id') && t.v === v;
  }
  private eat(v: string): Tok {
    if (!this.is(v)) this.err(`Expected "${v}" but found ${this.tt() === 'nl' ? 'end of line' : `"${this.cur.v}"`}`);
    return this.toks[this.p++]!;
  }
  private skipNl(): void {
    while (this.tt() === 'nl') this.p++;
  }
  private pos(t: Tok = this.cur): Pos {
    return { line: t.line, col: t.col };
  }

  program(): Stmt[] {
    const out: Stmt[] = [];
    this.skipNl();
    while (this.tt() !== 'eof') {
      if (this.tt() === 'indent') this.err('Unexpected indentation');
      const s = this.statement();
      if (s) out.push(s);
      this.endLine();
    }
    return out;
  }

  private endLine(): void {
    if (this.tt() === 'eof' || this.tt() === 'dedent') return;
    // a statement that ended with an indented block already consumed its line end
    if (this.toks[this.p - 1]?.t === 'dedent') return;
    if (this.tt() !== 'nl') this.err(`Unexpected "${this.cur.v}"`);
    this.skipNl();
  }

  private block(): Stmt[] {
    if (this.tt() !== 'nl') {
      // single statement on the same line (e.g. `=> x + 1`)
      const s = this.statement();
      return s ? [s] : [];
    }
    this.skipNl();
    if (this.tt() !== 'indent') this.err('Expected an indented block');
    this.p++;
    const out: Stmt[] = [];
    while (this.tt() !== 'dedent' && this.tt() !== 'eof') {
      const s = this.statement();
      if (s) out.push(s);
      this.endLine();
    }
    if (this.tt() === 'dedent') this.p++;
    return out;
  }

  /** Skip type annotations: `float`, `series int`, `array<float>`, `var float`. */
  private skipType(): void {
    let moved = true;
    while (moved) {
      moved = false;
      const t = this.cur;
      if (t.t !== 'id') return;
      const nx = this.peek();
      if (QUALIFIERS.has(t.v) && nx.t === 'id') {
        this.p++;
        moved = true;
      } else if (TYPES.has(t.v) && nx.t === 'id') {
        this.p++;
        moved = true;
      } else if ((t.v === 'array' || t.v === 'matrix' || t.v === 'map') && this.is('<', nx)) {
        this.p += 2;
        while (!this.is('>') && this.tt() !== 'eof') this.p++;
        this.p++;
        moved = true;
      }
    }
  }

  private isFuncDef(): boolean {
    if (this.tt() !== 'id' || !this.is('(', this.peek())) return false;
    let d = 0;
    for (let i = this.p + 1; i < this.toks.length; i++) {
      const t = this.toks[i]!;
      if (this.is('(', t)) d++;
      else if (this.is(')', t)) {
        d--;
        if (d === 0) return this.is('=>', this.toks[i + 1]!);
      } else if (t.t === 'eof') return false;
    }
    return false;
  }

  private statement(): Stmt | null {
    const t = this.cur;
    const P = this.pos();
    if (t.t === 'id') {
      if (t.v === 'break') {
        this.p++;
        return { ...P, k: 'break' };
      }
      if (t.v === 'continue') {
        this.p++;
        return { ...P, k: 'continue' };
      }
      if (t.v === 'import') this.err('import is not supported by Papaya Script yet');
      if (t.v === 'export' || t.v === 'method') this.p++;
      if (t.v === 'type' && this.peek().t === 'id') this.err('User-defined types are not supported yet');
      if (this.isFuncDef()) return this.funcDef();
      // var / varip declarations
      if (t.v === 'var' || t.v === 'varip') {
        this.p++;
        this.skipType();
        const name = this.cur;
        if (name.t !== 'id') this.err('Expected a variable name after var');
        this.p++;
        this.eat('=');
        return { ...P, k: 'decl', name: name.v, e: this.expr(), isVar: true };
      }
      // typed declaration `float x = ...`
      const save = this.p;
      this.skipType();
      if (this.tt() === 'id' && this.is('=', this.peek())) {
        const name = this.cur.v;
        this.p += 2;
        return { ...P, k: 'decl', name, e: this.expr(), isVar: false };
      }
      this.p = save;
      if (this.tt() === 'id' && ['=', ':=', '+=', '-=', '*=', '/=', '%='].some((o) => this.is(o, this.peek()))) {
        const name = this.cur.v;
        const op = this.peek().v;
        this.p += 2;
        const e = this.expr();
        return op === '=' ? { ...P, k: 'decl', name, e, isVar: false } : { ...P, k: 'assign', name, op, e };
      }
    }
    // tuple declaration [a, b] = f()
    if (this.is('[')) {
      let i = this.p + 1;
      const names: string[] = [];
      let ok = true;
      while (i < this.toks.length) {
        const tk = this.toks[i]!;
        if (tk.t !== 'id') {
          ok = false;
          break;
        }
        names.push(tk.v);
        const nx = this.toks[i + 1]!;
        if (this.is(',', nx)) i += 2;
        else if (this.is(']', nx)) {
          ok = this.is('=', this.toks[i + 2]!) || this.is(':=', this.toks[i + 2]!);
          i += 3;
          break;
        } else {
          ok = false;
          break;
        }
      }
      if (ok) {
        this.p = i;
        return { ...P, k: 'tdecl', names, e: this.expr() };
      }
    }
    return { ...P, k: 'expr', e: this.expr() };
  }

  private funcDef(): Stmt {
    const P = this.pos();
    const name = this.cur.v;
    this.p++;
    this.eat('(');
    const params: Array<{ name: string; def: Expr | null }> = [];
    while (!this.is(')')) {
      this.skipType();
      const pn = this.cur;
      if (pn.t !== 'id') this.err('Expected a parameter name');
      this.p++;
      let def: Expr | null = null;
      if (this.is('=')) {
        this.p++;
        def = this.expr();
      }
      params.push({ name: pn.v, def });
      if (this.is(',')) this.p++;
      else if (!this.is(')')) this.err('Expected "," or ")"');
    }
    this.eat(')');
    this.eat('=>');
    return { ...P, k: 'func', name, params, body: this.block() };
  }

  // ---- expressions (lowest to highest precedence) ---------------------------------

  expr(): Expr {
    const t = this.cur;
    if (t.t === 'id') {
      if (t.v === 'if') return this.ifExpr();
      if (t.v === 'for') return this.forExpr();
      if (t.v === 'while') return this.whileExpr();
      if (t.v === 'switch') return this.switchExpr();
    }
    return this.ternary();
  }

  private ifExpr(): Expr {
    const P = this.pos();
    this.eat('if');
    const cond = this.expr();
    const then = this.block();
    let els: Stmt[] | null = null;
    // `else` sits on its own line at the same indent as `if`
    const save = this.p;
    this.skipNl();
    if (this.is('else')) {
      this.p++;
      if (this.is('if')) {
        const P2 = this.pos();
        els = [{ ...P2, k: 'expr', e: this.ifExpr() }];
      } else els = this.block();
    } else this.p = save;
    return { ...P, k: 'if', cond, then, els };
  }

  private forExpr(): Expr {
    const P = this.pos();
    this.eat('for');
    if (this.is('[')) {
      this.p++;
      const idx = this.cur.v;
      this.p++;
      this.eat(',');
      const v = this.cur.v;
      this.p++;
      this.eat(']');
      this.eat('in');
      const arr = this.expr();
      return { ...P, k: 'forin', v, idx, arr, body: this.block() };
    }
    const v = this.cur;
    if (v.t !== 'id') this.err('Expected a loop variable');
    this.p++;
    if (this.is('in')) {
      this.p++;
      const arr = this.expr();
      return { ...P, k: 'forin', v: v.v, idx: null, arr, body: this.block() };
    }
    this.eat('=');
    const from = this.ternary();
    this.eat('to');
    const to = this.ternary();
    let by: Expr | null = null;
    if (this.is('by')) {
      this.p++;
      by = this.ternary();
    }
    return { ...P, k: 'for', v: v.v, from, to, by, body: this.block() };
  }

  private whileExpr(): Expr {
    const P = this.pos();
    this.eat('while');
    const cond = this.expr();
    return { ...P, k: 'while', cond, body: this.block() };
  }

  private switchExpr(): Expr {
    const P = this.pos();
    this.eat('switch');
    const subject = this.tt() === 'nl' ? null : this.ternary();
    this.skipNl();
    if (this.tt() !== 'indent') this.err('Expected switch cases on indented lines');
    this.p++;
    const cases: Array<{ when: Expr | null; body: Stmt[] }> = [];
    while (this.tt() !== 'dedent' && this.tt() !== 'eof') {
      let when: Expr | null = null;
      if (!this.is('=>')) when = this.ternary();
      this.eat('=>');
      cases.push({ when, body: this.block() });
      this.endLine();
    }
    if (this.tt() === 'dedent') this.p++;
    return { ...P, k: 'switch', subject, cases };
  }

  private ternary(): Expr {
    const c = this.or();
    if (this.is('?')) {
      const P = this.pos();
      this.p++;
      const a = this.expr();
      this.eat(':');
      const b = this.expr();
      return { ...P, k: 'tern', c, a, b };
    }
    return c;
  }

  private binLevel(next: () => Expr, ops: string[]): Expr {
    let a = next();
    while (ops.some((o) => this.is(o))) {
      const P = this.pos();
      const op = this.cur.v;
      this.p++;
      a = { ...P, k: 'bin', op, a, b: next() };
    }
    return a;
  }
  private or = (): Expr => this.binLevel(this.and, ['or']);
  private and = (): Expr => this.binLevel(this.eq, ['and']);
  private eq = (): Expr => this.binLevel(this.cmp, ['==', '!=']);
  private cmp = (): Expr => this.binLevel(this.add, ['<', '>', '<=', '>=']);
  private add = (): Expr => this.binLevel(this.mul, ['+', '-']);
  private mul = (): Expr => this.binLevel(this.unary, ['*', '/', '%']);

  private unary = (): Expr => {
    if (this.is('-') || this.is('+') || this.is('not')) {
      const P = this.pos();
      const op = this.cur.v;
      this.p++;
      return { ...P, k: 'unary', op, e: this.unary() };
    }
    return this.postfix();
  };

  private postfix(): Expr {
    let e = this.primary();
    for (;;) {
      if (this.is('.')) {
        this.p++;
        const m = this.cur;
        if (m.t !== 'id') this.err('Expected a name after "."');
        this.p++;
        if (e.k !== 'id') this.err('Member access is only supported on namespaces (ta.sma, color.red …)', m);
        e = { ...e, name: `${e.name}.${m.v}` };
      } else if (this.is('(')) {
        if (e.k !== 'id') this.err('Only named functions can be called');
        e = this.callArgs(e.name, e);
      } else if (this.is('[')) {
        const P = this.pos();
        this.p++;
        const idx = this.expr();
        this.eat(']');
        e = { ...P, k: 'index', obj: e, idx, id: this.nextId++ };
      } else return e;
    }
  }

  private callArgs(callee: string, at: Pos): Expr {
    this.eat('(');
    const args: Expr[] = [];
    const named: Record<string, Expr> = {};
    while (!this.is(')')) {
      if (this.tt() === 'id' && this.is('=', this.peek())) {
        const n = this.cur.v;
        this.p += 2;
        named[n] = this.expr();
      } else {
        if (Object.keys(named).length) this.err('Positional arguments must come before named ones');
        args.push(this.expr());
      }
      if (this.is(',')) this.p++;
      else if (!this.is(')')) this.err('Expected "," or ")" in the argument list');
    }
    this.eat(')');
    return { line: at.line, col: at.col, k: 'call', callee, args, named, id: this.nextId++ };
  }

  private primary(): Expr {
    const t = this.cur;
    const P = this.pos();
    switch (t.t) {
      case 'num':
        this.p++;
        return { ...P, k: 'num', v: parseFloat(t.v) };
      case 'str':
        this.p++;
        return { ...P, k: 'str', v: t.v };
      case 'color':
        this.p++;
        return { ...P, k: 'color', v: t.v };
      case 'id':
        this.p++;
        if (t.v === 'true' || t.v === 'false') return { ...P, k: 'bool', v: t.v === 'true' };
        if (t.v === 'na' && !this.is('(')) return { ...P, k: 'na' };
        return { ...P, k: 'id', name: t.v };
      case 'op':
        if (t.v === '(') {
          this.p++;
          const e = this.expr();
          this.eat(')');
          return e;
        }
        if (t.v === '[') {
          this.p++;
          const items: Expr[] = [];
          while (!this.is(']')) {
            items.push(this.expr());
            if (this.is(',')) this.p++;
            else if (!this.is(']')) this.err('Expected "," or "]"');
          }
          this.eat(']');
          return { ...P, k: 'tuple', items };
        }
    }
    return this.err(t.t === 'nl' || t.t === 'eof' ? 'Unexpected end of line' : `Unexpected "${t.v}"`);
  }
}
