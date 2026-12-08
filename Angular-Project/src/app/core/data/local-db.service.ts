import { Injectable } from '@angular/core';

/** IndexedDB wrapper for user-generated data (no backend). Scoped by Firebase uid. */
@Injectable({ providedIn: 'root' })
export class LocalDbService {
  list<T>(_store: string, _uid: string): Promise<T[]> {
    throw new Error('LocalDbService.list: not implemented');
  }
  put<T extends { id: string }>(_store: string, _uid: string, _item: T): Promise<void> {
    throw new Error('LocalDbService.put: not implemented');
  }
  remove(_store: string, _uid: string, _id: string): Promise<void> {
    throw new Error('LocalDbService.remove: not implemented');
  }
}
