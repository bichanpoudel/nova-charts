/** Tokens and an indentation-aware lexer (blocks by indent, continuation inside brackets or by non-multiple-of-4 indents). */

export type TokType = 'num' | 'str' | 'id' | 'op' | 'color' | 'nl' | 'indent' | 'dedent' | 'eof';

export interface Tok {
  t: TokType;
  v: string;
  line: number;
  col: number;
}

export class PapayaError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly col: number,
  ) {
    super(`${message} (line ${line}, column ${col})`);
    this.name = 'PapayaError';
  }
}

const OPS = [':=', '+=', '-=', '*=', '/=', '%=', '==', '!=', '<=', '>=', '=>', '+', '-', '*', '/', '%', '<', '>', '=', '?', ':', ',', '(', ')', '[', ']', '.'];

/** Remove a `//` comment that is outside string literals. */
function stripComment(s: string): string {
  let q: string | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) {
      if (c === '\\') i++;
      else if (c === q) q = null;
    } else if (c === '"' || c === "'") q = c;
    else if (c === '/' && s[i + 1] === '/') return s.slice(0, i);
  }
  return s;
}

export function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const stack = [0];
  let depth = 0;
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, li) => {
    const lineNo = li + 1;
    const text = stripComment(raw.replace(/\t/g, '    '));
    if (!text.trim()) return;
    const indent = text.length - text.trimStart().length;
    const top = stack[stack.length - 1]!;
    const continuation = depth > 0 || (out.length > 0 && indent > top && indent % 4 !== 0);
    if (!continuation) {
      if (out.length && out[out.length - 1]!.t !== 'nl') out.push({ t: 'nl', v: '', line: lineNo, col: 1 });
      if (indent > top) {
        stack.push(indent);
        out.push({ t: 'indent', v: '', line: lineNo, col: 1 });
      } else {
        while (indent < stack[stack.length - 1]!) {
          stack.pop();
          out.push({ t: 'dedent', v: '', line: lineNo, col: 1 });
        }
        if (indent !== stack[stack.length - 1]) throw new PapayaError('Inconsistent indentation', lineNo, indent + 1);
      }
    }
    let i = indent;
    while (i < text.length) {
      const c = text[i]!;
      const col = i + 1;
      if (c === ' ') {
        i++;
        continue;
      }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1] ?? ''))) {
        const m = /^(\d*\.?\d+(?:[eE][+-]?\d+)?|\d+\.)/.exec(text.slice(i))!;
        out.push({ t: 'num', v: m[0], line: lineNo, col });
        i += m[0].length;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_][A-Za-z_0-9]*/.exec(text.slice(i))!;
        out.push({ t: 'id', v: m[0], line: lineNo, col });
        i += m[0].length;
        continue;
      }
      if (c === '#') {
        const m = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?/.exec(text.slice(i));
        if (!m) throw new PapayaError('Bad colour literal (use #RRGGBB or #RRGGBBAA)', lineNo, col);
        out.push({ t: 'color', v: m[0], line: lineNo, col });
        i += m[0].length;
        continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1;
        let s = '';
        while (j < text.length && text[j] !== c) {
          if (text[j] === '\\' && j + 1 < text.length) {
            const e = text[j + 1]!;
            s += e === 'n' ? '\n' : e === 't' ? '\t' : e;
            j += 2;
          } else s += text[j++];
        }
        if (j >= text.length) throw new PapayaError('Unterminated string', lineNo, col);
        out.push({ t: 'str', v: s, line: lineNo, col });
        i = j + 1;
        continue;
      }
      const op = OPS.find((o) => text.startsWith(o, i));
      if (!op) throw new PapayaError(`Unexpected character "${c}"`, lineNo, col);
      if (op === '(' || op === '[') depth++;
      if (op === ')' || op === ']') depth = Math.max(0, depth - 1);
      out.push({ t: 'op', v: op, line: lineNo, col });
      i += op.length;
    }
  });
  const end = lines.length + 1;
  if (out.length && out[out.length - 1]!.t !== 'nl') out.push({ t: 'nl', v: '', line: end, col: 1 });
  while (stack.length > 1) {
    stack.pop();
    out.push({ t: 'dedent', v: '', line: end, col: 1 });
  }
  out.push({ t: 'eof', v: '', line: end, col: 1 });
  return out;
}
