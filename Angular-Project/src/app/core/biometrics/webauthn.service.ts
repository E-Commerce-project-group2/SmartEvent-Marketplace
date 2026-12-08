import { Injectable } from '@angular/core';
import { biometricStore, fromB64Url, toB64Url } from './biometric-store';
import type { PasskeyEnrollment } from './biometric-store';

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

/**
 * Fingerprint ID (BIO-02) through WebAuthn: the device's own authenticator (Windows Hello, Touch ID,
 * Android fingerprint) checks the finger; the website only learns "this device key signed our challenge".
 * The signature is verified here with the public key stored at enrolment.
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

  async enroll(userId: string, email: string, name: string): Promise<PasskeyEnrollment> {
    if (!(await this.isSupported())) throw new BiometricError('unsupported', 'This device does not support fingerprint sign-in.');
    let cred: PublicKeyCredential | null;
    try {
      cred = (await navigator.credentials.create({
        publicKey: {
          rp: { name: 'SmartEvent Marketplace', id: location.hostname },
          user: { id: new TextEncoder().encode(userId), name: email, displayName: name || email },
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
          timeout: 60000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;
    } catch (err) {
      throw this.toError(err);
    }
    if (!cred) throw new BiometricError('cancelled', 'Fingerprint setup was cancelled.');
    const response = cred.response as AuthenticatorAttestationResponse;
    const key = response.getPublicKey();
    if (!key) throw new BiometricError('failed', 'This device did not return a usable key.');
    const passkey: PasskeyEnrollment = {
      credentialId: toB64Url(cred.rawId),
      publicKey: toB64Url(key),
      algorithm: response.getPublicKeyAlgorithm(),
      createdAt: new Date().toISOString(),
    };
    biometricStore.set(userId, { ...biometricStore.get(userId), passkey });
    return passkey;
  }

  /** Asks the device to verify the user, then checks the signed challenge. Resolves when the check passed. */
  async verify(userId: string): Promise<void> {
    const passkey = biometricStore.get(userId).passkey;
    if (!passkey) throw new BiometricError('not-enrolled', 'Fingerprint sign-in is not set up on this device.');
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
    if (!assertion) throw new BiometricError('cancelled', 'Fingerprint check was cancelled.');
    if (!(await this.signatureIsValid(assertion, challenge, passkey))) {
      throw new BiometricError('failed', 'Fingerprint check failed. Please try again or use your password.');
    }
  }

  remove(userId: string): void {
    const current = biometricStore.get(userId);
    biometricStore.set(userId, { ...current, passkey: undefined });
  }

  private async signatureIsValid(cred: PublicKeyCredential, challenge: Uint8Array, passkey: PasskeyEnrollment): Promise<boolean> {
    try {
      const r = cred.response as AuthenticatorAssertionResponse;
      const client = JSON.parse(new TextDecoder().decode(r.clientDataJSON)) as { type: string; challenge: string; origin: string };
      if (client.type !== 'webauthn.get' || client.challenge !== toB64Url(challenge) || client.origin !== location.origin) return false;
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
      return new BiometricError('cancelled', 'The fingerprint check was cancelled or timed out.');
    }
    if (name === 'InvalidStateError') return new BiometricError('failed', 'This device is already registered.');
    return new BiometricError('failed', 'Fingerprint check failed. Please try again or use your password.');
  }
}
