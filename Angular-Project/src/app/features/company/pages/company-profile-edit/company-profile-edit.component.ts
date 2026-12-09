import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ValidatorFn } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../../../shared/shared.module';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, GOVERNORATES } from '../../../../core/data/user-company.models';
import type { BusinessType, CompanyRecord, Governorate, WorkingHours } from '../../../../core/data/user-company.models';
import { emailValidator, jordanPhoneValidator, normalizeJordanPhone } from '../../../../shared/validators';

const url: ValidatorFn = Validators.pattern(/^$|^https?:\/\/\S+$/);
const DAYS: Record<string, string> = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

/**
 * Company Profile Management (COMP-06, page 50). Standalone so both the company and the service-provider
 * dashboards use the same page on their own `profile` route.
 */
@Component({
  selector: 'app-company-profile-edit',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, SharedModule],
  templateUrl: './company-profile-edit.component.html',
  styleUrls: ['./company-profile-edit.component.css'],
})
export class CompanyProfileEditComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);

  readonly types = BUSINESS_TYPES;
  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly governorates = GOVERNORATES;
  readonly dayNames = DAYS;

  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly message = signal<{ ok: boolean; text: string } | null>(null);
  /** Suspended companies cannot edit (COMP-07). */
  readonly locked = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(80)] }),
    legalName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
    tagline: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(1500)] }),
    businessTypes: new FormControl<BusinessType[]>([], { nonNullable: true, validators: [Validators.required, Validators.minLength(1)] }),
    logo: new FormControl('', { nonNullable: true, validators: [url] }),
    cover: new FormControl('', { nonNullable: true, validators: [url] }),
    contact: new FormGroup({
      email: new FormControl('', { nonNullable: true, validators: [emailValidator] }),
      phone: new FormControl('', { nonNullable: true, validators: [jordanPhoneValidator] }),
      whatsapp: new FormControl('', { nonNullable: true, validators: [jordanPhoneValidator] }),
      website: new FormControl('', { nonNullable: true, validators: [url] }),
    }),
    social: new FormGroup({
      instagram: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
      facebook: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
      tiktok: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    }),
    address: new FormGroup({
      line1: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
      city: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(60)] }),
      governorate: new FormControl<Governorate>('Amman', { nonNullable: true }),
      lat: new FormControl<number | null>(null, [Validators.min(-90), Validators.max(90)]),
      lng: new FormControl<number | null>(null, [Validators.min(-180), Validators.max(180)]),
    }),
    serviceAreas: new FormControl<Governorate[]>([], { nonNullable: true }),
    offersDelivery: new FormControl(false, { nonNullable: true }),
    foundedYear: new FormControl<number | null>(null, [Validators.min(1900), Validators.max(new Date().getFullYear())]),
    gallery: new FormArray<FormControl<string>>([]),
    portfolio: new FormArray<FormGroup>([]),
    workingHours: new FormArray<FormGroup>([]),
  });

  get gallery(): FormArray<FormControl<string>> {
    return this.form.controls.gallery;
  }
  get portfolio(): FormArray<FormGroup> {
    return this.form.controls.portfolio;
  }
  get hours(): FormArray<FormGroup> {
    return this.form.controls.workingHours;
  }

  async ngOnInit(): Promise<void> {
    await this.auth.whenReady();
    const me = this.auth.user();
    try {
      const c = me?.companyId ? await this.companies.getById(me.companyId) : me ? await this.companies.findByOwner(me.id) : null;
      if (!c) throw new Error('no company');
      this.company.set(c);
      this.locked.set(c.status === 'suspended');
      this.fill(c);
    } catch {
      this.loadError.set('No company profile was found for your account.');
    } finally {
      this.loading.set(false);
    }
  }

  private fill(c: CompanyRecord): void {
    this.form.patchValue({
      name: c.name, legalName: c.legalName, tagline: c.tagline, description: c.description,
      businessTypes: c.businessTypes, logo: c.logo, cover: c.cover,
      contact: c.contact, social: c.social, address: c.address,
      serviceAreas: c.serviceAreas, offersDelivery: c.offersDelivery, foundedYear: c.foundedYear,
    });
    this.gallery.clear();
    c.gallery.forEach((g) => this.addGallery(g));
    this.portfolio.clear();
    c.portfolio.forEach((p) => this.addPortfolio(p));
    this.hours.clear();
    c.workingHours.forEach((h) => this.hours.push(this.hourGroup(h)));
    if (this.locked()) this.form.disable();
  }

  private hourGroup(h: WorkingHours): FormGroup {
    return new FormGroup({
      day: new FormControl(h.day, { nonNullable: true }),
      open: new FormControl(h.open, { nonNullable: true }),
      close: new FormControl(h.close, { nonNullable: true }),
      closed: new FormControl(h.closed, { nonNullable: true }),
    });
  }

  addGallery(value = ''): void {
    this.gallery.push(new FormControl(value, { nonNullable: true, validators: [Validators.required, Validators.pattern(/^https?:\/\/\S+$/)] }));
  }
  removeGallery(i: number): void {
    this.gallery.removeAt(i);
  }

  addPortfolio(p?: { id: string; title: string; description: string; image: string; eventType: string; year: number }): void {
    this.portfolio.push(
      new FormGroup({
        id: new FormControl(p?.id ?? `pf-${Date.now()}`, { nonNullable: true }),
        title: new FormControl(p?.title ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] }),
        description: new FormControl(p?.description ?? '', { nonNullable: true, validators: [Validators.maxLength(400)] }),
        image: new FormControl(p?.image ?? '', { nonNullable: true, validators: [url] }),
        eventType: new FormControl(p?.eventType ?? '', { nonNullable: true, validators: [Validators.maxLength(40)] }),
        year: new FormControl(p?.year ?? new Date().getFullYear(), { nonNullable: true, validators: [Validators.min(1990), Validators.max(new Date().getFullYear())] }),
      }),
    );
  }
  removePortfolio(i: number): void {
    this.portfolio.removeAt(i);
  }

  toggle<T>(control: FormControl<T[]>, value: T, on: boolean): void {
    const set = new Set(control.value);
    if (on) set.add(value);
    else set.delete(value);
    control.setValue([...set]);
    control.markAsTouched();
  }

  async save(): Promise<void> {
    this.message.set(null);
    const c = this.company();
    if (!c || this.locked()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.message.set({ ok: false, text: 'Please fix the highlighted fields.' });
      return;
    }
    const v = this.form.getRawValue();
    const phone = (s: string) => (s.trim() ? normalizeJordanPhone(s) : '');
    this.saving.set(true);
    try {
      const updated = await this.companies.updateOwnProfile(c.id, {
        name: v.name.trim(),
        legalName: v.legalName.trim(),
        tagline: v.tagline.trim(),
        description: v.description.trim(),
        businessTypes: v.businessTypes,
        logo: v.logo.trim(),
        cover: v.cover.trim(),
        gallery: v.gallery.map((g) => g.trim()),
        portfolio: v.portfolio.map((p) => ({ ...p, title: String(p['title']).trim() })) as CompanyRecord['portfolio'],
        contact: { ...v.contact, email: v.contact.email.trim().toLowerCase(), phone: phone(v.contact.phone), whatsapp: phone(v.contact.whatsapp), website: v.contact.website.trim() },
        social: v.social,
        address: { ...v.address, line1: v.address.line1.trim(), city: v.address.city.trim(), country: 'Jordan' },
        serviceAreas: v.serviceAreas,
        offersDelivery: v.offersDelivery,
        foundedYear: v.foundedYear,
        workingHours: v.workingHours as WorkingHours[],
      }, this.auth.user()!);
      this.company.set(updated);
      this.message.set({ ok: true, text: 'Company profile saved.' });
    } catch {
      this.message.set({ ok: false, text: 'Could not save. Please try again.' });
    } finally {
      this.saving.set(false);
    }
  }
}
