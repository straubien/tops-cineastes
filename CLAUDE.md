# Tops Cinéastes — règles de travail et doctrine de rattachement

**Ce fichier est normatif** : ses règles s'appliquent telles quelles, et ce sont les seules.

**Il a deux étages, et il faut toujours savoir lequel on lit.**

- **La méthode est universelle** (§3 à §7). Elle porte sur des formes de carrière et des modes de production, jamais sur un cinéma national en particulier. Elle s'applique telle quelle à n'importe quel pays de la table.
- **Les référentiels sont nationaux** (§9). Ils ne créent aucun critère : ils **nomment** les faits locaux que la méthode demande — qui fournit l'échelle ordinaire de la production, ce qu'est une sortie nationale, ce qui ne vaut rien dans ce cinéma-là.

**Ne jamais transposer un référentiel d'un cinéma à un autre.** Appliquer à un cinéma les institutions d'un autre — le contrat de studio, les majors, l'apport de diffuseur — produit des décisions qui ont l'apparence de la rigueur et ne reposent sur rien.

**Mais l'absence de référentiel n'interdit plus de rattacher** (§5.3). Le critère du §5 se lit sur les faits de la fiche, dans n'importe quel cinéma ; le référentiel national abrège ce travail, il ne le conditionne pas.

| § | Section | Quand la lire |
|---|---|---|
| 1 | Règles de travail | avant toute action sur le dépôt |
| 2 | Conventions de données | avant d'écrire dans la base |
| 3 | Les axes, l'ordre de lecture, le centre de gravité, **principes P1–P11** | à chaque fiche |
| 4 | Axe `periode` — régime, décompte, seuil, plafond | fiche portant ou appelant une période |
| 5 | Axe `categorie` — le circuit | fiche portant ou appelant une catégorie |
| 6 | Axes du réseau — `mouvement`, `ecole`, `groupe`, `collectif`, `generation`, `concept` | idem |
| 7 | Axes de structure — `studio`, `societe` | idem |
| 8 | **Diagnostiquer l'effectif d'un courant** — procédure, règle d'arrêt, forme de la réponse | séance de révision d'un courant |
| 9 | Référentiels nationaux — la forme, puis États-Unis et France | en appui de §4 et §5 |
| 10 | Signalements en cours — l'état mesuré de la table | avant de conclure à une lacune de saisie |
| 11 | Questions closes | avant de rouvrir un arbitrage |
| 12 | Entorses en vigueur | avant d'invoquer un précédent |
| 13 | Clauses retirées | avant de réécrire une clause qui semble manquer |

---

# 1. Règles de travail

- Ne jamais créer de nouvelle branche git, ni committer, ni pousser de commits, sauf demande explicite de l'utilisateur dans la conversation en cours.
- Pour toute modification de fichier demandée, ne pas toucher aux fichiers du dépôt : fournir les fichiers corrigés en téléchargement (via l'outil d'envoi de fichier) afin que l'utilisateur les remplace lui-même dans son dépôt.

---

# 2. Conventions de données (Supabase)

## Table `cineastes`

**`pays`, `pays2`, `pays3`** : **pays de carrière**, dans l'ordre **chronologique**. Aucune hiérarchie d'importance : `pays` est le premier cinéma où le cinéaste a travaillé, pas son cinéma principal. Ces champs alimentent les drapeaux du site.

Ne jamais réordonner ces champs pour « remonter » un pays jugé plus significatif : la position ne dit rien d'autre que l'antériorité.

## Table `cineaste_courant`

Les rattachements sont dans cette table de liaison — `cineaste_id`, `courant_id`, `rang` —, et non dans des colonnes de `cineastes`.

**`rang`** porte l'ordre **chronologique**, suivant le déroulé de la carrière : `rang` 1 est le premier courant auquel le cinéaste a appartenu, pas son courant principal. Même règle que pour les pays, et même interdiction de réordonner.

C'est parce que `rang` porte déjà la chronologie qu'une succession de phases est un **résultat** possible d'une fiche, jamais une méthode pour la composer (P1).

## Table `courants`

Ce qui définit un courant, ce sont les quatre champs qui le délimitent : **`type`**, qui donne l'axe et donc le critère ; puis **`pays`**, **`annee_debut`** et **`annee_fin`**. Un `pays` nul signale un courant transnational. Une `annee_fin` nulle signale une fenêtre ouverte.

**`associes`** porte les identifiants des courants voisins, sous forme de tableau de texte. Il ne délimite rien et ne rattache personne, mais il désigne **où chercher une erreur de frontière** : un nom mal placé l'est presque toujours au profit d'un voisin déclaré, non au hasard (§5.4, §5.5, §8.1). Dix-sept courants sur 166 le renseignent ; un `associes` vide ne signifie donc pas qu'un courant n'a pas de voisins.

`description_fr` et `description_en` n'entrent dans aucun raisonnement (P9).

## Table `courant_types`

Elle porte les onze clés de `type`, réparties en deux familles par la colonne `famille` :

| Famille | Clés | Ce que la famille décrit |
|---|---|---|
| `categorie` | `periode`, `categorie`, `studio`, `societe` | **les conditions de production** d'une œuvre — quand, dans quel circuit, pour quelle structure |
| `courant` | `courant`, `mouvement`, `ecole`, `groupe`, `collectif`, `generation`, `concept` | **les appartenances** d'une personne — à un réseau, à une formation, à une cohorte, à une poétique |

La clé `courant` n'est portée par aucun courant à ce jour. Les dix autres sont en service.

---

# 3. Les axes et la procédure

## 3.1 Les dix axes et leur critère

**C'est le `type` qui désigne le critère.** Deux axes ne disent pas deux fois la même chose d'une carrière : c'est à dessein que leurs critères diffèrent.

| Axe | Critère | Détail |
|---|---|---|
| `periode` | le **régime de production**, établi par décompte | §4 |
| `categorie` | le **circuit** de production et de distribution | §5 |
| `mouvement` | l'**appartenance effective au réseau** — qui a travaillé avec qui | §6.2 |
| `groupe`, `collectif` | la **participation documentée aux travaux communs** | §6.3 |
| `ecole` | la **formation ou le magistère commun** — transmission, non collaboration | §6.4 |
| `generation` | la **cohorte nommée par la littérature** | §6.5 |
| `concept` | la **souscription déclarée** à une poétique | §6.6 |
| `studio`, `societe` | avoir **réalisé en propre** pour la structure | §7 |

## 3.2 Ordre de lecture

1. **Déterminer l'axe du courant**, car c'est lui qui désigne le critère.
2. **Appliquer le critère de cet axe.**
3. **N'arbitrer qu'en dernier recours.**

**Avant ces trois temps, dresser la filmographie de réalisation** (P11). Tous les critères portent sur les films réalisés en propre : il faut donc savoir lesquels avant de juger, et non pendant.

Les principes P1 à P11 valent à chaque étape et sur tous les axes.

## 3.3 Le centre de gravité

**Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.**

- Sur tous les axes **sauf** `periode`, il **décide seul**.
- Sur `periode`, il intervient **en second** : le décompte établit quelles fenêtres sont **éligibles**, le centre de gravité **choisit** parmi elles, au plus deux par pays.

Deux issues :

- Centre de gravité **dans** le courant : rattachement de plein droit.
- Centre de gravité **ailleurs** : un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste.

**Une œuvre d'un ou deux films a quand même un centre de gravité** : ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance. Ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

## 3.4 Principes transverses (P1–P11)

Ils s'appliquent à tous les axes et sont cités par leur sigle dans la suite du fichier.

**P1 — Caractériser, non énumérer.** Une étiquette qui se déduit des dates n'apprend rien : la ligne de dates affichée sous le nom la donne déjà. D'où trois conséquences — une fiche n'énumère pas les fenêtres traversées ; une période ne se gagne que si elle dit quelque chose que la catégorie ne dit pas déjà ; `rang` portant déjà la chronologie, une succession de phases est un **résultat** possible, jamais une méthode.

**P2 — Le courant qualifie une personne, pas un film.** Un film peut appartenir au cycle sans que son réalisateur appartienne au courant. Toujours vérifier qui a produit et distribué, pas seulement qui a signé.

**P3 — Le critère est industriel et biographique, jamais évaluatif.** Il ne sert pas à départager les auteurs des artisans. Ne valent donc rien par eux-mêmes : la société de production détenue par le cinéaste, le rôle institutionnel — fonder une structure, un festival ou un fonds concerne les films des autres —, le nombre d'entrées, la réputation d'auteur. Le critère porte sur les films que le cinéaste a lui-même réalisés.

**P4 — La charge de la preuve est du côté du retrait.** Un rattachement que le décompte déclare éligible ne tombe que sur une preuve **positive** que les films de la fenêtre relèvent d'un autre régime : un engagement nommé, une continuité de bailleur et d'équipe établie aux sources. Le silence des sources ne retire rien — et le silence d'**une seule** source encore moins : avant tout retrait, vérifier ailleurs que l'encyclopédie généraliste, qui n'enregistre ni les financements ni les contrats, et dont le mutisme est une lacune de dépouillement, non un fait.

**P5 — Vérifier le type de source, pas seulement son nombre.** Plusieurs notices encyclopédiques concordantes peuvent recopier une même affirmation non sourcée. Une trace documentaire unique — registre, catalogue d'archive, presse d'époque, entretien contemporain — prime sur la répétition tertiaire. Vérifier aussi le **type de crédit** : un titre peut figurer à une filmographie au titre du scénario, de la production ou de l'interprétation.

**P6 — Rien de ce qui est déjà saisi ne fait autorité.** Le décompte (§4.3) et la vérification de circuit (§5) se refont **à chaque fiche** : la base ne les conserve pas, donc rien n'indique sur quoi un rattachement voisin a été établi.

**P7 — La notoriété est une alarme, jamais un terme du calcul.** Qu'un rattachement mette hors période les films par lesquels un cinéaste est connu doit faire **rouvrir le décompte**. Mais l'alarme ne se répare qu'en corrigeant le décompte, jamais en ajoutant la célébrité d'un titre aux raisons du rattachement. Un argument de la forme « c'est pourtant son film le plus connu » est toujours à refaire autrement, ou à abandonner.

**P8 — Une liste d'« identification » n'est pas une liste de membres.** Les ouvrages de référence présentent souvent un courant en l'identifiant à une poignée de réalisateurs. Cette forme mêle à dessein ceux qui l'ont préparé et ceux qui en ont été : elle dit à quoi la période fait penser, pas qui en était. Elle ne décide donc d'aucun rattachement, ni pour ni contre.

**P9 — La description d'un courant ne sert jamais à répondre.** Quelle que soit la question — rattacher un cinéaste, déterminer l'axe, vérifier une borne, dresser une liste —, les champs `description_fr` et `description_en` n'entrent pas dans le raisonnement. Ce sont des textes de présentation écrits pour le visiteur : ils racontent une histoire, nomment des structures, des films et parfois des cinéastes, et le font à titre d'illustration. Ils ne sont ni une source ni un critère, et un nom qui s'y trouve relève exactement de P8 — il ne vaut ni pour ni contre.

**P10 — Ne pas proposer de nom en l'absence de consensus académique.** Quand ce critère entre en conflit avec la cohérence interne d'une catégorie large, signaler le conflit au lieu de trancher seul.

**P11 — Établir la filmographie avant d'appliquer le critère.** Un critère appliqué aux films dont on se souvient décrit une réputation, non une carrière. Et le biais n'est pas aléatoire : les titres dont la littérature parle sont ceux qui sont sortis, donc **les titres manquants sont systématiquement ceux qui décident du circuit** — débuts amateurs, commandes de télévision, films restés inexploités. D'où deux obligations, et la seconde est ce qui rend la première vérifiable.

- **Dresser la filmographie de réalisation complète avant le premier jugement**, par une recherche qui ne porte que sur elle. « Film par film » (§5.3, §8.1) veut dire *pour chacun des films*, et présuppose qu'on sache lesquels : on peut satisfaire la formule sur deux titres en croyant avoir lu une carrière.
- **Énoncer dans la réponse la filmographie sur laquelle on a travaillé** : bornes, nombre de titres, et ce qui en a été retiré au titre du §4.3. Une filmographie incomplète doit pouvoir se voir, au lieu de se déduire après coup d'un rang faux ou d'une période indue.

---

# 4. Axe `periode` : le régime de production

Les périodes **partitionnent l'œuvre, mais ne caractérisent pas toutes le cinéaste**. Le décompte répond à « y a-t-il assez ici » et désigne les fenêtres éligibles ; le centre de gravité répond à « est-ce là qu'il est ce qu'il est » et choisit parmi elles. Le premier temps est mécanique, le second non.

Une fiche n'a donc pas à énumérer les fenêtres traversées (P1).

**Marche à suivre** : 4.1 ce qu'est un régime → 4.2 le test du changement → 4.3 le tri des films → 4.4 le seuil → 4.5 le plafond → 4.6 le signalement si rien ne convient.

## 4.1 Ce qu'est un régime de production

Un régime, ce sont **quatre termes**. Aucun ne suppose une industrie particulière, et chacun se lit dans n'importe quel cinéma.

| Terme | La question qu'il pose |
|---|---|
| **l'engagement** | le cinéaste est-il lié pour une durée et une série de films, ou engagé film par film ? |
| **le bailleur** | qui engage l'argent : un studio intégré, un producteur, un diffuseur, un organisme d'État, une coproduction de traité, le cinéaste lui-même ? |
| **l'échelle** | le film est-il devisé au niveau ordinaire de la production de son pays à sa date, au-dessus, ou en dessous ? |
| **la maîtrise** | qui arrête le montage final, et sous quel contrôle — censure, commission, commande ? |

**Un régime change quand l'un de ces quatre termes change durablement.** « Durablement » veut dire : sur une série de films, et non sur un titre.

## 4.2 Ce qui décide : le régime, pas la date

**La pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; avoir tourné pendant la fenêtre ne suffit pas non plus. C'est la seule question que le décompte ne tranche pas : elle se lit aux sources.

- **Débuter dans la fenêtre hors du circuit dominant** — échelle basse, sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie (§5). Le financement film par film d'un producteur indépendant dont les films connaissent la sortie nationale ordinaire n'en sort pas : il appartient à la période de sa fenêtre.
- **Traverser la borne sous le même engagement, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux. À condition que le régime poursuivi soit **celui que la fenêtre antérieure périodise** : la clause ne vaut pas pour une structure demeurée hors de l'organisation que cette fenêtre décrit.
- **Changer l'un des quatre termes** — passer d'un engagement durable au financement film par film, ou l'inverse ; changer de bailleur structurel ; voir l'échelle ou la maîtrise se déplacer — c'est changer de régime : le double rattachement est fondé.

**La fin d'un engagement n'est pas en soi un changement de régime.** Ce qui la suit doit être une production d'une autre nature : il faut que le cinéaste finance ou produise lui-même, ou que l'échelle, le bailleur ou le mode de tournage changent. Qui, son contrat échu, continue d'être engagé film par film sur des productions de même échelle et de même bailleur a changé d'employeur, non de pratique.

**Le sens de la conversion importe, sa date non.** Une rupture antérieure à la borne n'écarte pas de la fenêtre : elle signifie que le cinéaste y est entré **déjà converti**, et ce sont alors les films de la fenêtre, tous postérieurs à la conversion, qui décident. Ne jamais confondre la date de la rupture avec le côté de la rupture où tombent les films comptés.

### Les cinémas sans engagement durable

Là où la production se conduit film par film de bout en bout, et où aucun réalisateur n'est mis sous contrat, **le premier terme est constant et ne dit rien**. L'Italie en est le cas net : ses producteurs — Ponti, De Laurentiis, Cristaldi, Titanus, Lux — engagent l'argent projet par projet, et la question « a-t-il quitté son studio ? » n'y reçoit pas une réponse négative, elle n'en reçoit aucune.

Le régime s'y lit alors aux **trois autres termes** : qui engage l'argent, à quelle échelle, avec quelle maîtrise. Un changement de bailleur structurel — du producteur privé au diffuseur, du marché national à la coproduction de traité, de la commande d'État au financement mixte — y vaut changement de régime au même titre que la fin d'un contrat ailleurs.

**Ne jamais conclure à un régime constant du seul fait qu'il n'y a pas d'engagement à citer.** C'est l'erreur que cette clause existe pour empêcher.

## 4.3 Ce qu'on compte

Le décompte ne retient que les films du **circuit dominant réalisés en propre**. En retirer quatre choses avant de juger :

1. les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ;
2. les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ;
3. les titres figurant à la filmographie à un autre titre que la réalisation ;
4. les téléfilms.

**Les courts métrages comptent**, dès lors qu'ils passent le même tri. Les écarter reviendrait à juger du format, ce que le critère industriel interdit.

**Un film de coproduction internationale compte dans le pays dont il relève par son financement principal et sa sortie première**, et non dans les deux. Quand les deux sont partagés à égalité, le compter dans le pays où la production a été conduite, et le signaler.

Ce tri se refait à chaque fiche, sur la filmographie (P6). Il n'a lieu d'être que pour les carrières qui traversent une borne.

## 4.4 Le seuil

Quatre quantités, par fenêtre :

| Symbole | Définition |
|---|---|
| `n` | films qualifiants (§4.3) tombant dans la fenêtre |
| `g` | écart médian entre les films **sur toute la filmographie** |
| `L` | longueur de la fenêtre — pour une période **ouverte**, de la borne d'ouverture **au terme de l'activité du cinéaste**, c'est-à-dire sa mort, ou aujourd'hui s'il est vivant ; **jamais jusqu'à son dernier film** |
| `E` | l'attendu, `L / g` |

Le rattachement est fondé si **l'une** des trois branches est satisfaite :

1. **`n ≥ 3`** — plancher absolu, quelle que soit la fenêtre ;
2. **`n = 2` et `2 ≥ 0,8 × E`** — deux films suffisent quand deux films sont exactement ce que ce cinéaste-là produit sur une fenêtre de cette longueur ;
3. **la fenêtre contient toute l'œuvre qualifiante.**

Le seuil ne se lit jamais dans l'absolu : `E` croît avec `L`, donc deux films pèsent dans une fenêtre courte et ne pèsent pas dans une large. La cadence invoquée est celle de **toute** la carrière, puisque `g` se calcule sur l'ensemble.

**Pourquoi `L` s'arrête au terme de l'activité et non à la date du jour.** La mention « jamais jusqu'à son dernier film » empêche qu'on taille la fenêtre sur le décompte qu'elle sert : le dernier film est choisi par celui qui compte, la mort ne l'est pas. Mais mesurer `L` jusqu'à aujourd'hui donnait la même longueur à tous, vivants et morts, et faisait croître `E` d'un an par an sans que rien dans la carrière ne change. Dans une fenêtre ouverte de longue date, `E` devient alors assez grand pour que `2 ≥ 0,8 × E` ne soit jamais vrai : la branche 2 — « deux films suffisent quand deux films sont ce que ce cinéaste-là produit » — cessait de s'appliquer à quiconque était mort depuis longtemps. Mesure du 29 décembre 2026 : avec `CINEMA FRANCAIS MODERNE` ouverte depuis 1959, la branche 2 ne pouvait fonder **aucun** rattachement français. Borner `L` au terme de l'activité conserve la clause anti-taille et rend la branche 2 praticable. Elle reste exigeante, et ne sauve pas un rattachement que le décompte refuse par ailleurs.

En dernier recours seulement, si les trois branches laissent le cas indécis, la **génération** départage, que l'année de naissance donne objectivement. Elle arbitre, elle ne décide pas : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute l'œuvre est ailleurs.

## 4.5 Combien de périodes : deux au maximum par pays

**Deux périodes par pays ne demandent aucun motif particulier.** Le décompte dit quelles fenêtres sont éligibles ; il ne dit pas lesquelles vont sur la fiche. Une fiche porte **au plus deux périodes par pays**, sans exception.

Le plafond se prend **pays par pays**, sur le `pays` du courant et non sur la carrière entière. Un cinéaste qui a travaillé dans deux cinémas peut donc porter quatre périodes, deux de chaque côté : quatre étiquettes réparties sur deux pays disent « carrière britannique, puis carrière américaine », là où quatre étiquettes d'un seul pays ne diraient que la durée.

Le passage d'un cinéma à un autre n'ouvre pas une seconde période dans le même pays : il ouvre un **second compte**. Un changement de régime politique qui est aussi un changement d'État ouvre donc un second compte, les deux États étant deux `pays` — c'est pourquoi le Troisième Reich (`dr`) est distinct de la République (`de`), et l'URSS (`su`) de la Russie (`ru`). Effet voulu, à ne pas défaire.

Quand plus de deux fenêtres sont éligibles pour un même pays, le choix se fait en deux temps, et l'ordre importe :

1. **la maturité filtre.** Délimiter l'œuvre mûre en écartant l'apprentissage et l'extinction terminale. Ce filtre ne peut que **retrancher aux deux extrémités**, jamais réordonner ce qu'il y a entre, et il demande une raison documentée : une rupture de statut ou de bailleur, ou le consensus de la littérature sur l'entrée en œuvre. Sans raison de cette sorte, on ne retranche rien.
2. **le volume décide.** Dans l'œuvre ainsi délimitée, la fenêtre éligible qui compte le plus de films qualifiants emporte la période.

Les deux périodes retenues pour un pays **n'ont pas à être contiguës**.

**Au-delà de deux dans un même pays, on ne rattache pas : on signale et on analyse.** Une fiche qui réclame une troisième période pour un seul cinéma signale presque toujours autre chose — un angle mort de la table, une périodisation nationale trop découpée, ou un régime mal spécifié en amont. Ajouter l'étiquette masque le problème ; le signaler le garde visible. État mesuré : §10.3.

Une période **se gagne par une série suffisante, pas par une majorité** : il n'est pas requis que les films tournés sous son régime soient majoritaires dans la filmographie. Un cinéaste qui alterne circuit dominant et circuit parallèle reçoit la période **et** la catégorie, chacune décrivant sa part. Ne pas confondre avec le volume ci-dessus, qui compare les fenêtres entre elles sur les seuls films qualifiants.

## 4.6 Quand aucune période ne convient

Signaler le manque au lieu de rattacher par la date. Un rattachement pris faute de mieux décrit des dates et non un régime (P1). Trois cas :

1. un régime qui se prolonge au-delà de la fermeture de sa période ;
2. un mode de production précoce qui anticipe la période suivante ;
3. un circuit parallèle là où les périodes disponibles ne périodisent qu'un régime dominant — le cinéaste n'a alors **aucune période**, et c'est la forme de la table, non une lacune de saisie.

Le troisième cas vaut aussi pour une **œuvre entière hors prises de vues réelles** : une filmographie qui ne compte que des films d'animation porte `CINEMA D'ANIMATION` et aucune période (§5.5).

---

# 5. Axe `categorie` : le circuit de production et de distribution

## 5.1 Les deux circuits, et la conjonction qui les sépare

Un film relève du **circuit parallèle** quand **deux conditions sont réunies**, et il relève du **circuit dominant** dès que l'une manque :

- **l'échelle** : le film est devisé **en dessous** de ce que coûte la production ordinaire de son pays à sa date ;
- **la sortie** : il connaît une sortie **limitée**, une acquisition en festival, ou **pas de sortie du tout**, là où la production ordinaire de son pays connaît une sortie nationale.

**Les deux termes, toujours.** Ni l'échelle seule — un film pauvre sorti partout relève du circuit dominant —, ni la sortie seule — un film cher sorti dans trente salles aussi.

Les deux termes sont **relatifs au pays et à la date**, et c'est ce qui rend le critère universel : il mesure un rapport, jamais un montant. « Budget bas » n'a aucun sens dans l'absolu ; « devisé en dessous de la production ordinaire de son pays » en a un partout.

## 5.2 Ce qui ne vaut rien, dans tous les cinémas

- **Une société de production détenue par le cinéaste** n'est pas en soi de l'indépendance (P3). Quand l'argent et la sortie viennent d'un acteur dominant, le circuit est celui de cet acteur, quelle que soit l'enseigne au générique.
- **Le rôle institutionnel** : fonder une société, un festival, un fonds, une association ou une coopérative.
- **Le nombre d'entrées.**
- **La réputation d'auteur.** P3 s'applique ici avec une vigilance particulière : « indépendant » est, dans plusieurs langues, un mot d'éloge autant qu'un fait de production.
- **La seule identité du financier.** Le circuit se lit à ce que le financement produit — une échelle et une sortie —, non à son nom.

**En revanche, le statut du financement public est une question nationale, jamais une règle générale.** Dans un cinéma d'État, l'organisme public **est** le circuit dominant, et se financer hors de lui est la marque du circuit parallèle. Dans un cinéma de marché, le soutien public n'écarte de rien : cette production est indépendante des diffuseurs, non de l'État. Confondre les deux lectures est l'erreur exacte que la séparation des deux étages de ce fichier existe pour empêcher.

## 5.3 Lire la conjonction sans référentiel national

**L'absence de référentiel n'interdit pas de rattacher.** Elle oblige à établir sur la fiche ce que le référentiel aurait abrégé. Deux obligations :

1. **Établir les deux termes positivement**, sur la filmographie complète (P11) et film par film, aux sources : qui a engagé l'argent et à quelle hauteur, et comment le film est sorti — combien de salles, quel distributeur, quel festival, ou aucune sortie. Un seul des deux termes établi ne conclut pas.
2. **Marquer le rattachement comme révisable.** Un rattachement prononcé avant qu'un référentiel n'existe reste révisable sans que P4 y fasse obstacle : la charge de la preuve pèse contre le retrait d'un rattachement **fondé**, non contre la révision d'un rattachement pris sur des faits incomplets.

Quand les sources ne donnent **ni** l'échelle **ni** la sortie pour aucun film de la carrière, on ne rattache pas et on signale : il manque des faits, pas un critère.

## 5.4 Catégorie qui précise un circuit

Elle s'ajoute à la catégorie plus large au lieu de la remplacer. Ainsi `RACE FILMS` va avec `CINEMA INDEPENDANT AMERICAIN`, comme un mouvement né dans un circuit n'exclut pas la catégorie de ce circuit.

## 5.5 Les catégories qui ne se lisent pas à la conjonction

Plusieurs catégories transnationales nomment un **mode d'œuvre** et non un circuit : `CINEMA D'ANIMATION`, `CINEMA DOCUMENTAIRE`, `CINEMA ETHNOGRAPHIQUE`, `ART VIDEO`, `CINEMA DIRECT`, `CINEMA PORNOGRAPHIQUE`. Leur critère n'est pas la conjonction du §5.1 mais la **nature des films réalisés en propre**, et elles se cumulent avec la période du circuit dominant quand le cinéaste y a aussi travaillé.

**Sauf si toute l'œuvre est de ce mode.** Une filmographie entièrement animée, entièrement documentaire ou entièrement expérimentale porte sa catégorie et **aucune période**. La raison est P1 : dans une carrière mixte, la période dit que l'autre part de l'œuvre s'est faite autrement, sous le régime de sa fenêtre ; dans une œuvre d'un seul mode, elle ne dirait plus que des dates. C'est le troisième cas du §4.6, et l'absence de période y est la forme de la table, non une lacune de saisie.

**Les catégories de circuit sans sortie commerciale** — `CINEMA EXPERIMENTAL`, `CINEMA D'AVANT-GARDE`, `CINEMA MILITANT` — se séparent des catégories de circuit parallèle par **l'exploitation en salle commerciale**. Une œuvre qui n'en a **jamais** connu — coopérative, galerie, ciné-club, projection militante — relève d'elles seules. Une œuvre qui connaît une sortie commerciale à échelle basse et dans peu de salles relève en outre de la catégorie de circuit parallèle de son pays. Une carrière peut ainsi traverser deux circuits parallèles successifs et porter les deux étiquettes.

---

# 6. Les axes du réseau

## 6.1 Ce qu'ils ont en commun

Ces six axes rattachent une **personne** à un ensemble de personnes. Deux règles les gouvernent tous :

- **Le centre de gravité décide seul** (§3.3).
- **Un précurseur n'est pas un membre.** Préparer un ensemble n'y fait pas entrer : les cinéastes dont la littérature établit la filiation en amont relèvent de sa généalogie, et la généalogie ne s'enregistre pas comme une appartenance.

**La ressemblance des films ne vaut rien sur aucun de ces axes.** Ce qui vaut est un fait documenté : avoir travaillé avec, avoir été formé par, avoir signé, avoir participé.

## 6.2 `mouvement` — l'appartenance effective au réseau

Le critère est **qui a travaillé avec qui** : équipes partagées, films coproduits, programmation et manifestes communs, établis aux sources.

**Corollaire** : un `mouvement` dont les bornes reprennent une périodisation consacrée se décide à ce **canon** plutôt qu'au réseau, puisque sa date d'ouverture est déjà celle d'un film fondateur désigné par la littérature. Ce qui établit une appartenance dans un canon est un **traitement suivi** dans la littérature, non une mention en présentation (P8, P9). Toute entorse au critère du réseau doit rester nommée comme telle, courant par courant (§9.2).

## 6.3 `groupe`, `collectif` — la participation aux travaux communs

Un groupe et un collectif ont des membres déclarés et des travaux datés. Le critère est la **participation documentée à ces travaux** : avoir réalisé, coréalisé ou produit sous l'enseigne commune.

Un `collectif` dit **qui a travaillé avec qui** ; il ne dit rien du circuit où chacun a travaillé par ailleurs. Les deux axes ne font donc pas doublon, et une fiche portant un collectif et aucune catégorie n'est pas complète pour autant (P6).

## 6.4 `ecole` — la formation ou le magistère commun

Le critère est la **transmission**, non la collaboration : avoir été formé dans le même établissement, par le même maître, ou dans la même unité de production régionale.

Ce n'est **ni un style ni une cohorte d'âge**. Deux cinéastes contemporains qui se ressemblent et n'ont pas eu de maître commun ne relèvent pas de la même école. À l'inverse, une école rattache ceux qui en sortent même quand leurs films divergent.

## 6.5 `generation` — la cohorte nommée

Le critère est double, et les deux termes sont requis :

- la **cohorte objective**, que l'année de naissance et la date du premier film donnent ;
- le **traitement de la littérature** qui la constitue en cohorte **nommée**.

Une classe d'âge que nous construirions nous-mêmes n'est pas une génération (P10) : cet axe ne vaut que pour les cohortes que la littérature nomme et traite comme telles.

**Ne pas confondre avec l'arbitrage du §4.4**, où la génération départage deux fenêtres éligibles en dernier recours. Là elle est un instrument de calcul ; ici elle est un courant, et le calcul ne la donne pas.

## 6.6 `concept` — la souscription déclarée

Le critère est la **souscription** : le cinéaste a écrit, signé ou revendiqué le texte, le manifeste ou le programme qui porte ce nom.

**Pas de souscription, pas de rattachement**, quelle que soit la parenté des films. C'est l'axe où la ressemblance trompe le plus, et le seul où un acte écrit est exigible.

---

# 7. Les axes de structure : `studio`, `societe`

Le critère est d'avoir **réalisé en propre des films pour la structure**, selon le tri du §4.3. Ne valent donc rien : y avoir été employé à un autre titre, en avoir été actionnaire ou fondateur (P3), y avoir seulement fait distribuer un film produit ailleurs.

La différence entre les deux clés est de fait, non de doctrine : un `studio` dispose de plateaux et d'un personnel permanent, une `societe` produit ou distribue sans outil de tournage intégré. En cas de doute, suivre ce que la littérature appelle la structure.

**Une appartenance de structure ne remplace ni la période ni la catégorie : elle s'y ajoute.** Elle dit pour qui le cinéaste a tourné, pas sous quel régime ni dans quel circuit. Un cinéaste rattaché à une société de production garde donc la période de sa fenêtre et la catégorie de son circuit.

**Exception à signaler, non à trancher** : un studio d'État par lequel passe la totalité de la production de son pays ne se distingue pas d'un régime national. Le cas se signale (§10.5) ; il ne se règle pas en ajoutant une période.

---

# 8. Diagnostiquer l'effectif d'un courant

Les §3 à §7 répondent à « ce cinéaste, quels courants ? ». Cette section répond à la question inverse — « ce courant, quels cinéastes ? » —, qui est celle d'une séance de révision : chercher les oublis, les lacunes et les erreurs d'un effectif déjà constitué.

**Les critères ne changent pas** : ce sont ceux des §4 à §7. Ce qui change est l'ordre dans lequel on les rencontre, et les deux pièges propres à ce sens de lecture — importer un nom que la littérature cite sans qu'il appartienne (P8), et retirer aussi librement qu'on ajoute (P4).

**Un courant à la fois.** Le traitement en lot propage les erreurs au lieu de les trouver : le §10 mesure assez d'incohérences — partition rompue sur huit paires, trois fiches au-dessus du plafond, neuf noms évaluatifs, dix courants vides — pour qu'un effectif voisin ne vaille jamais de précédent (P6).

**La session ne saisit rien dans la base.** Elle produit un diagnostic ; la saisie reste un acte de l'utilisateur (§1).

## 8.1 Les six étapes, dans cet ordre

**1 — Lire `type`, et annoncer le critère par écrit.** Avant tout le reste. C'est l'axe qui désigne le critère (§3.1), et une réponse qui ne l'a pas annoncé peut traiter une question de circuit avec un raisonnement de réseau sans que rien le signale — c'est l'échec du cas GARREL, où la lecture chronologique a masqué trente ans de circuit dominant. Une ligne suffit : « Axe `categorie` : le critère est le circuit (§5). »

**2 — Lire les champs qui délimitent le courant** : `pays`, `annee_debut`, `annee_fin`, `associes`. Jamais `description_fr` ni `description_en` (P9).

- `associes` nomme les courants voisins, et c'est là que se logent les erreurs de frontière (§5.4, §5.5) : un nom mal placé l'est presque toujours au profit d'un voisin, non au hasard.
- Un `pays` nul signale un courant transnational, donc sans référentiel national sur lequel s'appuyer : le §5.3 s'applique.

**3 — Relever l'effectif actuel, et le confronter au §10.** Si le courant y figure, le dire **avant** de chercher des oublis : un effectif à zéro, une borne qui en recouvre une autre ou un nom évaluatif changent ce que « oubli » veut dire. Chercher les absents de `CINEMA FRANCAIS MODERNE` sans savoir qu'il est vide produit une liste juste et sans objet.

**4 — Dresser les candidats que la littérature nomme, et les tenir pour des candidats.** Le consensus académique fournit des **noms à examiner**, jamais des rattachements. Deux filtres s'appliquent, dans cet ordre, et ils ne font pas le même travail :

| Filtre | Ce qu'il écarte |
|---|---|
| **P10** | le nom qu'aucun consensus ne soutient — on ne le propose pas |
| **P8** | le nom qu'un consensus soutient mais qui ne relève pas du courant — précurseur, membre disputé, nom cité en identification |

**Ne jamais tenir le second pour franchi parce que le premier l'est.** Qu'un ouvrage de référence identifie un courant à une poignée de réalisateurs ne dit pas qui en était.

**5 — Appliquer le critère de l'axe à chaque candidat, aux sources, fiche par fiche** (P6), après avoir dressé sa filmographie (P11). C'est ici qu'est le travail, et il diffère selon l'axe :

| Axe | Ce qu'il faut établir pour chaque candidat |
|---|---|
| `periode` | le décompte (§4.3, §4.4), puis le centre de gravité et le plafond (§4.5) |
| `categorie` | les deux termes de la conjonction (§5.1), film par film |
| réseau | le fait documenté de la participation, de la formation ou de la souscription (§6) |
| structure | les films réalisés en propre pour la structure (§7) |

**6 — Traiter les retraits à part, et plus sévèrement.** P4 : un rattachement en place ne tombe que sur une preuve **positive**, jamais sur le silence d'une source. Un retrait proposé sans cette preuve n'est pas un retrait, c'est un signalement. **L'absence de retrait est le cas ordinaire d'un diagnostic**, non le signe qu'il a été bâclé.

## 8.2 La règle d'arrêt

Le balayage porte sur **les candidats que la littérature nomme**, ensemble fini et le plus souvent petit. Il s'arrête quand ils sont épuisés, non quand la liste paraît suffisante.

Pour un courant à fort effectif — au-delà d'une cinquantaine de fiches —, le diagnostic se conduit **par segment** : un pays, une fenêtre, un sous-circuit, nommé dans la réponse. `CINEMA HOLLYWOODIEN CONTEMPORAIN` en porte 425 et `CINEMA EXPERIMENTAL` 207 : un diagnostic d'un seul tenant y serait une revue de rien.

**Ne jamais présenter un balayage partiel comme complet.** Dire ce qui a été parcouru et ce qui ne l'a pas été est une rubrique de la réponse (§8.3), non une réserve de politesse.

## 8.3 Forme de la réponse

**Ouvrir sur P10 et P8**, de sorte que la contrainte soit visible avant les noms plutôt qu'invoquée après coup. Puis cinq rubriques, dans cet ordre : les trois premières portent des noms, les deux dernières des faits.

**En-tête** — le courant, son axe, le critère retenu, l'effectif actuel, et s'il figure au §10.

**1. À ajouter.** Un nom par ligne : le nom, le critère satisfait, la source. Si un cas demande plus de trois lignes, c'est qu'il est douteux, et il va en rubrique 2.

**2. Candidats écartés, avec le motif.** La rubrique la plus utile des cinq, et la seule qui dise ce qui a été regardé sans être retenu. Sans elle, la séance suivante réexamine les mêmes noms et peut conclure autrement. Le motif se nomme : précurseur (§6.1), liste d'identification (P8), échec au seuil (§4.4), circuit dominant (§5.1), crédit autre que la réalisation (P5), pas de consensus (P10).

**3. Retraits proposés, avec leur preuve positive** (P4). Vide le plus souvent.

**4. Signalements.** Ce que le diagnostic révèle du courant lui-même et non de son effectif : une borne, un nom évaluatif, un axe mal choisi, une frontière avec un `associes`, un angle mort du §4.6. À signaler, jamais à corriger en ajoutant une étiquette.

**5. Ce qui n'a pas été balayé**, et pourquoi (§8.2).

## 8.4 Ce que cette section fait du prompt de séance

Le prompt n'a plus à porter la méthode : **nommer le courant et renvoyer au présent §8 suffit.** Tout ce qu'un prompt de séance répétait — l'interdiction de proposer un nom sans consensus, le traitement un par un, l'absence de saisie — est désormais dans le fichier, où il ne peut plus être omis par inadvertance.

---

# 9. Les référentiels nationaux

## 9.1 Ce qu'un référentiel doit nommer

Un référentiel **ne crée aucun critère** : il nomme les faits locaux que le §5.1 demande, de sorte qu'on n'ait plus à les rétablir à chaque fiche. Il tient en **trois clauses**, et s'écrit en trois paragraphes.

| Clause | Ce qu'elle doit nommer |
|---|---|
| 1 | **qui fournit l'échelle ordinaire** de la production dans ce cinéma, nommément et époque par époque — studios intégrés, producteurs, diffuseurs, organisme d'État, coproduction de traité |
| 2 | **ce qu'est une sortie nationale ordinaire** dans ce cinéma, et à quoi elle se mesure — réseau de salles, nombre de copies, chaîne de distribution —, époque par époque |
| 3 | **ce qui, dans ce cinéma-là, ne vaut rien** : les faux indices locaux, en plus de ceux du §5.2 |

Le marqueur de la clause 2 **change avec l'époque, le critère non**. Un seuil de copies est un **indice, jamais un couperet** : c'est une convention professionnelle d'une date donnée, et elle ne vaut pas contre la conjonction. **Un marqueur ne date pas le circuit qu'il sert à reconnaître** — le circuit parallèle est partout plus vieux que les instruments qui permettent de le repérer.

**Tant qu'un référentiel manque, on applique le §5.3** : on établit les deux termes sur la fiche, on rattache, et on marque le rattachement révisable. On ne supplée jamais par analogie avec un autre pays.

## 9.2 Référentiel des États-Unis

### Les quatre périodes hollywoodiennes

Elles se succèdent sans trou ni chevauchement :

| Courant | Bornes | Régime |
|---|---|---|
| `CINEMA AMERICAIN DES PREMIERS TEMPS` | 1893–1916 | avant l'intégration |
| `CINEMA HOLLYWOODIEN CLASSIQUE` | 1917–1960 | l'oligopole intégré |
| `CINEMA HOLLYWOODIEN DE LA TRANSITION` | 1961–1974 | de l'oligopole dissous à la veille de la sortie saturée |
| `CINEMA HOLLYWOODIEN CONTEMPORAIN` | depuis 1975 | la sortie saturée |

Les deux bornes intérieures sont celles d'événements datés : le terminus de Bordwell, Staiger et Thompson pour la première, *Les Dents de la mer* pour la seconde.

### Clause 1 — qui fournit l'échelle ordinaire

Les majors, et les instruments par lesquels elles l'atteignent : **negative pickup**, **prévente internationale**, **mini-major**, **filiale spécialisée**. Un film financé hors des majors mais distribué par l'une d'elles à budget de studio et en sortie large relève du circuit de cette major.

| Structure | Classement | Conséquence |
|---|---|---|
| **Poverty Row** — Monogram, PRC, Lippert et équivalents | circuit parallèle | catégorie indépendante, sous réserve d'un passage substantiel |
| **Republic** | mini-major de l'ère classique | circuit dominant, donc période |
| **Cannon (1979–1989)** | mini-major | circuit dominant : ses films comptent pour la période et ne donnent pas la catégorie d'exploitation. La Cannon d'avant 1979 et ses héritières des années 1990 se jugent au cas par cas |
| **Labels de genre des filiales** — Dimension chez Miramax, Screen Gems chez Sony, Rogue chez Universal… | marché de masse, sorties larges | circuit dominant — non la catégorie des filiales art et essai |
| **A24, Neon et distributeurs comparables** | indépendants, pas mini-majors | leurs films à budget bas relèvent du circuit parallèle |
| **Distributeurs indépendants 1970–1990** — New Line avant 1994, Lions Gate avant 2000, Vestron, Hemdale, Avco Embassy, New World… | au cas par cas | selon l'échelle de sortie |
| **Plateformes** — Netflix, Amazon, Apple, Hulu… | partagé | grandes productions originales en circuit dominant, acquisitions de festival en circuit parallèle |
| **Productions britanniques financées par les majors** — « Hollywood, England », vers 1955–1975 | circuit dominant hollywoodien | comptent pour la période hollywoodienne de leur fenêtre. **Seulement si une major finance dès la production** : un film financé par des capitaux britanniques (Rank, EMI, British Lion) et seulement distribué par une major aux États-Unis reste britannique |

**Une catégorie définie par les filiales spécialisées ne s'étend pas aux mini-majors.** Elle couvre les films que les filiales « art et essai » des majors — et les sociétés indépendantes pendant qu'une major les détient — financent ou coproduisent. Les mini-majors produisent pour le marché de masse : circuit dominant, donc période. Un film produit hors de ces structures et seulement acquis en festival par une filiale reste du circuit parallèle.

### Clause 2 — la sortie nationale ordinaire

Sortie large par le réseau d'une major. Le circuit parallèle se reconnaît à la conjonction d'une échelle basse et d'une **sortie limitée ou d'une acquisition en festival**.

**`CINEMA D'EXPLOITATION AMERICAIN`** suit la définition d'Eric Schaefer pour l'exploitation classique (1919–1959 : road-show, colportage, films à scandale), puis les circuits de drive-in, de grindhouse et de vidéo. Une série B de studio ou de Poverty Row n'en relève pas.

### Clause 3 — ce qui ne vaut rien en plus du §5.2

Rien de propre à ce cinéma : les faux indices y sont ceux du §5.2.

### Canon du `NOUVEL HOLLYWOOD`

Seul le noyau qui fait consensus dans la littérature est retenu (Elsaesser, Horwath et King, *The Last Great American Picture Show* ; Biskind ; BFI). Les précurseurs (Peckinpah, Siegel, Aldrich) n'en sont pas membres, pas plus que les membres disputés (Forman, Milius, Beatty, Fonda, Nicholson). Ce qui établit une appartenance dans ce canon est un **traitement suivi** dans la littérature, non une mention en présentation (P8, P9).

## 9.3 Référentiel de la France

### Les trois périodes françaises

`CINEMA MUET FRANCAIS` (1895–1929), `CINEMA FRANCAIS CLASSIQUE` (1930–1958) et `CINEMA FRANCAIS MODERNE` (depuis 1959) se succèdent sans trou ni chevauchement et couvrent toute la carrière française. `CINEMA FRANCAIS CONTEMPORAIN` (1985 →) a été supprimée.

`CINEMA INDEPENDANT FRANCAIS` ouvre quatre ans avant la fenêtre moderne, en **1955** — adoption des statuts de l'AFCAE et adhésion de cinq salles. Le chevauchement avec la fin de la fenêtre classique est voulu : une catégorie traverse les bornes de période par construction.

### Clause 1 — qui fournit l'échelle ordinaire

Faute de studio intégré depuis les années 1930, elle est fournie par **deux marques, et l'une suffit** :

- un **apport de diffuseur à hauteur de l'échelle ordinaire** — préachat ou coproduction d'une chaîne, pour un montant qui porte le devis au niveau de la production courante de son année, et non au plancher que la réglementation ou le soutien à l'art et essai suffisent à expliquer ;
- une **sortie nationale ordinaire** — distribution par un acteur intégré (Gaumont, Pathé, UGC, StudioCanal et les distributeurs de même échelle) ou un nombre de copies de l'ordre de la centaine.

**La première marque ne se lit pas à la seule présence d'une chaîne au générique.** C'est une marque de montant, non de mention. Depuis le début des années 1990, la coproduction de chaîne — Arte France Cinéma, Canal+, Ciné+, France 2 et France 3 Cinéma — accompagne la plus grande part de l'art et essai français, y compris les films les plus modestement devisés et les moins exploités : prise pour la marque elle-même, sa présence ne distingue plus rien. Elle rangerait dans le circuit dominant la cohorte même que `CINEMA INDEPENDANT FRANCAIS` existe pour nommer, et le ferait d'autant plus sûrement que le film est récent — or **un marqueur ne date pas le circuit qu'il sert à reconnaître** (§9.1).

**Le test, quand la chaîne est au générique** : rapporter l'apport au devis, et le devis à la production ordinaire de l'année. Un film porté au niveau courant par l'argent d'une chaîne relève du circuit dominant ; un film qu'une chaîne accompagne sans l'y porter reste à juger sur la conjonction du §5.1, c'est-à-dire sur son échelle réelle et sur sa sortie. Quand le montant n'est pas documenté, la marque n'est pas établie, et c'est la seconde — la sortie — qui décide.

### Clause 2 — la sortie nationale ordinaire, époque par époque

| Fenêtre | Comment le terme de la sortie se lit |
|---|---|
| 1955–1968 | 16 mm, salles du réseau art et essai naissant, films non sortis |
| 1969–1990 | GREC, autoproduction, sorties de quelques salles, films restés inexploités |
| depuis 1991 | **moins de 80 copies à la semaine de sortie nationale**, chez un distributeur non intégré ; apport de chaîne absent ou réduit au plancher qui n'emporte pas l'échelle (clause 1) |

**D'où vient le seuil de 80.** Ce n'est pas une estimation, mais la définition que le CNC donne du label **« Recherche et découverte »** de son classement art et essai : les films « sortant sur moins de 80 copies lors de la semaine de sortie nationale ». La réforme du classement adoptée en juin 2024 la confirme en faisant compter double les séances de ces films. Le seuil est donc une convention professionnelle française, datée et officielle, exprimée dans l'unité même que cette clause mesure. Il remplace la bande « cinq à quarante copies », dont la borne haute coupait la cohorte en son milieu : les sorties mesurées à 40, 40 et 57 copies relevaient du circuit parallèle, celle à 103 copies du circuit dominant.

**Ce que le seuil ne fait pas.** Il ne vaut que pour le terme de la **sortie**. Le §5.1 exige les deux termes, et le §9.1 le redit — « un seuil de copies est un indice, jamais un couperet », et « elle ne vaut pas contre la conjonction ». Un film sorti sous les 80 copies mais devisé au niveau ordinaire relève du circuit dominant, et ce cas n'est pas rare : c'est le film dont l'échelle et la sortie se sont découplées. Le seuil ne le tranche pas, et n'a pas à le trancher.

**Les registres de la fenêtre, et ce que chacun vaut.**

| Registre | Depuis | Consultable | Ce qu'on en tire |
|---|---|---|---|
| Label **« Recherche et découverte »**, CNC et AFCAE | classement art et essai | par le classement | le seuil lui-même |
| **GNCR**, films soutenus — `gncr.fr/?post_type=films-soutenus` | créé en 1991 ; liste vérifiée depuis 2008, filtre par année depuis 2006 | oui, paginée ; fiche par film avec réalisateur, **distributeur** et date de sortie | un soutien établi vaut présomption de sortie en réseau de recherche |
| **ACID**, films accompagnés | manifeste « Résister », novembre 1991 ; association créée en novembre 1992 | **non** — aucune liste accessible, fiches isolées ne mentionnant pas le soutien | un soutien **documenté** vaut le même indice ; son absence ne vaut rien |

**Deux précautions, que le §9.1 impose.**

- **Aucune rétroactivité.** Ces marqueurs n'existent pas avant 1991 — « un marqueur ne date pas le circuit qu'il sert à reconnaître ». L'absence de soutien GNCR ou ACID ne dit rien d'un film de 1960 ni de 1985, et le seuil de 80 copies ne se transpose pas aux deux fenêtres antérieures, où les copies ne se comptaient pas ainsi. CARPITA, HANOUN, EUSTACHE ou MOULLET ne s'évaluent pas à une liste qui n'existait pas.
- **Un soutien manquant n'est pas un fait.** Le GNCR soutient 25 à 30 films par an et l'ACID une trentaine, soit quelques dizaines sur plusieurs centaines de sorties annuelles. Ne pas y figurer est le cas ordinaire, y compris pour un film pleinement parallèle. Le soutien est un indice **positif seulement** (P4).

### Clause 3 — ce qui ne vaut rien en plus du §5.2

**Le soutien public n'est pas un apport de diffuseur.** Avance sur recettes, soutien automatique, aides régionales, GREC, SOFICA : aucun n'écarte de la catégorie. Cette production est indépendante des diffuseurs, non de l'État. C'est l'exemple même de ce que le §5.2 interdit de généraliser : dans un cinéma d'État, la lecture serait inverse.

**Être distribué par une filiale spécialisée** ne vaut rien non plus.

**La seule mention d'une chaîne au générique** ne vaut rien davantage : c'est l'application française de ce que le §5.2 dit de la seule identité du financier. Ce qui vaut est le montant qu'elle engage, et ce que ce montant produit — une échelle et une sortie.

### Ce que le centre de gravité commande, et son effet sur la période

| Centre de gravité | Fiche |
|---|---|
| œuvre **entièrement** en circuit parallèle | catégorie de plein droit, et **aucune période** (§4.6, cas 3) |
| centre parallèle, incursions dans le circuit dominant | catégorie + `CINEMA FRANCAIS MODERNE` |
| centre dominant, passage parallèle substantiel, répété et délibéré | catégorie + période, **jamais la catégorie seule** |

## 9.4 Les référentiels manquants

**État mesuré au 29 décembre 2026.** La table porte 166 courants : **42 pays** et 17 courants transnationaux. **22 pays portent au moins une période.** Deux référentiels sont écrits : les États-Unis et la France.

**Ces comptes bougent, et il faut les remesurer avant de s'en servir.** Ils ont été relevés en séance, et la saisie a progressé pendant la séance même : `CINEMA FRANCAIS MODERNE` est passé de 87 à 90 fiches en une heure. Aucun raisonnement de ce fichier ne repose sur le chiffre exact — ce qui porte, ce sont les ordres de grandeur et leurs rapports. Un écart de quelques unités ne périme donc rien ; un écart d'un ordre de grandeur, si.

Les pays portant au moins deux périodes, avec leur masse de rattachements :

| Pays | Périodes | Rattachements de période | Rattachements, tous axes |
|---|---|---|---|
| États-Unis | 4 | 845 | 1271 |
| France | 3 | 248 | 423 |
| Italie | 5 | 157 | 172 |
| URSS | 6 | 145 | 168 |
| Royaume-Uni | 3 | 76 | 100 |
| Allemagne | 2 | 75 | 147 |
| Japon | 2 | 42 | 77 |
| Espagne | 3 | 83 | 102 |
| Mexique | 2 | 33 | 42 |
| Chine | 6 | 28 | 28 |
| Russie | 2 | 22 | 22 |
| Corée du Sud | 2 | 17 | 21 |

Le rapport de 1271 à 172 explique la calibration de la doctrine : elle s'est faite là où était la masse. Ce n'est pas un défaut d'intention, c'est la trace de sa croissance — et c'est pourquoi la méthode et les référentiels sont désormais séparés.

**Les quarante pays sans référentiel ne sont pas gelés** : le §5.3 s'y applique. Écrire leur référentiel abrège le travail fiche par fiche ; cela ne le conditionne pas. Les prioriser par la masse, en commençant par l'Italie et l'URSS.

---

# 10. Signalements en cours

L'état mesuré de la table au 29 décembre 2026. **À vérifier avant de conclure à une lacune de saisie, et à ne pas corriger en ajoutant une étiquette.** Ces comptes bougent avec la saisie (§9.4) : les remesurer, et ne jamais conclure d'un courant qu'il est vide sans l'avoir compté à la date (§8.1 étape 3).

## 10.1 La partition des périodes est rompue sur deux pays

L'axe `periode` doit partitionner. Il ne le fait pas partout :

| Pays | Courants qui se chevauchent | Années communes | Fiches portant les deux |
|---|---|---|---|
| URSS | `CINEMA GEORGIEN SOVIETIQUE` (1955-1991) et `CINEMA DE LA STAGNATION` | 19 | 0 |
| URSS | `CINEMA GEORGIEN SOVIETIQUE` et `CINEMA DU DEGEL` | 13 | 0 |
| URSS | `CINEMA GEORGIEN SOVIETIQUE` et `CINEMA DE LA PERESTROIKA` | 6 | 0 |
| URSS | `CINEMA DU REALISME SOCIALISTE` et `CINEMA MUET SOVIETIQUE` | 2 | 10 |
| URSS | `CINEMA DU DEGEL` et `CINEMA DE LA STAGNATION` | 1 | 15 |
| URSS | `CINEMA DU REALISME SOCIALISTE` et `CINEMA DU DEGEL` | 1 | 9 |
| Chine | `QUATRIEME` et `CINQUIEME GENERATION` | 1 | 0 |
| Chine | `DEUXIEME` et `TROISIEME GENERATION` | 1 | 0 |

Deux causes distinctes, deux remèdes distincts. Les chevauchements d'un ou deux ans sont des **bornes qui se recouvrent** et se règlent en décalant une borne d'un an. `CINEMA GEORGIEN SOVIETIQUE` est autre chose : une période **régionale** à l'intérieur d'un pays, qui recouvre trois régimes et n'en périodise aucun. Ce n'est pas une borne à corriger mais un axe à trancher — une production régionale n'est pas un régime.

## 10.2 Les trous de périodisation

Entre la première et la dernière période de chaque pays :

| Pays | Trou | Années | Cause probable |
|---|---|---|---|
| Russie | 1920-1991 | 72 | couvert par `su` : trou apparent, pays distinct |
| Mexique | 1957-1988 | 32 | réel |
| Corée du Sud | 1973-1995 | 23 | réel |
| Allemagne | 1930-1945 | 16 | couvert par `dr` : trou apparent, pays distinct |
| Chine | 1967-1977 | 11 | réel — la Révolution culturelle |
| Espagne | 1931-1938 | 8 | réel — République et guerre civile |
| Italie | 1944 | 1 | réel |

S'y ajoutent les fermetures sans suite : la Chine s'arrête en 2003, l'Allemagne en 1961.

**Un trou n'est pas une lacune de saisie.** Il relève du §4.6 : on signale, on ne rattache pas par la date.

## 10.3 Le plafond, et les trois fiches qui le dépassent

| Fiche | Pays | Périodes portées |
|---|---|---|
| BRIGNONE, Guido | Italie | muet, fascisme, après-guerre |
| GALLONE, Carmine | Italie | muet, fascisme, après-guerre |
| RYAZANOV, Eldar | URSS | dégel, stagnation, perestroïka |

Les deux fiches italiennes sont à écrêter selon le §4.5. RYAZANOV relève d'autre chose : **le plafond suppose que deux périodes suffisent à couvrir une carrière entière dans un pays**, ce qui est vrai à Hollywood, où la fenêtre classique fait quarante-quatre ans, et faux là où la périodisation est plus fine. Une carrière soviétique de quarante ans traverse trois ou quatre fenêtres sans rien devoir à une anomalie. C'est un conflit entre le plafond et une périodisation nationale, non une erreur de saisie.

## 10.4 Les noms évaluatifs

P3 proscrit un critère évaluatif. Neuf périodes portent pourtant un nom évaluatif : `AGE D'OR DU CINEMA` argentin, italien, égyptien, hindi, mexicain, sud-coréen, du muet danois, du muet suédois, et `SECOND AGE D'OR DU CINEMA PHILIPPIN`.

**À renommer par leur régime, et à ancrer sur un événement daté.** Aucune de ces bornes ne cite d'événement, là où les fenêtres hollywoodiennes citent le terminus de Bordwell, Staiger et Thompson et *Les Dents de la mer*. Ne pas rouvrir la question du nom sans produire un terme qui couvre la fenêtre **et rien d'autre** : un nom emprunté à la littérature traîne ses propres dates avec lui.

## 10.5 Les courants dont la forme est à trancher

- **Les six « générations » chinoises** sont saisies en `periode` et nommées par une cohorte. Si ce sont des cohortes, elles relèvent de `generation` (§6.5) et ne périodisent rien ; si ce sont des régimes, leur nom est à refaire. Elles ne peuvent pas être les deux.
- **`DEFA`** est saisi en `studio` et porte 31 fiches sur un pays (`dd`) qui ne compte aucune période. Un studio d'État par lequel passe toute la production de son pays ne se distingue pas d'un régime national (§7).
- **`CINEMA GEORGIEN SOVIETIQUE`** : voir §10.1.

## 10.6 Les courants vides, et ce que leur remplissage a changé

**Dix courants ne portent aucune fiche** au 29 décembre 2026. Les deux qui soutenaient un référentiel entier n'en font plus partie : `CINEMA FRANCAIS MODERNE` porte **90** fiches et `CINEMA INDEPENDANT FRANCAIS` **66**. `CINEMA ESPAGNOL SOUS LE FRANQUISME` s'est rempli de même.

| Axe | Courants vides |
|---|---|
| `periode` | `CINEMA BRITANNIQUE DE L'ERE DES DIFFUSEURS`, `CINEMA JAPONAIS DE L'APRES-STUDIOS`, `TROISIEME` et `QUATRIEME GENERATION DU CINEMA CHINOIS` |
| `categorie` | `CINEMA INDEPENDANT MEXICAIN` |
| `mouvement` | `CINEMA OF TRANSGRESSION`, `NO WAVE CINEMA`, `NOUVELLE VAGUE PHILIPPINE` |
| `ecole` | `ECOLE DOCUMENTAIRE POETIQUE DE RIGA` |
| `concept` | `TERCER CINE` |

**Effet levé.** Ce paragraphe portait jusqu'ici l'avertissement inverse : tant que la période française restait vide, une fiche portant une catégorie sans période ne se distinguait pas d'une fiche dont la période avait été oubliée, et la clause du centre de gravité du §9.3 « ne se lisait pas encore sur les fiches françaises ». Elle se lit. Les deux cohortes sont peuplées, et leur recoupement est lui-même une mesure : **11 fiches portent les deux courants**, et **53 des 66 fiches de la catégorie ne portent aucune période**, ce qui affirme cinquante-trois fois une œuvre *entièrement* parallèle au sens du §9.3. C'est beaucoup, et c'est le premier endroit où éprouver la clause 1 corrigée.

**Ce que l'épisode enseigne sur le §10 lui-même.** Cette section a affirmé un temps que les deux courants les plus doctrinalement chargés de la table étaient vides, alors qu'ils portaient ensemble plus de cent cinquante fiches. L'erreur n'était pas dans la mesure, juste à sa date, mais dans sa durée de vie : un état mesuré est daté par construction, et le §8.1 étape 3 demande de le **confronter** à la base, non de le croire. Chercher les absents d'un courant en le croyant vide produit une liste juste et sans objet.

---

# 11. Questions closes

Tranchées. Ne pas les rouvrir sans élément neuf, et l'élément requis est indiqué.

| Question | Décision | Pour rouvrir, exhiber |
|---|---|---|
| Couper la fenêtre hollywoodienne médiane en 1967 | non | des carrières que cette borne sépare |
| Employer « post-classique » | non | un auteur qui lui donne ces bornes-là |
| Renommer la fenêtre médiane | non | un terme couvrant 1961–1974 et rien d'autre |
| Seuil de durée pour la seconde période | retiré | une bande vide vérifiée sur toutes les fiches |
| Clause de motif pour la seconde période | retirée | — |
| Ouvrir `CINEMA INDEPENDANT FRANCAIS` en 1959 | non, 1955 | un événement français daté du circuit parallèle, côté sortie, entre 1943 et 1955 |
| Scinder cette catégorie en deux fenêtres de marqueur | non | — |
| Conditionner le rattachement à un référentiel national complet | non, §5.3 | une erreur produite par la lecture directe de la conjonction |

---

# 12. Entorses en vigueur

Toute dérogation aux règles ci-dessus se consigne ici, nommément et avec sa raison. **Une entorse ne fait pas jurisprudence** : ne pas l'étendre à un autre cinéaste sans décision explicite.

**Queue de carrière — OLMI et TAVIANI, `CINEMA ITALIEN CONTEMPORAIN`.** Décision de décembre 2026. Des films postérieurs à la borne de 1981 et sans notoriété propre ont été tenus pour une queue de carrière : la seconde période italienne a été refusée aux autres vétérans de l'âge d'or — MONICELLI, RISI Dino, ROSI, COMENCINI Luigi, FERRERI, WERTMULLER, CAVANI — et accordée à ces deux fiches seules, au titre de *La Nuit de San Lorenzo* et de *César doit mourir* pour les TAVIANI, de *La Légende du saint buveur* pour OLMI.

**Pourquoi c'est une entorse et non une règle.** Le test de position dans l'arc, « queue » comprise, figure au registre des clauses retirées (§13) : il n'y subsiste que comme filtre de maturité, au choix entre fenêtres éligibles, **et là seulement**. En faire un terme de l'éligibilité le réécrit. Le raisonnement retire en outre **sur du silence**, ce que le retrait de la clause de motif condamne nommément, et P7 maintient la notoriété hors du calcul.

**Portée : ces deux fiches, et aucune autre.** Pour en faire une règle, il faudrait satisfaire la condition du §11 : exhiber une bande vide vérifiée sur l'ensemble des fiches. Elle ne l'a pas été.

---

# 13. Clauses retirées

Registre de ce qui a été supprimé, pour éviter qu'on le réécrive.

| Clause | Retirée parce que |
|---|---|
| Les tests de position dans l'arc (prélude, queue, phase médiane) **comme éléments du seuil** | approximations d'un décompte dont on ne disposait pas. Ils subsistent comme **filtre de maturité**, au choix entre fenêtres éligibles, et là seulement |
| « Le centre de gravité ne vaut pas pour l'axe `periode` » | répondait à la question de la partition de l'œuvre, quand une étiquette de fiche répond à celle de la caractérisation du cinéaste |
| La clause de motif de la seconde période — « carrière très longue ou rupture documentée, sinon une seule période » | elle contredisait le plafond qu'elle servait, elle retirait **sur du silence** en exigeant la preuve positive d'une rupture, et elle écrasait la distinction que l'axe porte : deux étiquettes ne disent pas la durée, elles disent « régime d'abord, régime ensuite » |
| Le seuil de quarante ans de carrière | il se réclamait d'une bande vide de la mesure entre trente-sept et quarante-trois ans, **qui n'existe pas** |
| `HOLLYWOOD DES CONGLOMERATS` (1967–1974) comme courant distinct | la borne de 1967 est vraie de l'industrie et fausse des carrières : huit fiches opposaient les deux fenêtres à égalité stricte |
| L'étiquette « post-classique » | Langford, qui lui consacre le seul ouvrage de ce titre, l'applique à tout l'après-1945 ; Bordwell et Thompson lui consacrent un livre pour le récuser |
| `CINEMA FRANCAIS CONTEMPORAIN` (1985 →) | vide, et ramenait la France à trois fenêtres sans nécessité |
| Le référentiel de circuit en **sept clauses**, et l'interdiction de rattacher tant qu'il manque | il gelait quarante pays sur quarante-deux. Remplacé par la conjonction universelle du §5.1, les trois clauses du §9.1 et la lecture directe du §5.3 |
| « Apport de diffuseur » lu comme un **test de présence** (§9.3, clause 1) | depuis les années 1990, la coproduction de chaîne accompagne la quasi-totalité de l'art et essai français : le test rangeait dans le circuit dominant la cohorte même que `CINEMA INDEPENDANT FRANCAIS` nomme, et d'autant plus sûrement que le film était récent. Remplacé par une marque de **montant** — l'apport rapporté au devis, et le devis à la production ordinaire de l'année |
| `L` mesuré **jusqu'à la date du jour** dans une fenêtre ouverte, quelle que soit la date de mort du cinéaste (§4.4) | il donnait la même longueur à tous et faisait croître `E` d'un an par an : la branche 2 du §4.4 ne pouvait plus être satisfaite par personne dans une fenêtre ouverte de longue date. Remplacé par le terme de l'activité — la mort, ou aujourd'hui si le cinéaste vit |
| La bande de **« cinq à quarante copies »** (§9.3, clause 2, fenêtre depuis 1991) | sa borne haute coupait la cohorte en son milieu, les sorties mesurées à 40, 40 et 57 copies étant parallèles et celle à 103 copies dominante, et elle laissait hors bande tout ce qui va de 41 copies à la centaine. Remplacée par le seuil de **80 copies à la semaine de sortie nationale**, qui n'est pas une estimation mais la définition du label CNC « Recherche et découverte » |
