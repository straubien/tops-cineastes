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

- **Trois axes, trois critères, et c'est voulu.** Les `periode` se décident au **régime de production**, départagé au besoin par les trois dimensions ci-dessus. Les `categorie` se décident au **circuit** de production et de distribution, avec la règle du passage substantiel, répété et délibéré. Les `mouvement`, `groupe` et `collectif` se décident à l'**appartenance effective au réseau** — qui a travaillé avec qui. Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.

- **Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.** Si le centre de gravité est dans le courant, celui-ci est un rattachement de plein droit. S'il est ailleurs, un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste : sinon la fiche le juge au lieu de le décrire.

- **Une filmographie d'un seul film a quand même un centre de gravité.** La clause des « un ou deux titres isolés » ne vaut que pour le cas où le centre de gravité est **ailleurs**. Quand toute l'œuvre tient dans un ou deux films, ces films *sont* le centre de gravité, et le rattachement est de plein droit. Une filmographie mince n'est pas une filmographie sans appartenance : ne laisser sans courant que ce qui est réellement indécidable, jamais ce qui est seulement bref.

### Axe `periode` : le régime de production

- **Pour un courant de type `periode`, c'est le régime de production qui décide, pas la date.** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; et avoir tourné pendant la fenêtre ne suffit pas non plus. La question est : **la pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Le critère joue dans les deux sens, et trois configurations reviennent :
  - débuter dans la fenêtre **hors du circuit dominant** — en circuit parallèle, à budget bas et sortie limitée — ne rattache pas à cette période : ces films relèvent d'une catégorie. Le financement film par film d'un producteur indépendant distribué par le circuit dominant n'en sort pas : il appartient à la période de sa fenêtre ;
  - traverser la borne **sous contrat, avec la même équipe et la même méthode**, c'est poursuivre le régime antérieur : le rattachement reste à la période antérieure, même si les films postérieurs sont nombreux ;
  - passer d'une formation en studio au **financement film par film**, aux tournages en extérieurs et à la liberté gagnée sur la censure, c'est changer de régime : le double rattachement est alors fondé.

- **Le double rattachement suppose deux centres de gravité, pas seulement une borne traversée.** Une frontière de régime à l'intérieur de la carrière en établit deux de la façon la plus nette, mais ce n'est pas la seule voie : deux phases de maturité substantielles, séparées par la borne et constituées l'une et l'autre dans le circuit dominant, suffisent même quand la pratique du cinéaste n'a pas changé. Ce qu'il faut écarter, c'est le double obtenu par la seule traversée de la borne.

- **Le décompte d'une phase ne retient que les films du circuit dominant réalisés en propre.** Avant de juger si une série fait une phase ou un prélude, en retirer trois choses : les films de circuit parallèle, qui relèvent d'une catégorie et non d'une période ; les films où le cinéaste remplace quelqu'un sur un projet qui n'est pas le sien ; et les titres qui figurent à la filmographie à un autre titre que la réalisation. Ce tri est ce qui sépare des filmographies voisines en apparence : une dizaine de films dans la fenêtre fonde une phase, deux font un prélude, et l'écart ne se voit qu'une fois le décompte fait.

- **Quand le régime ne tranche pas, trois dimensions le départagent.** Le **nombre** de films dans chaque fenêtre ; leur **position dans l'arc** de la carrière — prélude, formation, maturité, queue — et non leur valeur, qui serait un jugement ; et la **génération**, que l'année de naissance donne objectivement. Prise seule, chaque dimension produit des faux positifs : appartenir à la génération d'une fenêtre n'y rattache pas un cinéaste dont toute la maturité est postérieure. La part de la filmographie tombant dans la fenêtre est un indicateur utile, jamais un seuil. Ces trois dimensions sont **subordonnées au régime** : elles arbitrent, elles ne décident pas.

- **Une queue de carrière n'ancre pas dans une période, une phase médiane oui.** À volume comparable, deux filmographies peuvent compter le même nombre de films dans une fenêtre sans s'y rattacher de la même façon. Si le cinéaste cesse de tourner à l'intérieur de la fenêtre, ses films y sont la fin de son parcours et la période antérieure garde seule le rattachement. S'il poursuit au-delà, la même série constitue une phase médiane et justifie un second rattachement. Le critère porte sur la place de la série dans le parcours, jamais sur la valeur des films, et il ne prime pas sur un volume important.

- **Un prélude n'ancre pas davantage qu'une queue.** Des films de formation réalisés sous un régime ne rattachent à sa période que s'ils y forment une phase de la carrière, et pas seulement son apprentissage. Si toute la maturité du cinéaste relève du régime suivant, la série de formation ne fonde pas de rattachement à la période antérieure, même tournée sous contrat.

- **Pour une période ouverte, le test de la queue se lit contre l'arc de la carrière, non contre la fenêtre.** Une période sans borne de fermeture est par construction celle où tout cinéaste mort a cessé de tourner : appliquée à la lettre, la règle de la queue l'en viderait. La question devient alors si la série postérieure constitue une phase distincte de la carrière ou l'épuisement d'une forme fixée avant la borne.

- **Quand aucune période ne couvre le régime d'un cinéaste, signaler le manque au lieu de rattacher par la date.** Des bornes contiguës laissent des angles morts : un régime qui se prolonge au-delà de la fermeture de sa période n'a plus de rattachement disponible, et un mode de production précoce qui anticipe la période suivante n'en a pas encore. Un rattachement pris faute de mieux décrit des dates et non un régime : le signaler comme tel plutôt que le présenter comme fondé. Troisième cas : un circuit parallèle là où les périodes disponibles ne périodisent qu'un régime de studio — le cinéaste n'a alors **aucune période**, et c'est la forme de la table, non une lacune de saisie.

- **Une période se gagne par une phase, pas par une majorité.** Le rattachement à une période ne suppose pas que les films tournés sous son régime soient majoritaires dans la filmographie : il suffit qu'ils forment une phase de la carrière — substantielle, répétée et délibérée, ni un ou deux titres isolés, ni une queue. Le cas se présente surtout quand le circuit dominant coexiste avec des circuits parallèles ou spécialisés : un cinéaste qui alterne les deux reçoit la période **et** la catégorie, chacune décrivant sa phase, au lieu qu'un décompte tranche entre elles. Pour ce test, les mini-majors comptent dans le circuit dominant au même titre que les majors.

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

**Circuits**

- **Poverty Row** (Monogram, PRC, Lippert et équivalents) : circuit parallèle, donc catégorie indépendante, sous réserve d'un passage substantiel. **Republic** n'en relève pas : c'est une mini-major de l'ère classique, du circuit dominant.
- **Exploitation** : la catégorie suit la définition d'Eric Schaefer pour l'exploitation classique (1919–1959 : road-show, colportage, films à scandale), puis les circuits de drive-in, de grindhouse et de vidéo. Une série B de studio ou de Poverty Row n'en relève pas.
- **Cannon (1979–1989)** : mini-major, donc circuit dominant. Ses films comptent pour la période et ne donnent pas la catégorie d'exploitation. La Cannon d'avant 1979 et ses héritières des années 1990 (21st Century Film, Pathé-Cannon) se jugent au cas par cas.
- **Productions britanniques financées par les majors (« Hollywood, England », vers 1955–1975)** : circuit dominant hollywoodien. Elles comptent pour la période hollywoodienne de leur fenêtre. La convention ne vaut que pour les films financés par une major dès la production : un film financé par des capitaux britanniques (Rank, EMI, British Lion) et seulement distribué par une major aux États-Unis reste britannique.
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

- **KUBRICK, Stanley — `CINEMA HOLLYWOODIEN POST-CLASSIQUE` seul.** Son régime ne change jamais : cinéaste-producteur, financement film par film, distribution par une major, de 1956 à 1999. Il n'a donc qu'un centre de gravité, et c'est celui que nomme la période post-classique — adoptée avant l'ouverture de sa fenêtre, ce qui est le deuxième angle mort décrit plus haut. Sur ses cinq films tombant dans la fenêtre classique, le décompte n'en retient que deux, *The Killing* et *Paths of Glory* : *Fear and Desire* et *Killer's Kiss* relèvent du circuit parallèle, et *Spartacus* est un remplacement sur un projet qui n'est pas le sien. Deux films font un prélude, pas une phase. Ses quatre films postérieurs à 1975 appliquent la méthode fixée avant la borne : épuisement d'une forme et non phase distincte, donc pas de période contemporaine. Le rattachement est fondé, mais il laisse neuf films sur treize hors fenêtre — c'est la forme de la table, et non une lacune de saisie.

- **KRAMER, Stanley — double rattachement sans frontière de régime propre à sa carrière.** Sa méthode reste la même de 1955 à 1973 : producteur-réalisateur, distribution United Artists. Le double tient néanmoins par les deux centres de gravité, ses séries étant des phases de maturité de cinq et huit films réalisés en propre dans le circuit dominant (*The Defiant Ones*, *On the Beach*, *Inherit the Wind* ; *Judgment at Nuremberg*, *Guess Who's Coming to Dinner*). À comparer avec Kubrick : même régime constant, mais cinq films contre deux dans la fenêtre classique une fois le décompte fait. C'est le décompte, non le régime, qui sépare les deux fiches.

- **MANN, Delbert — double rattachement pris faute de mieux, régimes inversés.** Son premier centre (Hecht-Lancaster et UA, *Marty*, budget bas, extérieurs new-yorkais) est un régime post-classique tombant dans la fenêtre classique ; son second (comédies Universal et MGM, 1961-1968) est ce que sa carrière compte de plus proche du studio classique, dans la fenêtre post-classique. Le double est juste sur les dates et faux sur les régimes : il décrit des dates et est consigné comme tel. S'ajoute que l'essentiel de son œuvre après 1968 est télévisuelle, et qu'aucun courant ne la couvre.

### Entorses nommées

Chaque entorse à une règle ci-dessus est consignée ici, nommément et avec sa raison. Elle ne fait pas jurisprudence : ne pas l'étendre à un autre cinéaste sans décision explicite.

Aucune entorse n'est en vigueur à ce jour. Celle qui visait KRAMER, Stanley a été levée : la règle des deux centres de gravité la rend inutile, et il figure désormais parmi les cas nommés.
