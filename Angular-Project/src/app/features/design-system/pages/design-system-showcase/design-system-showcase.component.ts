import { DOCUMENT } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { ToastService } from '../../../../shared/components/toast/toast.service';

interface Swatch {
  token: string;
  label: string;
  value: string;
}

interface SampleOrder {
  id: string;
  customer: string;
  total: number;
  status: 'confirmed' | 'pending' | 'error' | 'info';
  label: string;
}

/** Development-only page that shows every part of the design system. Not linked from any menu. */
@Component({
  selector: 'app-design-system-showcase',
  standalone: false,
  templateUrl: './design-system-showcase.component.html',
  styleUrls: ['./design-system-showcase.component.css'],
})
export class DesignSystemShowcaseComponent implements OnInit {
  private readonly document = inject(DOCUMENT);
  private readonly toast = inject(ToastService);

  /** Names only. The values are read from the real CSS so this page never goes out of date. */
  private readonly colorTokens: [string, string][] = [
    ['--primary', 'Midnight Navy'],
    ['--primary-hover', 'Navy hover'],
    ['--gold', 'Gold'],
    ['--gold-hover', 'Gold hover'],
    ['--background', 'Ivory'],
    ['--surface', 'White'],
    ['--text-primary', 'Ink'],
    ['--text-muted', 'Muted'],
    ['--border-color', 'Divider'],
    ['--input-border', 'Input border'],
    ['--focus-ring', 'Focus ring'],
    ['--selected-bg', 'Selected'],
    ['--disabled-bg', 'Disabled'],
    ['--success', 'Success'],
    ['--warning', 'Warning'],
    ['--danger', 'Danger'],
    ['--info', 'Info'],
    ['--media-overlay', 'Media overlay'],
  ];
  swatches: Swatch[] = [];

  readonly spaces = ['--space-1', '--space-2', '--space-3', '--space-4', '--space-5', '--space-6', '--space-7', '--space-8'];

  readonly orders: SampleOrder[] = [
    { id: 'ORD-1001', customer: 'Layla Haddad', total: 245, status: 'confirmed', label: 'Confirmed' },
    { id: 'ORD-1002', customer: 'Omar Nasser', total: 98.5, status: 'pending', label: 'Pending' },
    { id: 'ORD-1003', customer: 'Dana Khalil', total: 1320, status: 'error', label: 'Payment failed' },
    { id: 'ORD-1004', customer: 'Sami Aziz', total: 60, status: 'info', label: 'Shipped' },
  ];

  // --- modal demo state: one flag per example ---
  showAdd = false;
  showEdit = false;
  showDetails = false;
  showDelete = false;
  showConfirm = false;
  showLong = false;

  // fields of the Add / Edit form (feature pages would use their own form and service)
  formName = '';
  formPrice: number | null = null;
  editing: SampleOrder | null = null;
  editCustomer = '';
  submitted = false;

  ngOnInit(): void {
    const root = this.document.documentElement;
    const style = this.document.defaultView?.getComputedStyle(root);
    this.swatches = this.colorTokens.map(([token, label]) => ({
      token,
      label,
      value: formatValue((style?.getPropertyValue(token) ?? '').trim()),
    }));
  }

  // --- Add ---
  openAdd(): void {
    this.formName = '';
    this.formPrice = null;
    this.submitted = false;
    this.showAdd = true;
  }

  saveAdd(): void {
    this.submitted = true;
    if (!this.formName.trim()) return; // keep the modal open and show the error
    this.showAdd = false;
    this.toast.success(`"${this.formName.trim()}" added.`);
  }

  // --- Edit ---
  openEdit(order: SampleOrder): void {
    this.editing = order;
    this.editCustomer = order.customer;
    this.showEdit = true;
  }

  saveEdit(): void {
    if (this.editing) this.editing.customer = this.editCustomer.trim() || this.editing.customer;
    this.showEdit = false;
    this.toast.success('Changes saved.');
  }

  // --- Details ---
  openDetails(order: SampleOrder): void {
    this.editing = order;
    this.showDetails = true;
  }

  // --- Delete ---
  openDelete(order: SampleOrder): void {
    this.editing = order;
    this.showDelete = true;
  }

  confirmDelete(): void {
    this.showDelete = false;
    this.toast.error(`${this.editing?.id} deleted (demo only, nothing was removed).`);
  }

  // --- General confirmation ---
  confirmGeneral(): void {
    this.showConfirm = false;
    this.toast.info('Confirmed.');
  }

  showToast(type: 'success' | 'info' | 'warning' | 'error'): void {
    this.toast.show(`This is a ${type} message.`, type);
  }
}

/** Hex colors are shown in capitals; rgba() is left as written. */
function formatValue(v: string): string {
  return v.startsWith('#') ? v.toUpperCase() : v;
}
