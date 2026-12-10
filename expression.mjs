const functions = {
  sqrt: [1, Math.sqrt], abs: [1, Math.abs], round: [1, Math.round],
  floor: [1, Math.floor], ceil: [1, Math.ceil],
  min: [null, Math.min], max: [null, Math.max],
  sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan],
  asin: [1, Math.asin], acos: [1, Math.acos], atan: [1, Math.atan],
  radians: [1, x => x * Math.PI / 180], degrees: [1, x => x * 180 / Math.PI],
};

export const namePattern = /^[A-Za-z_][A-Za-z_0-9]*$/;
export const pathPattern = /^[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)?$/;
export const finite = value => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Un résultat numérique fini est requis.");
  }
  return value;
};

export function compile(source) {
  if (typeof source === "number") source = String(finite(source));
  if (typeof source !== "string" || !source.trim() || source.length > 500) {
    throw new Error("Expression vide ou trop longue.");
  }
  const tokens = source.match(/\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?|>=|<=|==|!=|[+\-*/%^(),<>]|\S/g);
  const precedence = new Map(Object.entries({
    "==": 1, "!=": 1, "<": 1, ">": 1, "<=": 1, ">=": 1,
    "+": 2, "-": 2, "*": 3, "/": 3, "%": 3, "^": 5,
  }));
  let index = 0;
  const references = new Set();
  const requireToken = token => {
    if (tokens[index++] !== token) throw new Error("« " + token + " » attendu.");
  };
  function parse(min = 1) {
    const token = tokens[index++];
    let node;
    if (token === "+" || token === "-") node = ["unary", token, parse(4)];
    else if (token === "(") {
      node = parse();
      requireToken(")");
    } else if (token && /^(?:\d|\.\d)/.test(token)) node = ["number", finite(Number(token))];
    else if (pathPattern.test(token ?? "")) {
      if (tokens[index] === "(") {
        if (!Object.hasOwn(functions, token)) throw new Error("Fonction inconnue : " + token);
        index++;
        const args = [parse()];
        while (tokens[index] === ",") {
          index++;
          args.push(parse());
        }
        requireToken(")");
        const arity = functions[token][0];
        if (arity !== null && args.length !== arity) throw new Error("Nombre d’arguments incorrect : " + token);
        node = ["call", token, args];
      } else {
        references.add(token);
        node = ["reference", token];
      }
    } else throw new Error("Expression invalide près de « " + (token ?? "fin") + " ».");
    while (precedence.get(tokens[index]) >= min) {
      const op = tokens[index++];
      node = ["binary", op, node, parse(precedence.get(op) + (op === "^" ? 0 : 1))];
    }
    return node;
  }
  const tree = parse();
  if (index !== tokens.length) throw new Error("Expression invalide près de « " + tokens[index] + " ».");
  return { references, evaluate: lookup => evaluate(tree, lookup) };
}

function evaluate([kind, token, left, right], lookup) {
  if (kind === "number") return token;
  if (kind === "reference") return lookup(token);
  if (kind === "call") return finite(functions[token][1](...left.map(arg => finite(evaluate(arg, lookup)))));
  const a = evaluate(left, lookup);
  if (kind === "unary") return token === "-" ? -finite(a) : finite(a);
  const b = evaluate(right, lookup);
  if (token === "==") return a === b;
  if (token === "!=") return a !== b;
  finite(a);
  finite(b);
  switch (token) {
    case "<": return a < b;
    case ">": return a > b;
    case "<=": return a <= b;
    case ">=": return a >= b;
    case "+": return finite(a + b);
    case "-": return finite(a - b);
    case "*": return finite(a * b);
    case "^": return finite(a ** b);
    case "/":
    case "%":
      if (b === 0) throw new Error("Division par zéro.");
      return finite(token === "/" ? a / b : a % b);
  }
}
