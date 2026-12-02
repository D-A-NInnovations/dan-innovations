import { Component, OnInit, inject, signal } from '@angular/core';
import {
  RouterLink,
  RouterLinkActive,
  RouterOutlet
} from '@angular/router';

import { AuthService } from '../../core/auth/auth';
import { SupabaseService } from '../../core/services/supabase.service';

interface NavigationItem {
  label: string;
  route: string;
  icon: string;
  exact?: boolean;
}

interface AdminProfile {
  name: string;
  email: string;
  role: string;
}

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './admin-layout.html',
  styleUrl: './admin-layout.scss'
})
export class AdminLayout implements OnInit {

  private readonly authService = inject(AuthService);
  private readonly supabase = inject(SupabaseService);

  readonly currentYear = new Date().getFullYear();
  readonly sidebarOpen = signal(false);

  // Fallback identity is the administrator information supplied for this layout.
  readonly profile = signal<AdminProfile>({
    name: 'Ajmal A T',
    email: 'ajmalateranzhiyil@gmail.com',
    role: 'super_admin'
  });

  readonly navigation: NavigationItem[] = [
    { label: 'Dashboard', route: '/admin/dashboard', icon: 'dashboard', exact: true },
    { label: 'Services', route: '/admin/services', icon: 'services' },
    { label: 'Technologies', route: '/admin/technologies', icon: 'technologies' },
    { label: 'Portfolio', route: '/admin/portfolio', icon: 'portfolio' },
    { label: 'Enquiries', route: '/admin/enquiries', icon: 'enquiries' },
    { label: 'Our Team', route: '/admin/team', icon: 'team' },
    { label: 'Careers', route: '/admin/careers', icon: 'careers' }
  ];

  readonly managementNavigation: NavigationItem[] = [
    { label: 'Settings', route: '/admin/settings', icon: 'settings' }
  ];

  async ngOnInit(): Promise<void> {
    await this.loadAdminProfile();
  }

  get adminName(): string {
    return this.profile().name;
  }

  get adminEmail(): string {
    return this.profile().email;
  }

  get adminRole(): string {
    return this.profile().role
      .replace(/[_-]/g, ' ')
      .replace(/\b\w/g, character => character.toUpperCase());
  }

  get adminInitials(): string {
    return this.adminName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');
  }

  private async loadAdminProfile(): Promise<void> {
    try {
      const authAdmin = this.authService.currentAdmin();
      const email = authAdmin?.email?.trim().toLowerCase()
        || 'ajmalateranzhiyil@gmail.com';

      const { data, error } = await this.supabase.client
        .from('admin_users')
        .select('name, email, role')
        .eq('email', email)
        .maybeSingle();

      if (error) {
        throw error;
      }

      this.profile.set({
        name: data?.name?.trim() || authAdmin?.name || 'Ajmal A T',
        email: data?.email || email,
        role: data?.role || 'super_admin'
      });
    } catch (error) {
      // Keep the supplied profile visible if the profile lookup is unavailable.
      console.error('[AdminLayout] Could not load admin profile:', error);
    }
  }

  async logout(): Promise<void> {
    this.closeSidebar();

    try {
      await this.authService.logout();
    } catch (error) {
      console.error('[AdminLayout] Logout failed:', error);
    }
  }

  toggleSidebar(): void {
    this.sidebarOpen.update(value => !value);
  }

  closeSidebar(): void {
    this.sidebarOpen.set(false);
  }
}