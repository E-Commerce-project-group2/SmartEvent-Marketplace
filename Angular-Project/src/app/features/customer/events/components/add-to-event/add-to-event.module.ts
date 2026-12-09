import { NgModule } from '@angular/core';
import { SharedModule } from '../../../../../shared/shared.module';
import { AddToEventComponent } from './add-to-event.component';

@NgModule({
  declarations: [AddToEventComponent],
  imports: [SharedModule],
  exports: [AddToEventComponent],
})
export class AddToEventModule {}
