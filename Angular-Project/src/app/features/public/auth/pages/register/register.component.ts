import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { roleHome, type UserRole } from '../../../../../core/auth/auth.models';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const password = group.get('password')?.value;
  const confirm = group.get('confirm')?.value;
  return password === confirm ? null : { mismatch: true };
}

@Component({
  selector: 'app-register',
  standalone: false,
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.css'],
})
export class RegisterComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly form = new FormGroup(
    {
      accountType: new FormControl<Exclude<UserRole, 'admin'>>('customer', { nonNullable: true }),
      email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
      password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(6)] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: [passwordsMatch] },
  );
  readonly accountTypes: { value: Exclude<UserRole, 'admin'>; label: string }[] = [
    { value: 'customer', label: 'Customer' },
    { value: 'company', label: 'Company (equipment owner)' },
    { value: 'service_provider', label: 'Service provider' },
  ];
  readonly loading = signal(false);
  readonly error = signal('');

  get email() {
    return this.form.controls.email;
  }
  get password() {
    return this.form.controls.password;
  }
  get confirm() {
    return this.form.controls.confirm;
  }

  async submit(): Promise<void> {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    try {
      const { accountType, email, password } = this.form.getRawValue();
      const profile = await this.auth.register(email.trim(), password, accountType);
      // pending companies and providers wait for approval, so they land on the home page
      await this.router.navigateByUrl(profile.status === 'active' ? roleHome(profile.role) : '/');
    } catch (err) {
      this.error.set(err instanceof AuthFailure ? err.message : 'Something went wrong. Please try again.');
    } finally {
      this.loading.set(false);
    }
  }
}
