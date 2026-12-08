import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import type { Routes } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { authGuard } from '../../core/auth/auth.guards';
import { AiResultComponent } from '../../shared/components/ai/ai-result.component';
import { AiHubComponent } from './pages/ai-hub/ai-hub.component';
import { AiChatComponent } from './pages/ai-chat/ai-chat.component';
import { AiFeatureComponent } from './pages/ai-feature/ai-feature.component';

const routes: Routes = [
  { path: '', component: AiHubComponent, canActivate: [authGuard] },
  { path: 'chat', component: AiChatComponent, canActivate: [authGuard], data: { scope: 'assistant' } },
  { path: 'support', component: AiChatComponent, canActivate: [authGuard], data: { scope: 'support' } },
  { path: ':featureId', component: AiFeatureComponent, canActivate: [authGuard] },
];

@NgModule({
  declarations: [AiHubComponent, AiChatComponent, AiFeatureComponent],
  imports: [SharedModule, AiResultComponent, RouterModule.forChild(routes)],
})
export class AiModule {}
