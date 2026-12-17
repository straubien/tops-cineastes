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

- **Trois axes, trois critères, et c'est voulu.** Les `periode` se décident au **régime de production**, départagé au besoin par le décompte, par la position de la série dans la carrière et, en dernier recours, par la génération. Les `categorie` se décident au **circuit** de production et de distribution, avec la règle du passage substantiel, répété et délibéré. Les `mouvement`, `groupe` et `collectif` se décident à l'**appartenance effective au réseau** — qui a travaillé avec qui. Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.

- **Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.** Si le centre de gravité est dans le courant, celui-ci est un rattachement de plein droit. S'il est ailleurs, un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste : sinon la fiche le juge au lieu de le décrire.

- **Une filmographie d'un seul film a quand même un centre de gravité.** La clause des « un ou deux titres isolés » ne vaut que pour le cas où le centre de gravité est **ailleurs**. Quand toute l'œuvre tient dans un ou deux films, ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance : ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

### Axe `periode` : le régime de production

Cinq questions, dans cet ordre : qu'est-ce qui décide, que compte-t-on, où la série tombe-t-elle dans la carrière, combien de périodes en résultent, et que faire quand aucune ne convient.

**1. Ce qui décide : le régime, pas la date.** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; et avoir tourné pendant la fenêtre ne suffit pas non plus. La question est : **la pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Le critère joue dans les deux sens, et trois configurations reviennent :

- débuter dans la fenêtre **hors du circuit dominant** — en circuit parallèle, à budget bas et sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie. Le financement film par film d'un producteur indépendant distribué par le circuit dominant n'en sort pas : il appartient à la période de sa fenêtre ;
- traverser la borne **sous contrat, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux ;
- passer d'une formation en studio au **financement film par film**, aux tournages en extérieurs et à la liberté gagnée sur la censure, c'est changer de régime : le double rattachement est alors fondé.

**2. Ce qu'on compte, et à quelle aune.** Le décompte ne retient que les films du **circuit dominant réalisés en propre**. En retirer quatre choses avant de juger : les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ; les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ; les titres qui figurent à la filmographie à un autre titre que la réalisation ; les téléfilms. Ce tri est ce qui sépare des filmographies voisines en apparence, et l'écart ne se voit qu'une fois fait.

Le seuil, ensuite, **se lit contre la longueur de la fenêtre et contre la cadence du cinéaste, jamais dans l'absolu**. Les périodes n'ont pas la même amplitude — quarante-quatre ans pour `CINEMA HOLLYWOODIEN CLASSIQUE`, six pour `HOLLYWOOD DE LA TRANSITION`, huit pour `HOLLYWOOD DES CONGLOMERATS`, ouverte pour `CINEMA HOLLYWOODIEN CONTEMPORAIN` — et un décompte calibré sur une fenêtre large n'a aucun sens sur une fenêtre courte : dix films en six ans ne se rencontrent presque jamais. Rapporter donc la série à la part de la fenêtre qu'elle occupe et à la cadence propre du cinéaste, qu'on lit sur l'ensemble de sa filmographie. Trois ou quatre films dans une fenêtre de six à huit ans valent la dizaine d'une fenêtre large, dès lors qu'ils correspondent à son rythme ordinaire. Ce rapport est ce qui sépare KUBRICK de LUCAS : deux films dans une fenêtre courte font une phase chez le premier, dont c'est la cadence sur toute la carrière, et un prélude chez le second, dont toute la maturité est postérieure. **Mais la cadence n'est un argument que si elle est constante.** La lire sur l'ensemble de la filmographie, c'est aussi vérifier qu'elle ne varie pas : quand elle s'effondre en fin de parcours, le débit observé pendant le ralentissement n'est pas un rythme ordinaire mais le symptôme du ralentissement lui-même, et une fenêtre qui l'attrape attrape une queue et non une phase. La série se juge alors à sa position dans l'arc, question de la section suivante, et le décompte ne décide plus rien. C'est ce qui sépare KUBRICK de HITCHCOCK : deux films par fenêtre est le rythme de Kubrick pendant quarante-six ans et en pleine maturité, là où les deux films de Hitchcock chez les conglomérats ne sont « sa cadence » que si l'on prend pour cadence celle de son extinction. La part de la filmographie tombant dans la fenêtre reste un indicateur utile, jamais un seuil.

**3. Où la série tombe dans la carrière.** À volume égal, une même série ne vaut pas la même chose selon sa position dans l'arc — prélude, formation, maturité, queue. C'est la position qui compte, jamais la valeur des films, qui serait un jugement.

- **Une queue n'ancre pas, une phase médiane oui.** Si le cinéaste cesse de tourner à l'intérieur de la fenêtre, ses films y sont la fin de son parcours et la période antérieure garde seule le rattachement. S'il poursuit au-delà, la même série est une phase médiane et justifie un second rattachement. Ce critère ne prime pas sur un volume important.
- **Un prélude n'ancre pas davantage.** Des films de formation ne rattachent à la période de leur régime que s'ils y forment une phase, et pas seulement un apprentissage. Si toute la maturité relève du régime suivant, la série de formation ne fonde pas de rattachement, même tournée sous contrat.
- **Dans une période ouverte, le test de la queue se lit contre l'arc, non contre la fenêtre.** Une période sans borne de fermeture est par construction celle où tout cinéaste mort a cessé de tourner : appliquée à la lettre, la règle de la queue l'en viderait. La question devient si la série postérieure constitue une phase distincte ou l'épuisement d'une forme fixée avant la borne.

En dernier recours seulement, quand le régime, le décompte et la position laissent le cas indécis, la **génération** départage, que l'année de naissance donne objectivement. Prise seule elle produit des faux positifs : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute la maturité est postérieure. Elle arbitre, elle ne décide pas.

**4. Combien de périodes.** Le double rattachement suppose **deux centres de gravité, pas seulement une borne traversée**. Une frontière de régime à l'intérieur de la carrière en établit deux de la façon la plus nette, mais ce n'est pas la seule voie : deux phases de maturité substantielles, séparées par la borne et constituées l'une et l'autre dans le circuit dominant, suffisent même quand la pratique n'a pas changé. Ce qu'il faut écarter, c'est le double obtenu par la seule traversée.

Une période **se gagne par une phase, pas par une majorité** : il n'est pas requis que les films tournés sous son régime soient majoritaires dans la filmographie. Le cas se présente surtout quand le circuit dominant coexiste avec des circuits parallèles ou spécialisés : un cinéaste qui alterne les deux reçoit la période **et** la catégorie, chacune décrivant sa phase, au lieu qu'un décompte tranche entre elles. Pour ce test, les mini-majors comptent dans le circuit dominant au même titre que les majors.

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

- **Un rattachement qui met hors période les films par lesquels un cinéaste est connu doit être suspecté avant d'être retenu.** Non que la notoriété soit un critère — elle ne l'est pas — mais l'écart signale presque toujours que le régime a été mal spécifié en amont.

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

- **KUBRICK, Stanley — `HOLLYWOOD DE LA TRANSITION`, `HOLLYWOOD DES CONGLOMERATS`, `CINEMA HOLLYWOODIEN CONTEMPORAIN`.** Son régime ne change jamais : cinéaste-producteur, financement film par film, distribution par une major, de 1956 à 1999. Un régime constant qui traverse deux bornes reçoit les périodes qu'il traverse, dès lors que la série de chaque fenêtre correspond à sa cadence : deux films par fenêtre est son rythme ordinaire sur treize films en quarante-six ans, et c'est donc une phase et non un prélude — *Lolita* et *Docteur Folamour* d'un côté, *2001* et *Orange mécanique* de l'autre, puis *Barry Lyndon*, *Shining*, *Full Metal Jacket* et *Eyes Wide Shut* dans la période ouverte. Restent hors période ses cinq films de 1953 à 1960 : le décompte n'en retiendrait que deux, *The Killing* et *Paths of Glory*, *Fear and Desire* et *Killer's Kiss* relevant du circuit parallèle et *Spartacus* étant un remplacement sur un projet qui n'est pas le sien. Ces deux films appliquent déjà le régime de la transition dans la fenêtre classique : c'est le premier angle mort nommé, pas une lacune de saisie. **Point ouvert** : si deux films suffisent à fonder une phase dans les fenêtres courtes au nom de la cadence, le même raisonnement plaide pour `CINEMA HOLLYWOODIEN CLASSIQUE`. La fiche ne le lui donne pas, au motif que la fenêtre classique est large et que deux films y sont un prélude quelle que soit la cadence. À rouvrir si la règle du seuil relatif est étendue.

- **HITCHCOCK, Alfred — une seule période après la fenêtre classique.** Son centre de gravité est dans `CINEMA HOLLYWOODIEN CLASSIQUE` : vingt-cinq films de *Rebecca* à *Psychose*. `HOLLYWOOD DE LA TRANSITION` est donc chez lui un passage substantiel et non un second centre, mais un passage fondé : trois films Universal — *Les Oiseaux*, *Pas de printemps pour Marnie*, *Le Rideau déchiré* — dans un régime qui a changé, puisqu'il quitte Paramount pour Universal en cédant Shamley Productions à MCA contre un contrat et des actions, et qu'il passe d'un écran à l'autre, sa série télévisée courant jusqu'en 1965. Au-delà, aucune période : *L'Étau* (1969), *Frenzy* (1972) et *Complot de famille* (1976) forment une queue continue que les bornes de 1967 et de 1975 traversent sans la couper, et on ne peut pas tenir 1976 pour l'épuisement d'une forme fixée avant la borne et 1969-1972 pour une phase. À comparer avec KUBRICK : deux films par fenêtre y font une phase parce que la cadence est constante, ici une queue parce qu'elle s'effondre. Les trois derniers films restent donc sans rattachement, et c'est le résultat voulu, non une lacune de saisie.

- **KRAMER, Stanley — trois périodes, sans frontière de régime propre à sa carrière.** Sa méthode reste la même de 1955 à 1973 : producteur-réalisateur, distribution United Artists. Le triple tient par trois phases de maturité constituées dans le circuit dominant, que les bornes de 1960 et de 1966 séparent : *The Defiant Ones*, *On the Beach* et *Inherit the Wind* dans la fenêtre classique ; *Judgment at Nuremberg*, *It's a Mad, Mad, Mad, Mad World* et *Ship of Fools* dans la transition ; *Guess Who's Coming to Dinner*, *The Secret of Santa Vittoria*, *R.P.M.*, *Bless the Beasts and Children* et *Oklahoma Crude* chez les conglomérats. À comparer avec KUBRICK : même régime constant, même triple rattachement, mais obtenu par le volume là où Kubrick l'obtient par la cadence.

- **MANN, Delbert — trois périodes, dont une prise faute de mieux.** Son premier centre (Hecht-Lancaster et UA, *Marty*, 1955, budget bas, extérieurs new-yorkais) est un régime de transition tombant dans la fenêtre classique : premier angle mort nommé, et seul rattachement de la fiche à décrire des dates plutôt qu'un régime. Son deuxième centre, les comédies Universal et MGM de 1961 à 1966, est ce que sa carrière compte de plus proche du studio classique, et il tombe désormais dans une période qui décrit exactement ce régime — studios encore aux mains du métier, Code en vigueur, montage film par film. Le paradoxe des « régimes inversés » consigné avant décembre 2026 ne vaut donc plus que pour la première moitié de la fiche. S'ajoute que l'essentiel de son œuvre après 1968 est télévisuelle, et qu'aucun courant ne la couvre.

- **PENN, Arthur — la période et le mouvement s'ouvrent au même film.** Sa phase de transition (*Miracle en Alabama*, *Mickey One*, *La Poursuite impitoyable*) précède *Bonnie and Clyde* (1967), qui ouvre à la fois son rattachement aux conglomérats et son appartenance au `NOUVEL HOLLYWOOD`. Les deux courants portent donc la même date d'entrée sans faire doublon : l'un nomme le régime dans lequel le film a été produit, l'autre la cohorte qui s'en est saisie. Sert de patron pour tout membre du mouvement doté d'une phase antérieure à 1967.

### Entorses nommées

Toute dérogation à une règle ci-dessus se consigne ici, nommément et avec sa raison. Une entorse ne fait pas jurisprudence : ne pas l'étendre à un autre cinéaste sans décision explicite. Elle peut être levée quand une règle générale la rend inutile — ce fut le cas de KRAMER, Stanley, qui figure désormais parmi les cas nommés.

Aucune entorse n'est en vigueur à ce jour.
