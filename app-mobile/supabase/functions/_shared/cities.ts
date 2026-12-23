// Single source of truth (server side) for the Guinea cities allowlist used
// by address validation. Mirrors the client GUINEA_CITIES list in
// src/components/onboarding/CityMapPicker.tsx — 38 prefecture capitals +
// Conakry communes + the rollup "Conakry" entry. Keep these two lists in
// sync ; the client picker is what gives the user the value, the server
// validates against the same names so a tampered client can't insert junk.
const GUINEA_CITY_LIST: ReadonlyArray<string> = [
  'Conakry', 'Kaloum', 'Dixinn', 'Matam', 'Ratoma', 'Matoto',
  // Les 8 autres communes du Grand Conakry (client 2026-12-23).
  'Lambanyi', 'Sonfonia', 'Gbessia', 'Tombolia', 'Kagbelen', 'Sanoyah', 'Manéah', 'Kassa',
  'Boké', 'Boffa', 'Fria', 'Gaoual', 'Koundara',
  'Kindia', 'Coyah', 'Dubréka', 'Forécariah', 'Télimélé',
  'Labé', 'Koubia', 'Lélouma', 'Mali', 'Tougué',
  'Mamou', 'Dalaba', 'Pita',
  'Faranah', 'Dabola', 'Dinguiraye', 'Kissidougou',
  'Kankan', 'Kérouané', 'Kouroussa', 'Mandiana', 'Siguiri',
  'Nzérékoré', 'Beyla', 'Guéckédou', 'Lola', 'Macenta', 'Yomou',
];
const GUINEA_CITY_SET = new Set<string>(GUINEA_CITY_LIST);

export function isKnownGuineaCity(city: string): boolean {
  return GUINEA_CITY_SET.has(city);
}

/**
 * Les 13 communes du Grand Conakry. Une annonce de Ratoma enregistre
 * city='Ratoma' : la commune EST la valeur, Conakry est la ville qui la
 * contient (client 2026-12-23 : « Ville → Commune → Quartier »).
 */
export const CONAKRY_COMMUNES: ReadonlyArray<string> = [
  'Kaloum', 'Dixinn', 'Matam', 'Ratoma', 'Matoto',
  'Lambanyi', 'Sonfonia', 'Gbessia', 'Tombolia', 'Kagbelen', 'Sanoyah', 'Manéah', 'Kassa',
];

/**
 * Les valeurs `city` qu'un filtre doit accepter. Filtrer sur « Conakry » doit
 * montrer TOUTE la capitale — les annonces posées sur la ville entière ET celles
 * posées sur une de ses communes ; filtrer sur une commune ne montre qu'elle.
 */
export function cityFilterValues(city: string): string[] {
  return city === 'Conakry' ? ['Conakry', ...CONAKRY_COMMUNES] : [city];
}
