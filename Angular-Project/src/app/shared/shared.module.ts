import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ModalComponent } from './components/modal/modal.component';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { ProductCardComponent } from './components/product-card/product-card.component';
import { LoadingComponent } from './components/loading/loading.component';
import { EmptyStateComponent } from './components/empty-state/empty-state.component';
import { ToastComponent } from './components/toast/toast.component';
import { LanguageSwitcherComponent } from './components/language-switcher/language-switcher.component';
import { MoneyPipe, TranslatePipe, TranslateTextPipe, LocalNamePipe } from '../core/i18n/i18n.pipes';
import { PageHeaderComponent } from './components/page-header/page-header.component';
import { TrackingTimelineComponent } from './components/tracking-timeline/tracking-timeline.component';

// Import this in every feature module. Everything below is available in all templates of that module.
const MODULES = [CommonModule, FormsModule, ReactiveFormsModule, RouterModule];
const COMPONENTS = [
  ModalComponent,
  ConfirmDialogComponent,
  ProductCardComponent,
  LoadingComponent,
  EmptyStateComponent,
  ToastComponent,
  PageHeaderComponent,
  LanguageSwitcherComponent,
  TrackingTimelineComponent,
];

@NgModule({
  declarations: COMPONENTS,
  imports: [...MODULES, TranslatePipe, TranslateTextPipe, LocalNamePipe, MoneyPipe],
  exports: [...MODULES, ...COMPONENTS, TranslatePipe, TranslateTextPipe, LocalNamePipe, MoneyPipe],
})
export class SharedModule {}
