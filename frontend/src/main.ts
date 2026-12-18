import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';

// App 100% signals: zoneless é o modo certo aqui. Sem esse provider (e sem
// Zone.js), o Angular 20 nem sobe — erro NG0908 e tela em branco.
bootstrapApplication(AppComponent, {
  providers: [provideZonelessChangeDetection(), provideRouter(routes), provideHttpClient()],
}).catch((err) => console.error(err));
