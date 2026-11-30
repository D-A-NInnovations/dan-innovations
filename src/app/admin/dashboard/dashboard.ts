import {
  Component,
  OnInit,
  signal,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';
import { AuthService } from '../../core/auth/auth';

interface DashboardStats {
  services: number;
  technologies: number;
  projects: number;
  enquiries: number;
  team: number;
  careers: number;
  applications: number;
  newEnquiries: number;
}

interface RecentEnquiry {
  id: string;
  name: string;
  email: string;
  subject: string;
  status: string;
  created_at: string;
}

@Component({
  selector: 'app-admin-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss'
})
export class Dashboard implements OnInit {

  // Dependency injection
  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // Admin profile
  readonly admin = this.authService.currentAdmin;

  // Dashboard loading state
  readonly loading = signal(true);

  readonly errorMessage = signal('');

  // Dashboard statistics
  readonly stats = signal<DashboardStats>({
    services: 0,
    technologies: 0,
    projects: 0,
    enquiries: 0,
    team: 0,
    careers: 0,
    applications: 0,
    newEnquiries: 0
  });

  // Recent enquiries
  readonly recentEnquiries = signal<RecentEnquiry[]>([]);

  async ngOnInit(): Promise<void> {
    await this.loadDashboard();
  }

  /**
   * Load dashboard statistics and recent enquiries.
   */
  async loadDashboard(): Promise<void> {

    this.loading.set(true);
    this.errorMessage.set('');

    try {

      const [
        services,
        technologies,
        projects,
        enquiries,
        team,
        careers,
        applications,
        newEnquiries
      ] = await Promise.all([

        this.count('services'),
        this.count('technologies'),
        this.count('projects'),
        this.count('contact_messages'),
        this.count('team_members'),
        this.count('job_openings'),
        this.count('job_applications'),
        this.count('contact_messages', 'new')

      ]);

      this.stats.set({
        services,
        technologies,
        projects,
        enquiries,
        team,
        careers,
        applications,
        newEnquiries
      });

      // Latest five enquiries
      const { data, error } = await this.supabase.client
        .from('contact_messages')
        .select('id, name, email, subject, status, created_at')
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) throw error;

      this.recentEnquiries.set(data ?? []);

    } catch (error: unknown) {

      this.errorMessage.set(
        error instanceof Error
          ? error.message
          : 'Unable to load dashboard data.'
      );

    } finally {

      this.loading.set(false);

    }
  }

  /**
   * Get table record count.
   */
  private async count(
    table: string,
    status?: string
  ): Promise<number> {

    let query = this.supabase.client
      .from(table)
      .select('*', {
        count: 'exact',
        head: true
      });

    if (status) {
      query = query.eq('status', status);
    }

    const { count, error } = await query;

    if (error) throw error;

    return count ?? 0;
  }

  /**
   * Admin logout.
   */
  async logout(): Promise<void> {

    try {
      await this.authService.logout();
      await this.router.navigateByUrl('/admin/login');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error
          ? error.message
          : 'Unable to sign out.'
      );
    }
  }
}