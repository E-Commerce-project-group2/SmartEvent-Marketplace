import { afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { NonNullableFormBuilder, Validators } from '@angular/forms';
import { ContactService } from '../../../../../core/services/contact.service';
import { emailValidator } from '../../../../../shared/validators';
import { ENSEMBLE_CONTACT } from '../../../../../members/nada/team-integrations';

@Component({
  selector: 'app-contact',
  standalone: false,
  providers: [{ provide: ENSEMBLE_CONTACT, useExisting: ContactService }],
  templateUrl: './contact.component.html',
  styleUrls: ['../../../../../members/nada/ensemble-page.css', '../../../../../members/nada/public-pages.css', './contact.component.css'],
})
export class ContactComponent {
  private readonly forms = inject(NonNullableFormBuilder);
  private readonly contact = inject(ENSEMBLE_CONTACT);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly faqPanel = viewChild.required<ElementRef<HTMLElement>>('faqPanel');
  sending = false;
  sent = false;
  error = '';
  readonly form = this.forms.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    email: ['', [Validators.required, emailValidator, Validators.maxLength(254)]],
    subject: ['', [Validators.required, Validators.maxLength(150)]],
    message: ['', [Validators.required, Validators.maxLength(3000)]],
  });
  readonly faq = [
    { question: 'Can I rent equipment and buy items in the same cart?', answer: 'Yes. Rental items keep their own dates, and purchased items are listed separately.' },
    { question: 'Where do I enter rental dates?', answer: 'Choose your dates on the equipment page before adding it to your cart.' },
    { question: 'Where can I find my reviews?', answer: 'Sign in and open My Reviews from your account.' },
  ];

  constructor() {
    afterNextRender(() => {
      this.route.fragment.pipe(takeUntilDestroyed(this.destroy)).subscribe(fragment => {
        if (fragment !== 'faq') return;
        const panel = this.faqPanel().nativeElement;
        panel.scrollIntoView({ block: 'start' });
        panel.focus({ preventScroll: true });
      });
    });
  }

  async submit(): Promise<void> {
    if (this.sending) return;
    this.form.markAllAsTouched();
    this.error = '';
    this.sent = false;
    const value = this.form.getRawValue();
    const draft = {
      name: value.name.trim(),
      email: value.email.trim(),
      subject: value.subject.trim(),
      message: value.message.trim(),
    };
    if (this.form.invalid || Object.values(draft).some((field) => !field)) {
      this.error = 'Check all fields and enter a valid email address.';
      return;
    }
    this.sending = true;
    try {
      await this.contact.send(draft);
      this.form.reset();
      this.sent = true;
    } catch {
      this.error = 'Your message could not be sent. Your draft is still here. Please try again.';
    } finally {
      this.sending = false;
    }
  }
}
