// Conduit le visiteur de hommages.html à la section Hommages du site.
//
// Dans un fichier à part : la règle de sécurité de la page (script-src 'self')
// refuse tout script écrit dans le HTML. « replace » et non « href » : le bouton
// Retour ramène ainsi à Facebook, sans repasser par cette page.
location.replace('index.html#hommages');
