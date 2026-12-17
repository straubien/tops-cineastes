# Préférences de travail

- Ne jamais créer de nouvelle branche git, ni committer, ni pousser de commits, sauf demande explicite de l'utilisateur dans la conversation en cours.
- Pour toute modification de fichier demandée, ne pas toucher aux fichiers du repo : fournir les fichiers corrigés en téléchargement (via l'outil d'envoi de fichier) afin que l'utilisateur les remplace lui-même dans son repo.

# Conventions de données (Supabase)

## Table `cineastes`

- **`courant`, `courant2`, `courant3`, `courant4`** : l'ordre est **chronologique** et suit le déroulé de la carrière du cinéaste. Il ne traduit **aucune hiérarchie d'importance**. `courant` est le premier courant auquel le cinéaste a appartenu, pas son courant principal.

- **`pays`, `pays2`** : il s'agit des **pays de carrière**, dans l'**ordre chronologique**. Même règle : l'ordre ne traduit aucune hiérarchie d'importance. Ces champs alimentent les drapeaux affichés sur le site.

Ne jamais réordonner ces champs pour « remonter » un courant ou un pays jugé plus significatif : la position ne veut rien dire d'autre que l'antériorité.

## Rattachement d'un cinéaste à un courant

Ces règles valent pour tous les courants, quels que soient le pays et l'époque : elles portent sur des formes de carrière et des modes de production, jamais sur un cinéma national en particulier.

**Ordre de lecture.** Déterminer d'abord l'axe du courant, car c'est lui qui désigne le critère ; appliquer ensuite le critère de cet axe ; n'arbitrer qu'en dernier recours. Les vérifications de la dernière section valent pour tous les axes.

### Par où commencer : l'axe désigne le critère

- **Trois axes, trois critères, et c'est voulu.** Les `periode` se décident au **régime de production**, puis au **décompte** selon le seuil de l'axe, et, en dernier recours seulement, par la génération. Les `categorie` se décident au **circuit** de production et de distribution, avec la règle du passage substantiel, répété et délibéré. Les `mouvement`, `groupe` et `collectif` se décident à l'**appartenance effective au réseau** — qui a travaillé avec qui. Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.

- **Sur les axes `categorie`, `mouvement`, `groupe` et `collectif`, le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.** Il ne vaut pas pour l'axe `periode`, qui partitionne la carrière entière et se décide au décompte. Si le centre de gravité est dans le courant, celui-ci est un rattachement de plein droit. S'il est ailleurs, un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste : sinon la fiche le juge au lieu de le décrire.

- **Une filmographie d'un seul film a quand même un centre de gravité.** Mêmes axes : l'axe `periode` a sa propre clause, troisième branche de son seuil. La clause des « un ou deux titres isolés » ne vaut que pour le cas où le centre de gravité est **ailleurs**. Quand toute l'œuvre tient dans un ou deux films, ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance : ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

### Axe `periode` : le régime de production, établi par décompte

Les périodes **partitionnent** : tout cinéaste a l'intégralité de son œuvre répartie entre leurs fenêtres, il n'y a pas de dehors. La question n'est donc jamais « le centre de gravité est-il ici » — notion qui appartient aux deux autres axes — mais **y a-t-il assez ici**. C'est une question de décompte, et elle se tranche par le décompte, non par appréciation.

Quatre questions, dans cet ordre : qu'est-ce qui décide, que compte-t-on, à quel seuil, et que faire quand aucune période ne convient.

**1. Ce qui décide : le régime, pas la date.** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; et avoir tourné pendant la fenêtre ne suffit pas non plus. La question est : **la pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Le critère joue dans les deux sens, et trois configurations reviennent :

- débuter dans la fenêtre **hors du circuit dominant** — en circuit parallèle, à budget bas et sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie. Le financement film par film d'un producteur indépendant distribué par le circuit dominant n'en sort pas : il appartient à la période de sa fenêtre ;
- traverser la borne **sous contrat, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux ;
- passer d'une formation en studio au **financement film par film**, aux tournages en extérieurs et à la liberté gagnée sur la censure, c'est changer de régime : le double rattachement est alors fondé.

Cette question est la seule que le décompte ne sait pas trancher : elle se lit aux sources. Les trois suivantes sont mécaniques.

**2. Ce qu'on compte, et où on l'écrit.** Le décompte ne retient que les films du **circuit dominant réalisés en propre**. En retirer quatre choses avant de juger : les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ; les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ; les titres qui figurent à la filmographie à un autre titre que la réalisation ; les téléfilms. Ce tri est ce qui sépare des filmographies voisines en apparence, et l'écart ne se voit qu'une fois fait. Ce qu'il laisse est une liste d'**années**, et c'est d'elle seule que dépend la suite.

Ce tri se refait à chaque fiche, sur la filmographie : la base ne le conserve pas. Il n'a lieu d'être que pour les carrières qui **traversent une borne** — une carrière entièrement contenue dans une fenêtre ne pose aucune question. Conséquence à tenir fermement : **un rattachement déjà saisi ne fait jamais autorité sur un cas voisin**, puisque rien n'indique sur quoi il a été établi. Seuls les cas nommés plus bas, qui portent leurs chiffres, servent de référence ; pour tout le reste, on recompte.

**3. Le seuil.** Des années ainsi retenues se tirent, pour chaque fenêtre : le volume `n` de films qualifiants qui y tombent, l'écart médian `g` entre les films **sur toute la filmographie**, la longueur `L` de la fenêtre, et l'attendu `E = L / g` — le nombre de films que la cadence propre du cinéaste produit sur une durée pareille. Pour une période **ouverte**, `L` se compte de la borne d'ouverture à aujourd'hui, et non jusqu'au dernier film du cinéaste : une période sans fermeture est longue par construction, `E` y est donc élevé, et seule la première branche peut y jouer. C'est ce qui écarte les fins de carrière de deux titres sans qu'on ait à en juger.

Le rattachement est fondé si l'une des trois branches est satisfaite :

- **`n ≥ 3`** — plancher absolu, quelle que soit la fenêtre ;
- **`n = 2` et `2 ≥ 0,8 × E`** — deux films suffisent quand deux films sont exactement ce que ce cinéaste-là produit sur une fenêtre de cette longueur ;
- **la fenêtre contient toute l'œuvre qualifiante** — une filmographie mince n'est pas une filmographie sans appartenance : ne laisser sans période que ce qui est réellement indécidable, jamais ce qui est seulement bref.

Trois conséquences, qui sont le motif de cette forme :

- **Le seuil ne se lit jamais dans l'absolu.** Les fenêtres n'ont pas la même amplitude — quarante-quatre ans pour `CINEMA HOLLYWOODIEN CLASSIQUE`, six pour `HOLLYWOOD DE LA TRANSITION`, huit pour `HOLLYWOOD DES CONGLOMERATS`, ouverte pour `CINEMA HOLLYWOODIEN CONTEMPORAIN`. Comme `E` croît avec `L`, deux films pèsent dans une fenêtre courte et ne pèsent pas dans une large, sans qu'on ait à le décréter.
- **La cadence invoquée est celle de toute la carrière**, puisque `g` se calcule sur l'ensemble. Un cinéaste dont le débit s'éteint en fin de parcours a un `g` petit, donc un `E` élevé : la fenêtre qui attrape son ralentissement ne lui vaut rien. C'est ce qui sépare KUBRICK de HITCHCOCK, et il n'y a plus à en décider cas par cas.
- **Les tests de position dans l'arc deviennent inutiles.** Prélude, queue, phase médiane, et le traitement particulier de la queue en période ouverte : c'étaient des approximations d'un décompte dont on ne disposait pas. Sur l'ensemble des cas nommés ci-dessous, aucun ne les réclame une fois `n`, `g` et `E` connus. Ils ont été retirés à ce titre en décembre 2026, non parce qu'ils étaient faux. Les réintroduire demande d'exhiber un cas que les trois branches tranchent mal.

En dernier recours seulement, si les trois branches laissent le cas indécis, la **génération** départage, que l'année de naissance donne objectivement. Elle arbitre, elle ne décide pas : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute l'œuvre est ailleurs.

**4. Combien de périodes.** Les branches s'appliquent fenêtre par fenêtre, et un cinéaste reçoit **toutes** les périodes qu'elles lui donnent. Une frontière de régime à l'intérieur de la carrière en établit plusieurs de la façon la plus nette, mais ce n'est pas la seule voie : deux séries suffisantes séparées par une borne valent double rattachement même quand la pratique n'a pas changé. Ce qu'il faut écarter, c'est le double obtenu par la seule traversée, qu'aucune branche ne fonde.

Une période **se gagne par une série suffisante, pas par une majorité** : il n'est pas requis que les films tournés sous son régime soient majoritaires dans la filmographie. Le cas se présente surtout quand le circuit dominant coexiste avec des circuits parallèles ou spécialisés : un cinéaste qui alterne les deux reçoit la période **et** la catégorie, chacune décrivant sa part, au lieu qu'un décompte tranche entre elles. Pour ce test, les mini-majors comptent dans le circuit dominant au même titre que les majors.

**5. Quand aucune période ne convient, signaler le manque au lieu de rattacher par la date.** Des bornes contiguës laissent des angles morts : un régime qui se prolonge au-delà de la fermeture de sa période n'a plus de rattachement disponible, et un mode de production précoce qui anticipe la période suivante n'en a pas encore. Un rattachement pris faute de mieux décrit des dates et non un régime : le signaler comme tel plutôt que le présenter comme fondé. Troisième cas : un circuit parallèle là où les périodes disponibles ne périodisent qu'un régime de studio — le cinéaste n'a alors **aucune période**, et c'est la forme de la table, non une lacune de saisie. Deux angles morts sont identifiés nommément : voir « Angles morts nommés ».

### Axe `categorie` : le circuit de production et de distribution

- **Quand le financement et la distribution relèvent de circuits différents, c'est l'échelle et le mode de sortie qui tranchent.** Un film financé hors des majors mais distribué par l'une d'elles à budget de studio et en sortie large relève du circuit de cette major : le negative pickup, la prévente internationale, la mini-major et la filiale spécialisée sont les instruments ordinaires du circuit dominant, non des circuits parallèles. Le circuit parallèle se reconnaît à la conjonction d'un budget bas et d'une sortie limitée ou d'une acquisition en festival — jamais à la seule identité du financier.

- **Une société de production détenue par le cinéaste n'est pas en soi de l'indépendance.** Quand le financement et la distribution viennent d'un acteur dominant du secteur, le circuit est celui de cet acteur, quelle que soit l'enseigne au générique : pas de rattachement à une catégorie définie par un circuit parallèle. Un rôle institutionnel ne vaut pas davantage — fonder une structure, un festival ou un fonds concerne les films des autres. Le critère porte sur le circuit des films que le cinéaste a lui-même réalisés.

- **Une catégorie définie par les filiales spécialisées ne s'étend pas aux mini-majors.** Quand une catégorie décrit le circuit des filiales « art et essai » détenues par les majors, elle couvre les films que ces filiales — et les sociétés indépendantes pendant qu'une major les détient — financent ou coproduisent. Les mini-majors, qui produisent pour le marché de masse, relèvent du circuit dominant et comptent pour la période, non pour cette catégorie. Un film produit hors de ces structures et seulement acquis en festival par une filiale reste du circuit parallèle.

### Axes `mouvement`, `groupe`, `collectif` : l'appartenance au réseau

- **Un précurseur n'est pas un membre.** Préparer un mouvement n'y fait pas entrer : les cinéastes dont la littérature établit la filiation en amont relèvent de sa généalogie, et la généalogie ne s'enregistre pas comme une appartenance. Corollaire : un `mouvement` dont les bornes reprennent une périodisation consacrée se décide à ce **canon** plutôt qu'au réseau, puisque sa date d'ouverture est déjà celle d'un film fondateur désigné par la littérature. Toute entorse au critère du réseau doit rester nommée comme telle, courant par courant.

### Vérifications valables sur tous les axes

- **Le courant qualifie une personne, pas un film.** Un film peut appartenir au cycle sans que son réalisateur appartienne au courant. Toujours vérifier qui a produit et distribué, pas seulement qui a signé.

- Le critère est **industriel et biographique, jamais évaluatif** : il ne sert pas à départager les auteurs des artisans.

- Vérifier le type de source, pas seulement son nombre : plusieurs notices encyclopédiques concordantes peuvent recopier une même affirmation non sourcée. Une trace documentaire unique — registre, catalogue d'archive, presse d'époque, entretien contemporain — prime sur la répétition tertiaire. Vérifier aussi le **type de crédit** et pas seulement la date : un titre peut figurer dans une filmographie au titre du scénario, de la production ou de l'interprétation, et une date ne dit pas à quel titre on y figure.

- Ne pas proposer de nom en l'absence de consensus académique. Quand ce critère entre en conflit avec la cohérence interne d'une catégorie large — typiquement son bas de tableau, là où les rattachements sont les plus minces — signaler le conflit au lieu de trancher seul.

- **La notoriété est une alarme, jamais un terme du calcul.** Qu'un rattachement mette hors période les films par lesquels un cinéaste est connu doit faire **rouvrir le décompte** : l'écart signale presque toujours que le régime ou le circuit a été mal spécifié en amont. Mais l'alarme ne se répare qu'en corrigeant le décompte, jamais en ajoutant la célébrité d'un titre aux raisons du rattachement. Dès qu'elle entre dans la décision, la table se met à classer les cinéastes, ce que tout le reste de ces règles interdit. Un argument de la forme « c'est pourtant son film le plus connu » est donc toujours à refaire autrement, ou à abandonner.

### Conventions nommées

Ces conventions appliquent les règles ci-dessus à des structures et à des courants nommément. Contrairement aux entorses, elles valent pour tous les cinéastes concernés.

**Périodes**

- **Les quatre périodes hollywoodiennes** se succèdent sans trou ni chevauchement : `CINEMA HOLLYWOODIEN CLASSIQUE` (1917–1960, l'oligopole intégré), `HOLLYWOOD DE LA TRANSITION` (1961–1966, l'oligopole dissous mais les studios encore aux mains du métier, le Code en vigueur, la superproduction à places réservées), `HOLLYWOOD DES CONGLOMERATS` (1967–1974, les firmes rachetées par des groupes extérieurs, la classification par âge, le krach des roadshows), `CINEMA HOLLYWOODIEN CONTEMPORAIN` (depuis 1975, la sortie saturée). Les bornes sont celles d'événements datés : le terminus de Bordwell, Staiger et Thompson pour la première ; les rachats de Paramount par Gulf+Western (1966), d'United Artists par Transamerica (1967) et de Warner par Seven Arts (1967), avec le Code vidé la même année que le premier, pour la deuxième ; *Les Dents de la mer* pour la troisième.

- **Ne pas réintroduire « post-classique ».** L'étiquette a été retirée en décembre 2026. Le terme existe dans la littérature, mais Barry Langford, qui lui consacre le seul ouvrage de ce titre (*Post-Classical Hollywood*, 2010), l'applique à **tout l'après-1945**, soit l'ensemble des trois dernières périodes ci-dessus ; et Bordwell et Thompson lui consacrent un livre entier pour le récuser (*The Way Hollywood Tells It*, 2006), préférant « hyperclassique ». Employer ce terme pour une fenêtre de quatorze ans revenait à user d'un mot réel dans une acception que personne ne lui donne. Les noms actuels désignent le régime, ce que le critère de l'axe `periode` réclame.

**Angles morts nommés**

- **Un régime de transition dans la fenêtre classique.** Le financement film par film d'un cinéaste-producteur distribué par une major existe avant 1961 : c'est le régime de `HOLLYWOOD DE LA TRANSITION` apparu tôt. Il n'a pas de période à lui, et les films concernés restent dans la fenêtre classique. Concerne KUBRICK (1956–1960), MANN, Delbert (*Marty*, 1955) et HITCHCOCK (*Psychose*, 1960 : Shamley finance, Hitchcock renonce à son cachet contre la propriété du négatif, l'équipe est celle de sa série télévisée, le noir et blanc est une économie, et Paramount se borne à distribuer). Signaler, ne pas rattacher par la date.

- **Le cinéma britannique de 1956 à 1968.** `CINEMA BRITANNIQUE CLASSIQUE` ferme en 1955 et `CINEMA BRITANNIQUE CONTEMPORAIN` ouvre en 1969 : treize ans sans période disponible. Plusieurs cinéastes rattachés aux périodes hollywoodiennes par la convention « Hollywood, England » y laissent leurs films britanniques des années 1950 et 1960 — GREEN Guy, HAMILTON Guy, CHAFFEY Don notamment. C'est la forme de la table ; la combler suppose une décision sur la périodisation britannique, pas une saisie.

**Circuits**

- **Poverty Row** (Monogram, PRC, Lippert et équivalents) : circuit parallèle, donc catégorie indépendante, sous réserve d'un passage substantiel. **Republic** n'en relève pas : c'est une mini-major de l'ère classique, du circuit dominant.
- **Exploitation** : la catégorie suit la définition d'Eric Schaefer pour l'exploitation classique (1919–1959 : road-show, colportage, films à scandale), puis les circuits de drive-in, de grindhouse et de vidéo. Une série B de studio ou de Poverty Row n'en relève pas.
- **Cannon (1979–1989)** : mini-major, donc circuit dominant. Ses films comptent pour la période et ne donnent pas la catégorie d'exploitation. La Cannon d'avant 1979 et ses héritières des années 1990 (21st Century Film, Pathé-Cannon) se jugent au cas par cas.
- **Productions britanniques financées par les majors (« Hollywood, England », vers 1955–1975)** : circuit dominant hollywoodien. Elles comptent pour la période hollywoodienne de leur fenêtre — `HOLLYWOOD DE LA TRANSITION` jusqu'en 1966, `HOLLYWOOD DES CONGLOMERATS` ensuite. La convention ne vaut que pour les films financés par une major dès la production : un film financé par des capitaux britanniques (Rank, EMI, British Lion) et seulement distribué par une major aux États-Unis reste britannique.
- **Distributeurs indépendants des années 1970–1990** (New Line avant 1994, Lions Gate avant 2000, Vestron, Hemdale, Avco Embassy, New World…) : au cas par cas, selon l'échelle de sortie.
- **A24, Neon et distributeurs comparables** : indépendants, pas mini-majors. Leurs films à budget bas relèvent du circuit parallèle.
- **Labels de genre des filiales** (Dimension chez Miramax, Screen Gems chez Sony, Rogue chez Universal…) : ils produisent pour le marché de masse, avec des sorties larges. Ils relèvent donc du circuit dominant (période), et non de la catégorie des filiales art et essai.
- **Plateformes** (Netflix, Amazon, Apple, Hulu…) : leurs grandes productions originales comptent comme circuit dominant, leurs acquisitions de festival comme circuit parallèle.
- **Animation de studio** : un réalisateur d'animation pour une major (Disney, Warner, Pixar, DreamWorks Animation, Illumination…) reçoit la période du circuit dominant en plus de la catégorie d'animation.
- **Catégorie qui précise un circuit** : elle s'ajoute à la catégorie plus large au lieu de la remplacer. Ainsi `RACE FILMS` va avec `CINEMA INDEPENDANT AMERICAIN`, comme un mouvement né dans un circuit (`MUMBLECORE`) n'exclut pas la catégorie de ce circuit.

**Canons**

- **`NOUVEL HOLLYWOOD`** : seul le noyau qui fait consensus dans la littérature est retenu (Elsaesser, Horwath et King, *The Last Great American Picture Show* ; Biskind ; BFI). Les précurseurs (Peckinpah, Siegel, Aldrich) n'en sont pas membres, pas plus que les membres disputés (Forman, Milius, Beatty, Fonda, Nicholson). Schrader non plus : son appartenance tient à ses scénarios, alors que ses films comme réalisateur sont postérieurs au cœur de la période.

**Cas nommés**

Ces cas ne sont pas des entorses : ils appliquent les règles ci-dessus. Ils sont consignés parce que leur résultat surprend, et pour servir de point de comparaison aux fiches voisines.

Ils forment aussi une **suite de tests** : le seuil de l'axe `periode` doit les reproduire tous. S'il en contredit un, c'est le seuil qu'on corrige — une fois, pour tous — et non le cas qu'on érige en exception. Un cas nommé nouveau n'ajoute donc pas une règle : il vérifie celles qui existent. C'est à cette condition que cette section cesse de grossir.

- **KUBRICK, Stanley — `HOLLYWOOD DE LA TRANSITION`, `HOLLYWOOD DES CONGLOMERATS`, `CINEMA HOLLYWOODIEN CONTEMPORAIN`.** Son régime ne change jamais : cinéaste-producteur, financement film par film, distribution par une major, de 1956 à 1999. Décompte : dix films qualifiants, soit un écart médian `g` de quatre ans. Deux films dans la transition (`L`=6, `E`=1,5) et deux chez les conglomérats (`L`=8, `E`=2) passent par la deuxième branche, quatre dans la période ouverte par la première — *Lolita* et *Docteur Folamour* d'un côté, *2001* et *Orange mécanique* de l'autre, puis *Barry Lyndon*, *Shining*, *Full Metal Jacket* et *Eyes Wide Shut* dans la période ouverte. Restent hors période ses cinq films de 1953 à 1960 : le décompte n'en retiendrait que deux, *The Killing* et *Paths of Glory*, *Fear and Desire* et *Killer's Kiss* relevant du circuit parallèle et *Spartacus* étant un remplacement sur un projet qui n'est pas le sien. Ces deux films appliquent déjà le régime de la transition dans la fenêtre classique : c'est le premier angle mort nommé, pas une lacune de saisie. **Point clos en décembre 2026.** On demandait jusque-là pourquoi deux films fondent une phase dans les fenêtres courtes et non dans `CINEMA HOLLYWOODIEN CLASSIQUE`, où il en a également deux. Ce n'est plus une exception mais un calcul : `E` croît avec `L`, et la fenêtre classique fait quarante-quatre ans, d'où `E` ≈ 11. Deux films y échouent aux deux premières branches, sans qu'on ait rien à décréter.

- **HITCHCOCK, Alfred — une seule période après la fenêtre classique.** Son centre de gravité est dans `CINEMA HOLLYWOODIEN CLASSIQUE` : vingt-cinq films de *Rebecca* à *Psychose*. `HOLLYWOOD DE LA TRANSITION` est donc chez lui un passage substantiel et non un second centre, mais un passage fondé : trois films Universal — *Les Oiseaux*, *Pas de printemps pour Marnie*, *Le Rideau déchiré* — dans un régime qui a changé, puisqu'il quitte Paramount pour Universal en cédant Shamley Productions à MCA contre un contrat et des actions, et qu'il passe d'un écran à l'autre, sa série télévisée courant jusqu'en 1965. Au-delà, aucune période : *L'Étau* (1969), *Frenzy* (1972) et *Complot de famille* (1976) forment une queue continue que les bornes de 1967 et de 1975 traversent sans la couper, et on ne peut pas tenir 1976 pour l'épuisement d'une forme fixée avant la borne et 1969-1972 pour une phase. Décompte : cinquante-trois films qualifiants de 1925 à 1976, soit un écart médian d'un an. La transition passe par la première branche (`n`=3) ; les conglomérats échouent aux deux premières (`n`=2 contre `E`=8), et la période ouverte à toutes les trois (`n`=1). À comparer avec KUBRICK : deux films par fenêtre y passent parce que `g` vaut quatre ans, ici non parce qu'il en vaut un. Les trois derniers films restent donc sans rattachement, et c'est le résultat voulu, non une lacune de saisie.

- **KRAMER, Stanley — trois périodes, sans frontière de régime propre à sa carrière.** Sa méthode reste la même de 1955 à 1973 : producteur-réalisateur, distribution United Artists. Décompte : quinze films qualifiants, écart médian de deux ans. Le triple tient par la première branche, trois fois — cinq films, puis trois, puis cinq — là où la période ouverte n'en reçoit que deux et échoue : *The Defiant Ones*, *On the Beach* et *Inherit the Wind* dans la fenêtre classique ; *Judgment at Nuremberg*, *It's a Mad, Mad, Mad, Mad World* et *Ship of Fools* dans la transition ; *Guess Who's Coming to Dinner*, *The Secret of Santa Vittoria*, *R.P.M.*, *Bless the Beasts and Children* et *Oklahoma Crude* chez les conglomérats. À comparer avec KUBRICK : même régime constant, même triple rattachement, mais obtenu par la première branche là où Kubrick l'obtient par la deuxième.

- **MANN, Delbert — trois périodes, dont une prise faute de mieux.** Son premier centre (Hecht-Lancaster et UA, *Marty*, 1955, budget bas, extérieurs new-yorkais) est un régime de transition tombant dans la fenêtre classique : premier angle mort nommé, et seul rattachement de la fiche à décrire des dates plutôt qu'un régime. Son deuxième centre, les comédies Universal et MGM de 1961 à 1966, est ce que sa carrière compte de plus proche du studio classique, et il tombe désormais dans une période qui décrit exactement ce régime — studios encore aux mains du métier, Code en vigueur, montage film par film. Le paradoxe des « régimes inversés » consigné avant décembre 2026 ne vaut donc plus que pour la première moitié de la fiche. S'ajoute que l'essentiel de son œuvre après 1968 est télévisuelle, et qu'aucun courant ne la couvre.

- **LUCAS, George — point ouvert, à trancher.** La règle du seuil citait Lucas en exemple de prélude : deux films chez les conglomérats (*THX 1138*, 1971 ; *American Graffiti*, 1973) alors que toute la maturité est postérieure. Mais la table lui donne bien `HOLLYWOOD DES CONGLOMERATS`, et le seuil actuel le lui donne aussi — six films qualifiants en trente-quatre ans font un `g` d'environ sept ans, donc `E` ≈ 1,1 sur une fenêtre de huit ans, et la deuxième branche est satisfaite. Soit le rattachement est juste et l'exemple du prélude était mal choisi, soit l'inverse. À vérifier sur la filmographie avant de toucher à l'un ou à l'autre. C'est le premier cas repéré où la prose et la table divergeaient sans que personne le voie, et il a motivé à lui seul le passage au décompte consigné.

- **PENN, Arthur — la période et le mouvement s'ouvrent au même film.** Sa phase de transition (*Miracle en Alabama*, *Mickey One*, *La Poursuite impitoyable*) précède *Bonnie and Clyde* (1967), qui ouvre à la fois son rattachement aux conglomérats et son appartenance au `NOUVEL HOLLYWOOD`. Les deux courants portent donc la même date d'entrée sans faire doublon : l'un nomme le régime dans lequel le film a été produit, l'autre la cohorte qui s'en est saisie. Sert de patron pour tout membre du mouvement doté d'une phase antérieure à 1967.

### Entorses nommées

Toute dérogation à une règle ci-dessus se consigne ici, nommément et avec sa raison. Une entorse ne fait pas jurisprudence : ne pas l'étendre à un autre cinéaste sans décision explicite. Elle peut être levée quand une règle générale la rend inutile — ce fut le cas de KRAMER, Stanley, qui figure désormais parmi les cas nommés.

Aucune entorse n'est en vigueur à ce jour.
