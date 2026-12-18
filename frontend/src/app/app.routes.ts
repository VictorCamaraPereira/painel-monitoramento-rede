import { Routes } from '@angular/router';
import { AlertsComponent } from './pages/alerts.component';
import { DashboardComponent } from './pages/dashboard.component';
import { DeviceDetailComponent } from './pages/device-detail.component';
import { DevicesComponent } from './pages/devices.component';
import { SettingsComponent } from './pages/settings.component';

export const routes: Routes = [
  { path: '', component: DashboardComponent },
  { path: 'dispositivos', component: DevicesComponent },
  { path: 'dispositivos/:id', component: DeviceDetailComponent },
  { path: 'alertas', component: AlertsComponent },
  { path: 'configuracoes', component: SettingsComponent },
  { path: '**', redirectTo: '' },
];
