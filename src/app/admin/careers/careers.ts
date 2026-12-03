import {
  ChangeDetectorRef,
  Component,
  OnInit,
  OnDestroy,
  inject
} from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/services/supabase.service';

interface JobOpening {
  id: string;
  title: string;
  location: string;
  job_type: string;
  description: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  application_count?: number;
}

interface JobApplication {
  id: string;
  job_id: string;
  name: string;
  email: string;
  resume_url: string;
  status: 'submitted' | 'reviewing' | 'shortlisted' | 'rejected' | 'hired';
  created_at: string;
  updated_at: string;
  job_title?: string;
}

type CareerTab = 'openings' | 'applications';
type ApplicationStatus = JobApplication['status'];

@Component({
  selector: 'app-careers',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './careers.html',
  styleUrl: './careers.scss'
})
export class Careers implements OnInit, OnDestroy {
  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  // Keep this equal to the Supabase Storage bucket that holds uploaded CVs.
  private readonly resumeBucket = 'resumes';
  private readonly resumeSignedUrlSeconds = 60;

  activeTab: CareerTab = 'openings';
  openings: JobOpening[] = [];
  applications: JobApplication[] = [];
  filteredOpenings: JobOpening[] = [];
  filteredApplications: JobApplication[] = [];

  loading = true;
  saving = false;
  errorMessage = '';
  successMessage = '';
  searchTerm = '';
  openingFilter: 'all' | 'active' | 'inactive' = 'all';
  applicationFilter: 'all' | ApplicationStatus = 'all';

  editorOpen = false;
  editingId: string | null = null;
  selectedOpening: JobOpening | null = null;
  applicationStatusSavingId: string | null = null;
  deletingId: string | null = null;

  form = {
    title: '',
    location: '',
    job_type: 'Full-time',
    description: '',
    is_active: true
  };

  readonly jobTypes = [
    'Full-time', 'Part-time', 'Contract', 'Internship', 'Remote', 'Freelance'
  ];

  readonly applicationStatuses: ApplicationStatus[] = [
    'submitted', 'reviewing', 'shortlisted', 'rejected', 'hired'
  ];

  private readonly objectUrls = new Set<string>();

  ngOnInit(): void {
    void this.loadCareers();
  }

  ngOnDestroy(): void {
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
  }

  private refreshView(): void {
    this.cdr.detectChanges();
  }

  async loadCareers(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.refreshView();

    try {
      const [jobsResult, applicationsResult] = await Promise.all([
        this.supabase.client
          .from('job_openings')
          .select('id, title, location, job_type, description, is_active, created_at, updated_at')
          .order('created_at', { ascending: false }),
        this.supabase.client
          .from('job_applications')
          .select('id, job_id, name, email, resume_url, status, created_at, updated_at')
          .order('created_at', { ascending: false })
      ]);

      if (jobsResult.error) throw jobsResult.error;
      if (applicationsResult.error) throw applicationsResult.error;

      this.openings = (jobsResult.data ?? []) as JobOpening[];
      const jobsById = new Map(this.openings.map(job => [job.id, job.title]));
      this.applications = (applicationsResult.data ?? []).map(application => ({
        ...application,
        status: application.status as ApplicationStatus,
        job_title: jobsById.get(application.job_id) ?? 'Position no longer available'
      })) as JobApplication[];

      this.openings = this.openings.map(job => ({
        ...job,
        application_count: this.applications.filter(app => app.job_id === job.id).length
      }));
      this.applyFilters();
    } catch (error) {
      console.error('[Careers] Failed to load career data:', error);
      this.errorMessage = this.friendlyError(this.errorText(error));
      this.openings = [];
      this.applications = [];
      this.applyFilters();
    } finally {
      this.loading = false;
      this.refreshView();
    }
  }

  get totalApplications(): number { return this.applications.length; }
  get activeOpenings(): number { return this.openings.filter(job => job.is_active).length; }
  get inactiveOpenings(): number { return this.openings.length - this.activeOpenings; }
  get newApplications(): number { return this.applications.filter(app => app.status === 'submitted').length; }
  get shortlistedApplications(): number { return this.applications.filter(app => app.status === 'shortlisted').length; }

  setTab(tab: CareerTab): void {
    this.activeTab = tab;
    this.searchTerm = '';
    this.applyFilters();
  }

  applyFilters(): void {
    const term = this.searchTerm.trim().toLowerCase();
    this.filteredOpenings = this.openings.filter(job => {
      const matchesStatus = this.openingFilter === 'all'
        || (this.openingFilter === 'active' ? job.is_active : !job.is_active);
      const matchesSearch = !term || [job.title, job.location, job.job_type, job.description]
        .some(value => (value ?? '').toLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    });

    this.filteredApplications = this.applications.filter(app => {
      const matchesStatus = this.applicationFilter === 'all' || app.status === this.applicationFilter;
      const matchesSearch = !term || [app.name, app.email, app.job_title ?? '', app.status]
        .some(value => value.toLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    });
    this.refreshView();
  }

  openCreate(): void {
    this.resetForm();
    this.editorOpen = true;
  }

  openEdit(job: JobOpening): void {
    this.editingId = job.id;
    this.form = {
      title: job.title,
      location: job.location,
      job_type: job.job_type,
      description: job.description,
      is_active: job.is_active
    };
    this.errorMessage = '';
    this.editorOpen = true;
  }

  closeEditor(): void {
    if (this.saving) return;
    this.editorOpen = false;
    this.resetForm();
  }

  private resetForm(): void {
    this.editingId = null;
    this.form = {
      title: '', location: '', job_type: 'Full-time', description: '', is_active: true
    };
  }

  async saveOpening(): Promise<void> {
    this.errorMessage = '';
    this.successMessage = '';
    const payload = {
      title: this.form.title.trim(),
      location: this.form.location.trim(),
      job_type: this.form.job_type.trim(),
      description: this.form.description.trim(),
      is_active: this.form.is_active,
      updated_at: new Date().toISOString()
    };

    if (!payload.title || !payload.location || !payload.job_type || !payload.description) {
      this.errorMessage = 'Please complete all required job-opening fields.';
      return;
    }

    this.saving = true;
    this.refreshView();
    const wasEditing = !!this.editingId;
    try {
      const result = this.editingId
        ? await this.supabase.client.from('job_openings').update(payload).eq('id', this.editingId)
        : await this.supabase.client.from('job_openings').insert(payload);
      if (result.error) throw result.error;

      this.editorOpen = false;
      this.resetForm();
      this.successMessage = wasEditing ? 'Job opening updated successfully.' : 'Job opening published successfully.';
      await this.loadCareers();
    } catch (error) {
      console.error('[Careers] Save opening failed:', error);
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally {
      this.saving = false;
      this.refreshView();
    }
  }

  async toggleOpening(job: JobOpening): Promise<void> {
    this.errorMessage = '';
    this.successMessage = '';
    const { error } = await this.supabase.client
      .from('job_openings')
      .update({ is_active: !job.is_active, updated_at: new Date().toISOString() })
      .eq('id', job.id);
    if (error) {
      this.errorMessage = this.friendlyError(error.message);
    } else {
      this.successMessage = job.is_active ? 'Job opening unpublished.' : 'Job opening is now active.';
      await this.loadCareers();
    }
    this.refreshView();
  }

  async deleteOpening(job: JobOpening): Promise<void> {
    const hasApplications = this.applications.some(app => app.job_id === job.id);
    const message = hasApplications
      ? `“${job.title}” has applications. The database prevents deleting a position while applications reference it. Deactivate it instead?`
      : `Delete “${job.title}”? This cannot be undone.`;
    if (!window.confirm(message)) return;

    if (hasApplications) {
      await this.toggleOpening(job);
      return;
    }

    this.deletingId = job.id;
    this.errorMessage = '';
    this.successMessage = '';
    this.refreshView();
    try {
      const { error } = await this.supabase.client.from('job_openings').delete().eq('id', job.id);
      if (error) throw error;
      this.successMessage = 'Job opening deleted successfully.';
      await this.loadCareers();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally {
      this.deletingId = null;
      this.refreshView();
    }
  }

  viewApplications(job: JobOpening): void {
    this.selectedOpening = job;
    this.activeTab = 'applications';
    this.applicationFilter = 'all';
    this.searchTerm = '';
    this.applyFilters();
  }

  closeApplicationPanel(): void {
    this.selectedOpening = null;
  }

  async updateApplicationStatus(application: JobApplication, status: ApplicationStatus): Promise<void> {
    if (application.status === status) return;
    this.applicationStatusSavingId = application.id;
    this.errorMessage = '';
    this.successMessage = '';
    this.refreshView();
    try {
      const { error } = await this.supabase.client
        .from('job_applications')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', application.id);
      if (error) throw error;
      application.status = status;
      application.updated_at = new Date().toISOString();
      this.successMessage = `Application status updated to ${this.statusLabel(status)}.`;
      this.applyFilters();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally {
      this.applicationStatusSavingId = null;
      this.refreshView();
    }
  }

  async openResume(application: JobApplication): Promise<void> {
    this.errorMessage = '';
    try {
      const path = this.storagePathFromResumeUrl(application.resume_url);
      if (!path) throw new Error('The resume URL does not match the configured resumes Storage bucket.');
      const { data, error } = await this.supabase.client.storage
        .from(this.resumeBucket)
        .createSignedUrl(path, this.resumeSignedUrlSeconds);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (error) {
      console.error('[Careers] Could not open resume:', error);
      this.errorMessage = this.friendlyError(this.errorText(error));
    }
    this.refreshView();
  }

  private storagePathFromResumeUrl(value: string): string | null {
    if (!value) return null;
    const publicMarker = `/storage/v1/object/public/${this.resumeBucket}/`;
    const signedMarker = `/storage/v1/object/sign/${this.resumeBucket}/`;
    const marker = value.includes(publicMarker) ? publicMarker : signedMarker;
    const index = value.indexOf(marker);
    if (index < 0) {
      // Also accept a stored bucket-relative path, e.g. applications/cv.pdf.
      return value.includes('://') ? null : value.replace(/^\/+/, '');
    }
    return decodeURIComponent(value.substring(index + marker.length).split('?')[0]);
  }

  statusLabel(status: ApplicationStatus): string {
    return status.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  }

  trackById(_index: number, item: { id: string }): string { return item.id; }

  private errorText(error: unknown): string {
    if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
      return error.message;
    }
    return 'An unexpected error occurred. Please try again.';
  }

  private friendlyError(message: string): string {
    if (/row-level security|permission denied|not allowed|403/i.test(message)) {
      return 'Supabase denied this operation. Check job_openings/job_applications RLS policies and resumes Storage read permissions for authenticated administrators.';
    }
    if (/failed to fetch|networkerror|fetch failed/i.test(message)) {
      return 'Unable to connect to Supabase. Check your internet connection and project configuration.';
    }
    if (/foreign key|violates.*constraint/i.test(message)) {
      return 'This position is linked to one or more applications. Deactivate it instead of deleting it.';
    }
    return message;
  }
}