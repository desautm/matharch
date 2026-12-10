const allowedTags = new Set("svg g title desc rect circle ellipse line polyline polygon path text tspan".split(" "));
const allowedAttrs = new Set("viewBox x y width height rx ry cx cy r x1 x2 y1 y2 d points fill stroke stroke-width stroke-linejoin stroke-linecap fill-opacity stroke-opacity opacity font-size text-anchor transform".split(" "));
const svgNS = "http://www.w3.org/2000/svg";

export function sanitizeSVG(source) {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error("Déclaration XML interdite.");
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
  if (parsed.documentElement.localName !== "svg" || parsed.querySelector("parsererror")) {
    throw new Error("Le document SVG est invalide.");
  }
  function copy(element) {
    if (element.namespaceURI !== svgNS || !allowedTags.has(element.localName)) return null;
    const node = document.createElementNS(svgNS, element.localName);
    for (const { name, value, namespaceURI } of element.attributes) {
      if (namespaceURI || !allowedAttrs.has(name)) continue;
      if (name === "fill" || name === "stroke") {
        if (!/^(?:#[0-9a-f]{3,8}|[a-z]+|rgba?\([\d\s.,%]+\))$/i.test(value)) continue;
      }
      node.setAttribute(name, value);
    }
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) node.append(child.textContent);
      if (child.nodeType === Node.ELEMENT_NODE) {
        const safe = copy(child);
        if (safe) node.append(safe);
      }
    }
    return node;
  }
  const root = copy(parsed.documentElement);
  if (!root) throw new Error("Espace de noms SVG invalide.");
  return root;
}

export function renderText(target, text) {
  target.replaceChildren();
  const tokens = text.split(/(\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (index % 2 === 0) {
      target.append(token);
      continue;
    }
    const block = token.startsWith("$$") || token.startsWith("\\[");
    const length = token.startsWith("\\") || block ? 2 : 1;
    const span = document.createElement("span");
    span.textContent = token.slice(length, -length);
    if (window.katex) {
      try {
        window.katex.render(span.textContent, span, { displayMode: block, trust: false, maxExpand: 100, maxSize: 10 });
      } catch {
        span.textContent = token.slice(length, -length);
      }
    }
    target.append(span);
  }
}

const ruler = ({ inches }) => {
  const ticks = Array.from({ length: 97 }, (_, i) => {
    const x = 24 + i * 6;
    const height = i % 16 === 0 ? 40 : i % 8 === 0 ? 30 : i % 4 === 0 ? 23 : i % 2 === 0 ? 16 : 10;
    return '<path d="M' + x + ' 70v' + height + '"/>' +
      (i % 16 === 0 ? '<text x="' + x + '" y="130" text-anchor="middle" stroke="none">' + i / 16 + '</text>' : "");
  }).join("");
  const x = 24 + inches * 96;
  return '<svg xmlns="' + svgNS + '" viewBox="0 0 624 150"><rect x="12" y="65" width="600" height="75" fill="#f4e4bd"/><g stroke="#183047" fill="#183047">' + ticks +
    '</g><path d="M' + x + ' 10V60" stroke="#b33b36" stroke-width="3"/><path d="M' + (x - 7) + ' 48L' + x + ' 63L' + (x + 7) + ' 48" fill="#b33b36"/></svg>';
};

function wall({ brick, air, insulation, stud, gypsum }) {
  const values = [brick, air, insulation, stud, gypsum];
  const names = ["Brique", "Lame d’air", "Isolant", "Ossature", "Gypse"];
  const colors = ["#b78372", "#fff", "#e3cc83", "#c9a779", "#aeb8c2"];
  const scale = 460 / values.reduce((sum, value) => sum + value, 0);
  let x = 20;
  const layers = values.map((value, index) => {
    const start = x;
    const width = value * scale;
    x += width;
    return '<rect x="' + start + '" y="20" width="' + width + '" height="95" fill="' + colors[index] + '" stroke="#405264"/>' +
      '<path d="M' + (start + width / 2) + ' 115V' + (145 + index * 21) + 'H510" stroke="#405264" fill="none"/>' +
      '<text x="515" y="' + (149 + index * 21) + '" font-size="14">' + names[index] + ' · ' + value.toLocaleString("fr-CA") + ' po</text>';
  }).join("");
  return '<svg xmlns="' + svgNS + '" viewBox="0 0 720 250">' + layers + '</svg>';
}

function roof({ rise, run }) {
  const height = 160 * rise / Math.max(rise, run);
  return '<svg xmlns="' + svgNS + '" viewBox="0 0 390 230"><path d="M30 190H270V' + (190 - height) +
    'Z" fill="#dcebe9" stroke="#176b72" stroke-width="2"/><text x="150" y="211" text-anchor="middle">' +
    run.toLocaleString("fr-CA") + ' po</text><text x="280" y="' + (186 - height / 2) + '">' + rise.toLocaleString("fr-CA") + ' po</text></svg>';
}

const drawings = { ruler, wall, roof };

export function renderImage(target, illustration) {
  target.replaceChildren();
  if (!illustration) return;
  const { type, data, generator, params, alt } = illustration;
  if (type === "image") {
    const img = document.createElement("img");
    img.src = data;
    img.alt = alt;
    target.append(img);
  } else {
    const svg = sanitizeSVG(type === "svg" ? data : drawings[generator](params));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", alt || "Illustration de la question");
    target.append(svg);
  }
}
