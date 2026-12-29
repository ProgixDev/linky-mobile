import { LINKY_APP_STORE_URL, LINKY_PLAY_URL } from '@/lib/download';

// « Quand l'utilisateur clique, s'il a un iPhone ça le redirige vers l'App
// Store, s'il a Android vers Google Play » (client, 2026-12-29).
//
// Décidé CÔTÉ SERVEUR, sur l'en-tête User-Agent : ça marche sans JavaScript, du
// premier coup sur une connexion lente, et dans les navigateurs intégrés de
// WhatsApp, Facebook et Instagram — d'où viendront les clics des pubs Meta.
//
// Un iPad récent se présente comme un Mac (« Macintosh ») : on ne peut pas le
// distinguer d'un ordinateur, il tombe donc sur la section de téléchargement,
// où les deux badges sont cliquables. C'est le repli de tout appareil inconnu.
export function GET(request: Request) {
  const ua = request.headers.get('user-agent') ?? '';
  let target: string;
  if (/iphone|ipad|ipod/i.test(ua)) target = LINKY_APP_STORE_URL;
  else if (/android/i.test(ua)) target = LINKY_PLAY_URL;
  else target = new URL('/#download', request.url).toString();

  return new Response(null, {
    status: 302,
    headers: {
      location: target,
      // La réponse dépend du téléphone : aucun cache partagé ne doit servir
      // la redirection d'un iPhone à un Android.
      'cache-control': 'private, no-store',
      vary: 'User-Agent',
    },
  });
}
