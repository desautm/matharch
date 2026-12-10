# MathArch 0.3.0

MathArch propose des exercices formatifs pour le cours 201-815-ST au Cégep Saint-Jean-sur-Richelieu. L’espace étudiant contient dix générateurs intégrés et cinq modèles personnalisables. L’espace enseignant permet de créer, prévisualiser et échanger des modèles.

## Lancer localement

Depuis le dossier du projet, lancez `python -m http.server 8000`, puis ouvrez `http://localhost:8000`. Ce serveur sert uniquement les fichiers statiques. L’application utilise les modules ES et charge les banques par HTTP. L’ouverture directe de `index.html` permet seulement d’accéder au mode original. Exécutez `node --test` pour vérifier les fonctions mathématiques, le moteur et les générateurs intégrés.

## Mode connecté

Suivez le [guide Supabase](SUPABASE_SETUP.md) pour activer les comptes, la banque distante par cours, les versions de travail et publiées, et les statistiques personnelles. Le mode visiteur et l’éditeur local restent disponibles. La banque distante exige un compte et les opérations de publication exigent un rôle enseignant. Une tentative distante est la première réponse valide à une variante publiée avant consultation de la solution. Les résultats sont des indicateurs formatifs.

## Créer et vérifier un modèle

1. Ouvrez **Espace enseignant**, puis **Créer une question** ou **Modifier** sur un modèle de démonstration.
2. Définissez l’énoncé, les variables et la correction. Vous pouvez saisir un nom de chapitre libre ou utiliser les codes `01` à `08`.
3. Utilisez **Prévisualiser**, puis **Tester 100 variantes**. Le panneau de prévisualisation indique les valeurs tirées et les réponses attendues. Le test indique le nombre de variantes réussies et regroupe les erreurs rencontrées.
4. Enregistrez et ouvrez le modèle dans **Espace étudiant**.

Les lettrages LaTeX s’écrivent entre `$…$`, `$$…$$`, `\(…\)` ou `\[…\]`. KaTeX est chargé depuis jsDelivr. Le texte de la formule reste lisible si le chargement échoue.

## Sauvegarde et restauration

Utilisez **Exporter la banque personnalisée** pour sauvegarder les modèles visibles. L’export regroupe les modèles locaux, les démonstrations et les modèles publiés qui figurent dans la banque. L’importation ajoute des modèles avec un suffixe `-2`, `-3`, etc. lorsqu’un identifiant est déjà utilisé. Dans un navigateur neuf, les identifiants des démonstrations incluses sont déjà présents. Utilisez **Restaurer une banque** pour remplacer les modèles visibles par ceux de la sauvegarde en conservant leurs identifiants. Les statistiques de pratique sont conservées séparément dans le navigateur et restent locales. Les suppressions de modèles publiés ou de démonstration les masquent dans le navigateur courant.

## Publier une banque sur GitHub Pages

1. Exportez la banque ou constituez un fichier selon le [format JSON](FORMAT.md). Assurez-vous que les identifiants sont uniques et évitez le préfixe des identifiants intégrés (`integree-1` à `integree-10`).
2. Nommez le fichier `banque-publiee.json` et placez-le à côté de `index.html` dans la branche ou le dossier source de GitHub Pages. Incluez les modules `.mjs`, les scripts, les styles et `demonstrations.json`.
3. Dans le dépôt GitHub, configurez **Settings → Pages → Deploy from a branch**, puis sélectionnez le répertoire source approprié et publiez les fichiers.
4. Ouvrez le site publié dans une fenêtre privée. Sous **Questions personnalisées**, vérifiez la présence des nouveaux titres et pratiquez quelques variantes. Un modèle local portant le même identifiant a priorité sur la version publiée dans le navigateur courant.

L’espace enseignant local est accessible depuis le navigateur. Les droits de la banque distante sont appliqués par PostgreSQL. Les modèles et réponses publiés sont accessibles dans le JSON et les fichiers clients. MathArch est destiné à la pratique formative.
