import type { Metadata } from 'next';
import { PageShell, LegalSections } from '@/components/landing/PageShell';

export const metadata: Metadata = {
  title: 'Suppression de compte Dépose',
  description:
    'Comment supprimer ton compte livreur Dépose et tes données, ce qui est effacé, ce qui est conservé et pourquoi.',
};

// Public account-deletion page for Dépose (com.linky.driver), the couriers' app.
// Google Play refused Dépose on 2026-11-21 because the Data safety deletion link
// pointed at /legal/suppression-compte, which names only Linky: the page must
// name the app (or developer) shown on the Play listing. Keep « Dépose » in the
// title and steps, and keep the lists in step with the `delete-account` function.
export default function DeposeAccountDeletionPage() {
  return (
    <PageShell
      eyebrow="Dépose · Suppression de compte"
      title="Supprimer ton compte Dépose."
      subtitle="Comment demander la suppression de ton compte livreur Dépose et de tes données. Dépose est l’application des livreurs partenaires de Linky, éditée par Linky."
    >
      <LegalSections
        updated="22 novembre 2026"
        sections={[
          {
            heading: 'Depuis l’application Dépose (recommandé)',
            body: (
              <>
                <ul>
                  <li>Ouvre <strong>Dépose</strong> et connecte-toi.</li>
                  <li>Va dans l&apos;onglet <strong>Profil</strong>, puis <strong>« Mon compte »</strong>.</li>
                  <li>
                    Appuie sur <strong>« Supprimer mon compte »</strong>, puis sur{' '}
                    <strong>« Supprimer définitivement »</strong>.
                  </li>
                </ul>
                <p>
                  Ton compte est désactivé immédiatement et tu es déconnecté de
                  tous tes appareils.
                </p>
              </>
            ),
          },
          {
            heading: 'Sans accès à l’application',
            body: (
              <p>
                Si tu ne peux plus ouvrir Dépose, écris-nous à{' '}
                <a href="mailto:support@linkygroup.com">support@linkygroup.com</a> depuis
                l&apos;adresse e-mail de ton compte (ou en indiquant ton numéro de
                téléphone), avec pour objet{' '}
                <strong>« Suppression de compte Dépose »</strong>. Nous traitons la
                demande dès réception.
              </p>
            ),
          },
          {
            heading: 'Un seul compte pour Dépose et Linky',
            body: (
              <p>
                Ton compte livreur est aussi ton compte <strong>Linky</strong> (même
                numéro, même e-mail). Le supprimer depuis Dépose supprime aussi ton
                accès à l&apos;application Linky.
              </p>
            ),
          },
          {
            heading: 'Ce qui est supprimé',
            body: (
              <ul>
                <li>Ton numéro de téléphone et ton e-mail : effacés, ils peuvent servir à un nouveau compte.</li>
                <li>Ton nom et ta photo de profil : effacés.</li>
                <li>
                  Ton dossier de candidature livreur (nom, ville, moyen de
                  transport, photo de ton visage, réponses au questionnaire) :
                  effacé.
                </li>
                <li>Tes sessions et ton jeton de notification : supprimés, tu ne reçois plus rien.</li>
              </ul>
            ),
          },
          {
            heading: 'Ce qui est conservé, et pourquoi',
            body: (
              <p>
                Pour des raisons <strong>légales et comptables</strong>, les
                enregistrements des <strong>livraisons déjà effectuées</strong>{' '}
                (adresses, horaires, dernière position relevée pendant la course)
                et les <strong>mouvements de ton portefeuille livreur</strong>{' '}
                (frais de livraison crédités, retraits) sont conservés. Ils restent
                rattachés à un compte <strong>anonymisé</strong>, sans ton nom ni
                tes coordonnées, et nous ne les utilisons à aucune autre fin.
              </p>
            ),
          },
          {
            heading: 'Avant de supprimer',
            body: (
              <>
                <p>La suppression est refusée tant qu&apos;une course ou de l&apos;argent est en jeu&nbsp;:</p>
                <ul>
                  <li>ton portefeuille Dépose doit être <strong>vide</strong> (retire tes gains) ;</li>
                  <li>aucune <strong>livraison</strong> ne doit être en cours (assignée ou en route) ;</li>
                  <li>aucun <strong>retrait</strong> ne doit être en attente ;</li>
                  <li>
                    si tu utilises aussi Linky, aucune <strong>commande</strong> ni{' '}
                    <strong>réservation</strong> ne doit être en cours.
                  </li>
                </ul>
                <p>Termine ou attends la clôture de ces opérations, puis relance la suppression.</p>
              </>
            ),
          },
          {
            heading: 'Contact',
            body: (
              <p>
                Une question sur tes données&nbsp;?{' '}
                <a href="mailto:privacy@linkygroup.com">privacy@linkygroup.com</a>. Tu
                utilises Linky pour acheter ou vendre&nbsp;? Voir la{' '}
                <a href="/legal/suppression-compte">suppression de compte Linky</a>.
              </p>
            ),
          },
        ]}
      />
    </PageShell>
  );
}
