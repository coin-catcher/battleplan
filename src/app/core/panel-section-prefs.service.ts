import { Injectable, inject, signal } from '@angular/core';
import { AppPreferences } from '../data/app-preferences.service';

@Injectable({ providedIn: 'root' })
export class PanelSectionPrefsService {
  private readonly preferences = inject(AppPreferences);
  private readonly collapsedByKey = signal<Record<string, boolean>>({});
  private loadPromise: Promise<void> | null = null;

  ensureLoaded(): Promise<void> {
    if (!this.loadPromise) {
      this.loadPromise = this.preferences.restore().then(() => {
        this.collapsedByKey.set(this.preferences.panelSectionsCollapsed());
      });
    }
    return this.loadPromise;
  }

  isCollapsed(prefsKey: string): boolean {
    return Boolean(this.collapsedByKey()[prefsKey]);
  }

  async setCollapsed(prefsKey: string, collapsed: boolean): Promise<void> {
    const next = { ...this.collapsedByKey(), [prefsKey]: collapsed };
    this.collapsedByKey.set(next);
    await this.preferences.savePanelSectionsCollapsed(next);
  }
}