# Ensemble Design System

One visual system for the whole project. Use it, do not copy it. If something is missing, ask before adding your own style.

**Identity (approved, final): Midnight Navy and Gold** on an Ivory background with white cards. It replaces the earlier Pine Green identity. Green stays only for success and confirmed statuses.

**See it live:** run `npm start` and open <http://localhost:4200/design-system> (development only, not in any menu, not reachable in production builds).

## Contents
1. [Where the colors are defined](#1-where-the-colors-are-defined)
2. [Global CSS classes](#2-global-css-classes)
3. [Importing SharedModule](#3-importing-sharedmodule)
4. [The shared modal](#4-the-shared-modal)
5. [Other shared components](#5-other-shared-components)
6. [Creating a new page with the shared layout](#6-creating-a-new-page-with-the-shared-layout)
7. [Changing the visual identity globally](#7-changing-the-visual-identity-globally)
8. [What to avoid](#8-what-to-avoid)
9. [One token system: old names and how to migrate](#9-one-token-system-old-names-and-how-to-migrate)
10. [Popups, dialogs and Face ID](#10-popups-dialogs-and-face-id)
11. [Arabic and right-to-left](#11-arabic-and-right-to-left)

## 1. Where the colors are defined

**`src/styles/tokens.css` is the only place where design tokens are defined.** `src/styles.css` only imports the style files and defines no token. If you need a value that is not there, ask the team: do not add a second set of variables.

Everything lives in **`src/styles/tokens.css`** as CSS variables (`--primary`, `--gold`, `--space-4`, `--radius-card`, ...). Use `var(--name)` in your CSS.

```css
/* your-page.component.css */
.price-tag {
  color: var(--primary);
  background: var(--selected-bg);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-control);
}
```

| Group | Variables |
|---|---|
| Brand | `--primary` (Midnight Navy `#111D35`), `--primary-hover` (`#233654`), `--gold` (`#C6A366`), `--gold-hover` (`#D6B77E`), `--on-primary` (white text on Navy) |
| Surfaces and text | `--background` (Ivory), `--surface` (white), `--text-primary`, `--text-muted`, `--border-color` |
| Forms | `--input-border`, `--focus-ring`, `--selected-bg`, `--disabled-bg` |
| Overlay | `--media-overlay` (Navy at 72%: behind modals and on top of photos) |
| Status | `--success` / `--success-bg`, `--warning` / `--warning-bg`, `--danger` / `--danger-bg` / `--danger-hover`, `--info` / `--info-bg` |
| Shape | `--radius-control` (8px), `--radius-card` (12px), `--control-height` (44px) |
| Spacing | `--space-1` 4, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32, `--space-7` 48, `--space-8` 64 (px) |
| Fonts and sizes | `--font-heading`, `--font-body`, `--h1-size`..`--caption-line` |

The global style files are loaded by `src/styles.css` (already registered in `angular.json`). The files are `tokens`, `typography`, `buttons`, `forms`, `cards`, `tables` and `utilities`, all in `src/styles/`.

**Fonts:** headings use Playfair Display 600, everything else DM Sans (400, 500, 600). For Arabic, set `lang="ar"` or `dir="rtl"` on an element and the font variables switch to Noto Naskh Arabic (headings) and Noto Sans Arabic (text). The fonts are loaded in `src/index.html`.

## 2. Global CSS classes

You do **not** import these. Just use the class names in any template.

**Buttons** (on `<button>` or `<a>`)
```html
<button class="btn btn-primary">Save</button>          <!-- white on Navy: the main action -->
<button class="btn btn-secondary">Cancel</button>      <!-- Navy outline -->
<a class="btn btn-gold" routerLink="/products">Plan an event</a>  <!-- Navy text on Gold: hero actions only -->
<button class="btn btn-danger">Delete</button>
<button class="btn btn-link">View</button>
<button class="btn-icon" aria-label="Close">...</button>
<button class="btn btn-primary" disabled>Disabled</button>
```
One `btn-primary` per page area. Gold is an accent for hero actions, not for every button.

**Forms**
```html
<div class="form-group">
  <label class="form-label" for="name">Name</label>
  <input id="name" class="form-control" formControlName="name" />
  <p class="form-error" *ngIf="name.touched && name.invalid">Name is required.</p>
</div>
<select class="form-select">...</select>
<textarea class="form-control"></textarea>
<label class="form-check"><input type="checkbox" /> I agree</label>
<div class="form-actions">
  <button type="button" class="btn btn-secondary">Cancel</button>
  <button type="submit" class="btn btn-primary">Save</button>
</div>
```
With Angular forms, a touched invalid `.form-control` turns red automatically. Otherwise add `is-invalid`.

**Page structure**
```html
<div class="page-container">
  <div class="page-header">
    <div><h1 class="page-title">Orders</h1><p class="page-description">All your orders.</p></div>
    <div class="page-actions"><button class="btn btn-primary">New</button></div>
  </div>
  <h2 class="section-title">Recent</h2>
</div>
```

**Cards and tables**
```html
<div class="card">
  <div class="card-header">Title</div>
  <div class="card-body">Content</div>
  <div class="card-footer"><button class="btn btn-primary">Action</button></div>
</div>

<div class="table-container">
  <table class="data-table">
    <thead><tr><th>Order</th><th>Status</th></tr></thead>
    <tbody><tr><td>ORD-1</td><td><span class="status-confirmed">Confirmed</span></td></tr></tbody>
  </table>
</div>
```

**Status:** `status-confirmed` (green, the only green in the identity), `status-pending` (amber), `status-error` (red), `status-info` (blue). Always write the status as text too, color alone is not enough.

**Grid:** 12 columns on desktop, 4 on mobile. `<div class="grid"><div class="col-6">..</div><div class="col-6">..</div></div>` (also `col-3`, `col-4`, `col-8`, `col-12`; on mobile every column becomes full width).

**Helpers:** `text-muted`, `text-caption`, `visually-hidden`.

**More global classes** (all in `src/styles`, all token based):

| Class | Use |
|---|---|
| `badge`, `badge-success`, `badge-warning` | Small pill for a role, count or state: `<span class="badge">Customer</span>`. |
| `status-block` | Add next to a `status-*` class for a full-width notice with long text: `<p class="status-pending status-block">...</p>`. Use it for banners and form messages. |
| `filter-bar` and `card-grid` | Listing pages: a row of filters (`form-control`, `form-select`, `btn`) above a responsive grid of cards. |
| `form-section` | Titled group of fields: `<fieldset class="form-section"><legend>Contact</legend>...</fieldset>`. |
| `btn-block` | Full-width button, for example the submit button of a narrow form. |
| `form-group form-label` on a wrapping `<label>` | `<label class="form-group form-label">Name <input class="form-control" /></label>`. Put `<p class="form-error">` right after it. |
| `form-check` on a wrapping `<label>` | Checkbox or radio with its text. |

**A page with a form** needs no component CSS for fields, buttons, cards or messages:
```html
<app-page-header title="My Profile"></app-page-header>
<form class="card card-body" [formGroup]="f" (ngSubmit)="save()">
  <h2 class="section-title">Personal information</h2>
  <label class="form-group form-label">Full name <input class="form-control" formControlName="name" /></label>
  <p class="form-error" role="alert" *ngIf="...">Enter your name.</p>
  <p class="status-confirmed" role="status" *ngIf="saved">Saved.</p>
  <div class="form-actions"><button type="submit" class="btn btn-primary">Save</button></div>
</form>
```
Component CSS is only for the layout of that page (widths, flex rows). If you find yourself writing a color, a border or a button style in a component, use a global class instead.

## 3. Importing SharedModule

Every feature module imports `SharedModule` (they already do). It gives you `CommonModule`, `FormsModule`, `ReactiveFormsModule`, `RouterModule` and all shared components.

```ts
// my-feature.module.ts
import { SharedModule } from '../../shared/shared.module';

@NgModule({
  declarations: [MyPageComponent],
  imports: [SharedModule, RouterModule.forChild(routes)],
})
export class MyFeatureModule {}
```

Do not declare `<app-...>` shared components again in your own module.

## 4. The shared modal

One modal for add, edit, delete, details and confirmation. It only provides the frame (title, close icon, scrolling body, footer, Escape, focus handling, background scroll lock). **Your page owns the form and the save logic.**

```html
<button class="btn btn-primary" (click)="showAdd = true">Add product</button>

<app-modal [open]="showAdd" title="Add product" size="md" (closed)="showAdd = false">
  <!-- body: your form -->
  <form id="product-form" (ngSubmit)="save()">
    <div class="form-group">
      <label class="form-label" for="p-name">Name</label>
      <input id="p-name" class="form-control" name="name" [(ngModel)]="name" />
    </div>
  </form>

  <!-- footer: your buttons -->
  <ng-container modal-footer>
    <button type="button" class="btn btn-secondary" (click)="showAdd = false">Cancel</button>
    <button type="submit" form="product-form" class="btn btn-primary">Save</button>
  </ng-container>
</app-modal>
```
```ts
showAdd = false;
save() {
  // call your service, then:
  this.showAdd = false;
}
```

| Input / output | Meaning |
|---|---|
| `[open]` | `true` shows it. You control this value. |
| `title` | Heading and accessible name. |
| `size` | `sm` (400px), `md` (560px, default), `lg` (800px). |
| `[closeOnBackdrop]` | `false` for forms, so a stray click does not lose typed data. |
| `(closed)` | The user pressed X, Escape or clicked outside. Set your flag to `false`. |

**Delete or any yes/no question: `app-confirm-dialog`** (uses the same modal):
```html
<app-confirm-dialog
  [open]="askDelete"
  title="Delete this product?"
  message="This cannot be undone."
  confirmText="Delete"
  [danger]="true"
  (confirmed)="remove()"
  (cancelled)="askDelete = false">
</app-confirm-dialog>
```
Set `askDelete = false` inside `remove()` after you deleted. Leave `[danger]` off for a normal confirmation.

**Details view:** same `app-modal`, `size="lg"`, only a Close button in the footer.

Built in, nothing for you to do: Escape closes, Tab stays inside the dialog, focus returns to the button that opened it, the page behind does not scroll.

## 5. Other shared components

| Component | Use |
|---|---|
| `<app-page-header title="..." description="...">` | Page title block. Optional buttons: `<a page-actions class="btn btn-primary">` inside it. |
| `<app-product-card name category imageUrl [price] priceSuffix [link] actionLabel (action)>` | One product, service or venue in a list. It only displays what you pass in. Extra content goes between the tags (company, rating, a second price); a `[card-badge]` element sits in the image corner. |
| `<app-loading label="Loading...">` | Spinner while data loads. |
| `<app-empty-state title message>` | Empty list. Put an optional button inside it. |
| `ToastService` | Pop-up messages. The `<app-toast>` is already in `app.component.html`. |

```ts
private toast = inject(ToastService);   // from shared/components/toast/toast.service
this.toast.success('Product saved');
this.toast.error('Could not save. Try again.');
```
Also `toast.info(...)`, `toast.warning(...)`.

```html
<app-loading *ngIf="loading"></app-loading>
<app-empty-state *ngIf="!loading && items.length === 0" title="No orders yet" message="Your orders will appear here."></app-empty-state>
<div class="grid">
  <div class="col-4" *ngFor="let p of products">
    <app-product-card [name]="p.name" [price]="p.price" [link]="['/products', p.id]"></app-product-card>
  </div>
</div>
```

**Reuse checklist.** Navbar, footer, sidebar and the two layouts come with the routes (`layouts/`). Popups: `<app-modal>` and `<app-confirm-dialog>`. Messages: `ToastService`. Lists: `<app-loading>`, `<app-empty-state>`, `data-table`, `card-grid`. Forms: `form-group`, `form-control`, `form-select`, `form-check`, `form-error`, `form-actions`. Buttons, cards, statuses and badges: the global classes above. Face ID and fingerprint screens use `<app-modal>` (`shared/ui/face-capture`).

## 6. Creating a new page using the shared layout

You never write a navbar, footer or sidebar. The layouts wrap your page through `<router-outlet>`:

- **Storefront and customer pages:** `PublicLayoutComponent` (shared Navbar + Footer). Routes under the `''` branch in `app-routing.module.ts`.
- **Company, service provider and admin dashboards:** `DashboardLayoutComponent` (shared Sidebar + Topbar). Routes under `dashboard/...`.

So a new page is only the page content:

1. Create the component in your feature folder (`ng generate component features/<area>/pages/<page>` is already configured for NgModules).
2. Declare it in your feature module and add a route in that module's `routes`.
3. Write the template with the shared classes:

```html
<div class="page-container">
  <app-page-header title="My bookings" description="Your upcoming bookings."></app-page-header>
  <div class="table-container"> ... </div>
</div>
```
4. Put only layout rules (grids, widths, one-off alignment) in your component CSS. Colors, fonts, buttons and fields come from the global system.

Dashboard sidebar links per role are in `layouts/sidebar/sidebar.component.ts`. If you add a dashboard page, add one line there.

## 7. Changing the visual identity globally

Edit values in **`src/styles/tokens.css`**. Example: change `--primary: #111D35;` and the navbar, footer, buttons, headings, links and the modal heading all change at once. To change fonts, edit `--font-heading` / `--font-body` there and the `<link>` in `src/index.html`.

To try a color without editing files: open the browser developer tools, select the `<html>` element and edit the variable.

## 8. What to avoid

- No hex colors, `rgb()`, or fixed `px` for spacing or border-radius in component CSS. Use `var(--...)`. (Layout widths and one-off sizes such as an icon size are fine.)
- Do not restyle `.btn`, `.form-control`, `.card` or the modal inside your component. If it looks wrong, tell the team instead of overriding it.
- Do not create your own modal, toast, loader or card. Use the shared ones.
- Do not copy the navbar, footer or sidebar into a page.
- Do not use inline `style="..."` for colors or spacing.
- Do not define colors, spacing, radius or font variables anywhere except `src/styles/tokens.css` (no second token set, no `--color-*` or `--status-*` names).
- Do not use `rgba()` for a brand color. Use `color-mix(in srgb, var(--primary) 6%, transparent)` or an existing token such as `--media-overlay`.
- Do not write your own popup (`position: fixed` + dark background). Use `<app-modal>`.
- Do not add a UI library (Material, Bootstrap, PrimeNG, Tailwind) without team approval.
- Do not use Gold for every button. Gold is for hero actions on the storefront.
- Do not show information with color only (add the status text).
- Do not add large shadows, gradients or animations.
- Do not put business logic (HTTP calls, saving, deleting) in shared components. Keep it in your page and service.
- Keep buttons and fields at least 44px high and make sure your page has no sideways scrolling on a phone.

## 9. One token system: old names and how to migrate

Before the final identity, the repository had two token sets. Only the canonical names in `tokens.css` exist now. If you find an old name in a branch, rename it:

| Old name | Canonical token |
|---|---|
| `--color-navy`, `--color-navy-hover` | `--primary`, `--primary-hover` |
| `--color-gold`, `--color-gold-hover` | `--gold`, `--gold-hover` |
| `--color-ivory` | `--background` |
| `--color-white` | `--surface` (backgrounds) or `--on-primary` (text on Navy) |
| `--color-ink`, `--color-muted`, `--color-divider` | `--text-primary`, `--text-muted`, `--border-color` |
| `--color-input-border`, `--color-focus` | `--input-border`, `--focus-ring` |
| `--color-selected`, `--color-disabled` | `--selected-bg`, `--disabled-bg` |
| `--color-overlay` | `--media-overlay` |
| `--status-confirmed` / `-bg` | `--success` / `--success-bg` |
| `--status-pending` / `-bg` | `--warning` / `--warning-bg` |
| `--status-error` / `-bg` | `--danger` / `--danger-bg` |
| `--status-info` / `-bg` | `--info` / `--info-bg` |
| `--font-display`, `--font-ui` | `--font-heading`, `--font-body` |

Hardcoded hex colors in a page stylesheet should become the matching token. Ask the team if no token fits.

The auth pages (login, register, reset password) keep their own layout in `features/public/auth/auth-shell.css` (brand panel on the left, form on the right) but every color, space and radius there comes from the tokens.

## 10. Popups, dialogs and Face ID

**Every popup uses `<app-modal>`.** That includes confirmations (`<app-confirm-dialog>`) and the Face ID camera dialog (`<app-face-capture>`), which is a standalone component that imports `SharedModule` and wraps its content in `<app-modal>`. The modal gives the centered frame, Navy overlay, heading, close button, Escape, keyboard focus handling and the scroll lock, so the dialog itself only holds its own content.

```html
<app-modal [open]="true" title="Face ID" size="sm" [closeOnBackdrop]="false" (closed)="cancel()">
  ...content (camera, messages)...
  <ng-container modal-footer>
    <button type="button" class="btn btn-secondary" (click)="cancel()">Cancel</button>
  </ng-container>
</app-modal>
```

If the dialog is shown with `*ngIf`, the modal is removed when the condition turns false, and the page behind unlocks and the opener gets focus back. Clean-up of your own resources (for example stopping the camera) belongs in your component's `ngOnDestroy`, as `FaceCaptureComponent` does.

## 11. Arabic and right-to-left

Set `lang="ar"` (and `dir="rtl"`) on `<html>` or on one element. The two font variables switch to Noto Naskh Arabic (headings) and Noto Sans Arabic (text) by themselves. Use logical CSS properties (`margin-inline-start`, `padding-inline-end`, `inset-inline-end`, `text-align: start`) instead of `left` and `right`, so layouts flip correctly. The shared navbar, sidebar, modal, toasts, tables and forms already do (a search for physical `left`/`right` in them finds none).
