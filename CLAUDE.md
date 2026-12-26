# Tops Cinéastes — règles de travail et doctrine de rattachement

**Ce fichier est normatif** : ses règles s'appliquent telles quelles, et ce sont les seules.

`JURISPRUDENCE.md` ne l'est pas : il conserve les mesures qui ont produit ces règles, les cas qui les testent et les décisions closes avec leur motif. **Ne l'ouvrir que** pour rouvrir une question close (§9), vérifier un cas nommé, ou savoir pourquoi une clause a été retirée — jamais à chaque saisie.

| § | Section | Quand la lire |
|---|---|---|
| 1 | Règles de travail | avant toute action sur le dépôt |
| 2 | Conventions de données | avant d'écrire dans `cineastes` |
| 3 | Procédure de rattachement — **ordre de lecture, centre de gravité, principes P1–P10** | à chaque fiche |
| 4 | Axe `periode` — régime, décompte, seuil, plafond | fiche portant ou appelant une période |
| 5 | Axe `categorie` — le circuit | fiche portant ou appelant une catégorie |
| 6 | Axes `mouvement`, `groupe`, `collectif` — le réseau | idem |
| 7 | Référentiel — périodes nommées, circuits, canons | en appui de §4 à §6 |
| 8 | `CINEMA INDEPENDANT FRANCAIS` — doctrine spéciale | toute fiche française de circuit parallèle |
| 9 | Questions closes | avant de rouvrir un arbitrage |
| 10 | Entorses en vigueur | avant d'invoquer un précédent |
| 11 | Référentiel italien — à établir | **toute fiche italienne** |

---

# 1. Règles de travail

- Ne jamais créer de nouvelle branche git, ni committer, ni pousser de commits, sauf demande explicite de l'utilisateur dans la conversation en cours.
- Pour toute modification de fichier demandée, ne pas toucher aux fichiers du dépôt : fournir les fichiers corrigés en téléchargement (via l'outil d'envoi de fichier) afin que l'utilisateur les remplace lui-même dans son dépôt.

---

# 2. Conventions de données (Supabase)

## Table `cineastes`

- **`courant`, `courant2`, `courant3`, `courant4`** : ordre **chronologique**, suivant le déroulé de la carrière. Aucune hiérarchie d'importance : `courant` est le premier courant auquel le cinéaste a appartenu, pas son courant principal.
- **`pays`, `pays2`** : **pays de carrière**, dans l'ordre chronologique. Même règle. Ces champs alimentent les drapeaux du site.

Ne jamais réordonner ces champs pour « remonter » un courant ou un pays jugé plus significatif : la position ne dit rien d'autre que l'antériorité.

---

# 3. Procédure de rattachement

**Ce fichier a deux étages, et il faut toujours savoir lequel on lit.**

- **La méthode est universelle.** L'ordre de lecture (§3.1), le centre de gravité (§3.2), les principes P1 à P10 (§3.3), l'arithmétique du seuil (§4.3) et le plafond (§4.4) portent sur des formes de carrière et des modes de production, jamais sur un cinéma national en particulier.
- **Les référentiels sont nationaux.** Ce qui remplit les mots « régime » (§4.1) et « circuit » (§5, §7.1, §7.3) est le référentiel **américain** ; le §8 est le référentiel **français**. Chacun est juste pour son cinéma et ne vaut pour aucun autre.

**Ne jamais transposer un référentiel d'un cinéma à un autre sans décision écrite.** Appliquer le test de régime du §4.1 — bâti sur le contrat de studio — ou le vocabulaire de circuit du §5 — majors, mini-majors, filiales spécialisées — à un cinéma qui n'a connu ni l'un ni l'autre produit des décisions qui ont l'apparence de la rigueur et ne reposent sur rien. Quand le référentiel d'un pays manque, **on signale et on ne rattache pas** (§4.5) ; la forme à remplir est au §7.5.

## 3.1 Ordre de lecture

1. **Déterminer l'axe du courant**, car c'est lui qui désigne le critère.
2. **Appliquer le critère de cet axe** (§4, §5 ou §6).
3. **N'arbitrer qu'en dernier recours.**

Les principes P1 à P10 (§3.3) valent à chaque étape et sur tous les axes.

| Axe | Critère | Détail |
|---|---|---|
| `periode` | le **régime de production**, établi par décompte | §4 |
| `categorie` | le **circuit** de production et de distribution | §5 |
| `mouvement`, `groupe`, `collectif` | l'**appartenance effective au réseau** — qui a travaillé avec qui | §6 |

Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.

## 3.2 Le centre de gravité

**Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.**

- Sur `categorie`, `mouvement`, `groupe` et `collectif`, il **décide seul**.
- Sur `periode`, il intervient **en second** : le décompte établit quelles fenêtres sont **éligibles**, le centre de gravité **choisit** parmi elles, au plus deux par pays.

Deux issues :

- Centre de gravité **dans** le courant : rattachement de plein droit.
- Centre de gravité **ailleurs** : un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste.

**Une œuvre d'un ou deux films a quand même un centre de gravité** : ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance. Ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

## 3.3 Principes transverses (P1–P10)

Ils s'appliquent à tous les axes et sont cités par leur sigle dans la suite du fichier.

**P1 — Caractériser, non énumérer.** Une étiquette qui se déduit des dates n'apprend rien : la ligne de dates affichée sous le nom la donne déjà. D'où trois conséquences — une fiche n'énumère pas les fenêtres traversées ; une période ne se gagne que si elle dit quelque chose que la catégorie ne dit pas déjà ; `rang` portant déjà la chronologie, une succession de phases est un **résultat** possible, jamais une méthode (cas GARREL, `JURISPRUDENCE.md` §1).

**P2 — Le courant qualifie une personne, pas un film.** Un film peut appartenir au cycle sans que son réalisateur appartienne au courant. Toujours vérifier qui a produit et distribué, pas seulement qui a signé.

**P3 — Le critère est industriel et biographique, jamais évaluatif.** Il ne sert pas à départager les auteurs des artisans. Ne valent donc rien par eux-mêmes : la société de production détenue par le cinéaste, le rôle institutionnel — fonder une structure, un festival ou un fonds concerne les films des autres —, le nombre d'entrées, la réputation d'auteur. Le critère porte sur les films que le cinéaste a lui-même réalisés.

**P4 — La charge de la preuve est du côté du retrait.** Un rattachement que le décompte déclare éligible ne tombe que sur une preuve **positive** que les films de la fenêtre sont des produits de l'ancien régime : un contrat nommé, une continuité de studio et d'équipe établie aux sources. Le silence des sources ne retire rien — et le silence d'**une seule** source encore moins : avant tout retrait, vérifier ailleurs que l'encyclopédie généraliste, qui n'enregistre ni les financements ni les contrats, et dont le mutisme est une lacune de dépouillement, non un fait.

**P5 — Vérifier le type de source, pas seulement son nombre.** Plusieurs notices encyclopédiques concordantes peuvent recopier une même affirmation non sourcée. Une trace documentaire unique — registre, catalogue d'archive, presse d'époque, entretien contemporain — prime sur la répétition tertiaire. Vérifier aussi le **type de crédit** : un titre peut figurer à une filmographie au titre du scénario, de la production ou de l'interprétation.

**P6 — Rien de ce qui est déjà saisi ne fait autorité.** Le décompte (§4.2) et la vérification de circuit (§8, clause 7) se refont **à chaque fiche** : la base ne les conserve pas, donc rien n'indique sur quoi un rattachement voisin a été établi.

**P7 — La notoriété est une alarme, jamais un terme du calcul.** Qu'un rattachement mette hors période les films par lesquels un cinéaste est connu doit faire **rouvrir le décompte**. Mais l'alarme ne se répare qu'en corrigeant le décompte, jamais en ajoutant la célébrité d'un titre aux raisons du rattachement. Un argument de la forme « c'est pourtant son film le plus connu » est toujours à refaire autrement, ou à abandonner.

**P8 — Une liste d'« identification » n'est pas une liste de membres.** Les ouvrages de référence présentent souvent un courant en l'identifiant à une poignée de réalisateurs. Cette forme mêle à dessein ceux qui l'ont préparé et ceux qui en ont été : elle dit à quoi la période fait penser, pas qui en était. Elle ne décide donc d'aucun rattachement, ni pour ni contre.

**P9 — La description d'un courant ne sert jamais à répondre.** Quelle que soit la question — rattacher un cinéaste, déterminer l'axe, vérifier une borne, dresser une liste —, les champs `description_fr` et `description_en` n'entrent pas dans le raisonnement. Ce sont des textes de présentation écrits pour le visiteur : ils racontent une histoire, nomment des studios, des films et parfois des cinéastes, et le font à titre d'illustration. Ils ne sont ni une source ni un critère, et un nom qui s'y trouve relève exactement de P8 — il ne vaut ni pour ni contre. Ce qui définit un courant, ce sont les champs qui le délimitent : `type`, qui donne l'axe et donc le critère, puis `pays`, `annee_debut` et `annee_fin`. Ce qui y rattache un cinéaste, ce sont les règles du présent fichier appliquées aux sources.

**P10 — Ne pas proposer de nom en l'absence de consensus académique.** Quand ce critère entre en conflit avec la cohérence interne d'une catégorie large, signaler le conflit au lieu de trancher seul.

---

# 4. Axe `periode` : le régime de production

Les périodes **partitionnent l'œuvre, mais ne caractérisent pas toutes le cinéaste**. Le décompte répond à « y a-t-il assez ici » et désigne les fenêtres éligibles ; le centre de gravité répond à « est-ce là qu'il est ce qu'il est » et choisit parmi elles. Le premier temps est mécanique, le second non.

Une fiche n'a donc pas à énumérer les fenêtres traversées (P1).

**Marche à suivre** : 4.1 le test du régime → 4.2 le tri des films → 4.3 le seuil → 4.4 le plafond → 4.5 le signalement si rien ne convient.

## 4.1 Ce qui décide : le régime, pas la date

**La pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; avoir tourné pendant la fenêtre ne suffit pas non plus. C'est la seule question que le décompte ne tranche pas : elle se lit aux sources.

- **Débuter dans la fenêtre hors du circuit dominant** — budget bas, sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie. Le financement film par film d'un producteur indépendant distribué par le circuit dominant n'en sort pas : il appartient à la période de sa fenêtre.
- **Traverser la borne sous contrat, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux. À condition que le régime poursuivi soit **celui que la fenêtre antérieure périodise** : la clause ne vaut pas pour un studio demeuré hors de la structure que cette fenêtre décrit.
- **Passer d'une formation en studio au financement film par film**, aux tournages en extérieurs et à la liberté gagnée sur la censure, c'est changer de régime : le double rattachement est fondé.

**La fin d'un contrat n'est pas en soi un changement de régime.** Ce qui la suit doit être une production d'une autre nature : il faut que le cinéaste finance ou produise lui-même, ou que l'échelle et le mode de tournage changent. Qui, son contrat échu, continue d'être engagé film par film sur des productions de studio a changé d'employeur, non de pratique.

**Le sens de la conversion importe, sa date non.** Une rupture antérieure à la borne n'écarte pas de la fenêtre : elle signifie que le cinéaste y est entré **déjà converti**, et ce sont alors les films de la fenêtre, tous postérieurs à la conversion, qui décident. Ne jamais confondre la date de la rupture avec le côté de la rupture où tombent les films comptés.

## 4.2 Ce qu'on compte

Le décompte ne retient que les films du **circuit dominant réalisés en propre**. En retirer quatre choses avant de juger :

1. les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ;
2. les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ;
3. les titres figurant à la filmographie à un autre titre que la réalisation ;
4. les téléfilms.

**Les courts métrages comptent**, dès lors qu'ils passent le même tri. Les écarter reviendrait à juger du format, ce que le critère industriel interdit.

Ce tri se refait à chaque fiche, sur la filmographie (P6). Il n'a lieu d'être que pour les carrières qui traversent une borne.

## 4.3 Le seuil

Quatre quantités, par fenêtre :

| Symbole | Définition |
|---|---|
| `n` | films qualifiants (§4.2) tombant dans la fenêtre |
| `g` | écart médian entre les films **sur toute la filmographie** |
| `L` | longueur de la fenêtre — pour une période **ouverte**, de la borne d'ouverture à aujourd'hui, et non jusqu'au dernier film |
| `E` | l'attendu, `L / g` |

Le rattachement est fondé si **l'une** des trois branches est satisfaite :

1. **`n ≥ 3`** — plancher absolu, quelle que soit la fenêtre ;
2. **`n = 2` et `2 ≥ 0,8 × E`** — deux films suffisent quand deux films sont exactement ce que ce cinéaste-là produit sur une fenêtre de cette longueur ;
3. **la fenêtre contient toute l'œuvre qualifiante.**

Le seuil ne se lit jamais dans l'absolu : `E` croît avec `L`, donc deux films pèsent dans une fenêtre courte et ne pèsent pas dans une large. La cadence invoquée est celle de **toute** la carrière, puisque `g` se calcule sur l'ensemble.

En dernier recours seulement, si les trois branches laissent le cas indécis, la **génération** départage, que l'année de naissance donne objectivement. Elle arbitre, elle ne décide pas : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute l'œuvre est ailleurs.

## 4.4 Combien de périodes : deux au maximum par pays

**Deux périodes par pays ne demandent aucun motif particulier.** Le décompte dit quelles fenêtres sont éligibles ; il ne dit pas lesquelles vont sur la fiche. Une fiche porte **au plus deux périodes par pays**, sans exception.

Le plafond se prend **pays par pays**, sur le `pays` du courant et non sur la carrière entière. Un cinéaste qui a travaillé dans deux cinémas peut donc porter quatre périodes, deux de chaque côté : quatre étiquettes réparties sur deux pays disent « carrière britannique, puis carrière américaine », là où quatre étiquettes d'un seul pays ne diraient que la durée.

Le passage d'un cinéma à un autre n'ouvre pas une seconde période dans le même pays : il ouvre un **second compte**.

Quand plus de deux fenêtres sont éligibles pour un même pays, le choix se fait en deux temps, et l'ordre importe :

1. **la maturité filtre.** Délimiter l'œuvre mûre en écartant l'apprentissage et l'extinction terminale. Ce filtre ne peut que **retrancher aux deux extrémités**, jamais réordonner ce qu'il y a entre, et il demande une raison documentée : une rupture de statut ou de studio, ou le consensus de la littérature sur l'entrée en œuvre. Sans raison de cette sorte, on ne retranche rien.
2. **le volume décide.** Dans l'œuvre ainsi délimitée, la fenêtre éligible qui compte le plus de films qualifiants emporte la période.

Les deux périodes retenues pour un pays **n'ont pas à être contiguës**.

**Au-delà de deux dans un même pays, on ne rattache pas : on signale et on analyse.** Une fiche qui réclame une troisième période pour un seul cinéma signale presque toujours autre chose — un angle mort de la table, une périodisation nationale trop découpée, ou un régime mal spécifié en amont. Ajouter l'étiquette masque le problème ; le signaler le garde visible.

Une période **se gagne par une série suffisante, pas par une majorité** : il n'est pas requis que les films tournés sous son régime soient majoritaires dans la filmographie. Un cinéaste qui alterne circuit dominant et circuit parallèle reçoit la période **et** la catégorie, chacune décrivant sa part. Ne pas confondre avec le volume ci-dessus, qui compare les fenêtres entre elles sur les seuls films qualifiants.

## 4.5 Quand aucune période ne convient

Signaler le manque au lieu de rattacher par la date. Un rattachement pris faute de mieux décrit des dates et non un régime (P1). Trois cas :

1. un régime qui se prolonge au-delà de la fermeture de sa période ;
2. un mode de production précoce qui anticipe la période suivante ;
3. un circuit parallèle là où les périodes disponibles ne périodisent qu'un régime de studio — le cinéaste n'a alors **aucune période**, et c'est la forme de la table, non une lacune de saisie.

Angles morts identifiés : `JURISPRUDENCE.md` §2.

---

# 5. Axe `categorie` : le circuit de production et de distribution

**Référentiel américain.** Les instruments nommés ci-dessous — majors, mini-majors, filiales spécialisées, negative pickup, prévente internationale — sont ceux de l'industrie des États-Unis. Hors de ce cinéma, ce paragraphe ne fournit **aucun** critère de circuit.

- **Quand le financement et la distribution relèvent de circuits différents, c'est l'échelle et le mode de sortie qui tranchent.** Un film financé hors des majors mais distribué par l'une d'elles à budget de studio et en sortie large relève du circuit de cette major. Le negative pickup, la prévente internationale, la mini-major et la filiale spécialisée sont les instruments ordinaires du circuit dominant. Le circuit parallèle se reconnaît à la conjonction d'un **budget bas** et d'une **sortie limitée ou d'une acquisition en festival** — jamais à la seule identité du financier.
- **Une société de production détenue par le cinéaste n'est pas en soi de l'indépendance** (P3). Quand le financement et la distribution viennent d'un acteur dominant, le circuit est celui de cet acteur, quelle que soit l'enseigne au générique.
- **Une catégorie définie par les filiales spécialisées ne s'étend pas aux mini-majors.** Elle couvre les films que les filiales « art et essai » des majors — et les sociétés indépendantes pendant qu'une major les détient — financent ou coproduisent. Les mini-majors produisent pour le marché de masse : circuit dominant, donc période. Un film produit hors de ces structures et seulement acquis en festival par une filiale reste du circuit parallèle.

Cas français : §8. Autres cinémas : la forme du §7.5, qu'il faut remplir avant de rattacher.

---

# 6. Axes `mouvement`, `groupe`, `collectif` : l'appartenance au réseau

- **Un précurseur n'est pas un membre.** Préparer un mouvement n'y fait pas entrer : les cinéastes dont la littérature établit la filiation en amont relèvent de sa généalogie, et la généalogie ne s'enregistre pas comme une appartenance.
- **Corollaire** : un `mouvement` dont les bornes reprennent une périodisation consacrée se décide à ce **canon** plutôt qu'au réseau, puisque sa date d'ouverture est déjà celle d'un film fondateur désigné par la littérature. Toute entorse au critère du réseau doit rester nommée comme telle, courant par courant (§7.4).

---

# 7. Référentiel des conventions nommées

Les §7.1 et §7.3 sont le **référentiel américain**, le §7.2 le **référentiel français**. Le §7.5 donne la forme à remplir pour tout autre cinéma.

## 7.1 Les trois périodes hollywoodiennes

Elles se succèdent sans trou ni chevauchement :

| Courant | Bornes | Régime |
|---|---|---|
| `CINEMA HOLLYWOODIEN CLASSIQUE` | 1917–1960 | l'oligopole intégré |
| `CINEMA HOLLYWOODIEN DE LA TRANSITION` | 1961–1974 | de l'oligopole dissous à la veille de la sortie saturée |
| `CINEMA HOLLYWOODIEN CONTEMPORAIN` | depuis 1975 | la sortie saturée |

Les deux bornes sont celles d'événements datés : le terminus de Bordwell, Staiger et Thompson pour la première, *Les Dents de la mer* pour la seconde.

## 7.2 Les deux périodes françaises

`CINEMA FRANCAIS CLASSIQUE` (1930–1958) et `CINEMA FRANCAIS MODERNE` (depuis 1959) se succèdent sans trou ni chevauchement et couvrent à elles deux toute la carrière française d'après le muet. `CINEMA FRANCAIS CONTEMPORAIN` (1985 →) a été supprimée : la France ne compte donc plus que deux fenêtres, et le plafond de deux périodes par pays y est satisfait sans écrêtage.

`CINEMA INDEPENDANT FRANCAIS` ouvre quatre ans avant la fenêtre moderne, en 1955 : le chevauchement avec la fin de la fenêtre classique est voulu, une catégorie traversant les bornes de période par construction.

## 7.3 Circuits

| Circuit | Classement | Conséquence |
|---|---|---|
| **Poverty Row** — Monogram, PRC, Lippert et équivalents | circuit parallèle | catégorie indépendante, sous réserve d'un passage substantiel |
| **Republic** | mini-major de l'ère classique | circuit dominant, donc période |
| **Exploitation** | suit la définition d'Eric Schaefer pour l'exploitation classique (1919–1959 : road-show, colportage, films à scandale), puis les circuits de drive-in, de grindhouse et de vidéo | une série B de studio ou de Poverty Row n'en relève pas |
| **Cannon (1979–1989)** | mini-major | circuit dominant : ses films comptent pour la période et ne donnent pas la catégorie d'exploitation. La Cannon d'avant 1979 et ses héritières des années 1990 se jugent au cas par cas |
| **Productions britanniques financées par les majors** — « Hollywood, England », vers 1955–1975 | circuit dominant hollywoodien | comptent pour la période hollywoodienne de leur fenêtre. **Seulement si une major finance dès la production** : un film financé par des capitaux britanniques (Rank, EMI, British Lion) et seulement distribué par une major aux États-Unis reste britannique |
| **Distributeurs indépendants des années 1970–1990** — New Line avant 1994, Lions Gate avant 2000, Vestron, Hemdale, Avco Embassy, New World… | au cas par cas | selon l'échelle de sortie |
| **A24, Neon et distributeurs comparables** | indépendants, pas mini-majors | leurs films à budget bas relèvent du circuit parallèle |
| **Labels de genre des filiales** — Dimension chez Miramax, Screen Gems chez Sony, Rogue chez Universal… | marché de masse, sorties larges | circuit dominant — non la catégorie des filiales art et essai |
| **Plateformes** — Netflix, Amazon, Apple, Hulu… | partagé | grandes productions originales en circuit dominant, acquisitions de festival en circuit parallèle |

**Animation de studio.** Un réalisateur d'animation pour une major reçoit la période du circuit dominant **en plus** de la catégorie d'animation — **sauf si toute son œuvre est animée**. Une filmographie qui ne compte aucun film en prises de vues réelles porte `CINEMA D'ANIMATION` et **aucune période**. La raison est P1, et elle vaut partout ailleurs : dans une carrière mixte, la période dit que l'autre part de l'œuvre s'est faite en prises de vues réelles, sous le régime de sa fenêtre ; dans une œuvre entièrement animée, elle ne dirait plus que des dates. Le cas est celui du troisième cas de §4.5 : l'absence de période est ici la forme de la table, non une lacune de saisie.

**Catégorie qui précise un circuit.** Elle s'ajoute à la catégorie plus large au lieu de la remplacer. Ainsi `RACE FILMS` va avec `CINEMA INDEPENDANT AMERICAIN`, comme un mouvement né dans un circuit (`MUMBLECORE`) n'exclut pas la catégorie de ce circuit.

## 7.4 Canons

**`NOUVEL HOLLYWOOD`** : seul le noyau qui fait consensus dans la littérature est retenu (Elsaesser, Horwath et King, *The Last Great American Picture Show* ; Biskind ; BFI). Les précurseurs (Peckinpah, Siegel, Aldrich) n'en sont pas membres, pas plus que les membres disputés (Forman, Milius, Beatty, Fonda, Nicholson). Ce qui établit une appartenance dans ce canon est un **traitement suivi** dans la littérature, non une mention en présentation (P8, P9). Mesures : `JURISPRUDENCE.md` §4.

## 7.5 Forme d'un référentiel de circuit national

Le §5 lit le circuit à travers l'industrie américaine. Hors des États-Unis, ses mots ne désignent rien, et le §8 existe exactement pour cette raison : « faute de studio intégré depuis les années 1930, ce circuit ne se lit pas comme aux États-Unis ».

Le §8 n'est donc pas une annexe française. C'est le **premier exemplaire** d'une forme à instancier pour chaque cinéma que la table périodise, et cette forme compte sept clauses :

| Clause | Ce qu'elle doit établir |
|---|---|
| 1 | le **circuit dominant du pays**, nommé, ses marques, et combien il en faut pour conclure |
| 2 | que le critère est une **conjonction**, et laquelle |
| 3 | comment cette conjonction **se lit selon l'époque**, fenêtre par fenêtre |
| 4 | ce que le **centre de gravité** commande, cas par cas, et son effet sur la période |
| 5 | la **frontière** avec les catégories de circuit voisines |
| 6 | ce qui, dans ce cinéma-là, **ne vaut rien** |
| 7 | que le circuit **se vérifie à chaque fiche** (P6) |

**Tant que la forme n'est pas remplie pour un cinéma, ce cinéma n'a pas de critère de circuit.** On ne le supplée ni par le §5, ni par le §8, ni par analogie : on signale et on ne rattache pas (§4.5). Le §8 clause 5 énonce déjà cette borne pour lui-même — « cette clause est bornée au cas français ».

Référentiels établis : **États-Unis** (§5, §7.1, §7.3) et **France** (§8). Manquants : tous les autres, dont l'**Italie** (§11), l'URSS, la Chine, le Royaume-Uni, l'Espagne, l'Allemagne et le Mexique — soit, à ce jour, quarante pays sur quarante-deux (`JURISPRUDENCE.md` §4.5).

---

# 8. `CINEMA INDEPENDANT FRANCAIS`

C'est une `categorie` : son critère est donc le circuit de production et de distribution (§5). Faute de studio intégré depuis les années 1930, ce circuit ne se lit pas comme aux États-Unis, et les clauses suivantes disent comment.

**1. Le circuit dominant français, nommé.** Il se reconnaît à deux marques, et **l'une suffit** :

- un **apport de diffuseur** au financement — préachat ou coproduction d'une chaîne ;
- une **sortie nationale ordinaire** — distribution par un acteur intégré (Gaumont, Pathé, UGC, StudioCanal et les distributeurs de même échelle) ou un nombre de copies de l'ordre de la centaine.

**Le soutien public n'est pas un apport de diffuseur.** Avance sur recettes, soutien automatique, aides régionales, GREC, SOFICA : aucun n'écarte de la catégorie. Cette production est indépendante des diffuseurs, non de l'État.

**2. Le critère est la conjonction, jamais un seul terme.** Budget bas **et** sortie limitée. Ni le budget seul — un film pauvre sorti à deux cents copies relève du circuit dominant —, ni la sortie seule — un film préacheté sorti à trente copies aussi. Ni la société du cinéaste, ni la qualité du financier (P3, §5).

**3. Le marqueur change avec l'époque, le critère non.** Trois lectures successives de la même conjonction :

| Fenêtre | Comment la conjonction se lit |
|---|---|
| 1955–1968 | 16 mm, salles du réseau art et essai naissant, films non sortis |
| 1969–1990 | GREC, autoproduction, sorties de quelques salles, films restés inexploités |
| depuis 1991 | absence de diffuseur au financement, sortie de cinq à quarante copies chez un distributeur indépendant |

Le seuil de copies est un **indice, jamais un couperet** : c'est une convention professionnelle de 1991 appliquée en arrière, et elle ne vaut pas contre la conjonction.

**4. Le centre de gravité décide seul, et il commande la période.** Trois cas, trois fiches :

| Centre de gravité | Fiche |
|---|---|
| œuvre **entièrement** en circuit parallèle | catégorie de plein droit, et **aucune période** (P1, comme `CINEMA D'ANIMATION` en §7.3) |
| centre parallèle, incursions dans le circuit dominant | catégorie + `CINEMA FRANCAIS MODERNE` |
| centre dominant, passage parallèle substantiel, répété et délibéré | catégorie + période, **jamais la catégorie seule** |

**5. La frontière avec les catégories de circuit voisines : la sortie commerciale.** `CINEMA EXPERIMENTAL` et `CINEMA MILITANT` sont eux aussi des catégories de circuit. Une œuvre qui n'a **jamais** connu d'exploitation en salle commerciale — coopérative, galerie, ciné-club, projection militante — relève d'elles **seules**. Une œuvre qui connaît une sortie commerciale à budget bas et à faible nombre de copies relève de la présente catégorie, **en plus** d'elles si le circuit antérieur est établi. Une carrière peut ainsi traverser deux circuits parallèles successifs et porter les deux étiquettes. **Cette clause est bornée au cas français** : l'étendre aux autres circuits indépendants est une décision à prendre à part.

**6. Ce qui ne vaut pas.** Fonder une société, un festival, un fonds ou une association. Être distribué par une filiale spécialisée. Avoir fait peu d'entrées. Et surtout **une réputation d'auteur** : P3 s'applique avec une vigilance particulière ici, « indépendant » étant en français un mot d'éloge autant qu'un fait de production.

**7. Le circuit se vérifie à chaque fiche** (P6). Le bloc `DIAGONALE` a été rattaché sur l'économie de Diagonale, ce qui ne dit rien de la carrière de chacun hors de Diagonale.

**Ce que la chronologie ne peut pas faire.** Une fiche ne se complète pas en égrenant les phases d'une carrière (P1). Une succession de phases est un **résultat** possible, jamais une méthode — voir le cas GARREL dans `JURISPRUDENCE.md` §1, où la lecture chronologique a masqué trente ans de circuit dominant.

---

# 9. Questions closes

Tranchées, avec leurs mesures consignées dans `JURISPRUDENCE.md`. Ne pas les rouvrir sans élément neuf, et l'élément requis est indiqué.

| Question | Décision | Pour rouvrir, exhiber | Mesure dans `JURISPRUDENCE.md` |
|---|---|---|---|
| Couper la fenêtre médiane en 1967 | non | des carrières que cette borne sépare | §3.1 |
| Employer « post-classique » | non | un auteur qui lui donne ces bornes-là | §3.1 |
| Renommer la fenêtre médiane | non | un terme couvrant 1961–1974 et rien d'autre | §3.1 |
| Seuil de durée pour la seconde période | retiré | une bande vide vérifiée sur toutes les fiches | §3.3 |
| Clause de motif pour la seconde période | retirée | — | §3.3 |
| Ouvrir `CINEMA INDEPENDANT FRANCAIS` en 1959 | non, 1955 | un événement français daté du circuit parallèle, côté sortie, entre 1943 et 1955 | §3.4 |
| Scinder cette catégorie en deux fenêtres de marqueur | non | — | §3.4 |

---

# 10. Entorses nommées

Toute dérogation à une règle ci-dessus se consigne ici, nommément et avec sa raison. Une entorse ne fait pas jurisprudence : ne pas l'étendre à un autre cinéaste sans décision explicite.

**Queue de carrière — OLMI et TAVIANI, `CINEMA ITALIEN CONTEMPORAIN`.** Décision de décembre 2026. Des films postérieurs à la borne de 1981 et sans notoriété propre ont été tenus pour une queue de carrière : la seconde période italienne a été refusée aux autres vétérans de l'âge d'or — MONICELLI, RISI Dino, ROSI, COMENCINI Luigi, FERRERI, WERTMULLER, CAVANI — et accordée à ces deux fiches seules, au titre de *La Nuit de San Lorenzo* et de *César doit mourir* pour les TAVIANI, de *La Légende du saint buveur* pour OLMI.

**Pourquoi c'est une entorse et non une règle.** Le test de position dans l'arc, « queue » comprise, figure au registre des clauses retirées (`JURISPRUDENCE.md` §5) : il n'y subsiste que comme filtre de maturité, au choix entre fenêtres éligibles, **et là seulement**. En faire un terme de l'éligibilité le réécrit. Le raisonnement retire en outre **sur du silence**, ce que le retrait de la clause de motif condamne nommément (§3.3), et P7 maintient la notoriété hors du calcul — point mesuré sur le groupe de 1975 (§4.3).

**Portée : ces deux fiches, et aucune autre.** Ne pas l'étendre sans décision explicite.

**Pour en faire une règle**, il faudrait satisfaire la condition du §9 : exhiber une bande vide vérifiée sur l'ensemble des fiches, EDWARDS compris. Elle ne l'a pas été.

---

# 11. Référentiel italien — à établir

L'Italie porte cinq périodes et plus de cent trente rattachements, et **n'a aucun référentiel de circuit**. Les rattachements italiens reposent donc sur le §5, c'est-à-dire sur une industrie que l'Italie n'a pas connue : elle n'a jamais eu de réalisateurs sous contrat de studio, sa production étant conduite film par film par des producteurs — Ponti, De Laurentiis, Cristaldi, Titanus, Lux —, et son financement passe depuis les années 1950 par la coproduction de traité avec la France, qu'aucune clause de ce fichier ne sait traiter.

**Tant que les sept clauses du §7.5 ne sont pas remplies ici, aucune fiche italienne ne se rattache ni ne se retire sur un critère de circuit.** Le §4.5 s'applique : on signale. Les faits déjà relevés fiche par fiche sont consignés dans `JURISPRUDENCE.md` §4.5 ; ce sont des faits, non un critère.

## 11.1 Questions ouvertes sur les bornes

Aucune borne italienne ne repose sur un événement daté, là où les fenêtres hollywoodiennes citent le terminus de Bordwell, Staiger et Thompson et *Les Dents de la mer* (§7.1).

| Point | Ce qu'il faut établir |
|---|---|
| `CINEMA MUET ITALIEN` 1896-1929 et `CINEMA ITALIEN SOUS LE FASCISME` 1922-1943 | elles **se chevauchent de huit ans**, et six fiches portent les deux. Un axe `periode` doit partitionner : décider laquelle est un régime de production, et ce que devient l'autre |
| 1944 | aucune période ne le couvre. `NEOREALISME` étant un `mouvement`, il ne périodise pas et ne comble pas |
| **1953-1959** | aucune période, alors que ce sont les années d'expansion de l'industrie. La loi Andreotti de 1949 est le candidat le plus sérieux comme borne d'un régime d'après-guerre |
| `AGE D'OR DU CINEMA ITALIEN` 1960-1980 | nom **évaluatif**, ce que P3 proscrit. À renommer par son régime, et à ancrer sur un événement |
| 1981 | borne sans événement cité. Piste à vérifier, non établie : la télévision privée devenue financier structurel — Canale 5 en 1980, loi Mammì en 1990 |

## 11.2 Conséquence sur les fiches

Trente carrières italiennes postérieures à 1981 dépendent de ces réponses. Un rattachement prononcé avant que le référentiel n'existe reste **révisable** sans que P4 y fasse obstacle : la charge de la preuve pèse contre le retrait d'un rattachement **fondé**, non contre la révision d'un rattachement pris faute de critère.
