# Préférences de travail

- Ne jamais créer de nouvelle branche git, ni committer, ni pousser de commits, sauf demande explicite de l'utilisateur dans la conversation en cours.
- Pour toute modification de fichier demandée, ne pas toucher aux fichiers du repo : fournir les fichiers corrigés en téléchargement (via l'outil d'envoi de fichier) afin que l'utilisateur les remplace lui-même dans son repo.

# Conventions de données (Supabase)

## Table `cineastes`

- **`courant`, `courant2`, `courant3`, `courant4`** : l'ordre est **chronologique** et suit le déroulé de la carrière du cinéaste. Il ne traduit **aucune hiérarchie d'importance**. `courant` est le premier courant auquel le cinéaste a appartenu, pas son courant principal.

- **`pays`, `pays2`** : il s'agit des **pays de carrière**, dans l'**ordre chronologique**. Même règle : l'ordre ne traduit aucune hiérarchie d'importance. Ces champs alimentent les drapeaux affichés sur le site.

Ne jamais réordonner ces champs pour « remonter » un courant ou un pays jugé plus significatif : la position ne veut rien dire d'autre que l'antériorité.

## Rattachement d'un cinéaste à un courant

- **Le critère d'appartenance est le centre de gravité de la carrière, pas son point de départ.** Si le centre de gravité est dans le courant, celui-ci est un rattachement de plein droit. S'il est ailleurs, un passage substantiel — répété et délibéré, pas un ou deux titres isolés — justifie un rattachement, mais jamais en tant que **seul** courant du cinéaste : sinon la fiche le juge au lieu de le décrire.

- **Pour un courant de type `periode`, c'est le régime de production qui décide, pas la date.** Un premier film tombant dans la fenêtre ne suffit pas à y rattacher quelqu'un ; un premier film antérieur ne l'en exclut pas ; et avoir tourné pendant la fenêtre ne suffit pas non plus. La question est : **la pratique du cinéaste a-t-elle changé avec le régime, ou a-t-il poursuivi la précédente dans l'époque nouvelle ?** Le critère joue dans les deux sens. Lumet et Frankenheimer débutent en 1957 mais hors du système des studios — *12 Angry Men* est une production indépendante d'Orion-Nova distribuée par United Artists — donc ils relèvent du post-classique et non du classique. Hitchcock tourne six films entre 1961 et 1976, mais sous contrat Universal, avec la même équipe et la même méthode : il fait du cinéma classique dans un monde post-classique, et reste au classique. À l'inverse Siegel, Wise et Fleischer, formés dans les unités B, passent au financement film par film, aux extérieurs et à la liberté d'après le Code : leur double rattachement est fondé.

- **Quand le régime ne tranche pas, trois dimensions le départagent.** Le **nombre** de films dans chaque fenêtre ; leur **position dans l'arc** de la carrière — prélude, formation, maturité, queue — et non leur valeur, qui serait un jugement ; et la **génération**, que l'année de naissance donne objectivement. Prise seule, chaque dimension produit des faux positifs : Richard Donner, né en 1930, appartient à la bonne génération pour 1961-1976 mais toute sa maturité est postérieure. La part de la filmographie tombant dans la fenêtre est un indicateur utile, jamais un seuil. Ces trois dimensions sont **subordonnées au régime** : elles arbitrent, elles ne décident pas.

- **Une queue de carrière n'ancre pas dans une période, une phase médiane oui.** À volume comparable, deux filmographies peuvent compter le même nombre de films dans une fenêtre sans s'y rattacher de la même façon. Si le cinéaste cesse de tourner à l'intérieur de la fenêtre, ses films y sont la fin de son parcours et la période antérieure garde seule le rattachement. S'il poursuit au-delà, la même série constitue une phase médiane et justifie un second rattachement. Le critère porte sur la place de la série dans le parcours, jamais sur la valeur des films, et il ne prime pas sur un volume important.

- **Trois axes, trois critères, et c'est voulu.** Les `periode` se décident au **régime de production**, départagé au besoin par les trois dimensions ci-dessus. Les `categorie` se décident au **circuit** de production et de distribution, avec la règle du passage substantiel, répété et délibéré. Les `mouvement`, `groupe` et `collectif` se décident à l'**appartenance effective au réseau** — qui a travaillé avec qui. Ces critères diffèrent à dessein : c'est ce qui fait que les trois axes disent trois choses distinctes d'une même carrière, au lieu de la répéter.




- **Le courant qualifie une personne, pas un film.** Un film peut appartenir au cycle sans que son réalisateur appartienne au courant. Toujours vérifier qui a produit et distribué, pas seulement qui a signé.

- Le critère est **industriel et biographique, jamais évaluatif** : il ne sert pas à départager les auteurs des artisans.

- Vérifier le type de source, pas seulement son nombre : plusieurs notices encyclopédiques concordantes peuvent recopier une même affirmation non sourcée. Une trace documentaire unique — registre, catalogue d'archive, presse d'époque, entretien contemporain — prime sur la répétition tertiaire.

- Ne pas proposer de nom en l'absence de consensus académique. Quand ce critère entre en conflit avec la cohérence interne d'une catégorie large (par exemple le bas de tableau du CINEMA BIS EUROPEEN), signaler le conflit au lieu de trancher seul.
