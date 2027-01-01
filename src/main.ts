import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';
import { bootstrapPerfInstrumentation } from './app/core/perf-bootstrap';

bootstrapPerfInstrumentation();

bootstrapApplication(AppComponent, appConfig)
  .catch((err) => console.error(err));
