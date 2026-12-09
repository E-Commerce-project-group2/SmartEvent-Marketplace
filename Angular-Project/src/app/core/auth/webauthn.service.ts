import { Injectable } from '@angular/core';
import { biometricStore, fromB64Url, toB64Url } from './biometric-store';
import type { DeviceEnrollment } from './biometric-store';

export class BiometricError extends Error {
  constructor(
    readonly code: 'unsupported' | 'cancelled' | 'failed' | 'not-enrolled',
    message: string,
  ) {
    super(message);
  }
}

/** DER ECDSA signature -> raw r||s (what WebCrypto verifies). */
function derToRaw(der: Uint8Array, size = 32): Uint8Array {
  let o = 2;
  if (der[1] & 0x80) o += der[1] & 0x7f;
  const read = (): Uint8Array => {
    const len = der[o + 1];
    let int = der.slice(o + 2, o + 2 + len);
    o += 2 + len;
    while (int.length > size && int[0] === 0) int = int.slice(1);
    const out = new Uint8Array(size);
    out.set(int, size - int.length);
    return out;
  };
  const r = read();
  const s = read();
  const raw = new Uint8Array(size * 2);
  raw.set(r, 0);
  raw.set(s, size);
  return raw;
}

const concat = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
};

/** Which family of built-in authenticator this device has. Used only to name it on screen, never to decide anything. */
export type DeviceKind = 'apple' | 'windows' | 'android' | 'other';

/**
 * Guesses the device family from the browser's user agent, only to show a familiar name (Face ID, Windows Hello).
 * The page still cannot tell whether the device will check a face, a finger or its PIN: the device decides.
 */
export function deviceKindOf(userAgent: string): DeviceKind {
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod|Macintosh|Mac OS X/i.test(userAgent)) return 'apple';
  if (/Windows/i.test(userAgent)) return 'windows';
  return 'other';
}

/** What WebAuthn gives back at registration: an id and a public key. */
export type PasskeyKey = Pick<DeviceEnrollment, 'credentialId' | 'publicKey' | 'algorithm' | 'createdAt'>;

/**
 * Passkeys through WebAuthn: the device's own authenticator (Windows Hello, Face ID, Touch ID, Android)
 * checks the face, finger or screen lock; the website only learns "this device key signed our challenge".
 * The website cannot choose which sensor the device asks for.
 */
@Injectable({ providedIn: 'root' })
export class WebAuthnService {
  /** True when this browser has a built-in biometric / screen-lock authenticator. */
  async isSupported(): Promise<boolean> {
    try {
      if (!window.isSecureContext || !('PublicKeyCredential' in window)) return false;
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  }

  /** The device family, for labels only (see deviceKindOf). */
  deviceKind(): DeviceKind {
    return typeof navigator === 'undefined' ? 'other' : deviceKindOf(navigator.userAgent ?? '');
  }

  async create(uid: string, email: string, name: string): Promise<PasskeyKey> {
    if (!(await this.isSupported())) throw new BiometricError('unsupported', 'This device does not support biometric sign-in.');
    let cred: PublicKeyCredential | null;
    try {
      cred = (await navigator.credentials.create({
        publicKey: {
          rp: { name: 'SmartEvent Marketplace', id: location.hostname },
          user: { id: new TextEncoder().encode(uid), name: email, displayName: name || email },
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
          timeout: 60000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;
    } catch (err) {
      throw this.toError(err);
    }
    if (!cred) throw new BiometricError('cancelled', 'Setup was cancelled.');
    const response = cred.response as AuthenticatorAttestationResponse;
    const key = response.getPublicKey();
    if (!key) throw new BiometricError('failed', 'This device did not return a usable key.');
    return {
      credentialId: toB64Url(cred.rawId),
      publicKey: toB64Url(key),
      algorithm: response.getPublicKeyAlgorithm(),
      createdAt: new Date().toISOString(),
    };
  }

  /** Asks the device to verify the user, then checks the signed challenge. Resolves only when the check passed. */
  async verify(passkey: PasskeyKey): Promise<void> {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    let assertion: PublicKeyCredential | null;
    try {
      assertion = (await navigator.credentials.get({
        publicKey: {
          challenge,
          rpId: location.hostname,
          allowCredentials: [{ type: 'public-key', id: fromB64Url(passkey.credentialId) }],
          userVerification: 'required',
          timeout: 60000,
        },
      })) as PublicKeyCredential | null;
    } catch (err) {
      throw this.toError(err);
    }
    if (!assertion) throw new BiometricError('cancelled', 'The check was cancelled.');
    if (!(await this.signatureIsValid(assertion, challenge, passkey))) {
      throw new BiometricError('failed', 'Verification failed. Try again or use your password.');
    }
  }

  private async signatureIsValid(cred: PublicKeyCredential, challenge: Uint8Array, passkey: PasskeyKey): Promise<boolean> {
    try {
      const r = cred.response as AuthenticatorAssertionResponse;
      const client = JSON.parse(new TextDecoder().decode(r.clientDataJSON)) as { type: string; challenge: string; origin: string };
      if (client.type !== 'webauthn.get' || client.challenge !== toB64Url(challenge) || client.origin !== location.origin) return false;
      const authData = new Uint8Array(r.authenticatorData);
      const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)));
      // the key must be used for this site (rpIdHash) and the device must have verified the user (UV flag)
      if (toB64Url(authData.slice(0, 32)) !== toB64Url(rpHash) || !(authData[32] & 0x04)) return false;
      const signedData = concat(new Uint8Array(r.authenticatorData), new Uint8Array(await crypto.subtle.digest('SHA-256', r.clientDataJSON)));
      const sig = new Uint8Array(r.signature);
      const spki = fromB64Url(passkey.publicKey);
      if (passkey.algorithm === -7) {
        const key = await crypto.subtle.importKey('spki', spki, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, derToRaw(sig), signedData);
      }
      if (passkey.algorithm === -257) {
        const key = await crypto.subtle.importKey('spki', spki, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
        return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, signedData);
      }
      return false;
    } catch {
      return false;
    }
  }

  private toError(err: unknown): BiometricError {
    const name = (err as { name?: string })?.name;
    if (name === 'NotAllowedError' || name === 'AbortError') {
      return new BiometricError('cancelled', 'The check was cancelled or timed out.');
    }
    if (name === 'InvalidStateError') return new BiometricError('failed', 'This device is already registered.');
    return new BiometricError('failed', 'Verification failed. Try again or use your password.');
  }
}
