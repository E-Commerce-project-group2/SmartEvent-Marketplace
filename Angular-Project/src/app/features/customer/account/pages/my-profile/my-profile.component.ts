import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { ApiError } from '../../../../../core/data/mock-api.service';
import { UserService } from '../../../../../core/data/user.service';
import type { CompanyRecord, UserRecord } from '../../../../../core/data/user-company.models';
import {
  emailValidator,
  jordanPhoneValidator,
  normalizeJordanPhone,
  passwordsMatchValidator,
  personNameValidator,
  strongPasswordValidator,
} from '../../../../../shared/validators';

/** My Profile (ACC-02, page 38) with password and email change (ACC-04). */
@Component({
  selector: 'app-my-profile',
  standalone: false,
  templateUrl: './my-profile.component.html',
  styleUrls: ['./my-profile.component.css'],
})
export class MyProfileComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);
  private readonly companies = inject(CompanyService);
  /** The business this account belongs to (company and service-provider accounts), read-only here. */
  readonly company = signal<CompanyRecord | null>(null);
  readonly record = signal<UserRecord | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');

  readonly profileForm = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, personNameValidator] }),
    phone: new FormControl('', { nonNullable: true, validators: [jordanPhoneValidator] }),
    avatar: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^$|^https?:\/\/\S+$/)] }),
    language: new FormControl<'en' | 'ar'>('en', { nonNullable: true }),
    emailNotifications: new FormControl(true, { nonNullable: true }),
    smsNotifications: new FormControl(false, { nonNullable: true }),
    marketingEmails: new FormControl(false, { nonNullable: true }),
  });
  readonly profileMsg = signal<{ ok: boolean; text: string } | null>(null);
  readonly savingProfile = signal(false);

  readonly passwordForm = new FormGroup(
    {
      current: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      password: new FormControl('', { nonNullable: true, validators: [Validators.required, strongPasswordValidator] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: passwordsMatchValidator },
  );
  readonly passwordMsg = signal<{ ok: boolean; text: string } | null>(null);
  readonly savingPassword = signal(false);

  readonly emailForm = new FormGroup({
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator] }),
  });
  readonly emailMsg = signal<{ ok: boolean; text: string } | null>(null);
  readonly savingEmail = signal(false);

  async ngOnInit(): Promise<void> {
    const me = this.auth.user();
    if (!me) return;
    try {
      const rec = await this.users.getById(me.id);
      if (!rec) throw new Error('Profile not found');
      this.record.set(rec);
      if (rec.companyId) this.company.set(await this.companies.getById(rec.companyId).catch(() => null));
      this.profileForm.reset({
        name: rec.name,
        phone: rec.phone,
        avatar: rec.avatar,
        language: rec.preferences.language,
        emailNotifications: rec.preferences.emailNotifications,
        smsNotifications: rec.preferences.smsNotifications,
        marketingEmails: rec.preferences.marketingEmails,
      });
    } catch {
      this.loadError.set('Could not load your profile. Please refresh the page.');
    } finally {
      this.loading.set(false);
    }
  }

  async saveProfile(): Promise<void> {
    this.profileMsg.set(null);
    const rec = this.record();
    if (!rec) return;
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const v = this.profileForm.getRawValue();
    this.savingProfile.set(true);
    try {
      const updated = await this.users.updateProfile(rec.id, {
        name: v.name.trim(),
        phone: v.phone.trim() ? normalizeJordanPhone(v.phone) : '',
        avatar: v.avatar.trim(),
        preferences: {
          ...rec.preferences,
          language: v.language,
          emailNotifications: v.emailNotifications,
          smsNotifications: v.smsNotifications,
          marketingEmails: v.marketingEmails,
        },
      });
      this.record.set(updated);
      await this.auth.refreshProfile(); // navbar shows the new name
      this.profileMsg.set({ ok: true, text: 'Profile saved.' });
    } catch (err) {
      this.profileMsg.set({ ok: false, text: err instanceof ApiError && err.status < 500 ? err.message : 'Could not save your profile. Please try again.' });
    } finally {
      this.savingProfile.set(false);
    }
  }

  async changePassword(): Promise<void> {
    this.passwordMsg.set(null);
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const v = this.passwordForm.getRawValue();
    this.savingPassword.set(true);
    try {
      await this.auth.changePassword(v.current, v.password);
      this.passwordForm.reset();
      this.passwordMsg.set({ ok: true, text: 'Password changed.' });
    } catch (err) {
      this.passwordMsg.set({ ok: false, text: err instanceof AuthFailure ? err.message : 'Could not change the password.' });
    } finally {
      this.savingPassword.set(false);
    }
  }

  async changeEmail(): Promise<void> {
    this.emailMsg.set(null);
    if (this.emailForm.invalid) {
      this.emailForm.markAllAsTouched();
      return;
    }
    const v = this.emailForm.getRawValue();
    this.savingEmail.set(true);
    try {
      await this.auth.requestEmailChange(v.password, v.email);
      this.emailForm.reset();
      this.emailMsg.set({ ok: true, text: `We sent a confirmation link to ${v.email.trim()}. Your email changes after you open it; then sign in again with the new address.` });
    } catch (err) {
      this.emailMsg.set({ ok: false, text: err instanceof AuthFailure ? err.message : 'Could not change the email.' });
    } finally {
      this.savingEmail.set(false);
    }
  }
}
