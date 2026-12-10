"use strict";
const $ = (id) => document.getElementById(id),
  rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a,
  pick = (a) => a[rand(0, a.length - 1)],
  gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const frac = (n, d = 16) => {
  let w = Math.floor(n / d),
    r = n % d,
    g = gcd(r, d);
  return (
    (w ? String(w) : "") + (r ? (w ? " " : "") + r / g + "/" + d / g : "") ||
    "0"
  );
};
const dec = (n) =>
  Number(n.toFixed(6)).toLocaleString("fr-CA", { maximumFractionDigits: 6 });
const parse = (s) => {
  s = s.trim().replace(/,/g, ".");
  if (!/^[+-]?(?:\d+(?:\.\d+)?(?:\s+\d+\/\d+)?|\d+\/\d+)$/.test(s)) return NaN;
  return s.split(/\s+/).reduce((a, t) => {
    let p = t.split("/").map(Number);
    return a + (p.length === 2 ? p[0] / p[1] : p[0]);
  }, 0);
};
const imperial = (n) => [
  Math.floor(n / 192),
  Math.floor((n % 192) / 16),
  (n % 16) / 16,
];
const impText = (n) => {
  let [f, i] = imperial(n);
  return `${f} pi ${frac(n % 192)} po`;
};
const single = (
  prompt,
  value,
  solution,
  label = "Réponse",
  drawing = "",
  tol = 1e-8,
) => ({ prompt, values: [value], labels: [label], solution, drawing, tol });
const imp = (prompt, n, solution) => ({
  prompt,
  values: imperial(n),
  labels: ["Pieds", "Pouces entiers", "Fraction de pouce"],
  solution,
  tol: 1e-8,
});
const models = [
  [
    "01",
    "Lecture d’une règle impériale",
    () => {
      let n = rand(1, 95),
        x = 24 + n * 6;
      let ticks = Array.from(
        { length: 97 },
        (_, i) =>
          `<path d="M${24 + i * 6} 70v${i % 16 === 0 ? 40 : i % 8 === 0 ? 30 : i % 4 === 0 ? 23 : i % 2 === 0 ? 16 : 10}"/>${i % 16 === 0 ? `<text x="${24 + i * 6}" y="130" text-anchor="middle" stroke="none">${i / 16}</text>` : ""}`,
      ).join("");
      return single(
        "Quelle mesure en pouces est indiquée par la flèche?",
        n / 16,
        `Chaque petite graduation vaut 1/16 po. Réponse : ${frac(n)} po.`,
        "Pouces",
        `<svg viewBox="0 0 624 150"><rect x="12" y="65" width="600" height="75" fill="#f4e4bd"/><g stroke="#183047" fill="#183047">${ticks}</g><path d="M${x} 10V60" stroke="#b33b36" stroke-width="3"/><path d="M${x - 7} 48L${x} 63L${x + 7} 48" fill="#b33b36"/></svg>`,
      );
    },
  ],
  [
    "01",
    "Addition de fractions",
    () => {
      let a = rand(1, 15),
        b = rand(1, 15),
        d = pick([4, 8, 16]),
        e = pick([4, 8, 16]),
        n = (a * 16) / d + (b * 16) / e;
      return single(
        `Calculez ${frac(a, d)} + ${frac(b, e)}.`,
        n / 16,
        `Dénominateur commun : 16. (${(a * 16) / d} + ${(b * 16) / e})/16 = ${frac(n)}.`,
      );
    },
  ],
  [
    "01",
    "Soustraction de fractions",
    () => {
      let a = rand(17, 48),
        b = rand(1, 16);
      return single(
        `Calculez ${frac(a)} − ${frac(b)}.`,
        (a - b) / 16,
        `(${a} − ${b})/16 = ${frac(a - b)}.`,
      );
    },
  ],
  [
    "01",
    "Addition de mesures en pieds-pouces",
    () => {
      let a = rand(100, 1800),
        b = rand(100, 1800);
      return imp(
        `Additionnez ${impText(a)} et ${impText(b)}.`,
        a + b,
        `En seizièmes de pouce : ${a} + ${b} = ${a + b}. Réponse : ${impText(a + b)}.`,
      );
    },
  ],
  [
    "03",
    "Pieds décimaux en pieds-pouces",
    () => {
      let a = rand(201, 2499) / 100,
        n = Math.round(a * 96) * 2;
      return imp(
        `Convertissez ${dec(a)} pi en pieds-pouces au 1/8 po le plus près.`,
        n,
        `${dec(a)} × 12 = ${dec(a * 12)} po. Arrondir au huitième de pouce, puis convertir : ${impText(n)}.`,
      );
    },
  ],
  [
    "03",
    "Conversion métrique",
    () => {
      let u = pick([
          ["m", "cm", 100],
          ["cm", "mm", 10],
          ["mm", "m", 0.001],
          ["m²", "cm²", 10000],
          ["m³", "L", 1000],
        ]),
        a = rand(1, 999) / 10;
      return single(
        `Convertissez ${dec(a)} ${u[0]} en ${u[1]}.`,
        a * u[2],
        `${dec(a)} × ${dec(u[2])} = ${dec(a * u[2])} ${u[1]}.`,
        u[1],
      );
    },
  ],
  [
    "03",
    "Conversion impériale-métrique",
    () => {
      let u = pick([
          ["po", "cm", 2.54],
          ["pi", "m", 0.3048],
          ["cm", "po", 1 / 2.54],
        ]),
        a = rand(10, 500) / 10,
        v = Math.round(a * u[2] * 100) / 100;
      return single(
        `Convertissez ${dec(a)} ${u[0]} en ${u[1]}, au centième près.`,
        v,
        `${dec(a)} × ${dec(u[2])} ≈ ${dec(v)} ${u[1]}.`,
        u[1],
      );
    },
  ],
  [
    "04",
    "Dimension réelle à partir d’une échelle",
    () => {
      let s = pick([20, 50, 100, 200]),
        a = rand(10, 180) / 10;
      return single(
        `Sur un plan à l’échelle 1:${s}, une longueur mesure ${dec(a)} cm. Quelle est sa longueur réelle en mètres?`,
        (a * s) / 100,
        `${dec(a)} × ${s} = ${dec(a * s)} cm = ${dec((a * s) / 100)} m.`,
        "Mètres",
      );
    },
  ],
  [
    "05",
    "Épaisseur d’un mur",
    () => {
      let ds = [
          pick([56, 58, 64]),
          pick([16, 24, 32]),
          pick([16, 24, 32]),
          pick([56, 88]),
          pick([8, 10, 12]),
        ],
        names = ["Brique", "Lame d’air", "Isolant", "Ossature", "Gypse"],
        colors = ["#b78372", "#fff", "#e3cc83", "#c9a779", "#aeb8c2"],
        sum = ds.reduce((a, b) => a + b, 0),
        x = 20;
      let shapes = ds
        .map((d, i) => {
          let start = x;
          x += d * 2;
          return `<rect x="${start}" y="20" width="${d * 2}" height="95" fill="${colors[i]}" stroke="#405264"/><path d="M${start + d} 115V${145 + i * 21}H540" stroke="#405264" fill="none"/><text x="545" y="${149 + i * 21}" font-size="12">${names[i]} : ${frac(d)} po</text>`;
        })
        .join("");
      return single(
        "Trouvez l’épaisseur totale du mur en pouces. Négligez les membranes.",
        sum / 16,
        ds.map((d) => frac(d)).join(" + ") + " = " + frac(sum) + " po.",
        "Pouces",
        `<svg viewBox="0 0 720 250">${shapes}</svg>`,
      );
    },
  ],
  [
    "08",
    "Pente de toiture",
    () => {
      let rise = rand(2, 12),
        run = 12;
      return single(
        `Une toiture monte de ${rise} po pour une portée horizontale de ${run} po. Calculez sa pente en pourcentage, au dixième près.`,
        Math.round((rise / run) * 1000) / 10,
        `Pente = ${rise}/${run} × 100 ≈ ${dec(Math.round((rise / run) * 1000) / 10)} %.`,
        "Pourcentage",
        `<svg viewBox="0 0 330 230"><path d="M30 190H270V${190 - rise * 13}Z" fill="#dcebe9" stroke="#176b72" stroke-width="2"/><text x="150" y="211" text-anchor="middle">12 po</text><text x="280" y="${190 - rise * 6.5}">${rise} po</text></svg>`,
      );
    },
  ],
];
let selected = 0,
  q,
  answered = false,
  revealed = false,
  stats = {};
try {
  stats = JSON.parse(localStorage.getItem("matharch-stats") || "{}") || {};
} catch {}
function save() {
  try {
    localStorage.setItem("matharch-stats", JSON.stringify(stats));
  } catch {}
}
function renderStats() {
  let s = stats[selected] || { n: 0, c: 0 };
  $("stats").textContent =
    `Questions évaluées : ${s.n}   ·   Réussite : ${s.n ? Math.round((s.c / s.n) * 100) + " %" : "—"}`;
}
function generate() {
  q = models[selected][2]();
  answered = false;
  revealed = false;
  $("chapter").textContent = "Chapitre " + models[selected][0];
  $("title").textContent = models[selected][1];
  $("prompt").textContent = q.prompt;
  $("drawing").innerHTML = q.drawing || "";
  $("fields").replaceChildren(
    ...q.labels.map((l, i) => {
      let label = document.createElement("label");
      label.textContent = l;
      let input = document.createElement("input");
      input.id = "a" + i;
      input.placeholder = l.includes("Fraction") ? "0 ou 3/8" : "Ex. 2 1/4";
      input.required = true;
      input.autocomplete = "off";
      label.append(input);
      return label;
    }),
  );
  $("feedback").textContent = "";
  $("solution").textContent = "";
  renderStats();
  [...$("nav").children].forEach((b, i) =>
    b.classList.toggle("active", i === selected),
  );
}
models.forEach((m, i) => {
  let b = document.createElement("button");
  b.textContent = m[0] + " · " + m[1];
  b.onclick = () => {
    selected = i;
    generate();
  };
  $("nav").append(b);
});
$("form").onsubmit = (e) => {
  e.preventDefault();
  let values = q.values.map((_, i) => parse($("a" + i).value));
  if (values.some((v) => !Number.isFinite(v))) {
    $("feedback").textContent = "Saisissez un nombre ou une fraction valide.";
    return;
  }
  let ok = values.every((v, i) => Math.abs(v - q.values[i]) <= (q.tol || 1e-8));
  if (!answered && !revealed) {
    let s = stats[selected] || { n: 0, c: 0 };
    s.n++;
    s.c += Number(ok);
    stats[selected] = s;
    save();
    renderStats();
  }
  answered = true;
  $("feedback").textContent = ok
    ? "✓ Bonne réponse !"
    : "Réponse incorrecte. Vous pouvez réessayer.";
};
$("next").onclick = generate;
$("show").onclick = () => {
  revealed = true;
  $("solution").textContent = q.solution;
};
$("reset").onclick = () => {
  if (confirm("Effacer la progression locale?")) {
    stats = {};
    save();
    generate();
  }
};
generate();

window.matharchOriginal = models;
