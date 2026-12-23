/**
 * État remonté par une borne (`device_state`).
 *
 * C'est ce que la console affiche pour chaque ligne de borne. Le type est
 * volontairement tolérant : une borne d'une version antérieure remonte un état
 * incomplet, et la console doit continuer de l'afficher plutôt que de la
 * masquer — une borne qui disparaît de l'écran est bien pire qu'une borne dont
 * une case reste vide.
 */
import type { DeviceMode, ParticipantRef } from './commands';
import type { ServerKind } from './enrollment';
import type { DeviceCapability, KioskUsage } from './pass';

/** Écrans possibles d'une borne. */
export type DeviceScreen = 'idle' | 'question' | 'recording' | 'thanks' | 'closed' | string;

/** Nature d'une étape de la série. Absente : `question`. */
export type QuestionKind = 'question' | 'challenge';

/** Ce que l'étape enregistre. `drawing` = dédicace écrite. Absent : `video`. */
export type QuestionCapture = 'video' | 'drawing';

/**
 * Comment une dédicace a été écrite : traits rejoués sur fond uni, personne
 * filmée en train d'écrire à l'index, ou feuille montrée à la caméra. Dépend
 * de l'appareil, pas du défi. Absent : `plain`.
 */
export type DrawingMode = 'plain' | 'camera' | 'paper';

export interface DeviceQuestionRow {
  id: string;
  text: string;
  /**
   * Un défi n'est envoyé qu'à une borne annonçant `challenges`, et une dédicace
   * qu'à une borne annonçant aussi `drawing` (`DEVICE_CAPABILITIES`).
   */
  kind?: QuestionKind;
  capture?: QuestionCapture;
  /** Identifiant du pictogramme montré en exemple. */
  picto?: string | null;
  category?: string | null;
  enabled?: boolean;
  /**
   * Question posée par la borne sans qu'aucune playlist ne l'attende. La
   * console la signale : les vidéos qui en découlent n'auront pas de rangement.
   */
  local?: boolean;
  duration?: number | null;
  usedCount?: number;
}

export interface DeviceUploadJob {
  id: string;
  participantName?: string;
  fileName?: string;
  /** `local_only` = enregistrée mais pas destinée à partir (envoi désactivé). */
  status: 'pending' | 'preparing' | 'uploading' | 'encoding' | 'done' | 'failed' | 'local_only' | string;
  attempts?: number;
  error?: string | null;
  mediaId?: string | null;
  permalink?: string | null;
  encodingStatus?: string | null;
  playlistIds?: string[];
  bytes?: number;
  createdAt?: number;
}

export interface DeviceUploadsSnapshot {
  enabled: boolean;
  jobs: DeviceUploadJob[];
}

/**
 * Un rattachement de la borne : un serveur `play` ou un `kiosk-hub`.
 *
 * Une borne en tient au plus un de chaque nature. Le jeton n'y figure pas :
 * l'état remonte à la console, et le jeton d'un serveur n'est jamais montré à
 * l'autre.
 */
export interface DeviceAttachment {
  serverKind: ServerKind;
  /** Identifiant court du serveur (`DeviceEnrollResponse.originId`). */
  origin?: string | null;
  /** Session ou campagne. */
  target?: string | null;
  /** Libellé affichable de la session ou de la campagne. */
  label?: string | null;
  /** Connexion de régie ouverte en ce moment avec ce serveur. */
  online?: boolean;
}

export interface DeviceState {
  screen: DeviceScreen;
  mode: DeviceMode;
  target?: ParticipantRef | null;
  allowed?: ParticipantRef[] | null;
  welcome?: { title?: string; subtitle?: string } | null;
  category?: string | null;
  categories?: string[];
  sequence?: string[];
  maxDuration?: number;
  forcedQuestion?: string | null;
  current?: unknown;
  notice?: unknown;
  entries?: unknown[];
  questions?: DeviceQuestionRow[];
  uploads?: DeviceUploadsSnapshot;
  recordingsDir?: string;
  uploadEnabled?: boolean;
  /** Régie web locale de la borne, plan de repli quand le serveur est injoignable. */
  localAdminUrl?: string | null;
  /**
   * Le badge est-il vérifiable sans réseau en ce moment ?
   *
   * Faux en mode `resolve`, ou en mode `signed` avant réception du secret. La
   * console le montre : une borne qui perd le réseau dans ce cas ne laissera
   * plus personne enregistrer, et il vaut mieux le savoir avant la coupure.
   */
  offlineBadgesReady?: boolean;
  /** Usages que la borne accepte en ce moment. Absent : `questions` seul. */
  usages?: KioskUsage[];
  /** Usage du passage en cours, `null` au repos. */
  currentUsage?: KioskUsage | null;
  /** Rattachements de la borne. Absent : celui de la connexion, seul. */
  attachments?: DeviceAttachment[];
  /**
   * Capacités de la version installée (`DEVICE_CAPABILITIES`). Une borne qui
   * ne les annonce pas est trop ancienne pour les QR de passage.
   */
  capabilities?: (DeviceCapability | string)[];
  /** Horodatage de la borne. Sert à repérer une borne dont l'horloge dérive. */
  at?: number;
}

/** Vue console d'une borne, telle que servie par `GET /api/v1/devices`. */
export interface DeviceSnapshot {
  id: string;
  name: string;
  online: boolean;
  version: string | null;
  connectedAt: number | null;
  /**
   * Dernier signe de vie. Une borne hors ligne reste listée un temps : au
   * moment où le wifi tombe, la faire disparaître de la console ferait croire
   * à une borne débranchée.
   */
  lastSeenAt: number | null;
  revokedAt: number | null;
  state: DeviceState | null;
}
