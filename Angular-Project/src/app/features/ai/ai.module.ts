import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { authGuard } from '../../core/auth/auth.guards';
import { AiResultComponent } from '../../shared/components/ai/ai-result.component';
import { AiHubComponent } from './pages/ai-hub/ai-hub.component';
import { AiChatComponent } from './pages/ai-chat/ai-chat.component';
import { AiFeatureComponent } from './pages/ai-feature/ai-feature.component';
import { EventPlanReviewComponent } from './pages/event-plan-review/event-plan-review.component';
import { EventTeamPlanComponent } from './pages/event-team-plan/event-team-plan.component';

const routes: Routes = [
  { path: '', component: AiHubComponent, canActivate: [authGuard] },
  { path: 'chat', component: AiChatComponent, canActivate: [authGuard], data: { scope: 'assistant' } },
  { path: 'support', component: AiChatComponent, canActivate: [authGuard], data: { scope: 'support' } },
  // event-scoped tools (AIF-25, AIF-26): opened from Event Details with the event id
  { path: 'event-review/:eventId', component: EventPlanReviewComponent, canActivate: [authGuard] },
  { path: 'event-team/:eventId', component: EventTeamPlanComponent, canActivate: [authGuard] },
  { path: ':featureId', component: AiFeatureComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [AiHubComponent, AiChatComponent, AiFeatureComponent],
  imports: [SharedModule, AiResultComponent, RouterModule.forChild(routes)],
})
export class AiModule {}
