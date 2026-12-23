/**
 * QR de passage et usage d'un passage à la borne.
 *
 * ## Le problème
 *
 * Un badge dit **qui** se présente. Il ne dit pas ce que la personne vient
 * faire. Or une même borne sert désormais plusieurs usages à la suite :
 * répondre à la boîte à questions d'une campagne, répondre à la convocation
 * d'une session `play`, ou laisser une petite annonce (message libre, sans
 * question, 30 s au plus). Elle ne doit pas être reconfigurée entre deux.
 *
 * ## Ce que porte le QR, et ce qu'il ne porte pas
 *
 * Le QR de passage porte un **code opaque à usage unique** et l'**identifiant
 * court** du serveur qui l'a délivré. Il ne porte ni l'usage, ni la question,
 * ni la durée : c'est la résolution (`ResolveBadgeResponse`) qui les rend. Le
 * serveur décide, pas le QR. Un joueur convoqué qui présente un QR d'annonce
 * demandé avant sa convocation doit obtenir la question de sa convocation, et
 * seul le serveur le sait au moment du scan.
 *
 * Le code n'est **jamais** le jeton d'un joueur : un QR s'affiche sur un
 * téléphone, se photographie, se transfère. Le serveur le consomme au premier
 * passage.
 *
 * ## Pourquoi un identifiant court et non une adresse
 *
 * Une borne a deux rattachements (un serveur `play`, un `kiosk-hub`). Le QR
 * doit dire auquel s'adresser. Une adresse complète allongerait le QR, et un
 * QR dense ne se lit pas à la webcam. Le serveur remet donc à la borne, à
 * l'enrôlement, un identifiant court (`DeviceEnrollResponse.originId`) ; la
 * borne le retient avec le rattachement et aiguille le scan d'après lui.
 *
 * ## Format
 *
 * ```json
 * {"v":1,"t":"pass","o":"<origine>","c":"<code>"}
 * ```
 */

/** Marqueur de type. Distinct de `badge` et de `kiosk-config`. */
export const PASS_QR_TYPE = 'pass';

/** Version du format. Une borne plus ancienne refuse proprement une v2. */
export const PASS_QR_VERSION = 1;

/** Identifiant court d'un serveur : minuscules, chiffres et tirets, 1 à 16. */
const ORIGIN_PATTERN = /^[a-z0-9][a-z0-9-]{0,15}$/;

/** Code opaque : base64url, de 8 à 64 caractères. */
const CODE_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export interface PassQr {
  /** Identifiant court du serveur qui a délivré le QR. */
  origin: string;
  /** Code opaque à usage unique, que seul ce serveur sait résoudre. */
  code: string;
}

interface RawPassQr {
  v: number;
  t: string;
  o: string;
  c: string;
}

/** QR de passage d'une version que cette borne ne sait pas lire. */
export class PassQrVersionError extends Error {
  constructor(readonly version: number) {
    super(`QR de passage en version ${version} — cette borne lit la version ${PASS_QR_VERSION}. Mettez-la à jour.`);
    this.name = 'PassQrVersionError';
  }
}

/**
 * Normalise un identifiant d'origine, ou rend `null` s'il n'est pas valable.
 *
 * Sert au serveur avant de l'envoyer et à la borne avant de le retenir : un
 * identifiant mal formé, retenu tel quel, ne correspondrait à aucun QR.
 */
export function normalizeOriginId(value: unknown): string | null {
  const id = String(value ?? '').trim().toLowerCase();
  return ORIGIN_PATTERN.test(id) ? id : null;
}

/** Fabrique le contenu d'un QR de passage. Serveur uniquement. */
export function encodePassQr(input: PassQr): string {
  const origin = normalizeOriginId(input.origin);
  if (!origin) throw new Error(`Identifiant d'origine invalide : « ${input.origin} ».`);
  const code = String(input.code ?? '').trim();
  if (!CODE_PATTERN.test(code)) throw new Error('Code de passage invalide : 8 à 64 caractères base64url.');
  const raw: RawPassQr = { v: PASS_QR_VERSION, t: PASS_QR_TYPE, o: origin, c: code };
  return JSON.stringify(raw);
}

/**
 * Lit un QR de passage, ou rend `null` si ce n'en est pas un.
 *
 * Ne jette que sur une version inconnue, comme `parseBadge` : la borne passe
 * ici le contenu de tout QR décodé, et un badge, un QR de configuration ou un
 * menu de restaurant ne doivent pas remonter comme une erreur. Un QR de
 * passage d'une version plus récente, en revanche, mérite un message qui dit
 * de mettre la borne à jour.
 */
export function parsePassQr(raw: unknown): PassQr | null {
  const value = String(raw ?? '').trim();
  if (!value.startsWith('{')) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const row = parsed as Partial<RawPassQr>;
  if (row.t !== PASS_QR_TYPE) return null;
  if (row.v !== PASS_QR_VERSION) throw new PassQrVersionError(Number(row.v) || 0);

  const origin = normalizeOriginId(row.o);
  const code = String(row.c ?? '').trim();
  if (!origin || !CODE_PATTERN.test(code)) return null;
  return { origin, code };
}

// --- Usage d'un passage ------------------------------------------------------

/**
 * Ce que la personne vient faire à la borne.
 *
 * - `questions` : boîte à questions, comme aujourd'hui (badge habituel) ;
 * - `convocation` : réponse à la question imposée par une convocation `play`,
 *   sans choix ;
 * - `annonce` : petite annonce, message libre sans question, 30 s au plus.
 */
export type KioskUsage = 'questions' | 'convocation' | 'annonce';

export const KIOSK_USAGES: readonly KioskUsage[] = ['questions', 'convocation', 'annonce'];

/** Usage d'une réponse qui n'en dit rien : celui d'avant ce champ. */
export const DEFAULT_KIOSK_USAGE: KioskUsage = 'questions';

/** Lit un usage, ou rend `questions` pour une valeur absente ou inconnue. */
export function normalizeUsage(value: unknown): KioskUsage {
  return KIOSK_USAGES.includes(value as KioskUsage) ? (value as KioskUsage) : DEFAULT_KIOSK_USAGE;
}

// --- Durée d'une petite annonce ------------------------------------------------

/** Plafond d'une petite annonce, appliqué par la borne quoi qu'on lui dise. */
export const ANNOUNCEMENT_MAX_SEC = 30;

/** Plancher d'une petite annonce. */
export const ANNOUNCEMENT_MIN_SEC = 5;

/**
 * Durée d'une petite annonce, ramenée entre 5 et 30 s.
 *
 * Une valeur absente ou illisible vaut 30 s, le plafond : c'est la durée par
 * défaut du réglage, et une annonce coupée à 5 s faute de réglage lisible
 * serait perdue pour son auteur.
 */
export function announcementDuration(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return ANNOUNCEMENT_MAX_SEC;
  return Math.min(ANNOUNCEMENT_MAX_SEC, Math.max(ANNOUNCEMENT_MIN_SEC, Math.round(n)));
}

// --- Résolution d'un passage ---------------------------------------------------

/**
 * Motif d'un refus, en code stable. Le texte affichable reste dans `reason`.
 *
 * - `limit_reached` : nombre maximum de petites annonces atteint ;
 * - `pass_used` : QR de passage déjà utilisé ;
 * - `pass_expired` : QR de passage expiré ;
 * - `usage_closed` : usage fermé sur cette borne ou pour cet événement.
 */
export type ResolveRefusal = 'limit_reached' | 'pass_used' | 'pass_expired' | 'usage_closed';

export const RESOLVE_REFUSALS: readonly ResolveRefusal[] = ['limit_reached', 'pass_used', 'pass_expired', 'usage_closed'];

/** Question imposée par la résolution : celle d'une convocation. */
export interface ResolvedQuestion {
  id: string;
  text: string;
  /** Durée propre à la question, en secondes. Absente : durée de la borne. */
  durationSec?: number | null;
}

/**
 * Durée maximale d'un enregistrement, une fois le passage résolu.
 *
 * C'est ici que la borne applique elle-même le plafond de 30 s d'une petite
 * annonce, même réglée sur 60 s et même si le serveur annonce plus. Pour les
 * autres usages, la durée de la question passe avant celle annoncée par le
 * serveur, qui passe avant celle de la borne ; aucune ne dépasse la borne.
 */
export function recordingLimitSec(
  resolution: { usage?: KioskUsage | string | null; question?: ResolvedQuestion | null; maxDurationSec?: number | null } | null | undefined,
  deviceMaxSec: number,
): number {
  const device = Number(deviceMaxSec) > 0 ? Number(deviceMaxSec) : ANNOUNCEMENT_MAX_SEC;
  const usage = normalizeUsage(resolution?.usage);
  if (usage === 'annonce') {
    return Math.min(device, announcementDuration(resolution?.maxDurationSec));
  }
  const wanted = Number(resolution?.question?.durationSec) || Number(resolution?.maxDurationSec) || device;
  return Math.min(device, wanted);
}

// --- Rattachements et capacités de la borne ----------------------------------------

/**
 * Capacités qu'une borne annonce dans son état, pour que la console signale
 * une borne trop ancienne au lieu de lui envoyer des QR qu'elle ne lira pas.
 */
export const DEVICE_CAPABILITIES = {
  /** Lit les QR de passage (`parsePassQr`). */
  PASS_QR: 'pass-qr',
  /** Tient un rattachement `play` et un rattachement `kiosk-hub` à la fois. */
  MULTI_ATTACHMENT: 'multi-attachment',
  /** Filme une petite annonce : sans question, plafonnée à 30 s. */
  ANNOUNCEMENT: 'announcement',
  /** Pose les défis d'une série enchaînée (`DeviceQuestionRow.kind`). */
  CHALLENGES: 'challenges',
  /** Pose aussi les dédicaces écrites (`capture: 'drawing'`). */
  DRAWING: 'drawing',
} as const;

export type DeviceCapability = (typeof DEVICE_CAPABILITIES)[keyof typeof DEVICE_CAPABILITIES];
