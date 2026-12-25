// ---------------------------------------------------------------------------
//  Avant le premier affichage de l'index
//
//  Ce fichier est charge SANS « defer » dans l'en-tete d'index.html, comme
//  shared.js : il doit s'executer avant que le navigateur ne peigne quoi que
//  ce soit.
//
//  POURQUOI UN FICHIER, ET NON QUELQUES LIGNES DANS LA PAGE. C'est la qu'elles
//  etaient, et elles ne s'executaient jamais : la regle de securite de la page
//  (« script-src 'self' … ») refuse les scripts ecrits dans le HTML. Le mur
//  s'installait donc encore tuile par tuile.
//
//  Il répond à trois problèmes, et à rien d'autre :
//
//  1. LE DOUBLE MUR. style.css écrit trente-six portraits par défaut. Quand
//     ce navigateur connaît déjà la liste du back-office, ces trente-six
//     images étaient demandées, peintes, PUIS remplacées par index.js — le
//     visiteur voyait donc un mur s'installer puis se refaire. La classe
//     « tc-mur-perso » les neutralise avant le premier rendu : plus rien
//     n'est demandé pour rien, et plus rien n'est remplacé à l'écran.
//
//  2. L'ARRIVÉE EN DÉSORDRE. « tc-mur-attente » masque les tuiles ; index.js
//     les dévoile d'un seul tenant quand les images répondent.
//
//  3. L'ACCUEIL QUI REPASSE. Revenir du jeu ou de « Mon profil » montrait
//     l'écran d'accueil le temps d'un battement, avant qu'index.js ne le
//     retire. Quand il a déjà été passé, ou que l'adresse désigne une page,
//     l'en-tête du site est là dès la première image. « tc-attente-page »
//     éteint l'entrée « Index » du menu en attendant de savoir laquelle
//     allumer ; enterSite (index.js) la retire.
//
//  LE GARDE-FOU DE TROIS SECONDES N'EST PAS DÉCORATIF. Si index.js ne
//  s'exécutait pas — erreur de script, fichier non arrivé —, le mur
//  resterait noir pour toujours. Passé ce délai on dévoile, et on rend
//  leurs portraits par défaut aux tuiles qu'index.js n'a pas garnies : une
//  variable posée en style en ligne par index.js, elle, reste prioritaire,
//  donc ce retour en arrière ne défait jamais un mur déjà appliqué.
// ---------------------------------------------------------------------------
(function(){
  var racine = document.documentElement;
  racine.classList.add('tc-mur-attente');
  var cache = null;
  try { cache = localStorage.getItem('tc-splash_mur'); } catch(e){}
  if(cache && cache.length > 40) racine.classList.add('tc-mur-perso');
  setTimeout(function(){
    racine.classList.remove('tc-mur-perso');
    racine.classList.add('tc-mur-pret');
  }, 3000);

  // Memes conditions que l'entree automatique d'index.js : accueil deja passe
  // dans cet onglet, ou adresse qui designe une page (cf. tcPageDeLAdresse).
  var dejaEntre = null;
  try { dejaEntre = sessionStorage.getItem('tc-entered'); } catch(e){}
  var adresse = /^#(index|actualites|hommages|contributeurs|statistiques|mes-tops|thematiques|comparaison|profil|(profil|cineaste)\/.*)$/;
  if(dejaEntre || adresse.test(location.hash || '')){
    racine.classList.add('tc-deja-entre', 'tc-attente-page', 'tc-entre');
  }
})();
