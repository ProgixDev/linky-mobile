-- La photo de chaque couleur (client 2026-12-23) : « quand on choisit une
-- couleur, afficher la photo de cette couleur ».
--
-- Un objet { "Noire": "https://…/photo2.jpg", … } : la couleur telle que le
-- vendeur l'a saisie, vers l'URL d'UNE des photos de l'annonce.
--
-- POURQUOI SUR products ET PAS SUR product_variants : la photo appartient a la
-- COULEUR, pas a la combinaison (la 41 noire et la 44 noire montrent la meme
-- chaussure). Et product_variants s'ecrit par replace_product_variants, une
-- fonction de stock qu'on ne retouche pas pour une affaire d'affichage.
--
-- Une URL plutot qu'un indice : le vendeur peut reordonner ou retirer ses
-- photos ; une URL disparue est simplement ignoree a la lecture (get-product),
-- un indice designerait en silence une autre photo.
--
-- Additive, sans valeur a recalculer : les annonces existantes ont {} et
-- s'affichent comme avant.
alter table public.products
  add column if not exists color_photos jsonb not null default '{}'::jsonb;
