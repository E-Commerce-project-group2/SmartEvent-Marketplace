import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { roleHome, type UserRole } from '../../../../../core/auth/auth.models';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';
import { BiometricError } from '../../../../../core/biometrics/webauthn.service';
import type { FaceCaptureResult } from '../../../../../shared/ui/face-capture/face-capture.component';
import type { AppUser } from '../../../../../core/auth/auth.models';
import { downloadFaceBackup } from '../../../../../core/biometrics/biometric-store';
import { BiometricService } from '../../../../../core/biometrics/biometric.service';
import { BUSINESS_TYPES, GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { BusinessType, Governorate } from '../../../../../core/data/user-company.models';
import {
  emailValidator,
  jordanPhoneValidator,
  normalizeJordanPhone,
  passwordsMatchValidator,
  personNameValidator,
  strongPasswordValidator,
} from '../../../../../shared/validators';

type AccountType = Exclude<UserRole, 'admin'>;

const BUSINESS_LABELS: Record<BusinessType, string> = {
  equipment: 'Equipment (sale / rental)',
  venue: 'Venues',
  catering: 'Catering',
  services: 'Event services',
};

@Component({
  selector: 'app-register',
  standalone: false,
  templateUrl: './register.component.html',
  styleUrls: ['../../auth-shell.css', './register.component.css'],
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly bio = inject(BiometricService);
  readonly faceSupported = this.bio.isFaceSupported();
  readonly fingerprintSupported = signal(false);

  readonly accountTypes: { value: AccountType; label: string }[] = [
    { value: 'customer', label: 'Customer' },
    { value: 'company', label: 'Company (equipment, venues, catering)' },
    { value: 'service_provider', label: 'Service provider' },
  ];
  readonly businessTypes = BUSINESS_TYPES.map((value) => ({ value, label: BUSINESS_LABELS[value] }));
  readonly governorates: Governorate[] = GOVERNORATES;

  readonly company = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, personNameValidator, Validators.maxLength(80)] }),
    businessTypes: new FormControl<BusinessType[]>([], { nonNullable: true, validators: [Validators.required] }),
    governorate: new FormControl<Governorate>('Amman', { nonNullable: true, validators: [Validators.required] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(500)] }),
  });

  readonly form = new FormGroup(
    {
      accountType: new FormControl<AccountType>('customer', { nonNullable: true }),
      name: new FormControl('', { nonNullable: true, validators: [Validators.required, personNameValidator] }),
      email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
      phone: new FormControl('', { nonNullable: true, validators: [Validators.required, jordanPhoneValidator] }),
      password: new FormControl('', { nonNullable: true, validators: [Validators.required, strongPasswordValidator] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      acceptTerms: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
      // optional: set up quick sign in on this device right after registering (BIO-02, BIO-03)
      quickFingerprint: new FormControl(false, { nonNullable: true }),
      quickFace: new FormControl(false, { nonNullable: true }),
      company: this.company,
    },
    { validators: [passwordsMatchValidator] },
  );

  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    void this.bio.isFingerprintSupported().then((ok) => this.fingerprintSupported.set(ok));
    this.company.disable(); // customers have no company details
    this.form.controls.accountType.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((type) => {
      if (type === 'customer') {
        this.company.disable();
        return;
      }
      this.company.enable();
      if (this.company.controls.businessTypes.pristine) {
        this.company.controls.businessTypes.setValue(type === 'company' ? ['equipment'] : ['services']);
      }
    });
  }

  get isSeller(): boolean {
    return this.form.controls.accountType.value !== 'customer';
  }
  get c() {
    return this.form.controls;
  }

  hasBusinessType(t: BusinessType): boolean {
    return this.company.controls.businessTypes.value.includes(t);
  }

  toggleBusinessType(t: BusinessType, checked: boolean): void {
    const ctrl = this.company.controls.businessTypes;
    ctrl.setValue(checked ? [...ctrl.value, t] : ctrl.value.filter((x) => x !== t));
    ctrl.markAsDirty();
    ctrl.markAsTouched();
  }

  // ---- step 2: biometric setup (only when the user ticked fingerprint and/or Face ID) ----
  readonly step = signal<'form' | 'enroll'>('form');
  readonly wantFingerprint = signal(false);
  readonly wantFace = signal(false);
  readonly fingerprintDone = signal(false);
  readonly faceDone = signal(false);
  readonly faceOpen = signal(false);
  readonly busy = signal(false);
  readonly enrollError = signal('');
  private newProfile: AppUser | null = null;

  get allDone(): boolean {
    return (!this.wantFingerprint() || this.fingerprintDone()) && (!this.wantFace() || this.faceDone());
  }

  async setupFingerprint(): Promise<void> {
    if (!this.newProfile) return;
    this.enrollError.set('');
    this.busy.set(true);
    try {
      await this.bio.enrollFingerprint(this.newProfile);
      this.fingerprintDone.set(true);
    } catch (err) {
      this.enrollError.set(err instanceof BiometricError ? err.message : 'Could not set up the fingerprint. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  startFace(): void {
    this.enrollError.set('');
    this.faceOpen.set(true);
  }

  onFaceDone(result: FaceCaptureResult): void {
    this.faceOpen.set(false);
    if (!this.newProfile || result.mode !== 'enroll') return;
    try {
      this.bio.saveFace(this.newProfile.id, result.descriptors);
      downloadFaceBackup(); // automatic backup file in Downloads
      this.faceDone.set(true);
    } catch (err) {
      this.enrollError.set(err instanceof Error ? err.message : 'Could not save Face ID.');
    }
  }

  /** Everything is set up: lock the new session so the login page can open it with the fingerprint / face. */
  async finishSetup(): Promise<void> {
    this.auth.lock();
    await this.router.navigate(['/auth/login'], { queryParams: { registered: 1 } });
  }

  /** Leave without (finishing) the biometric setup; the account is already created and signed in. */
  async skipSetup(): Promise<void> {
    const p = this.newProfile;
    await this.router.navigateByUrl(p && p.status === 'active' ? roleHome(p.role) : '/auth/pending');
  }

  async submit(): Promise<void> {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      const v = this.form.getRawValue();
      const profile = await this.auth.register({
        accountType: v.accountType,
        name: v.name.trim(),
        email: v.email.trim(),
        phone: normalizeJordanPhone(v.phone),
        password: v.password,
        company:
          v.accountType === 'customer'
            ? undefined
            : {
                name: v.company.name.trim(),
                businessTypes: v.company.businessTypes,
                governorate: v.company.governorate,
                description: v.company.description,
              },
      });
      // the account exists and the user is signed in: finish the chosen biometric setup right here
      if (v.quickFace || v.quickFingerprint) {
        this.wantFingerprint.set(v.quickFingerprint);
        this.wantFace.set(v.quickFace);
        this.newProfile = profile;
        this.step.set('enroll');
        return;
      }
      // pending companies and providers wait for approval on their own page
      await this.router.navigateByUrl(profile.status === 'active' ? roleHome(profile.role) : '/auth/pending');
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
