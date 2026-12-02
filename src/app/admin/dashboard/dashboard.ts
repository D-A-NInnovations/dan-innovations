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

type DashboardTable =
  | 'services'
  | 'technologies'
  | 'projects'
  | 'contact_messages'
  | 'project_enquiries'
  | 'team_members'
  | 'job_openings'
  | 'job_applications';

interface AdminProfile {
  name: string;
  email: string;
  role: string;
}

interface DashboardStats {
  services: number;
  technologies: number;
  projects: number;
  contactMessages: number;
  projectEnquiries: number;
  team: number;
  jobOpenings: number;
  applications: number;
  newEnquiries: number;
}

interface RecentEnquiry {
  id: string;
  name: string;
  email: string;
  service: string | null;
  subject: string | null;
  status: string | null;
  created_at: string;
}

interface StatCard {
  key: keyof DashboardStats;
  title: string;
  description: string;
  route: string;
  action: string;
  icon: string;
  accent: string;
}

interface ProjectEnquiryRecord {
  id: number | string;
  full_name: string;
  email: string;
  service: string | null;
  subject: string | null;
  status: string | null;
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

  private readonly supabase = inject(SupabaseService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly authAdmin = this.authService.currentAdmin;

  readonly loading = signal(true);
  readonly profileLoading = signal(true);

  readonly errorMessage = signal('');
  readonly warningMessages = signal<string[]>([]);

  readonly currentDate = new Date();

  readonly profile = signal<AdminProfile>({
    name: 'Administrator',
    email: '',
    role: 'admin'
  });

  readonly stats = signal<DashboardStats>({
    services: 0,
    technologies: 0,
    projects: 0,
    contactMessages: 0,
    projectEnquiries: 0,
    team: 0,
    jobOpenings: 0,
    applications: 0,
    newEnquiries: 0
  });

  readonly recentEnquiries = signal<RecentEnquiry[]>([]);

  readonly statCards: StatCard[] = [
    {
      key: 'services',
      title: 'Services',
      description: 'Published company services',
      route: '/admin/services',
      action: 'Manage services',
      icon: 'services',
      accent: 'green'
    },
    {
      key: 'technologies',
      title: 'Technologies',
      description: 'Technology stack',
      route: '/admin/technologies',
      action: 'Manage technologies',
      icon: 'code',
      accent: 'gold'
    },
    {
      key: 'projects',
      title: 'Projects',
      description: 'Portfolio projects',
      route: '/admin/portfolio',
      action: 'Manage projects',
      icon: 'projects',
      accent: 'blue'
    },
    {
      key: 'contactMessages',
      title: 'Contact messages',
      description: 'General website enquiries',
      route: '/admin/enquiries',
      action: 'View messages',
      icon: 'message',
      accent: 'purple'
    },
    {
      key: 'projectEnquiries',
      title: 'Project enquiries',
      description: 'Potential project requests',
      route: '/admin/enquiries',
      action: 'View project enquiries',
      icon: 'briefcase',
      accent: 'orange'
    },
    {
      key: 'team',
      title: 'Team members',
      description: 'People at NAD Innovations',
      route: '/admin/team',
      action: 'Manage team',
      icon: 'users',
      accent: 'pink'
    },
    {
      key: 'jobOpenings',
      title: 'Job openings',
      description: 'Available opportunities',
      route: '/admin/careers',
      action: 'Manage careers',
      icon: 'career',
      accent: 'cyan'
    },
    {
      key: 'applications',
      title: 'Applications',
      description: 'Received job applications',
      route: '/admin/careers',
      action: 'Review applications',
      icon: 'file',
      accent: 'gold'
    }
  ];

  async ngOnInit(): Promise<void> {
    await Promise.all([
      this.loadAdminProfile(),
      this.loadDashboard()
    ]);
  }

  /**
   * Load the logged-in administrator's profile
   * from the admin_users table.
   */
  async loadAdminProfile(): Promise<void> {

    this.profileLoading.set(true);

    try {
      const authProfile = this.authAdmin();
      const email = authProfile?.email?.trim().toLowerCase();

      if (!email) {
        this.profile.set({
          name: 'Administrator',
          email: '',
          role: 'admin'
        });

        return;
      }

      const { data, error } = await this.supabase.client
        .from('admin_users')
        .select('name, email, role')
        .eq('email', email)
        .maybeSingle();

      if (error) {
        throw error;
      }

      this.profile.set({
        name:
          data?.name?.trim() ||
          authProfile?.name ||
          email.split('@')[0],

        email: data?.email || email,

        role: data?.role || 'admin'
      });

    } catch (error: unknown) {

      console.error('Admin profile loading error:', error);

      const authProfile = this.authAdmin();

      this.profile.set({
        name:
          authProfile?.name ||
          authProfile?.email?.split('@')[0] ||
          'Administrator',

        email: authProfile?.email || '',

        role: 'admin'
      });

    } finally {
      this.profileLoading.set(false);
    }
  }

  /**
   * Load dashboard statistics.
   * Each table is handled independently so one failed
   * request does not hide all the other statistics.
   */
  async loadDashboard(): Promise<void> {

    this.loading.set(true);
    this.errorMessage.set('');
    this.warningMessages.set([]);

    const tasks: {
      key: keyof DashboardStats;
      table: DashboardTable;
      status?: string;
    }[] = [
        { key: 'services', table: 'services' },
        { key: 'technologies', table: 'technologies' },
        { key: 'projects', table: 'projects' },
        { key: 'contactMessages', table: 'contact_messages' },
        { key: 'projectEnquiries', table: 'project_enquiries' },
        { key: 'team', table: 'team_members' },
        { key: 'jobOpenings', table: 'job_openings' },
        { key: 'applications', table: 'job_applications' },
        {
          key: 'newEnquiries',
          table: 'contact_messages',
          status: 'new'
        }
      ];

    const warnings: string[] = [];

    try {

      const results = await Promise.allSettled(
        tasks.map(task =>
          this.count(task.table, task.status)
        )
      );

      const updatedStats: DashboardStats = {
        ...this.stats()
      };

      results.forEach((result, index) => {

        const task = tasks[index];

        if (result.status === 'fulfilled') {

          updatedStats[task.key] = result.value;

        } else {

          const message = this.getErrorMessage(result.reason);

          warnings.push(`${task.table}: ${message}`);

          console.error(
            `Dashboard count failed for ${task.table}:`,
            result.reason
          );
        }
      });

      this.stats.set(updatedStats);

      // Load the latest five project enquiries.
      await this.loadRecentEnquiries(warnings);

      this.warningMessages.set(warnings);

      if (warnings.length > 0) {
        this.errorMessage.set(
          'Some dashboard information could not be loaded. Check the details below.'
        );
      }

    } catch (error: unknown) {

      console.error('Dashboard loading error:', error);

      this.errorMessage.set(
        this.getErrorMessage(error)
      );

    } finally {
      this.loading.set(false);
    }
  }

  /**
   * Load the latest five project enquiries.
   *
   * Includes the service field from project_enquiries
   * so it can be displayed separately in the dashboard table.
   */
  private async loadRecentEnquiries(
    warnings: string[]
  ): Promise<void> {

    try {

      const { data, error } = await this.supabase.client
        .from('project_enquiries')
        .select(`
                    id,
                    full_name,
                    email,
                    service,
                    subject,
                    status,
                    created_at
                `)
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) {
        throw error;
      }

      const records = (data ?? []) as ProjectEnquiryRecord[];

      this.recentEnquiries.set(
        records.map(item => ({
          id: String(item.id),

          name: item.full_name || 'Unknown client',

          email: item.email || '',

          service: item.service || null,

          subject: item.subject || null,

          status: item.status || 'pending',

          created_at: item.created_at
        }))
      );

    } catch (error: unknown) {

      console.error(
        '[Dashboard] Project enquiries loading error:',
        error
      );

      warnings.push(
        `Recent project enquiries: ${this.getErrorMessage(error)}`
      );

      this.recentEnquiries.set([]);
    }
  }

  /**
   * Get exact count from a Supabase table.
   */
  private async count(
    table: DashboardTable,
    status?: string
  ): Promise<number> {

    let query = this.supabase.client
      .from(table)
      .select('id', {
        count: 'exact',
        head: true
      });

    if (status) {
      query = query.eq('status', status);
    }

    const { count, error } = await query;

    if (error) {
      console.error(
        `Dashboard count failed for ${table}:`,
        error
      );

      throw error;
    }

    return count ?? 0;
  }

  /**
   * Extract useful Supabase error details.
   */
  private getErrorMessage(error: unknown): string {

    if (error instanceof Error) {
      return error.message;
    }

    if (typeof error === 'object' && error !== null) {

      const dbError = error as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };

      return [
        dbError.message,
        dbError.details,
        dbError.hint,
        dbError.code ? `Code: ${dbError.code}` : ''
      ]
        .filter(Boolean)
        .join(' | ');
    }

    return String(error || 'Unknown Supabase error.');
  }

  /**
   * Get a dashboard statistic value.
   */
  getStatValue(key: keyof DashboardStats): number {
    return this.stats()[key];
  }

  /**
   * Administrator name.
   */
  get adminName(): string {
    return this.profile().name || 'Administrator';
  }

  /**
   * Administrator email.
   */
  get adminEmail(): string {
    return this.profile().email;
  }

  /**
   * Administrator role.
   */
  get adminRole(): string {
    return this.profile().role.replace(/_/g, ' ');
  }

  /**
   * Generate administrator initials.
   */
  get adminInitials(): string {

    return this.adminName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');
  }

  /**
   * Format enquiry status for display.
   */
  formatStatus(status: string | null): string {

    if (!status) {
      return 'Pending';
    }

    return status
      .replace(/[_-]/g, ' ')
      .replace(/\b\w/g, char => char.toUpperCase());
  }

  /**
   * Return CSS class based on enquiry status.
   */
  getStatusClass(status: string | null): string {

    const normalizedStatus = (status || 'pending')
      .toLowerCase()
      .trim()
      .replace(/_/g, '-')
      .replace(/\s+/g, '-');

    const allowedStatuses = [
      'new',
      'pending',
      'reviewed',
      'resolved',
      'completed',
      'in-progress',
      'reviewing',
      'submitted',
      'closed',
      'rejected'
    ];

    if (allowedStatuses.includes(normalizedStatus)) {
      return `status-${normalizedStatus}`;
    }

    return 'status-default';
  }

  /**
   * Logout administrator.
   */
  async logout(): Promise<void> {

    try {

      await this.authService.logout();

      await this.router.navigate(['/admin/login']);

    } catch (error: unknown) {

      console.error('Admin logout error:', error);

      this.errorMessage.set(
        'Unable to log out. Please try again.'
      );
    }
  }
}