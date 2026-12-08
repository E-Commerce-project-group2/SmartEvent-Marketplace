import { Injectable } from '@angular/core';
import { biometricStore } from './biometric-store';
import type { FaceEnrollment } from './biometric-store';
import { BiometricError } from './webauthn.service';

type FaceApi = typeof import('@vladmandic/face-api');

/** Two descriptors closer than this are the same person (library default 0.6; 0.5 is stricter). */
export const FACE_MATCH_DISTANCE = 0.5;

/**
 * Face ID (BIO-03): in-browser face recognition with @vladmandic/face-api (TensorFlow.js).
 * Models are served from this project (public/models/face). The camera image never leaves the page and is
 * not stored; only a 128-number descriptor is kept, on this device only.
 * Limit: this is a convenience lock, not bank-grade. A blink check stops a still photo, but a video replay
 * or a look-alike could still pass, so the password always remains the fallback.
 */
@Injectable({ providedIn: 'root' })
export class FaceService {
  private api: Promise<FaceApi> | null = null;

  isCameraSupported(): boolean {
    return window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;
  }

  /** Loads the library and models once (about 7 MB, only when a face feature is used). */
  load(): Promise<FaceApi> {
    this.api ??= (async () => {
      const faceapi = await import('@vladmandic/face-api');
      // the library types hide the TensorFlow.js API, so describe the two calls we use
      const tf = faceapi.tf as unknown as { setBackend(name: string): Promise<boolean>; ready(): Promise<void> };
      await tf.setBackend('webgl').catch(() => tf.setBackend('cpu'));
      await tf.ready();
      const base = new URL('models/face', document.baseURI).href;
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(base),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(base),
        faceapi.nets.faceRecognitionNet.loadFromUri(base),
      ]);
      // warm up: the first run compiles the GPU programs, which would make the first real scan slow
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 160;
        await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 224 })).withFaceLandmarks(true);
        await faceapi.computeFaceDescriptor(c);
      } catch {
        /* warm up only */
      }
      return faceapi;
    })().catch((err) => {
      this.api = null; // allow a retry
      throw new BiometricError('failed', 'Could not load the face recognition models. Check your connection and try again.');
    });
    return this.api;
  }

  /** Starts loading the library and models in the background (call when a face sign in is likely). */
  preload(): void {
    this.load().catch(() => undefined);
  }

  async openCamera(video: HTMLVideoElement): Promise<MediaStream> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      video.srcObject = stream;
      await video.play();
      return stream;
    } catch (err) {
      const name = (err as { name?: string })?.name;
      if (name === 'NotAllowedError') throw new BiometricError('cancelled', 'Camera access was blocked. Allow the camera in your browser to use Face ID.');
      if (name === 'NotFoundError') throw new BiometricError('unsupported', 'No camera was found on this device.');
      throw new BiometricError('failed', 'Could not start the camera.');
    }
  }

  closeCamera(stream: MediaStream | null): void {
    stream?.getTracks().forEach((t) => t.stop());
  }

  /** Eye aspect ratio from the 68-point landmarks: drops sharply when the eyes close. */
  eyeAspectRatio(api: FaceApi, landmarks: import('@vladmandic/face-api').FaceLandmarks68): number {
    const ear = (eye: import('@vladmandic/face-api').Point[]): number => {
      const d = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
      return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3]));
    };
    void api;
    return (ear(landmarks.getLeftEye()) + ear(landmarks.getRightEye())) / 2;
  }

  distance(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
    return Math.sqrt(sum);
  }

  /** Smallest distance between a fresh descriptor and the enrolled samples. */
  bestDistance(descriptor: ArrayLike<number>, enrolled: FaceEnrollment): number {
    return Math.min(...enrolled.descriptors.map((d) => this.distance(descriptor, d)));
  }

  /** Closest enrolled person to this descriptor, or null when nobody is within the match distance. */
  bestMatch(descriptor: ArrayLike<number>, candidates: { userId: string; enrollment: FaceEnrollment }[]): { userId: string; distance: number } | null {
    let best: { userId: string; distance: number } | null = null;
    for (const c of candidates) {
      const distance = this.bestDistance(descriptor, c.enrollment);
      if (!best || distance < best.distance) best = { userId: c.userId, distance };
    }
    return best && best.distance <= FACE_MATCH_DISTANCE ? best : null;
  }

  save(userId: string, descriptors: number[][]): void {
    biometricStore.set(userId, { ...biometricStore.get(userId), face: { descriptors, createdAt: new Date().toISOString() } });
  }

  remove(userId: string): void {
    biometricStore.set(userId, { ...biometricStore.get(userId), face: undefined });
  }
}
