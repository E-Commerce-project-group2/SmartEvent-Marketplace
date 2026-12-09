import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { provideHttpClient } from '@angular/common/http';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { APP_INTEGRATION_PROVIDERS } from './core/integration/app-integrations';
import { LayoutsModule } from './layouts/layouts.module';
import { SharedModule } from './shared/shared.module';

// TODO: initialize Firebase (Auth only) and register HTTP interceptors here.
@NgModule({
  declarations: [AppComponent],
  imports: [BrowserModule, AppRoutingModule, LayoutsModule, SharedModule],
  providers: [provideHttpClient(), ...APP_INTEGRATION_PROVIDERS],
  bootstrap: [AppComponent],
})
export class AppModule {}
