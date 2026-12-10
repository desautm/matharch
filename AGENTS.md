# MathArch

## Objectifs pédagogiques

Soutenir la pratique formative des mathématiques appliquées à l’architecture. Donner à l’enseignant un contrôle sur les tirages, les unités, la correction et les explications.

## Architecture et conventions

Utiliser HTML, CSS, JavaScript natif et des modules ES. Conserver des fichiers statiques compatibles avec GitHub Pages. L’interface et les messages sont en français. `app.js` porte les dix activités de la 0.1. `engine.mjs` prépare les modèles et génère des instances. `expression.mjs` analyse les expressions et `math.mjs` traite les nombres et les mesures. `visuals.mjs` rend le texte, filtre les SVG et dessine les schémas. `editor.mjs`, `practice.mjs` et `teacher.mjs` gèrent l’interface et le stockage. Conserver le format des modèles indépendant de l’interface et du stockage. Exécuter `node --test`.

## Mathématiques et sécurité

Conserver les équivalences entre fractions, nombres mixtes et décimaux conformément aux consignes du modèle. Calculer les retenues impériales en subdivisions entières. Illustrer les unités et les arrondis dans les solutions. Limiter les tirages et les expressions. Garder une liste explicite de fonctions mathématiques. Proscrire `eval` et `new Function`. Traiter les textes importés comme du texte, filtrer les SVG et laisser `trust` désactivé pour KaTeX.

## Fonctionnalités et feuille de route

Préserver les dix générateurs intégrés, leurs solutions, leurs illustrations et les statistiques de la 0.1. Garder les prévisualisations indépendantes des statistiques étudiantes. Préserver l’importation, l’exportation et la publication statique de la 0.2. Les évolutions possibles incluent un stockage partagé des mêmes modèles et l’assemblage de questionnaires. Les comptes et les évaluations sommatives sécurisées sont hors périmètre de la 0.2.
