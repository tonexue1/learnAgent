import type { Tool } from "../types.ts";

/**
 * 一个安全的四则运算计算器。
 * 不使用 eval，而是自己做词法 + 递归下降解析，
 * 只支持 + - * / ( ) 和小数，避免任意代码执行。
 */
export const calculatorTool: Tool<{ expression: string }> = {
  name: "calculator",
  description: "计算一个数学表达式，支持 + - * / 和括号，例如 (12+3)*4。",
  parameters: {
    type: "object",
    properties: {
      expression: {
        type: "string",
        description: "要计算的数学表达式，例如 123 * 456",
      },
    },
    required: ["expression"],
  },
  execute({ expression }) {
    if (typeof expression !== "string" || expression.trim() === "") {
      throw new Error("expression 不能为空");
    }
    const result = evaluate(expression);
    return String(result);
  },
};

// ---- 下面是一个极简的表达式求值器 (词法 + 递归下降) ----

type Token = { type: "num"; value: number } | { type: "op"; value: string };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (ch === " " || ch === "\t") {
      i++;
      continue;
    }
    if ("+-*/()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch >= "0" && ch <= "9") {
      let num = "";
      while (i < input.length && /[0-9.]/.test(input[i]!)) {
        num += input[i];
        i++;
      }
      const value = Number(num);
      if (Number.isNaN(value)) throw new Error(`非法数字: ${num}`);
      tokens.push({ type: "num", value });
      continue;
    }
    throw new Error(`非法字符: "${ch}"`);
  }
  return tokens;
}

function evaluate(input: string): number {
  const tokens = tokenize(input);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const next = (): Token | undefined => tokens[pos++];

  // expr := term (("+"|"-") term)*
  function parseExpr(): number {
    let value = parseTerm();
    while (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
      const op = next()!.value;
      const rhs = parseTerm();
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }

  // term := factor (("*"|"/") factor)*
  function parseTerm(): number {
    let value = parseFactor();
    while (peek()?.type === "op" && (peek()!.value === "*" || peek()!.value === "/")) {
      const op = next()!.value;
      const rhs = parseFactor();
      if (op === "/") {
        if (rhs === 0) throw new Error("除数不能为 0");
        value = value / rhs;
      } else {
        value = value * rhs;
      }
    }
    return value;
  }

  // factor := number | "(" expr ")" | ("+"|"-") factor
  function parseFactor(): number {
    const tok = peek();
    if (!tok) throw new Error("表达式意外结束");
    if (tok.type === "num") {
      next();
      return tok.value;
    }
    if (tok.type === "op" && tok.value === "(") {
      next();
      const value = parseExpr();
      const close = next();
      if (!close || close.type !== "op" || close.value !== ")") {
        throw new Error("缺少右括号");
      }
      return value;
    }
    if (tok.type === "op" && (tok.value === "+" || tok.value === "-")) {
      next();
      const value = parseFactor();
      return tok.value === "-" ? -value : value;
    }
    throw new Error(`意外的 token: ${tok.value}`);
  }

  const result = parseExpr();
  if (pos !== tokens.length) {
    throw new Error("表达式存在多余的内容");
  }
  return result;
}
