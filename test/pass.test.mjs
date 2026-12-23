/**
 * QR de passage et usage rendu par la résolution (kiosk-protocol#1).
 *
 * La borne passe le contenu de TOUT QR décodé dans chaque lecteur : aucun ne
 * doit prendre le QR d'un autre, ni jeter sur un QR étranger.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  encodePassQr,
  parsePassQr,
  PassQrVersionError,
  normalizeOriginId,
  normalizeUsage,
  announcementDuration,
  recordingLimitSec,
  ANNOUNCEMENT_MAX_SEC,
  DEVICE_CAPABILITIES,
  signBadge,
  parseBadge,
  encodeDeviceConfigQr,
  parseDeviceConfigQr,
} from '../dist/index.js';

const CODE = 'Xk3_9aB-q7LmZ2';

test('un QR de passage se relit à l\'identique', () => {
  const qr = encodePassQr({ origin: 'hub', code: CODE });
  assert.deepEqual(parsePassQr(qr), { origin: 'hub', code: CODE });
});

test('le QR de passage reste court', () => {
  // Un QR dense ne se lit pas à la webcam : le contenu tient sous 80 octets
  // avec un code de 22 caractères et une origine de 16.
  const qr = encodePassQr({ origin: 'play-salle-nord1', code: 'a'.repeat(22) });
  assert.ok(qr.length <= 80, `${qr.length} octets`);
});

test('un QR de passage n\'est pris ni pour un badge, ni pour un QR de configuration', async () => {
  const pass = encodePassQr({ origin: 'hub', code: CODE });
  assert.equal(parseBadge(pass), null);
  assert.equal(parseDeviceConfigQr(pass), null);
});

test('ni un badge, ni un QR de configuration ne sont pris pour un QR de passage', async () => {
  const badge = await signBadge({ code: 'MARIE7', expiresAt: null }, 'secret');
  const config = encodeDeviceConfigQr({ serverUrl: 'https://kiosk.exemple.fr', password: 'p', serverKind: 'hub' });
  assert.equal(parsePassQr(badge), null);
  assert.equal(parsePassQr(config), null);
});

test('un QR inconnu ou mal formé rend null, sans exception', () => {
  for (const raw of [
    null,
    undefined,
    '',
    'https://restaurant.exemple/menu',
    '{pas du json',
    '[]',
    '{"t":"pass","v":1}',
    '{"t":"pass","v":1,"o":"hub","c":"court"}',
    '{"t":"pass","v":1,"o":"HUB SALLE","c":"Xk3_9aB-q7LmZ2"}',
    '{"t":"pass","v":1,"o":"hub","c":"avec espace dedans"}',
    '{"t":"autre","v":1,"o":"hub","c":"Xk3_9aB-q7LmZ2"}',
  ]) {
    assert.equal(parsePassQr(raw), null, String(raw));
  }
});

test('une version plus récente est refusée explicitement', () => {
  assert.throws(() => parsePassQr('{"v":2,"t":"pass","o":"hub","c":"Xk3_9aB-q7LmZ2"}'), PassQrVersionError);
});

test('l\'encodage refuse une origine ou un code invalide', () => {
  assert.throws(() => encodePassQr({ origin: '', code: CODE }));
  assert.throws(() => encodePassQr({ origin: 'hub', code: 'court' }));
});

test('l\'identifiant d\'origine est normalisé', () => {
  assert.equal(normalizeOriginId(' Hub '), 'hub');
  assert.equal(normalizeOriginId('a'.repeat(17)), null);
  assert.equal(normalizeOriginId('-hub'), null);
  assert.equal(normalizeOriginId(null), null);
});

test('une réponse sans usage vaut « questions »', () => {
  assert.equal(normalizeUsage(undefined), 'questions');
  assert.equal(normalizeUsage('inconnu'), 'questions');
  assert.equal(normalizeUsage('annonce'), 'annonce');
  assert.equal(normalizeUsage('convocation'), 'convocation');
});

test('une durée d\'annonce au-delà de 30 s est ramenée à 30 s', () => {
  assert.equal(announcementDuration(60), ANNOUNCEMENT_MAX_SEC);
  assert.equal(announcementDuration(2), 5);
  assert.equal(announcementDuration(12.4), 12);
  assert.equal(announcementDuration(undefined), 30);
  assert.equal(announcementDuration('abc'), 30);
});

test('une annonce s\'arrête à 30 s même sur une borne réglée sur 60 s', () => {
  assert.equal(recordingLimitSec({ usage: 'annonce' }, 60), 30);
  assert.equal(recordingLimitSec({ usage: 'annonce', maxDurationSec: 120 }, 60), 30);
  assert.equal(recordingLimitSec({ usage: 'annonce', maxDurationSec: 15 }, 60), 15);
  // La borne réglée plus court garde la main.
  assert.equal(recordingLimitSec({ usage: 'annonce' }, 20), 20);
});

test('la durée d\'une convocation suit sa question, sans dépasser la borne', () => {
  const question = { id: 'q1', text: 'Votre meilleur souvenir ?', durationSec: 45 };
  assert.equal(recordingLimitSec({ usage: 'convocation', question }, 60), 45);
  assert.equal(recordingLimitSec({ usage: 'convocation', question }, 30), 30);
  assert.equal(recordingLimitSec({ usage: 'convocation', question: { ...question, durationSec: null }, maxDurationSec: 40 }, 60), 40);
});

test('sans résolution, la borne garde sa propre durée', () => {
  assert.equal(recordingLimitSec(null, 60), 60);
  assert.equal(recordingLimitSec({}, 90), 90);
});

test('les défis et la dédicace ont chacun leur capacité', () => {
  assert.equal(DEVICE_CAPABILITIES.CHALLENGES, 'challenges');
  assert.equal(DEVICE_CAPABILITIES.DRAWING, 'drawing');
});
