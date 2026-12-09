import { Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { AuthService } from '../../../../../core/auth/auth.service';
import { ApiError } from '../../../../../core/data/mock-api.service';
import { UserService } from '../../../../../core/data/user.service';
import { GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { Address, Governorate, UserRecord } from '../../../../../core/data/user-company.models';
import { jordanPhoneValidator, normalizeJordanPhone, personNameValidator } from '../../../../../shared/validators';

const LABELS = ['Home', 'Work', 'Event venue', 'Other'];

/** My Addresses (ACC-03, page 39): delivery addresses and event locations kept in `users.addresses`. */
@Component({
  selector: 'app-my-addresses',
  standalone: false,
  templateUrl: './my-addresses.component.html',
  styleUrls: ['./my-addresses.component.css'],
})
export class MyAddressesComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UserService);

  readonly labels = LABELS;
  readonly governorates = GOVERNORATES;
  readonly record = signal<UserRecord | null>(null);
  readonly addresses = signal<Address[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  /** null = form closed, '' = adding a new address, otherwise the id being edited. */
  readonly editing = signal<string | null>(null);

  readonly form = new FormGroup({
    label: new FormControl('Home', { nonNullable: true, validators: [Validators.required] }),
    recipientName: new FormControl('', { nonNullable: true, validators: [Validators.required, personNameValidator] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, jordanPhoneValidator] }),
    line1: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(3), Validators.maxLength(120)] }),
    line2: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(60)] }),
    governorate: new FormControl<Governorate>('Amman', { nonNullable: true }),
    postalCode: new FormControl('', { nonNullable: true, validators: [Validators.pattern(/^\d{0,6}$/)] }),
    notes: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] }),
    isDefault: new FormControl(false, { nonNullable: true }),
  });

  async ngOnInit(): Promise<void> {
    const me = this.auth.user();
    if (!me) return;
    try {
      const rec = await this.users.getById(me.id);
      if (!rec) throw new Error('missing');
      this.record.set(rec);
      this.addresses.set(rec.addresses ?? []);
    } catch {
      this.error.set('Could not load your addresses. Please refresh the page.');
    } finally {
      this.loading.set(false);
    }
  }

  startAdd(): void {
    const rec = this.record();
    this.form.reset({
      label: 'Home',
      recipientName: rec?.name ?? '',
      phone: '',
      line1: '',
      line2: '',
      city: '',
      governorate: 'Amman',
      postalCode: '',
      notes: '',
      isDefault: this.addresses().length === 0,
    });
    this.editing.set('');
  }

  startEdit(a: Address): void {
    this.form.reset({ ...a });
    this.editing.set(a.id);
  }

  cancel(): void {
    this.editing.set(null);
    this.error.set('');
  }

  async save(): Promise<void> {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const id = this.editing();
    const entry: Address = {
      id: id || `addr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      label: v.label,
      recipientName: v.recipientName.trim(),
      phone: normalizeJordanPhone(v.phone),
      line1: v.line1.trim(),
      line2: v.line2.trim(),
      city: v.city.trim(),
      governorate: v.governorate,
      postalCode: v.postalCode.trim(),
      country: 'Jordan',
      notes: v.notes.trim(),
      isDefault: v.isDefault,
    };
    let next = id ? this.addresses().map((a) => (a.id === id ? entry : a)) : [...this.addresses(), entry];
    next = this.normalizeDefault(next, entry.isDefault ? entry.id : null);
    if (await this.persist(next)) this.editing.set(null);
  }

  async makeDefault(a: Address): Promise<void> {
    await this.persist(this.normalizeDefault(this.addresses(), a.id));
  }

  async remove(a: Address): Promise<void> {
    if (!confirm(`Delete the address "${a.label}" (${a.line1})?`)) return;
    await this.persist(this.normalizeDefault(this.addresses().filter((x) => x.id !== a.id), null));
  }

  /** Exactly one default while the list is not empty. */
  private normalizeDefault(list: Address[], wantedId: string | null): Address[] {
    if (!list.length) return list;
    const keep = wantedId ?? list.find((a) => a.isDefault)?.id ?? list[0].id;
    return list.map((a) => ({ ...a, isDefault: a.id === keep }));
  }

  private async persist(next: Address[]): Promise<boolean> {
    const rec = this.record();
    if (!rec) return false;
    this.saving.set(true);
    try {
      const updated = await this.users.setAddresses(rec.id, next);
      this.record.set(updated);
      this.addresses.set(updated.addresses);
      return true;
    } catch (err) {
      this.error.set(err instanceof ApiError && err.status < 500 ? err.message : 'Could not save. Please try again.');
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}
