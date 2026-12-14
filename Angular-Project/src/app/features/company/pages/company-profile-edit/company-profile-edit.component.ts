import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ValidatorFn } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../../../shared/shared.module';
import { AuthService } from '../../../../core/auth/auth.service';
import { CompanyService } from '../../../../core/data/company.service';
import { NotificationService } from '../../../../core/data/notification.service';
import { BUSINESS_TYPE_LABELS, GOVERNORATES } from '../../../../core/data/user-company.models';
import type { BusinessProfile, CompanyRecord, Governorate, WorkingHours } from '../../../../core/data/user-company.models';
import { COMPANY_TYPE_LABELS, activityLabel, categoryLabel, companyKind, validateProfilePatch } from '../../../../core/data/company-directory';
import { CATEGORY_FIELDS } from '../../../../core/auth/registration.models';
import type { CategoryField } from '../../../../core/auth/registration.models';
import { CategoryService } from '../../../../core/services/category.service';
import { emailValidator, jordanPhoneValidator, normalizeJordanPhone } from '../../../../shared/validators';
import { ReviewPanelComponent } from '../../../../members/nada/reviews/review-panel.component';
import { compressImageFile } from '../../../../core/services/image-compression';
import { isUploadedPhoto, MAX_TOTAL_IMAGE_DATA_CHARS } from '../../../../core/services/image-links';

const url: ValidatorFn = Validators.pattern(/^$|^https?:\/\/\S+$/);
const portfolioImage: ValidatorFn = (control) => {
  const value = String(control.value ?? '').trim();
  return !value || /^https?:\/\/\S+$/.test(value) || isUploadedPhoto(value) ? null : { portfolioImage: true };
};
const DAYS: Record<string, string> = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };

/**
 * Company Profile Management (COMP-06, page 50). Standalone so both the company and the service-provider
 * dashboards use the same page on their own `profile` route.
 */
@Component({
  selector: 'app-company-profile-edit',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule, SharedModule, ReviewPanelComponent],
  templateUrl: './company-profile-edit.component.html',
  styleUrls: ['./company-profile-edit.component.css'],
})
export class CompanyProfileEditComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyService);
  private readonly notifications = inject(NotificationService);
  private readonly categories = inject(CategoryService);

  readonly kindLabels = COMPANY_TYPE_LABELS;
  readonly typeLabels = BUSINESS_TYPE_LABELS;
  readonly governorates = GOVERNORATES;
  readonly dayNames = DAYS;

  readonly company = signal<CompanyRecord | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly message = signal<{ ok: boolean; text: string } | null>(null);
  readonly portfolioImageError = signal('');
  readonly portfolioImageBusy = signal<number | null>(null);
  /** Suspended companies cannot edit (COMP-07). */
  readonly locked = signal(false);
  /** Read-only: the account type, the service category and the sale/rent activity are fixed at registration. */
  readonly kind = signal<'equipment_company' | 'service_provider'>('equipment_company');
  readonly categoryName = signal('');
  readonly activity = signal('');
  /** The category questions of a service provider (same ones as registration) and the product categories of an equipment company. */
  readonly fields = signal<readonly CategoryField[]>([]);
  readonly productCategories = signal<{ id: string; name: string }[]>([]);
  readonly cat = new FormGroup<Record<string, FormControl<any>>>({});

  /** Tabs organize the same form below; nothing here changes validation, permissions or save(). */
  readonly activeTab = signal<'overview' | 'contact' | 'gallery' | 'portfolio' | 'reviews'>('overview');

  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2), Validators.maxLength(80)] }),
    legalName: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
    tagline: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(20), Validators.maxLength(1500)] }),
    serviceScope: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }),
    specializationCategoryIds: new FormControl<string[]>([], { nonNullable: true }),
    logo: new FormControl('', { nonNullable: true, validators: [Validators.required, url] }),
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
      this.kind.set(companyKind(c));
      this.activity.set(activityLabel(c.equipmentActivity));
      const slug = await this.companies.categorySlugOf(c).catch(() => null);
      this.categoryName.set(categoryLabel(slug));
      if (slug) this.setFields(CATEGORY_FIELDS[slug], c.categoryProfile);
      if (companyKind(c) === 'equipment_company') {
        this.productCategories.set((await this.categories.list().catch(() => [])).filter((x) => x.kind === 'product' && x.isActive).map((x) => ({ id: x.id, name: x.name })));
      }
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
      serviceScope: c.serviceScope ?? '', specializationCategoryIds: c.specializationCategoryIds ?? [], logo: c.logo, cover: c.cover,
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

  private setFields(fields: readonly CategoryField[], values: CompanyRecord['categoryProfile']): void {
    this.fields.set(fields);
    for (const f of fields) {
      const v = values?.[f.key];
      const initial = f.kind === 'multi' ? (Array.isArray(v) ? v : []) : f.kind === 'number' ? (typeof v === 'number' ? v : null) : typeof v === 'string' ? v : '';
      this.cat.addControl(f.key, new FormControl<any>(initial, f.required ? [Validators.required] : []));
    }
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
        id: new FormControl(p?.id ?? `pf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, { nonNullable: true }),
        title: new FormControl(p?.title ?? '', { nonNullable: true, validators: [Validators.required, Validators.maxLength(80)] }),
        description: new FormControl(p?.description ?? '', { nonNullable: true, validators: [Validators.maxLength(400)] }),
        image: new FormControl(p?.image ?? '', { nonNullable: true, validators: [portfolioImage] }),
        eventType: new FormControl(p?.eventType ?? '', { nonNullable: true, validators: [Validators.maxLength(40)] }),
        year: new FormControl(p?.year ?? new Date().getFullYear(), { nonNullable: true, validators: [Validators.min(1990), Validators.max(new Date().getFullYear())] }),
      }),
    );
  }
  removePortfolio(i: number): void {
    this.portfolio.removeAt(i);
    this.portfolioImageError.set('');
  }

  async onPortfolioImageSelected(index: number, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.portfolioImageError.set('');
    if (!file || this.locked() || this.saving() || this.portfolioImageBusy() !== null) return;

    this.portfolioImageBusy.set(index);
    try {
      const { dataUrl } = await compressImageFile(file);
      const existingBytes = this.portfolio.controls.reduce((total, item, itemIndex) => {
        if (itemIndex === index) return total;
        const image = String(item.get('image')?.value ?? '');
        return total + (isUploadedPhoto(image) ? image.length : 0);
      }, 0);
      if (existingBytes + dataUrl.length > MAX_TOTAL_IMAGE_DATA_CHARS) {
        this.portfolioImageError.set('The portfolio photos are too large to save together. Remove an image or choose smaller photos.');
        return;
      }
      this.portfolio.at(index).get('image')?.setValue(dataUrl);
      this.portfolio.at(index).get('image')?.markAsDirty();
    } catch (error) {
      this.portfolioImageError.set(error instanceof Error ? error.message : 'This image could not be added. Choose a JPG, PNG or WEBP image.');
    } finally {
      this.portfolioImageBusy.set(null);
    }
  }

  removePortfolioImage(index: number): void {
    this.portfolio.at(index).get('image')?.setValue('');
    this.portfolio.at(index).get('image')?.markAsDirty();
    this.portfolioImageError.set('');
  }

  toggle<T>(control: FormControl<T[]>, value: T, on: boolean): void {
    const set = new Set(control.value);
    if (on) set.add(value);
    else set.delete(value);
    control.setValue([...set]);
    control.markAsTouched();
  }

  /** The category answers, without the empty ones (the same shape registration stored). */
  private answers(): Record<string, string | number | string[]> {
    const out: Record<string, string | number | string[]> = {};
    for (const f of this.fields()) {
      const v = this.cat.controls[f.key]?.value;
      if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
      out[f.key] = typeof v === 'string' ? v.trim() : v;
    }
    return out;
  }

  async save(): Promise<void> {
    this.message.set(null);
    const c = this.company();
    if (!c || this.locked() || this.saving()) return; // a second click while saving does nothing
    if (this.form.invalid || this.cat.invalid) {
      this.cat.markAllAsTouched();
      this.form.markAllAsTouched();
      this.message.set({ ok: false, text: 'Please fix the highlighted fields.' });
      return;
    }
    const portfolioImageDataSize = this.portfolio.controls.reduce((total, item) => {
      const image = String(item.get('image')?.value ?? '');
      return total + (isUploadedPhoto(image) ? image.length : 0);
    }, 0);
    if (portfolioImageDataSize > MAX_TOTAL_IMAGE_DATA_CHARS) {
      this.portfolioImageError.set('The portfolio photos are too large to save together. Remove an image or choose smaller photos.');
      this.activeTab.set('portfolio');
      return;
    }
    const v = this.form.getRawValue();
    const phone = (s: string) => (s.trim() ? normalizeJordanPhone(s) : '');
    const patch: Partial<BusinessProfile> = {
        name: v.name.trim(),
        legalName: v.legalName.trim(),
        tagline: v.tagline.trim(),
        description: v.description.trim(),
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
    };
    if (this.kind() === 'service_provider') {
      patch.serviceScope = v.serviceScope.trim();
      patch.categoryProfile = this.answers();
    } else {
      patch.specializationCategoryIds = v.specializationCategoryIds;
    }
    const slug = await this.companies.categorySlugOf(c).catch(() => null);
    const problems = validateProfilePatch(patch, c, slug);
    if (problems.length) {
      this.message.set({ ok: false, text: problems.join(' ') });
      return;
    }
    this.saving.set(true);
    try {
      const updated = await this.companies.updateOwnProfile(c.id, patch, this.auth.user()!);
      this.company.set(updated);
      if (c.status === 'pending') {
        const notified = await this.notifications.notifyRole(
          'admin', 'account_review', 'Company application updated',
          `${updated.name} updated its application and sent it back for review.`,
          '/dashboard/admin/companies', { type: 'company', refId: updated.id },
        );
        this.message.set({
          ok: true,
          text: notified
            ? 'Your updates were sent to the administrator for review. Your application remains pending.'
            : 'Your updates were saved, but the administrator could not be notified. Your application remains pending.',
        });
      } else {
        this.message.set({ ok: true, text: 'Company profile saved.' });
      }
    } catch (e) {
      const status = (e as { status?: number })?.status;
      this.message.set({ ok: false, text: status === 400 || status === 403 || status === 401 ? (e as Error).message : 'Could not save. Please try again.' });
    } finally {
      this.saving.set(false);
    }
  }
}
