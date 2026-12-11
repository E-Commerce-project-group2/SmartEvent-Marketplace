import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import type { Subscription } from 'rxjs';
import { AuthFailure, AuthService } from '../../../../../core/auth/auth.service';
import { SERVICE_CATEGORY_SLUGS } from '../../../../../core/auth/authorization.models';
import type { ServiceCategorySlug } from '../../../../../core/auth/authorization.models';
import {
  CATEGORY_FIELDS,
  CATEGORY_LABELS,
  isBusinessPhone,
  isImageReference,
  normalizeJordanNumber,
  COMMERCIAL_REG_RULE,
  MAX_GALLERY_PHOTOS,
  MIN_GALLERY_PHOTOS,
  TAX_NUMBER_RULE,
  sanitizeDraft,
  serviceRowFor,
  validateRegistration,
} from '../../../../../core/auth/registration.models';
import type {
  CatalogCategory,
  CategoryAnswers,
  CategoryField,
  PublicAccountType,
  RegisterInput,
  RegistrationBusiness,
} from '../../../../../core/auth/registration.models';
import { imageFileToDataUrl } from '../../../../../core/auth/image-upload';
import type { UploadKind } from '../../../../../core/auth/image-upload';
import { CategoryService } from '../../../../../core/services/category.service';
import { GOVERNORATES } from '../../../../../core/data/user-company.models';
import type { Governorate } from '../../../../../core/data/user-company.models';
import {
  emailValidator,
  jordanPhoneValidator,
  passwordsMatchValidator,
  personNameValidator,
  strongPasswordValidator,
} from '../../../../../shared/validators';

export type StepId = 'type' | 'account' | 'extras' | 'business' | 'category' | 'details' | 'review';

interface StepInfo {
  id: StepId;
  label: string;
}

const STEPS: Record<PublicAccountType, StepInfo[]> = {
  customer: [
    { id: 'type', label: 'Account type' },
    { id: 'account', label: 'Your details' },
    { id: 'extras', label: 'Profile' },
    { id: 'review', label: 'Review' },
  ],
  company: [
    { id: 'type', label: 'Account type' },
    { id: 'account', label: 'Your details' },
    { id: 'business', label: 'Business' },
    { id: 'review', label: 'Review' },
  ],
  service_provider: [
    { id: 'type', label: 'Account type' },
    { id: 'account', label: 'Your details' },
    { id: 'category', label: 'Category' },
    { id: 'business', label: 'Business' },
    { id: 'details', label: 'Services' },
    { id: 'review', label: 'Review' },
  ],
};

const DRAFT_KEY = 'se.register.draft.v1';

const bizPhoneValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').trim();
  return !v || isBusinessPhone(v) ? null : { bizPhone: true };
};
/** Between MIN_GALLERY_PHOTOS and MAX_GALLERY_PHOTOS photos. */
const galleryValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const n = Array.isArray(c.value) ? c.value.length : 0;
  return n < MIN_GALLERY_PHOTOS ? { galleryMin: true } : n > MAX_GALLERY_PHOTOS ? { galleryMax: true } : null;
};
const imageValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  isImageReference(String(c.value ?? '').trim()) ? null : { image: true };
/** Length of the trimmed text (spaces do not count); an empty value is left to `required`. */
const lengthBetween =
  (min: number, max: number): ValidatorFn =>
  (c: AbstractControl): ValidationErrors | null => {
    const n = String(c.value ?? '').trim().length;
    if (n === 0) return null;
    if (n < min) return { minlength: { requiredLength: min } };
    return n > max ? { maxlength: { requiredLength: max } } : null;
  };
const pickOne: ValidatorFn = (c: AbstractControl): ValidationErrors | null => (Array.isArray(c.value) && c.value.length > 0 ? null : { pick: true });
const addressAllOrNone: ValidatorFn = (g: AbstractControl): ValidationErrors | null => {
  const line = String(g.get('line1')?.value ?? '').trim();
  const city = String(g.get('city')?.value ?? '').trim();
  return (line || city) && !(line.length >= 5 && city.length >= 2) ? { addressPartial: true } : null;
};

type AnswerControl = FormControl<string | number | string[] | null>;

/**
 * Registration wizard for the three public account types (customer, equipment company, service provider).
 * Steps are checked one at a time, and the whole request is checked again by AuthService.register() before anything
 * is created. That is frontend validation: MockAPI does not check anything (docs/REGISTRATION.md).
 * Passwords are never written to the draft kept in sessionStorage.
 */
@Component({
  selector: 'app-register',
  standalone: false,
  templateUrl: './register.component.html',
  styleUrls: ['../../auth-shell.css', './register.component.css', './register-look.css'],
})
export class RegisterComponent implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly categoryApi = inject(CategoryService);
  private sub: Subscription | null = null;

  readonly governorates: Governorate[] = GOVERNORATES;
  readonly accountTypes: { value: PublicAccountType; label: string; hint: string; points: string[] }[] = [
    { value: 'customer', label: 'Customer', hint: 'Plan events, book venues and rent equipment.', points: ['Quick sign-up', 'No approval needed'] },
    { value: 'company', label: 'Equipment company', hint: 'List equipment for sale or rental.', points: ['Sale, rental or both', 'Admin approval'] },
    { value: 'service_provider', label: 'Service provider', hint: 'Offer one specialised event service.', points: ['One of 8 categories', 'Admin approval'] },
  ];

  // ---------- forms ----------
  readonly type = new FormControl<PublicAccountType | null>(null, { validators: [Validators.required] });
  readonly account = new FormGroup(
    {
      name: new FormControl('', { nonNullable: true, validators: [Validators.required, personNameValidator] }),
      email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator, Validators.maxLength(120)] }),
      phone: new FormControl('', { nonNullable: true, validators: [Validators.required, jordanPhoneValidator] }),
      password: new FormControl('', { nonNullable: true, validators: [Validators.required, strongPasswordValidator, Validators.maxLength(128)] }),
      confirm: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    },
    { validators: [passwordsMatchValidator] },
  );
  readonly extras = new FormGroup(
    {
      avatar: new FormControl('', { nonNullable: true, validators: [imageValidator] }),
      line1: new FormControl('', { nonNullable: true, validators: [lengthBetween(5, 120)] }),
      city: new FormControl('', { nonNullable: true, validators: [lengthBetween(2, 60)] }),
      governorate: new FormControl<Governorate>('Amman', { nonNullable: true }),
    },
    { validators: [addressAllOrNone] },
  );
  readonly business = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, lengthBetween(2, 80)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, emailValidator, Validators.maxLength(120)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.required, bizPhoneValidator] }),
    governorate: new FormControl<Governorate>('Amman', { nonNullable: true, validators: [Validators.required] }),
    city: new FormControl('', { nonNullable: true, validators: [Validators.required, lengthBetween(2, 60)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.required, lengthBetween(5, 120)] }),
    description: new FormControl('', { nonNullable: true, validators: [Validators.required, lengthBetween(20, 500)] }),
    logo: new FormControl('', { nonNullable: true, validators: [Validators.required, imageValidator] }),
    cover: new FormControl('', { nonNullable: true, validators: [imageValidator] }),
  });
  /** Trade licence and photos of a company or provider, shown on the Business step and checked by the admin before approval. */
  readonly equipment = new FormGroup({
    registrationNo: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(COMMERCIAL_REG_RULE)] }),
    taxNumber: new FormControl('', { nonNullable: true, validators: [Validators.pattern(TAX_NUMBER_RULE)] }),
    licenseDocument: new FormControl('', { nonNullable: true, validators: [Validators.required, imageValidator] }),
    gallery: new FormControl<string[]>([], { nonNullable: true, validators: [galleryValidator] }),
  });
  readonly maxGalleryPhotos = MAX_GALLERY_PHOTOS;
  readonly minGalleryPhotos = MIN_GALLERY_PHOTOS;
  readonly category = new FormControl<string | null>(null, { validators: [Validators.required] });
  readonly answers = new FormGroup<Record<string, AnswerControl>>({});
  readonly details = new FormGroup({
    scope: new FormControl('', { nonNullable: true, validators: [Validators.required, lengthBetween(10, 300)] }),
    locations: new FormControl<Governorate[]>([], { nonNullable: true, validators: [pickOne] }),
    answers: this.answers,
  });
  readonly terms = new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] });

  // ---------- state ----------
  readonly step = signal<StepId>('type');
  readonly loading = signal(false);
  /** Which picture is being prepared, and the last problem per picture (shown under it). */
  readonly uploading = signal<UploadKind | null>(null);
  readonly pictureError = signal<Partial<Record<UploadKind, string>>>({});
  readonly error = signal('');
  readonly catalog = signal<CatalogCategory[]>([]);
  readonly catalogState = signal<'loading' | 'ready' | 'failed'>('loading');
  readonly accountType = signal<PublicAccountType | null>(null);
  /** True when the form was refilled from a saved draft; the password is never in a draft, so it must be typed again. */
  readonly restored = signal(false);

  readonly steps = computed<StepInfo[]>(() => STEPS[this.accountType() ?? 'customer']);
  readonly stepIndex = computed(() => Math.max(0, this.steps().findIndex((s) => s.id === this.step())));
  readonly isSeller = computed(() => this.accountType() === 'company' || this.accountType() === 'service_provider');
  readonly isLast = computed(() => this.step() === 'review');

  /** The eight categories. A category with no usable row in the shared catalog is shown as unavailable and cannot be chosen. */
  readonly providerCategories = computed(() =>
    SERVICE_CATEGORY_SLUGS.map((slug, i) => {
      const row = serviceRowFor({ categories: this.catalog() }, slug);
      return { slug, label: CATEGORY_LABELS[slug], id: row?.id ?? null, available: row !== null, number: i + 1 };
    }),
  );
  readonly productCategories = computed(() => this.catalog().filter((c) => c.kind === 'product' && c.isActive));
  readonly selectedSlug = signal<ServiceCategorySlug | null>(null);
  readonly categoryFields = computed<readonly CategoryField[]>(() => (this.selectedSlug() ? CATEGORY_FIELDS[this.selectedSlug()!] : []));
  readonly categoryLabel = computed(() => (this.selectedSlug() ? CATEGORY_LABELS[this.selectedSlug()!] : ''));

  ngOnInit(): void {
    // choosing a type decides which steps exist and which groups are checked
    this.sub = this.type.valueChanges.subscribe((t) => this.accountType.set(t));
    this.restoreDraft();
    void this.loadCatalog();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  async loadCatalog(): Promise<void> {
    this.catalogState.set('loading');
    try {
      this.catalog.set(await this.categoryApi.list());
      this.catalogState.set('ready');
      const id = this.category.value;
      if (id) this.chooseCategory(id, this.pendingAnswers);
    } catch {
      this.catalogState.set('failed');
    }
  }

  // ---------- navigation ----------
  private groupFor(id: StepId): AbstractControl {
    switch (id) {
      case 'type': return this.type;
      case 'account': return this.account;
      case 'extras': return this.extras;
      case 'business': return this.business;
      case 'category': return this.category;
      case 'details': return this.details;
      default: return this.terms;
    }
  }

  /** True when the step can be left. The category step also needs a category that really exists in the API. */
  stepValid(id: StepId): boolean {
    if (id === 'category') return this.category.valid && this.providerCategories().some((c) => c.id === this.category.value);
    if (id === 'business') return this.business.valid && this.equipment.valid;
    return this.groupFor(id).valid;
  }

  next(): void {
    this.error.set('');
    const current = this.step();
    const group = this.groupFor(current);
    group.markAllAsTouched();
    if (current === 'business') this.equipment.markAllAsTouched();
    if (!this.stepValid(current)) {
      this.focusFirstInvalid();
      return;
    }
    const i = this.stepIndex();
    if (i < this.steps().length - 1) this.go(this.steps()[i + 1]!.id);
  }

  back(): void {
    this.error.set('');
    const i = this.stepIndex();
    if (i > 0) this.go(this.steps()[i - 1]!.id);
  }

  /** Jump to an earlier step (progress bar or the Edit links); a step ahead can only be reached with Continue. */
  goTo(id: StepId): void {
    const target = this.steps().findIndex((s) => s.id === id);
    if (target >= 0 && target < this.stepIndex()) this.go(id);
  }

  private go(id: StepId): void {
    this.step.set(id);
    this.saveDraft();
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      document.querySelector('.steps')?.scrollIntoView?.({ block: 'start' }); // keep the progress bar in view after a step change
      (document.getElementById('step-title') as HTMLElement | null)?.focus({ preventScroll: true });
    }, 0);
  }

  private focusFirstInvalid(): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => (document.querySelector('.wizard .ng-invalid:not(form):not(fieldset):not(div)') as HTMLElement | null)?.focus(), 0);
  }

  // ---------- selection helpers ----------
  chooseType(t: PublicAccountType): void {
    this.type.setValue(t);
    this.type.markAsDirty();
    this.error.set('');
  }

  chooseCategory(id: string, restored: CategoryAnswers = {}): void {
    const row = this.providerCategories().find((c) => c.id === id);
    if (!row?.available) return; // unavailable (for example Delivery before CAT-03): never selectable
    const changed = this.category.value !== id || this.selectedSlug() !== row.slug;
    this.category.setValue(id);
    this.category.markAsDirty();
    this.selectedSlug.set(row.slug);
    if (!changed && Object.keys(this.answers.controls).length) return;
    for (const key of Object.keys(this.answers.controls)) (this.answers as FormGroup).removeControl(key);
    for (const f of CATEGORY_FIELDS[row.slug]) {
      const validators: ValidatorFn[] = [];
      if (f.kind === 'multi') {
        if (f.required) validators.push(pickOne);
        this.answers.addControl(f.key, new FormControl<string | number | string[] | null>(Array.isArray(restored[f.key]) ? (restored[f.key] as string[]) : [], { validators }));
        continue;
      }
      if (f.required) validators.push(Validators.required);
      if (f.kind === 'number') validators.push(Validators.min(f.min ?? 1), Validators.max(f.max ?? 100000));
      if (f.kind === 'textarea' || f.kind === 'text') validators.push(lengthBetween(2, f.max ?? 300));
      const r = restored[f.key];
      this.answers.addControl(f.key, new FormControl<string | number | string[] | null>(r !== undefined && !Array.isArray(r) ? r : f.kind === 'number' ? null : '', { validators }));
    }
    this.pendingAnswers = {};
  }
  private pendingAnswers: CategoryAnswers = {};

  answer(key: string): AnswerControl {
    return this.answers.controls[key]!;
  }

  isChecked(ctrl: AbstractControl | null, option: string): boolean {
    return Array.isArray(ctrl?.value) && (ctrl!.value as string[]).includes(option);
  }

  toggle(ctrl: AbstractControl | null, option: string, checked: boolean): void {
    if (!ctrl) return;
    const now = (Array.isArray(ctrl.value) ? ctrl.value : []) as string[];
    ctrl.setValue(checked ? [...now.filter((x) => x !== option), option] : now.filter((x) => x !== option));
    ctrl.markAsDirty();
    ctrl.markAsTouched();
  }

  // ---------- pictures ----------
  /** A picture chosen from the computer: shrunk in the browser and kept in the field, then saved with the account. */
  async pickPicture(control: FormControl<string>, kind: UploadKind, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = ''; // choosing the same file again still fires a change
    if (!file) return;
    this.uploading.set(kind);
    this.pictureError.update((e) => ({ ...e, [kind]: '' }));
    try {
      control.setValue(await imageFileToDataUrl(file, kind));
    } catch (err) {
      this.pictureError.update((e) => ({ ...e, [kind]: err instanceof Error ? err.message : 'Could not read the image.' }));
    } finally {
      control.markAsTouched();
      control.markAsDirty();
      this.uploading.set(null);
    }
  }

  /** The problem shown under a picture: a file that could not be used, otherwise the field's own rule. */
  pictureMsg(control: FormControl<string>, kind: UploadKind, label: string): string {
    return this.pictureError()[kind] || this.msg(control, label);
  }

  clearPicture(control: FormControl<string>, kind: UploadKind): void {
    this.pictureError.update((e) => ({ ...e, [kind]: '' }));
    control.setValue('');
    control.markAsTouched();
    control.markAsDirty();
  }

  /** Product photos chosen from the computer (several at once), each shrunk like the logo, up to MAX_GALLERY_PHOTOS. */
  async addGalleryPhotos(input: HTMLInputElement): Promise<void> {
    const control = this.equipment.controls.gallery;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    const room = MAX_GALLERY_PHOTOS - control.value.length;
    this.uploading.set('gallery');
    this.pictureError.update((e) => ({ ...e, gallery: files.length > room ? `You can add up to ${MAX_GALLERY_PHOTOS} photos.` : '' }));
    try {
      for (const file of files.slice(0, Math.max(0, room))) {
        try {
          control.setValue([...control.value, await imageFileToDataUrl(file, 'gallery')]);
        } catch (err) {
          this.pictureError.update((e) => ({ ...e, gallery: err instanceof Error ? err.message : 'Could not read the image.' }));
        }
      }
    } finally {
      control.markAsTouched();
      control.markAsDirty();
      this.uploading.set(null);
    }
  }

  removeGalleryPhoto(index: number): void {
    const control = this.equipment.controls.gallery;
    control.setValue(control.value.filter((_, i) => i !== index));
    this.pictureError.update((e) => ({ ...e, gallery: '' }));
    control.markAsDirty();
  }

  /** The text shown under a field. Empty until the person has touched it. */
  msg(c: AbstractControl | null | undefined, label: string): string {
    if (!c || !c.touched || !c.errors) return '';
    const e = c.errors;
    if (e['required'] || e['pick']) return e['pick'] ? `Choose at least one option for ${label.toLowerCase()}.` : `${label} is required.`;
    if (e['email']) return 'Enter a valid email address, for example name@example.com.';
    if (e['phone']) return 'Enter a Jordanian mobile number, for example 079 123 4567.';
    if (e['bizPhone']) return 'The business phone must start with 06, for example 06 123 4567.';
    if (e['galleryMin']) return `Add at least ${MIN_GALLERY_PHOTOS} photos.`;
    if (e['galleryMax']) return `You can add up to ${MAX_GALLERY_PHOTOS} photos.`;
    if (e['name']) return `${label} must be 2 to 60 characters.`;
    if (e['weakPassword']) return 'Use at least 8 characters with a letter and a number.';
    if (e['image']) return 'Choose a JPG, PNG or WEBP picture.';
    if (e['minlength']) return `${label} needs at least ${e['minlength'].requiredLength} characters.`;
    if (e['maxlength']) return `${label} can have at most ${e['maxlength'].requiredLength} characters.`;
    if (e['min'] || e['max']) return `${label} must be a whole number between ${e['min']?.min ?? 1} and ${e['max']?.max ?? 100000}.`;
    return `${label} is not valid.`;
  }

  // ---------- request ----------
  /** The one request sent to AuthService.register(). Nothing privileged (role override, status, owner) is in it. */
  buildRequest(): RegisterInput | null {
    const type = this.type.value;
    if (!type) return null;
    const a = this.account.getRawValue();
    const base = { accountType: type, name: a.name.trim(), email: a.email.trim(), phone: normalizeJordanNumber(a.phone), password: a.password };
    if (type === 'customer') {
      const x = this.extras.getRawValue();
      return {
        ...base,
        ...(x.avatar.trim() && { avatar: x.avatar.trim() }),
        ...(x.line1.trim() && { address: { line1: x.line1.trim(), city: x.city.trim(), governorate: x.governorate } }),
      };
    }
    const b = this.business.getRawValue();
    const company: RegistrationBusiness = {
      name: b.name.trim(),
      email: b.email.trim(),
      phone: normalizeJordanNumber(b.phone),
      governorate: b.governorate,
      city: b.city.trim(),
      address: b.address.trim(),
      description: b.description.trim(),
      logo: b.logo.trim(),
      cover: b.cover.trim(),
      commercialRegistrationNo: this.equipment.controls.registrationNo.value.trim(),
      taxNumber: this.equipment.controls.taxNumber.value.trim(),
      licenseDocument: this.equipment.controls.licenseDocument.value,
      gallery: this.equipment.controls.gallery.value,
    };
    if (type === 'company') {
      // The company chooses sale or rental per product in Manage Products, so sign-up no longer asks; the record keeps "both".
      return { ...base, company: { ...company, equipmentActivity: 'both', specializationCategoryIds: [] } };
    }
    const d = this.details.getRawValue();
    const cleaned: CategoryAnswers = {};
    for (const [key, v] of Object.entries(d.answers)) {
      if (v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
      cleaned[key] = typeof v === 'string' ? v.trim() : v;
    }
    return {
      ...base,
      company: { ...company, serviceCategoryId: this.category.value ?? undefined, serviceScope: d.scope.trim(), coveredLocations: d.locations, categoryAnswers: cleaned },
    };
  }

  /** The page the visitor asked for before signing up (checkout, for example); kept through enrollment. */
  get returnUrl(): string | null {
    return this.route.snapshot.queryParamMap.get('returnUrl');
  }

  /** Same shared rules AuthService applies, used here to stop early and point at the right step. */
  issues() {
    const req = this.buildRequest();
    return req ? validateRegistration(req, { categories: this.catalog() }) : [{ field: 'accountType', message: 'Choose an account type.' }];
  }

  async submit(): Promise<void> {
    if (this.loading()) return; // one request at a time: a double click never creates a second account
    this.error.set('');
    this.terms.markAsTouched();
    if (this.terms.invalid) return;
    const request = this.buildRequest();
    const problems = this.issues();
    if (!request || problems.length) {
      this.error.set(problems[0]?.message ?? 'Please complete every step.');
      this.goToFirstProblem(problems[0]?.field ?? '');
      return;
    }
    this.loading.set(true);
    try {
      await this.auth.register(request);
      this.clearDraft();
      // the account exists and the person is signed in: the sign-in method step comes next, then approval or home
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      await this.router.navigateByUrl('/auth/enroll' + (returnUrl ? '?returnUrl=' + encodeURIComponent(returnUrl) : ''));
    } catch (err) {
      if (err instanceof AuthFailure) {
        this.error.set(err.message);
        if (err.code === 'auth/email-already-in-use') this.go('account');
        else if (err.code === 'auth/invalid-category') this.go('category');
        else if (err.issues.length) this.goToFirstProblem(err.issues[0]!.field);
      } else {
        this.error.set('Something went wrong. Please try again.');
      }
    } finally {
      this.loading.set(false);
    }
  }

  private goToFirstProblem(field: string): void {
    const f = field.split('.');
    const target: StepId = f[0] === 'company' ? (f[1] === 'serviceCategoryId' ? 'category' : ['serviceScope', 'coveredLocations', 'categoryAnswers'].includes(f[1] ?? '') ? 'details' : 'business')
      : f[0] === 'avatar' || f[0] === 'address' ? 'extras' : f[0] === 'accountType' ? 'type' : 'account';
    if (this.steps().some((s) => s.id === target)) this.go(target);
  }

  // ---------- draft (never contains a password) ----------
  saveDraft(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const draft = sanitizeDraft({
        type: this.type.value,
        step: this.step(),
        account: this.account.getRawValue(),
        extras: this.extras.getRawValue(),
        business: this.business.getRawValue(),
        equipment: this.equipment.getRawValue(),
        category: this.category.value,
        details: this.details.getRawValue(),
      });
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      /* storage is optional */
    }
  }

  private restoreDraft(): void {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, any>;
      if (!['customer', 'company', 'service_provider'].includes(d['type'])) return;
      this.type.setValue(d['type']);
      this.accountType.set(d['type']);
      const { password: _p, confirm: _c, ...account } = d['account'] ?? {};
      this.account.patchValue(account);
      this.extras.patchValue(d['extras'] ?? {});
      this.business.patchValue(d['business'] ?? {});
      this.equipment.patchValue(d['equipment'] ?? {});
      const { answers, ...details } = d['details'] ?? {};
      this.details.patchValue(details);
      this.pendingAnswers = answers && typeof answers === 'object' ? answers : {};
      this.category.setValue(d['category'] ?? null);
      const step = d['step'] as StepId;
      // the password is never saved, so a restored wizard goes back to the account step to ask for it again
      this.restored.set(true);
      if (step === 'type' || !this.steps().some((s) => s.id === step)) return;
      this.step.set(this.steps().findIndex((x) => x.id === step) > 1 ? 'account' : step);
    } catch {
      /* a broken draft is ignored */
    }
  }

  clearDraft(): void {
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      /* storage is optional */
    }
  }

  onSubmit(event: Event): void {
    event.preventDefault();
    if (this.isLast()) void this.submit();
    else this.next();
  }

  // ---------- review text ----------
  accountTypeLabel(): string {
    return this.accountTypes.find((t) => t.value === this.type.value)?.label ?? '';
  }

  answerText(f: CategoryField): string {
    const v = this.answers.controls[f.key]?.value;
    return Array.isArray(v) ? (v.length ? v.join(', ') : '—') : v === null || v === '' || v === undefined ? '—' : String(v);
  }
}
