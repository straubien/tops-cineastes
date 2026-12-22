# Préférences de travail

- Ne jamais créer de nouvelle branche git, ni committer, ni pousser de commits, sauf demande explicite de l'utilisateur dans la conversation en cours.
- Pour toute modification de fichier demandée, ne pas toucher aux fichiers du repo : fournir les fichiers corrigés en téléchargement (via l'outil d'envoi de fichier) afin que l'utilisateur les remplace lui-même dans son repo.

# Conventions de données (Supabase)

## Table `cineastes`

- **`courant`, `courant2`, `courant3`, `courant4`** : ordre **chronologique**, suivant le déroulé de la carrière. Aucune hiérarchie d'importance : `courant` est le premier courant auquel le cinéaste a appartenu, pas son courant principal.
- **`pays`, `pays2`** : **pays de carrière**, dans l'ordre chronologique. Même règle. Ces champs alimentent les drapeaux du site.

Ne jamais réordonner ces champs pour « remonter » un courant ou un pays jugé plus significatif : la position ne dit rien d'autre que l'antériorité.

# Rattachement d'un cinéaste à un courant

Ces règles valent pour tous les courants, quels que soient le pays et l'époque : elles portent sur des formes de carrière et des modes de production, jamais sur un cinéma national en particulier.

**Ordre de lecture.** Déterminer l'axe du courant, car c'est lui qui désigne le critère ; appliquer le critère de cet axe ; n'arbitrer qu'en dernier recours. Les vérifications de la dernière section valent pour tous les axes.

## L'axe désigne le critère

| Axe | Critère |
|---|---|
| `periode` | le **régime de production**, établi par décompte |
| `categorie` | le **circuit** de production et de distribution |
| `mouvement`, `groupe`, `collectif` | l'**appartenance effective au réseau** — qui a travaillé avec qui |

Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.

**Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.** Sur `categorie`, `mouvement`, `groupe` et `collectif`, il décide seul. Sur `periode`, il intervient en second : le décompte établit quelles fenêtres sont **éligibles**, le centre de gravité **choisit** parmi elles, au plus deux par pays.

- Centre de gravité **dans** le courant : rattachement de plein droit.
- Centre de gravité **ailleurs** : un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste.

**Une œuvre d'un ou deux films a quand même un centre de gravité** : ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance. Ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

## Axe `periode` : le régime de production

Les périodes **partitionnent l'œuvre, mais ne caractérisent pas toutes le cinéaste**. Le décompte répond à « y a-t-il assez ici » et désigne les fenêtres éligibles ; le centre de gravité répond à « est-ce là qu'il est ce qu'il est » et choisit parmi elles. Le premier temps est mécanique, le second non.

Une fiche n'a donc pas à énumérer les fenêtres traversées : un ensemble de périodes qui se déduit des dates n'apprend rien, la ligne de dates affichée sous le nom le disant déjà.

### 1. Ce qui décide : le régime, pas la date

**La pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; avoir tourné pendant la fenêtre ne suffit pas non plus. C'est la seule question que le décompte ne tranche pas : elle se lit aux sources.

- **Débuter dans la fenêtre hors du circuit dominant** — budget bas, sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie. Le financement film par film d'un producteur indépendant distribué par le circuit dominant n'en sort pas : il appartient à la période de sa fenêtre.
- **Traverser la borne sous contrat, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux. À condition que le régime poursuivi soit **celui que la fenêtre antérieure périodise** : la clause ne vaut pas pour un studio demeuré hors de la structure que cette fenêtre décrit.
- **Passer d'une formation en studio au financement film par film**, aux tournages en extérieurs et à la liberté gagnée sur la censure, c'est changer de régime : le double rattachement est fondé.

**La fin d'un contrat n'est pas en soi un changement de régime.** Ce qui la suit doit être une production d'une autre nature : il faut que le cinéaste finance ou produise lui-même, ou que l'échelle et le mode de tournage changent. Qui, son contrat échu, continue d'être engagé film par film sur des productions de studio a changé d'employeur, non de pratique.

**Le sens de la conversion importe, sa date non.** Une rupture antérieure à la borne n'écarte pas de la fenêtre : elle signifie que le cinéaste y est entré **déjà converti**, et ce sont alors les films de la fenêtre, tous postérieurs à la conversion, qui décident. Ne jamais confondre la date de la rupture avec le côté de la rupture où tombent les films comptés.

### 2. Ce qu'on compte

Le décompte ne retient que les films du **circuit dominant réalisés en propre**. En retirer quatre choses avant de juger :

- les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ;
- les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ;
- les titres figurant à la filmographie à un autre titre que la réalisation ;
- les téléfilms.

**Les courts métrages comptent**, dès lors qu'ils passent le même tri. Les écarter reviendrait à juger du format, ce que le critère industriel interdit.

Ce tri se refait **à chaque fiche**, sur la filmographie : la base ne le conserve pas. Il n'a lieu d'être que pour les carrières qui traversent une borne. Conséquence à tenir fermement : **un rattachement déjà saisi ne fait jamais autorité sur un cas voisin**, puisque rien n'indique sur quoi il a été établi.

### 3. Le seuil

Pour chaque fenêtre : le volume `n` de films qualifiants qui y tombent, l'écart médian `g` entre les films **sur toute la filmographie**, la longueur `L` de la fenêtre, et l'attendu `E = L / g`. Pour une période **ouverte**, `L` se compte de la borne d'ouverture à aujourd'hui, et non jusqu'au dernier film.

Le rattachement est fondé si l'une des trois branches est satisfaite :

- **`n ≥ 3`** — plancher absolu, quelle que soit la fenêtre ;
- **`n = 2` et `2 ≥ 0,8 × E`** — deux films suffisent quand deux films sont exactement ce que ce cinéaste-là produit sur une fenêtre de cette longueur ;
- **la fenêtre contient toute l'œuvre qualifiante**.

Le seuil ne se lit jamais dans l'absolu : `E` croît avec `L`, donc deux films pèsent dans une fenêtre courte et ne pèsent pas dans une large. La cadence invoquée est celle de **toute** la carrière, puisque `g` se calcule sur l'ensemble.

En dernier recours seulement, si les trois branches laissent le cas indécis, la **génération** départage, que l'année de naissance donne objectivement. Elle arbitre, elle ne décide pas : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute l'œuvre est ailleurs.

### 4. Combien de périodes : deux au maximum par pays

**Deux périodes par pays ne demandent aucun motif particulier.** Le décompte dit quelles fenêtres sont éligibles ; il ne dit pas lesquelles vont sur la fiche. Une fiche porte **au plus deux périodes par pays**, sans exception.

Le plafond se prend **pays par pays**, sur le `pays` du courant et non sur la carrière entière. Un cinéaste qui a travaillé dans deux cinémas peut donc porter quatre périodes, deux de chaque côté : quatre étiquettes réparties sur deux pays disent « carrière britannique, puis carrière américaine », là où quatre étiquettes d'un seul pays ne diraient que la durée.

Le passage d'un cinéma à un autre n'ouvre pas une seconde période dans le même pays : il ouvre un **second compte**.

Quand plus de deux fenêtres sont éligibles pour un même pays, le choix se fait en deux temps, et l'ordre importe :

- **la maturité filtre.** Délimiter l'œuvre mûre en écartant l'apprentissage et l'extinction terminale. Ce filtre ne peut que **retrancher aux deux extrémités**, jamais réordonner ce qu'il y a entre, et il demande une raison documentée : une rupture de statut ou de studio, ou le consensus de la littérature sur l'entrée en œuvre. Sans raison de cette sorte, on ne retranche rien.
- **le volume décide.** Dans l'œuvre ainsi délimitée, la fenêtre éligible qui compte le plus de films qualifiants emporte la période.

Les deux périodes retenues pour un pays **n'ont pas à être contiguës**.

**Au-delà de deux dans un même pays, on ne rattache pas : on signale et on analyse.** Une fiche qui réclame une troisième période pour un seul cinéma signale presque toujours autre chose — un angle mort de la table, une périodisation nationale trop découpée, ou un régime mal spécifié en amont. Ajouter l'étiquette masque le problème ; le signaler le garde visible.

Une période **se gagne par une série suffisante, pas par une majorité** : il n'est pas requis que les films tournés sous son régime soient majoritaires dans la filmographie. Un cinéaste qui alterne circuit dominant et circuit parallèle reçoit la période **et** la catégorie, chacune décrivant sa part. Ne pas confondre avec le volume ci-dessus, qui compare les fenêtres entre elles sur les seuls films qualifiants.

### 5. Quand aucune période ne convient

Signaler le manque au lieu de rattacher par la date. Un rattachement pris faute de mieux décrit des dates et non un régime. Trois cas : un régime qui se prolonge au-delà de la fermeture de sa période ; un mode de production précoce qui anticipe la période suivante ; un circuit parallèle là où les périodes disponibles ne périodisent qu'un régime de studio — le cinéaste n'a alors **aucune période**, et c'est la forme de la table, non une lacune de saisie.

Angles morts identifiés : voir `JURISPRUDENCE.md`.

## Axe `categorie` : le circuit de production et de distribution

- **Quand le financement et la distribution relèvent de circuits différents, c'est l'échelle et le mode de sortie qui tranchent.** Un film financé hors des majors mais distribué par l'une d'elles à budget de studio et en sortie large relève du circuit de cette major. Le negative pickup, la prévente internationale, la mini-major et la filiale spécialisée sont les instruments ordinaires du circuit dominant. Le circuit parallèle se reconnaît à la conjonction d'un **budget bas** et d'une **sortie limitée ou d'une acquisition en festival** — jamais à la seule identité du financier.
- **Une société de production détenue par le cinéaste n'est pas en soi de l'indépendance.** Quand le financement et la distribution viennent d'un acteur dominant, le circuit est celui de cet acteur, quelle que soit l'enseigne au générique. Un rôle institutionnel ne vaut pas davantage : fonder une structure, un festival ou un fonds concerne les films des autres. Le critère porte sur les films que le cinéaste a lui-même réalisés.
- **Une catégorie définie par les filiales spécialisées ne s'étend pas aux mini-majors.** Elle couvre les films que les filiales « art et essai » des majors — et les sociétés indépendantes pendant qu'une major les détient — financent ou coproduisent. Les mini-majors produisent pour le marché de masse : circuit dominant, donc période. Un film produit hors de ces structures et seulement acquis en festival par une filiale reste du circuit parallèle.

## Axes `mouvement`, `groupe`, `collectif` : l'appartenance au réseau

- **Un précurseur n'est pas un membre.** Préparer un mouvement n'y fait pas entrer : les cinéastes dont la littérature établit la filiation en amont relèvent de sa généalogie, et la généalogie ne s'enregistre pas comme une appartenance.
- **Corollaire** : un `mouvement` dont les bornes reprennent une périodisation consacrée se décide à ce **canon** plutôt qu'au réseau, puisque sa date d'ouverture est déjà celle d'un film fondateur désigné par la littérature. Toute entorse au critère du réseau doit rester nommée comme telle, courant par courant.

## Vérifications valables sur tous les axes

- **Le courant qualifie une personne, pas un film.** Un film peut appartenir au cycle sans que son réalisateur appartienne au courant. Toujours vérifier qui a produit et distribué, pas seulement qui a signé.
- Le critère est **industriel et biographique, jamais évaluatif** : il ne sert pas à départager les auteurs des artisans.
- **Vérifier le type de source, pas seulement son nombre.** Plusieurs notices encyclopédiques concordantes peuvent recopier une même affirmation non sourcée. Une trace documentaire unique — registre, catalogue d'archive, presse d'époque, entretien contemporain — prime sur la répétition tertiaire. Vérifier aussi le **type de crédit** : un titre peut figurer à une filmographie au titre du scénario, de la production ou de l'interprétation.
- **Une liste d'« identification » n'est pas une liste de membres.** Les ouvrages de référence présentent souvent un courant en l'identifiant à une poignée de réalisateurs. Cette forme mêle à dessein ceux qui l'ont préparé et ceux qui en ont été : elle dit à quoi la période fait penser, pas qui en était. Elle ne décide donc d'aucun rattachement, ni pour ni contre.
- **La description d'un courant ne sert jamais à répondre.** Quelle que soit la question — rattacher un cinéaste, déterminer l'axe, vérifier une borne, dresser une liste —, les champs `description_fr` et `description_en` n'entrent pas dans le raisonnement. Ce sont des textes de présentation écrits pour le visiteur : ils racontent une histoire, nomment des studios, des films et parfois des cinéastes, et le font à titre d'illustration. Ils ne sont ni une source ni un critère, et un nom qui s'y trouve relève exactement de la « liste d'identification » du point précédent — il ne vaut ni pour ni contre. Ce qui définit un courant, ce sont les champs qui le délimitent : `type`, qui donne l'axe et donc le critère, puis `pays`, `annee_debut` et `annee_fin`. Ce qui y rattache un cinéaste, ce sont les règles ci-dessus appliquées aux sources.
- **Ne pas proposer de nom en l'absence de consensus académique.** Quand ce critère entre en conflit avec la cohérence interne d'une catégorie large, signaler le conflit au lieu de trancher seul.
- **La notoriété est une alarme, jamais un terme du calcul.** Qu'un rattachement mette hors période les films par lesquels un cinéaste est connu doit faire **rouvrir le décompte**. Mais l'alarme ne se répare qu'en corrigeant le décompte, jamais en ajoutant la célébrité d'un titre aux raisons du rattachement. Un argument de la forme « c'est pourtant son film le plus connu » est toujours à refaire autrement, ou à abandonner.
- **La charge de la preuve est du côté du retrait.** Un rattachement que le décompte déclare éligible ne tombe que sur une preuve **positive** que les films de la fenêtre sont des produits de l'ancien régime : un contrat nommé, une continuité de studio et d'équipe établie aux sources. Le silence des sources ne retire rien.
- **Le silence d'une seule source n'est pas une preuve.** Avant tout retrait, vérifier ailleurs que l'encyclopédie généraliste : elle n'enregistre pas les financements ni les contrats, et son mutisme est une lacune de dépouillement, non un fait.

# Conventions nommées

## Les trois périodes hollywoodiennes

Elles se succèdent sans trou ni chevauchement :

| Courant | Bornes | Régime |
|---|---|---|
| `CINEMA HOLLYWOODIEN CLASSIQUE` | 1917–1960 | l'oligopole intégré |
| `CINEMA HOLLYWOODIEN DE LA TRANSITION` | 1961–1974 | de l'oligopole dissous à la veille de la sortie saturée |
| `CINEMA HOLLYWOODIEN CONTEMPORAIN` | depuis 1975 | la sortie saturée |

Les deux bornes sont celles d'événements datés : le terminus de Bordwell, Staiger et Thompson pour la première, *Les Dents de la mer* pour la seconde.

## Circuits

- **Poverty Row** (Monogram, PRC, Lippert et équivalents) : circuit parallèle, donc catégorie indépendante, sous réserve d'un passage substantiel. **Republic** n'en relève pas : mini-major de l'ère classique, circuit dominant.
- **Exploitation** : la catégorie suit la définition d'Eric Schaefer pour l'exploitation classique (1919–1959 : road-show, colportage, films à scandale), puis les circuits de drive-in, de grindhouse et de vidéo. Une série B de studio ou de Poverty Row n'en relève pas.
- **Cannon (1979–1989)** : mini-major, donc circuit dominant. Ses films comptent pour la période et ne donnent pas la catégorie d'exploitation. La Cannon d'avant 1979 et ses héritières des années 1990 se jugent au cas par cas.
- **Productions britanniques financées par les majors (« Hollywood, England », vers 1955–1975)** : circuit dominant hollywoodien, comptant pour la période hollywoodienne de leur fenêtre. **La convention ne vaut que pour les films financés par une major dès la production** : un film financé par des capitaux britanniques (Rank, EMI, British Lion) et seulement distribué par une major aux États-Unis reste britannique.
- **Distributeurs indépendants des années 1970–1990** (New Line avant 1994, Lions Gate avant 2000, Vestron, Hemdale, Avco Embassy, New World…) : au cas par cas, selon l'échelle de sortie.
- **A24, Neon et distributeurs comparables** : indépendants, pas mini-majors. Leurs films à budget bas relèvent du circuit parallèle.
- **Labels de genre des filiales** (Dimension chez Miramax, Screen Gems chez Sony, Rogue chez Universal…) : marché de masse, sorties larges, donc circuit dominant — non la catégorie des filiales art et essai.
- **Plateformes** (Netflix, Amazon, Apple, Hulu…) : grandes productions originales en circuit dominant, acquisitions de festival en circuit parallèle.
- **Animation de studio** : un réalisateur d'animation pour une major reçoit la période du circuit dominant **en plus** de la catégorie d'animation — **sauf si toute son œuvre est animée**. Une filmographie qui ne compte aucun film en prises de vues réelles porte `CINEMA D'ANIMATION` et **aucune période**. La raison vaut partout ailleurs : une période ne se gagne que si elle apprend quelque chose que la catégorie ne dit pas déjà. Dans une carrière mixte, elle dit que l'autre part de l'œuvre s'est faite en prises de vues réelles, sous le régime de sa fenêtre ; dans une œuvre entièrement animée, elle ne dit plus que des dates — et une étiquette qui se déduit des dates n'apprend rien, la ligne affichée sous le nom la donnant déjà. Le cas est celui de la troisième situation de « Quand aucune période ne convient » : l'absence de période est ici la forme de la table, non une lacune de saisie.
- **Catégorie qui précise un circuit** : elle s'ajoute à la catégorie plus large au lieu de la remplacer. Ainsi `RACE FILMS` va avec `CINEMA INDEPENDANT AMERICAIN`, comme un mouvement né dans un circuit (`MUMBLECORE`) n'exclut pas la catégorie de ce circuit.

## Les deux périodes françaises

`CINEMA FRANCAIS CLASSIQUE` (1930–1958) et `CINEMA FRANCAIS MODERNE` (depuis 1959) se succèdent sans trou ni chevauchement et couvrent à elles deux toute la carrière française d'après le muet. `CINEMA FRANCAIS CONTEMPORAIN` (1985 →) a été supprimée : la France ne compte donc plus que deux fenêtres, et le plafond de deux périodes par pays y est satisfait sans écrêtage. `CINEMA INDEPENDANT FRANCAIS` ouvre quatre ans avant la fenêtre moderne, en 1955 : le chevauchement avec la fin de la fenêtre classique est voulu, une catégorie traversant les bornes de période par construction.

## Le cinéma indépendant français

`CINEMA INDEPENDANT FRANCAIS` est une `categorie` : son critère est donc le circuit de production et de distribution. Faute de studio intégré depuis les années 1930, ce circuit ne se lit pas comme aux États-Unis, et les clauses suivantes disent comment.

**1. Le circuit dominant français, nommé.** Il se reconnaît à deux marques, et **l'une suffit** :

- un **apport de diffuseur** au financement — préachat ou coproduction d'une chaîne ;
- une **sortie nationale ordinaire** — distribution par un acteur intégré (Gaumont, Pathé, UGC, StudioCanal et les distributeurs de même échelle) ou un nombre de copies de l'ordre de la centaine.

**Le soutien public n'est pas un apport de diffuseur.** Avance sur recettes, soutien automatique, aides régionales, GREC, SOFICA : aucun n'écarte de la catégorie. Cette production est indépendante des diffuseurs, non de l'État.

**2. Le critère est la conjonction, jamais un seul terme.** Budget bas **et** sortie limitée. Ni le budget seul — un film pauvre sorti à deux cents copies relève du circuit dominant —, ni la sortie seule — un film préacheté sorti à trente copies aussi. Ni la société du cinéaste, ni la qualité du financier, conformément à la règle générale de l'axe.

**3. Le marqueur change avec l'époque, le critère non.** Trois lectures successives de la même conjonction :

| Fenêtre | Comment la conjonction se lit |
|---|---|
| 1955–1968 | 16 mm, salles du réseau art et essai naissant, films non sortis |
| 1969–1990 | GREC, autoproduction, sorties de quelques salles, films restés inexploités |
| depuis 1991 | absence de diffuseur au financement, sortie de cinq à quarante copies chez un distributeur indépendant |

Le seuil de copies est un **indice, jamais un couperet** : c'est une convention professionnelle de 1991 appliquée en arrière, et elle ne vaut pas contre la conjonction.

**4. Le centre de gravité décide seul, et il commande la période.** Trois cas, trois fiches :

- **œuvre entièrement en circuit parallèle** : catégorie de plein droit, et **aucune période**. C'est la raison du `CINEMA D'ANIMATION` — une période ne se gagne que si elle apprend quelque chose que la catégorie ne dit pas déjà ; ici elle ne dirait que des dates, la ligne affichée sous le nom les donnant déjà.
- **centre parallèle, incursions dans le circuit dominant** : catégorie + `CINEMA FRANCAIS MODERNE`.
- **centre dominant, passage parallèle substantiel**, répété et délibéré : catégorie + période, **jamais la catégorie seule**.

**5. La frontière avec les catégories de circuit voisines : la sortie commerciale.** `CINEMA EXPERIMENTAL` et `CINEMA MILITANT` sont eux aussi des catégories de circuit. Une œuvre qui n'a **jamais** connu d'exploitation en salle commerciale — coopérative, galerie, ciné-club, projection militante — relève d'elles **seules**. Une œuvre qui connaît une sortie commerciale à budget bas et à faible nombre de copies relève de la présente catégorie, **en plus** d'elles si le circuit antérieur est établi. Une carrière peut ainsi traverser deux circuits parallèles successifs et porter les deux étiquettes. **Cette clause est bornée au cas français** : l'étendre aux autres circuits indépendants est une décision à prendre à part.

**6. Ce qui ne vaut pas.** Fonder une société, un festival, un fonds ou une association : cela concerne les films des autres. Être distribué par une filiale spécialisée. Avoir fait peu d'entrées. Et surtout **une réputation d'auteur** : le critère est industriel et biographique, jamais évaluatif, et cette catégorie y est particulièrement exposée, « indépendant » étant en français un mot d'éloge autant qu'un fait de production.

**7. Le circuit se vérifie à chaque fiche.** La base ne conserve pas la vérification, comme elle ne conserve pas le décompte de l'axe `periode`. **Un rattachement déjà saisi ne fait donc jamais autorité sur un cas voisin** : le bloc `DIAGONALE` a été rattaché sur l'économie de Diagonale, ce qui ne dit rien de la carrière de chacun hors de Diagonale.

**Ce que la chronologie ne peut pas faire.** Une fiche ne se complète pas en égrenant les phases d'une carrière : `rang` dit déjà la chronologie, et une étiquette caractérise au lieu d'énumérer. Une succession de phases est un **résultat** possible, jamais une méthode — voir le cas GARREL dans `JURISPRUDENCE.md`, où la lecture chronologique a masqué trente ans de circuit dominant.

## Canons

- **`NOUVEL HOLLYWOOD`** : seul le noyau qui fait consensus dans la littérature est retenu (Elsaesser, Horwath et King, *The Last Great American Picture Show* ; Biskind ; BFI). Les précurseurs (Peckinpah, Siegel, Aldrich) n'en sont pas membres, pas plus que les membres disputés (Forman, Milius, Beatty, Fonda, Nicholson). Ce qui établit une appartenance dans ce canon est un **traitement suivi** dans la littérature, non une mention en présentation.

# Questions closes

Tranchées, avec leurs mesures consignées dans `JURISPRUDENCE.md`. Ne pas les rouvrir sans élément neuf, et l'élément requis est indiqué.

| Question | Décision | Pour rouvrir, exhiber |
|---|---|---|
| Couper la fenêtre médiane en 1967 | non | des carrières que cette borne sépare |
| Employer « post-classique » | non | un auteur qui lui donne ces bornes-là |
| Renommer la fenêtre médiane | non | un terme couvrant 1961–1974 et rien d'autre |
| Seuil de durée pour la seconde période | retiré | une bande vide vérifiée sur toutes les fiches |
| Clause de motif pour la seconde période | retirée | — |
| Ouvrir `CINEMA INDEPENDANT FRANCAIS` en 1959 | non, 1955 | un événement français daté du circuit parallèle, côté sortie, entre 1943 et 1955 |
| Scinder cette catégorie en deux fenêtres de marqueur | non | — |

# Entorses nommées

Toute dérogation à une règle ci-dessus se consigne ici, nommément et avec sa raison. Une entorse ne fait pas jurisprudence : ne pas l'étendre à un autre cinéaste sans décision explicite.

**Aucune entorse n'est en vigueur à ce jour.**
