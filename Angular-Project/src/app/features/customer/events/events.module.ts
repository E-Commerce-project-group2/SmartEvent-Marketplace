import { EventAttentionComponent } from '../../../core/integration/event-attention.component';
import { EventMoneyComponent } from '../../../core/integration/event-money.component';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { ItemPickerComponent } from '../../../members/abdallah/products/picker/item-picker.component';
import { AiResultComponent } from '../../../shared/components/ai/ai-result.component';
import { EventScheduleGeneratorComponent } from './components/event-schedule-generator/event-schedule-generator.component';
import { EventBudgetPlannerComponent } from './components/event-budget-planner/event-budget-planner.component';
import { EquipmentRecommendationComponent } from './components/equipment-recommendation/equipment-recommendation.component';
import { PostEventAnalyticsComponent } from './components/post-event-analytics/post-event-analytics.component';
import { EventSustainabilityComponent } from './pages/event-sustainability/event-sustainability.component';
import { EventRiskPlannerComponent } from './pages/event-risk-planner/event-risk-planner.component';
import { EventFeasibilityComponent } from './pages/event-feasibility/event-feasibility.component';
import { EventVenueLayoutComponent } from './pages/event-venue-layout/event-venue-layout.component';
import { EventRoomScannerComponent } from './pages/event-room-scanner/event-room-scanner.component';
import { EventDesignerComponent } from './pages/event-designer/event-designer.component';
import { SharedModule } from '../../../shared/shared.module';
import { authGuard } from '../../../core/auth/auth.guards';
import { MyEventsComponent } from './pages/my-events/my-events.component';
import { CreateEventComponent } from './pages/create-event/create-event.component';
import { EventRequirementsComponent } from './pages/event-requirements/event-requirements.component';
import { EventQuotesComponent } from './pages/event-quotes/event-quotes.component';
import { EventDetailsComponent } from './pages/event-details/event-details.component';

import { EVENT_LINKS_SOURCE } from './services/event-links';
import { EventLinksService } from './services/event-links.service';

const routes: Routes = [
  { path: '', component: MyEventsComponent, canActivate: [authGuard] },
  { path: 'create', component: CreateEventComponent, canActivate: [authGuard] },
  { path: ':id/requirements', component: EventRequirementsComponent, canActivate: [authGuard] },
  { path: ':id/quotes', component: EventQuotesComponent, canActivate: [authGuard] },
  { path: ':id/design', component: EventDesignerComponent, canActivate: [authGuard] },
  { path: ':id/room-scanner', component: EventRoomScannerComponent, canActivate: [authGuard] },
  { path: ':id/venue-layout', component: EventVenueLayoutComponent, canActivate: [authGuard] },
  { path: ':id/feasibility', component: EventFeasibilityComponent, canActivate: [authGuard] },
  { path: ':id/risk-planner', component: EventRiskPlannerComponent, canActivate: [authGuard] },
  { path: ':id/sustainability', component: EventSustainabilityComponent, canActivate: [authGuard] },
  { path: ':id', component: EventDetailsComponent, canActivate: [authGuard] },
];

@NgModule({
  // AI-EVT-04 budget ledger and AI-EVT-10 post-event report (core/integration)
  declarations: [
    MyEventsComponent,
    CreateEventComponent,
    EventRequirementsComponent,
    EventDetailsComponent,
    EventQuotesComponent,
    EventDesignerComponent,
    EventRoomScannerComponent,
    EventVenueLayoutComponent,
    EventFeasibilityComponent,
    EventRiskPlannerComponent,
    EventSustainabilityComponent,
    PostEventAnalyticsComponent,
    EquipmentRecommendationComponent,
    EventBudgetPlannerComponent,
    EventScheduleGeneratorComponent,
  ],
  providers: [{ provide: EVENT_LINKS_SOURCE, useClass: EventLinksService }],
  imports: [EventMoneyComponent, EventAttentionComponent, SharedModule, AiResultComponent, ItemPickerComponent, RouterModule.forChild(routes)],
})
export class EventsModule {}
