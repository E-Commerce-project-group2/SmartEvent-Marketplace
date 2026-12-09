import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { ItemPickerComponent } from '../../../members/abdallah/products/picker/item-picker.component';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { MyEventsComponent } from './pages/my-events/my-events.component';
import { CreateEventComponent } from './pages/create-event/create-event.component';
import { EventRequirementsComponent } from './pages/event-requirements/event-requirements.component';
import { EventDetailsComponent } from './pages/event-details/event-details.component';

import { EVENT_LINKS_SOURCE } from './services/event-links';
import { EventLinksService } from './services/event-links.service';

const routes: Routes = [
  { path: '', component: MyEventsComponent, canActivate: [authGuard] },
  { path: 'create', component: CreateEventComponent, canActivate: [authGuard] },
  { path: ':id/requirements', component: EventRequirementsComponent, canActivate: [authGuard] },
  { path: ':id', component: EventDetailsComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [
    MyEventsComponent,
    CreateEventComponent,
    EventRequirementsComponent,
    EventDetailsComponent,
  ],
  providers: [{ provide: EVENT_LINKS_SOURCE, useClass: EventLinksService }],
  imports: [SharedModule, ItemPickerComponent, RouterModule.forChild(routes)],
})
export class EventsModule {}
