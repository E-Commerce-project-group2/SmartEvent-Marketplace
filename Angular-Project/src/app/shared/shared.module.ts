import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

// Import this in every feature module. Add the UI library module (Material/PrimeNG)
// and the components from ./ui to `exports` here once chosen.
const SHARED = [CommonModule, FormsModule, ReactiveFormsModule, RouterModule];

@NgModule({
  imports: SHARED,
  exports: SHARED,
})
export class SharedModule {}
