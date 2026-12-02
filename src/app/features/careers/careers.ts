import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SupabaseService } from '../../core/services/supabase.service';

interface JobOpening {
  id: string;
  title: string;
  location: string;
  job_type: string;
  description: string;
  created_at: string;
}

@Component({
  selector: 'app-careers',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './careers.html',
  styleUrl: './careers.scss'
})
export class Careers implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  // Create a private Supabase Storage bucket with this name.
  private readonly resumeBucket = 'resumes';
  private readonly maxResumeSize = 5 * 1024 * 1024;
  private readonly allowedResumeTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ];

  jobs: JobOpening[] = [];
  isLoading = true;
  loadError = false;

  selectedJob: JobOpening | null = null;
  applicantName = '';
  applicantEmail = '';
  selectedResume: File | null = null;
  resumeError = '';
  isSubmitting = false;
  applicationSuccess = false;
  applicationError = '';

  ngOnInit(): void {
    void this.loadJobs();
  }

  async loadJobs(): Promise<void> {
    this.isLoading = true;
    this.loadError = false;
    this.cdr.markForCheck();

    try {
      const { data, error } = await this.supabase.client
        .from('job_openings')
        .select('id, title, location, job_type, description, created_at')
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      this.jobs = (data ?? []) as JobOpening[];
    } catch (error) {
      console.error('Unable to load job openings:', error);
      this.jobs = [];
      this.loadError = true;
    } finally {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  openApplication(job: JobOpening): void {
    this.selectedJob = job;
    this.applicantName = '';
    this.applicantEmail = '';
    this.selectedResume = null;
    this.resumeError = '';
    this.applicationError = '';
    this.applicationSuccess = false;
    this.cdr.markForCheck();
    document.getElementById('application-form')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    });
  }

  closeApplication(): void {
    if (this.isSubmitting) return;
    this.selectedJob = null;
    this.applicationSuccess = false;
    this.applicationError = '';
    this.selectedResume = null;
    this.cdr.markForCheck();
  }

  onResumeSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.selectedResume = null;
    this.resumeError = '';

    if (!file) {
      this.cdr.markForCheck();
      return;
    }

    const extension = file.name.split('.').pop()?.toLowerCase();
    const validExtension = ['pdf', 'doc', 'docx'].includes(extension ?? '');
    const validMime = !file.type || this.allowedResumeTypes.includes(file.type);

    if (!validExtension || !validMime) {
      this.resumeError = 'Please upload your resume as a PDF, DOC or DOCX file.';
      input.value = '';
    } else if (file.size > this.maxResumeSize) {
      this.resumeError = 'Your resume must be 5 MB or smaller.';
      input.value = '';
    } else {
      this.selectedResume = file;
    }

    this.cdr.markForCheck();
  }

  async submitApplication(form: NgForm): Promise<void> {
    this.applicationError = '';
    this.resumeError = '';

    if (!this.selectedJob) {
      this.applicationError = 'Please select a job opening before applying.';
      return;
    }

    if (form.invalid) {
      form.control.markAllAsTouched();
      return;
    }

    if (!this.selectedResume) {
      this.resumeError = 'Please attach your resume before submitting.';
      return;
    }

    this.isSubmitting = true;
    this.cdr.markForCheck();

    let uploadedPath: string | null = null;

    try {
      const safeName = this.selectedResume.name
        .normalize('NFKD')
        .replace(/[^a-zA-Z0-9._-]/g, '-')
        .replace(/-+/g, '-');

      const uniqueFileName = `${Date.now()}-${crypto.randomUUID()}-${safeName}`;
      uploadedPath = `${this.selectedJob.id}/${uniqueFileName}`;

      const { error: uploadError } = await this.supabase.client.storage
        .from(this.resumeBucket)
        .upload(uploadedPath, this.selectedResume, {
          cacheControl: '3600',
          upsert: false,
          contentType: this.selectedResume.type || 'application/octet-stream'
        });

      if (uploadError) throw uploadError;

      // Store the private Storage object path, not a public URL.
      const { error: insertError } = await this.supabase.client
        .from('job_applications')
        .insert({
          job_id: this.selectedJob.id,
          name: this.applicantName.trim(),
          email: this.applicantEmail.trim().toLowerCase(),
          resume_url: uploadedPath,
          status: 'submitted'
        });

      if (insertError) throw insertError;

      this.applicationSuccess = true;
      form.resetForm();
      this.applicantName = '';
      this.applicantEmail = '';
      this.selectedResume = null;
    } catch (error) {
      console.error('Unable to submit job application:', error);
      this.applicationError =
        'We could not submit your application. Please try again. If the issue continues, contact our team.';

      // Remove the uploaded resume if saving the application record failed.
      if (uploadedPath) {
        const { error: cleanupError } = await this.supabase.client.storage
          .from(this.resumeBucket)
          .remove([uploadedPath]);

        if (cleanupError) {
          console.error('Resume cleanup failed:', cleanupError);
        }
      }
    } finally {
      this.isSubmitting = false;
      this.cdr.markForCheck();
    }
  }

  trackByJobId(_index: number, job: JobOpening): string {
    return job.id;
  }

  formatJobDescription(description: string): string[] {
    return description
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
}