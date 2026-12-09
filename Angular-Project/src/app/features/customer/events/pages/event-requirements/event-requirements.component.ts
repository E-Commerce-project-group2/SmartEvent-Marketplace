import { Component, inject } from '@angular/core';
import type { OnInit } from '@angular/core';
import type { NgForm } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../../../../core/auth/auth.service';
import { CompanyService } from '../../../../../core/data/company.service';
import { CartService } from '../../../../../core/services/cart.service';
import { ProductService } from '../../../../../core/services/product.service';
import { CategoryService } from '../../../../../core/services/category.service';
import { toCartProduct } from '../../../../../members/abdallah/products/cart-product';
import type { PickedItem } from '../../../../../members/abdallah/products/picker/item-picker.component';
import { EVENT_REQUIREMENT_TEMPLATES, getEventRole } from '../../event.helpers';
import type { EventModel, EventRequirement, EventRequirementLink } from '../../models/event.model';
import { EVENT_LINKS_SOURCE } from '../../services/event-links';
import type { EventLinks } from '../../services/event-links';
import { EventService } from '../../services/event.service';

@Component({
  selector: 'app-event-requirements',
  standalone: false,
  templateUrl: './event-requirements.component.html',
  styleUrls: ['./event-requirements.component.css'],
})
export class EventRequirementsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly eventService = inject(EventService);
  private readonly linksSource = inject(EVENT_LINKS_SOURCE, { optional: true });

  private readonly products = inject(ProductService);
  private readonly categories = inject(CategoryService);
  private readonly companies = inject(CompanyService);
  private readonly cart = inject(CartService);

  pickingFor: EventRequirement | null = null;
  selectedProducts: Record<string, PickedItem & { type: 'product' }> = {};
  cartBusy = false;
  pickerBusy = false;
  cartError = '';
  cartMessage = '';

  readonly templates = EVENT_REQUIREMENT_TEMPLATES;
  event: EventModel | null = null;

  get canRequestQuotes(): boolean {
    const user = this.auth.user();
    return user?.role === 'customer' && this.event?.userId === user.id;
  }
  requirements: EventRequirement[] = [];
  links: EventLinks | null = null;
  search = '';
  linkingId: string | null = null;
  linksError = '';
  loading = false;
  canEdit = false;
  recommendationsOpen = false;
  saving = false;
  loadError = '';
  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.loadEvent();
  }

  loadEvent(): void {
    const user = this.auth.user();
    const id = this.route.snapshot.paramMap.get('id');
    this.loadError = '';

    if (!id || user?.role !== 'customer') {
      this.loadError = 'Event not found.';
      return;
    }

    this.loading = true;
    this.eventService.getEvent(id).subscribe({
      next: (event) => {
        this.loading = false;
        const role = getEventRole(event, user.id);
        if (!role) {
          this.loadError = 'Event not found.';
          return;
        }

        this.event = event;
        this.canEdit = role === 'owner' || role === 'editor';
        this.requirements = event.requirements.map((row) => ({ ...row }));
        this.loadLinks(event.id);
      },
      error: () => {
        this.loading = false;
        this.loadError = 'Could not load the event requirements.';
      },
    });
  }

  private loadLinks(eventId: string): void {
    this.linksSource?.getByEvent(eventId).subscribe({
      next: (links) => { this.links = links; },
      error: () => { this.linksError = 'Could not load linked records.'; },
    });
  }

  addRecommendation(item: Pick<EventRequirement, 'label' | 'category' | 'quantity'>): void {
    if (!this.canEdit || this.saving || this.pickerBusy || this.cartBusy) return;
    this.requirements.push({ ...item, id: crypto.randomUUID(), status: 'open', linked: null, notes: '' });
    this.successMessage = '';
  }

  addRequirement(label = ''): void {
    this.requirements.push({
      id: crypto.randomUUID(),
      label,
      category: '',
      quantity: 1,
      status: 'open',
      linked: null,
      notes: '',
    });
    this.successMessage = '';
  }

  removeRequirement(id: string): void {
    this.requirements = this.requirements.filter((row) => row.id !== id);
    delete this.selectedProducts[id];
    this.successMessage = '';
  }

  setDone(row: EventRequirement, done: boolean): void {
    row.status = done ? 'done' : row.linked ? 'linked' : 'open';
    this.successMessage = '';
  }

  async applyPickedItem(item: PickedItem): Promise<void> {
    const row = this.pickingFor;
    if (!row || !this.canEdit || this.pickerBusy || this.saving) return;

    this.pickingFor = null;
    this.cartError = '';
    this.cartMessage = '';
    this.successMessage = '';
    this.pickerBusy = true;
    try {
      if (item.type === 'category') {
        row.category = item.name;
        delete this.selectedProducts[row.id];
      } else {
        const category = await this.categories.getById(item.categoryId);
        row.label = item.name;
        row.category = category?.name ?? row.category;
        this.selectedProducts[row.id] = item;
      }
    } catch {
      this.cartError = 'Could not load the product category. Please pick the product again.';
    } finally {
      this.pickerBusy = false;
    }
  }

  async addProductToCart(row: EventRequirement): Promise<void> {
    const user = this.auth.user();
    const event = this.event;
    const picked = this.selectedProducts[row.id];
    if (!user || !event || !this.canEdit || !picked || this.cartBusy || this.pickerBusy || this.saving) return;

    this.cartError = '';
    this.cartMessage = '';
    const quantity = row.quantity;
    if (!Number.isInteger(quantity) || quantity < 1) {
      this.cartError = 'Enter a positive whole quantity before adding to cart.';
      return;
    }

    this.cartBusy = true;
    try {
      const product = await this.products.getById(picked.id);
      const cartProduct = toCartProduct(product);
      if (!product || !cartProduct) {
        this.cartError = 'This product is no longer available.';
        return;
      }

      if (product.offerType === 'rent') {
        this.cartError = 'This product is for rent only. Choose a product offered for sale.';
        return;
      }

      if (cartProduct.salePrice === undefined || !Number.isFinite(cartProduct.salePrice) || cartProduct.salePrice < 0) {
        this.cartError = 'A purchase price is unavailable for this product.';
        return;
      }

      if (!Number.isFinite(cartProduct.saleStock) || cartProduct.saleStock < quantity) {
        const available = Number.isFinite(cartProduct.saleStock) ? Math.max(0, cartProduct.saleStock) : 0;
        this.cartError = 'Units available for purchase: ' + available + '.';
        return;
      }

      const publicCompanies = await this.companies.listPublic();
      if (!publicCompanies.some((company) => company.id === product.companyId)) {
        this.cartError = 'This product is no longer available.';
        return;
      }

      const currentCart = await this.cart.get(user.id);
      const quantityInCart = (currentCart?.items ?? [])
        .filter((line) => line.productId === picked.id && line.mode === 'buy')
        .reduce((total, line) => total + line.quantity, 0);
      if (quantityInCart + quantity > cartProduct.saleStock) {
        this.cartError = 'The requested quantity and the items already in your cart exceed available stock.';
        return;
      }

      await this.cart.add(user.id, {
        lineId: crypto.randomUUID(),
        productId: picked.id,
        mode: 'buy',
        quantity,
        rental: null,
        unitPriceAtAdd: cartProduct.salePrice,
        eventId: event.id,
        addedAt: new Date().toISOString(),
      });
      this.cartMessage = 'Product added to your cart for this event.';
    } catch {
      this.cartError = 'Could not add the product to your cart. Please try again.';
    } finally {
      this.cartBusy = false;
    }
  }

  startLink(row: EventRequirement): void {
    this.search = '';
    this.linkingId = row.id;
  }

  setLink(row: EventRequirement, type: EventRequirementLink['type'], refId: string): void {
    const records = type === 'order' ? this.links?.orders
      : type === 'rental' ? this.links?.rentals : this.links?.bookings;
    if (!records?.some((record) => record.id === refId)) return;

    row.linked = { type, refId };
    row.status = 'linked';
    this.linkingId = null;
    this.successMessage = '';
  }

  clearLink(row: EventRequirement): void {
    row.linked = null;
    if (row.status === 'linked') row.status = 'open';
    this.successMessage = '';
  }

  matchesSearch(name: string): boolean {
    return name.toLowerCase().includes(this.search.trim().toLowerCase());
  }

  saveRequirements(form: NgForm): void {
    if (!this.event || this.saving || this.pickerBusy || this.cartBusy || !this.canEdit) return;

    this.errorMessage = '';
    this.successMessage = '';
    if (form.invalid || this.requirements.some((row) =>
      !row.label.trim() || !row.category.trim() || !Number.isInteger(row.quantity) || row.quantity < 1)) {
      this.errorMessage = 'Enter a name, category and positive whole quantity for each requirement.';
      return;
    }

    this.saving = true;
    const requirements = this.requirements.map((row) => ({
      ...row,
      label: row.label.trim(),
      category: row.category.trim(),
      notes: row.notes.trim(),
    }));
    this.eventService.updateEvent({ ...this.event, requirements }).subscribe({
      next: (event) => {
        this.event = event;

        this.requirements = event.requirements.map((row) => ({ ...row }));
        this.saving = false;
        this.successMessage = 'Requirements saved.';
      },
      error: () => {
        this.saving = false;
        this.errorMessage = 'Could not save your requirements. Please try again.';
      },
    });
  }
}
