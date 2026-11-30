# Règles de revue du projet

## Bloquant
- Toute modification qui permet de lire un titre sans abonnement actif, ou hors des pays où l'éditeur a cédé les droits.
- Lien de lecture (CDN) servi sans contrôle d'accès préalable.
- Secret, clé API ou jeton en clair dans le code.
- Statut de paiement opérateur accepté sans être "paid".

## Important
- Dates d'expiration calculées sans fuseau explicite (les abonnés sont sur plusieurs fuseaux).
- Erreur d'un appel opérateur ou CDN avalée sans log.

## Hors périmètre
- Style et formatage.
