// Feature flags. Compile-time constants today — a remote-config hook can
// land later without touching call sites. Keep flag bodies minimal : if a
// flag needs branching logic, write a helper next to it instead of nesting
// conditionals in this file.
import { Platform } from 'react-native';

// P2P wallet send (wallet-to-wallet money transfer between Linky accounts).
// REMOVED 2026-07-02 by client decision: person-to-person money transfer is OUT
// OF CONTRACT SCOPE and turning Linky into a money-transmitter / e-money service
// requires a BCRG licence + AML/KYC compliance we can't take on now. The wallet
// stays a marketplace balance (orders/escrow/payouts), NOT a free transfer rail.
// Kept off here + P2P_ENABLED=false in wallet-send so the Envoyer button and the
// endpoint both stay disabled. See client note: GUIDE_WALLET_P2P_RETIRE.pdf.
export const P2P_SEND_ENABLED = false;

// Wallet top-up (card/mobile-money → rechargeable spendable balance).
// REMOVED 2026-07 (wallet restructure, owner + research sign-off): a rechargeable
// balance spendable with third-party sellers meets Guinea's e-money definition
// (Loi L/2017/031/AN) and would require a BCRG EME agrément. Orders are paid
// PER-ORDER through licensed rails (Stripe card, Lengopay mobile money); the
// wallet keeps escrow status + seller earnings + withdrawals (Jumia posture).
// Backend twin: TOPUP_ENABLED=false in wallet-topup-card.
// See NOTE_CLIENT_WALLET_DECISION.pdf + RECHERCHE_WALLET_MODELE_PAIEMENT.pdf.
export const WALLET_TOPUP_ENABLED = false;

// Accueil : lecture AUTOMATIQUE des vidéos du carrousel (wifi seulement).
// COUPÉ le 2026-10-26 : la première version de l'accueil a fait passer l'app à
// un écran gris en production, publiée sans test sur téléphone. Le lecteur
// vidéo dans une liste horizontale est l'un des suspects natifs ; coupé, le
// carrousel montre la photo de l'annonce avec une icône lecture. À rallumer
// APRÈS un essai sur appareil, canal preview d'abord.
// RALLUMÉ le 2026-10-27 avec un délai d'armement de 800 ms et l'arrêt quand
// l'accueil n'est pas à l'écran — sur PREVIEW d'abord, essai sur téléphone.
// 2026-10-28 : ALLUME PARTOUT SAUF SUR LE CANAL PRODUCTION. Le nouvel accueil
// part en production avant l'essai sur telephone (demande d'Achraf) : ce qu'il
// a de NATIF et de jamais exerce la-bas (expo-network, lecteur video lance
// seul) reste eteint chez les vrais utilisateurs, allume sur preview pour
// l'essai. Une pub video reste lisible d'un appui, partout. Apres l'essai sur
// appareil (wifi ET donnees) : remettre `true` et publier sur production.
//
// 2026-12-01 — ÉTEINT SUR iOS. Apple a refusé la version 1.0 (11) : « app froze
// after signing in » (iPad Air 11" M3, iPadOS 27.2). Les journaux de production
// montrent l'iPad charger l'accueil (8 appels, tous 200) puis plus RIEN : le
// blocage est sur l'appareil, juste après l'affichage de l'accueil. Ce build
// iOS ne vient pas de notre EAS, donc très probablement PAS du canal
// production : la lecture automatique y était ALLUMÉE (wifi), avec
// expo-network — les deux pièces natives jamais essayées sur iOS. Éteint sur
// iOS tant qu'un essai sur iPad/iPhone ne les a pas innocentées.
//
// 2026-12-23 — ALLUMÉ EN PRODUCTION ANDROID (client : « c'est la vidéo qui
// joue, c'est plus stylé »), après deux mois sur preview sans incident. La
// lecture ne dépend plus du wifi (voir HomeHero) ; iOS reste éteint.
export const HOME_HERO_AUTOPLAY_ENABLED = Platform.OS !== 'ios';

// Même décision, un cran plus loin : sur iOS, le carrousel n'a PAS DE VIDÉO du
// tout (ni lecture automatique ni lecture d'un appui) — l'affiche seule, et
// l'appui ouvre l'annonce. Si le lecteur est la cause du gel, un appui gèlerait
// tout autant. À rallumer après l'essai sur appareil iOS.
export const HOME_HERO_VIDEO_ENABLED = Platform.OS !== 'ios';

// Sons dans l'application (validation / échec), joués par le lecteur
// d'expo-video SANS écran vidéo — jamais testé sur appareil. Coupé pour la
// même raison, à rallumer après un essai : provoquer une erreur et l'entendre.
export const UI_SOUNDS_ENABLED = false;
