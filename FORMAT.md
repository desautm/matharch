# Format JSON des questions

La version du schéma est `1`. Un fichier contient un modèle, un tableau de modèles ou un objet `{"schemaVersion":1,"questions":[…]}`. Tous les textes sont en UTF-8. Voir [les cinq exemples complets](demonstrations.json).

| Propriété | Format |
| --- | --- |
| `schemaVersion`, `id` | Version 1 et identifiant unique de 1 à 80 caractères (lettres ASCII, chiffres, traits d’union et soulignements) |
| `title`, `chapter`, `topic`, `difficulty` | Titre, code ou nom de chapitre, notion, difficulté (`Facile`, `Intermédiaire`, `Difficile`) |
| `tags`, `description`, `points` | Tableau de mots-clés, description facultative, nombre de points par défaut strictement positif |
| `statement`, `solution` | Textes pouvant inclure LaTeX ou un marqueur `{nom}` ou `{objet.propriete}` |
| `variables`, `calculatedVariables`, `constraints` | Tableaux de définitions et de comparaisons |
| `answer`, `illustration` | Correction et illustration, avec `null` pour une question sans illustration |
| `createdAt`, `updatedAt` | Dates ISO 8601 |

## Variables et expressions

Chaque variable possède un `name` qui commence par une lettre ASCII ou un tiret bas. Le reste accepte aussi des chiffres. Ajoutez un `type` et les paramètres correspondants.

| Type | Paramètres |
| --- | --- |
| `integer` | `min`, `max`, `step` (1 par défaut) |
| `decimal` | `min`, `max`, `decimals` (0 à 10, bornes alignées sur cette grille) |
| `fraction` | `min`, `max` pour le numérateur et `denominator` strictement positif |
| `numbers`, `texts` | `values`, tableau de nombres ou de textes |
| `constant` | `value`, texte ou nombre |
| `objects` | `values`, tableau d’objets avec les mêmes propriétés textuelles ou numériques |

Une variable calculée comporte `name` et `expression`. Les références sont résolues selon leurs dépendances. Les expressions utilisent le point décimal et acceptent `+ - * / % ^`, les parenthèses, `sqrt`, `abs`, `round`, `floor`, `ceil`, `min`, `max`, `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `radians` et `degrees`. Les fonctions trigonométriques utilisent les radians. Les arguments sont séparés par des virgules. `round` arrondit à l’entier le plus proche et tranche les demis vers +∞. Les contraintes utilisent `< <= > >= == !=`. Les tirages qui violent les contraintes sont repris au plus 100 fois par variante.

## Correction et illustrations

`answer.type` vaut `integer`, `decimal`, `fraction`, `mixed`, `imperial`, `choice` ou `fields`. Définissez `expected` avec un nombre ou une expression. Pour `imperial`, `expected` est un total en pouces et `precision` le dénominateur (2, 4, 8 par défaut, 16 ou 32). Pour `choice`, donnez les `options` et utilisez l’indice du bon choix à partir de 1. Pour `fields`, donnez un tableau `fields` de réponses numériques indépendantes.

Les clés facultatives incluent `label`, `unit`, `precision` (décimales d’arrondissement pour `decimal`), `points`, `correct`, `incorrect`, `reduced`, `form` (`equivalent`, `integer`, `decimal`, `fraction` ou `mixed`), `absolute` et `relative`. La correction utilise le maximum de la tolérance absolue et du produit de la tolérance relative par la valeur attendue absolue. Par défaut les tolérances sont `1e-8` et `0`. Les champs sans points explicites se partagent le barème du modèle. Les mesures impériales sont positives ou nulles et les pieds et pouces entiers sont vérifiés exactement.

Une illustration possède un `type` et peut fournir `alt`. Pour `image`, `data` est une URI PNG ou JPEG en base64. Pour `svg`, `data` contient un SVG statique avec l’espace de noms SVG. Les éléments et attributs SVG sont filtrés avant affichage. Pour `generator`, donnez `generator` et `params` dont les valeurs sont des expressions.

| Générateur | Paramètres en pouces |
| --- | --- |
| `ruler` | `inches` (+ de 0 à 6) |
| `wall` | `brick`, `air`, `insulation`, `stud`, `gypsum` |
| `roof` | `rise`, `run` |
