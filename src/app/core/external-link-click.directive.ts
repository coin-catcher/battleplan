import { Directive, HostListener } from '@angular/core';
import { electronBridge, isElectronApp } from '../data/electron-bridge';
import { isHttpOrHttpsUrl } from './external-url';

/** In Electron, open chat/markdown anchor clicks in the default browser. */
@Directive({ selector: '[battleplanExternalLinks]', standalone: true })
export class ExternalLinksClickDirective {
  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (!isElectronApp()) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a[href]');
    if (!(anchor instanceof HTMLAnchorElement)) return;
    const href = anchor.href;
    if (!isHttpOrHttpsUrl(href)) return;
    event.preventDefault();
    event.stopPropagation();
    void electronBridge()?.invoke('shell:openExternal', href);
  }
}