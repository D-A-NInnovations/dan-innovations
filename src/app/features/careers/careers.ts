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

interface ExistingApplication {
  id: string;
  job_id: string;
  status: string;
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

  // Supabase Storage configuration
  private readonly resumeBucket = 'resumes';
  private readonly maxResumeSize = 5 * 1024 * 1024;

  private readonly allowedResumeTypes = [
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ];

  // Applications with these statuses cannot submit another application.
  private readonly blockingApplicationStatuses = [
    'submitted',
    'reviewing',
    'shortlisted',
    'hired'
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

  // LOAD ACTIVE JOB OPENINGS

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

  // OPEN APPLICATION FORM
  // Render the conditional form before attempting to scroll to it.
  openApplication(job: JobOpening): void {
    if (!job?.id) return;

    this.selectedJob = job;

    this.applicantName = '';
    this.applicantEmail = '';
    this.selectedResume = null;
    this.resumeError = '';
    this.applicationError = '';
    this.applicationSuccess = false;

    // detectChanges() renders the @if section immediately, so the first click
    // can find #application-form instead of requiring a second click.
    this.cdr.detectChanges();
    this.scrollToSection('application-form');
  }

  // CLOSE APPLICATION FORM
  // Remove the conditional form, then return to the job listings.
  closeApplication(): void {
    if (this.isSubmitting) return;

    this.selectedJob = null;
    this.applicationSuccess = false;
    this.applicationError = '';
    this.selectedResume = null;
    this.resumeError = '';

    this.cdr.detectChanges();
    this.scrollToSection('open-positions');
  }

  /**
   * Wait until the browser has completed the DOM/layout update, then scroll.
   * This avoids timing issues caused by Angular @if rendering.
   */
  private scrollToSection(sectionId: string): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }

    window.requestAnimationFrame(() => {
      const section = document.getElementById(sectionId);

      if (!section) {
        console.warn(`[Careers] Could not find section: #${sectionId}`);
        return;
      }

      section.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start'
      });
    });
  }

  // RESUME VALIDATION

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

    const validExtension = ['pdf', 'doc', 'docx'].includes(
      extension ?? ''
    );

    const validMime = !file.type ||
      this.allowedResumeTypes.includes(file.type);

    if (!validExtension || !validMime) {

      this.resumeError =
        'Invalid resume format. Please upload a PDF, DOC or DOCX file.';

      input.value = '';

    } else if (file.size > this.maxResumeSize) {

      this.resumeError =
        'Resume file size exceeds the 5 MB limit. Please upload a smaller file.';

      input.value = '';

    } else {

      this.selectedResume = file;

    }

    this.cdr.markForCheck();
  }

  // CHECK EXISTING APPLICATION

  private async checkExistingApplication(
    email: string
  ): Promise<ExistingApplication | null> {

    const { data, error } = await this.supabase.client
      .from('job_applications')
      .select('id, job_id, status')
      .eq('email', email)
      .in('status', this.blockingApplicationStatuses)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Application duplicate check failed:', error);
      throw new Error('DUPLICATE_CHECK_FAILED');
    }

    return data as ExistingApplication | null;
  }

  // GENERATE PROFESSIONAL RESUME FILENAME

  private generateResumeFileName(
    candidateName: string,
    jobTitle: string,
    originalFileName: string
  ): string {

    const sanitize = (value: string): string => {

      return value
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .replace(/-+/g, '-')
        .toLowerCase();

    };

    const candidate = sanitize(candidateName);
    const role = sanitize(jobTitle);

    const extension = originalFileName
      .split('.')
      .pop()
      ?.toLowerCase() || 'pdf';

    // Unique suffix prevents filename collisions.
    const uniqueId = crypto.randomUUID();

    return `${candidate}_${role}_${uniqueId}.${extension}`;
  }

  // SUBMIT JOB APPLICATION

  async submitApplication(form: NgForm): Promise<void> {

    this.applicationError = '';
    this.resumeError = '';

    if (this.isSubmitting) return;

    if (!this.selectedJob) {

      this.applicationError =
        'Please select a job opening before applying.';

      return;
    }

    if (form.invalid) {

      form.control.markAllAsTouched();
      return;
    }

    if (!this.selectedResume) {

      this.resumeError =
        'Please attach your resume before submitting.';

      return;
    }

    this.isSubmitting = true;
    this.cdr.markForCheck();

    let uploadedPath: string | null = null;
    let applicationSaved = false;

    try {

      const normalizedEmail = this.applicantEmail
        .trim()
        .toLowerCase();

      const normalizedName = this.applicantName
        .trim()
        .replace(/\s+/g, ' ');

      // -------------------------------------
      // STEP 1: CHECK EXISTING APPLICATION
      // -------------------------------------

      const existingApplication =
        await this.checkExistingApplication(normalizedEmail);

      if (existingApplication) {

        const isSameJob =
          existingApplication.job_id === this.selectedJob.id;

        const existingStatus =
          existingApplication.status
            .replace(/[_-]/g, ' ');

        this.applicationError = isSameJob
          ? `You have already applied for this position. Your application status is "${existingStatus}". You cannot submit another application for the same position while this application is active.`
          : `An existing ${existingStatus} application is already associated with this email address. Please wait until that application is closed before applying for another position.`;

        return;
      }

      // -------------------------------------
      // STEP 2: GENERATE RESUME FILE NAME
      // -------------------------------------

      const resumeFileName = this.generateResumeFileName(
        normalizedName,
        this.selectedJob.title,
        this.selectedResume.name
      );

      uploadedPath = `${this.selectedJob.id}/${resumeFileName}`;

      // -------------------------------------
      // STEP 3: UPLOAD RESUME TO SUPABASE
      // -------------------------------------

      const { error: uploadError } = await this.supabase.client
        .storage
        .from(this.resumeBucket)
        .upload(uploadedPath, this.selectedResume, {
          cacheControl: '3600',
          upsert: false,
          contentType: this.selectedResume.type ||
            'application/octet-stream'
        });

      if (uploadError) throw uploadError;

      // -------------------------------------
      // STEP 4: SAVE APPLICATION RECORD
      // -------------------------------------

      const { error: insertError } = await this.supabase.client
        .from('job_applications')
        .insert({

          job_id: this.selectedJob.id,

          name: normalizedName,

          email: normalizedEmail,

          resume_url: uploadedPath,

          status: 'submitted'

        });

      if (insertError) throw insertError;

      applicationSaved = true;

      // -------------------------------------
      // STEP 5: SUCCESS RESPONSE
      // -------------------------------------

      this.applicationSuccess = true;

      this.applicationError = '';

      form.resetForm();

      this.applicantName = '';
      this.applicantEmail = '';

      this.selectedResume = null;

    } catch (error) {

      console.error('Unable to submit job application:', error);

      if (error instanceof Error &&
        error.message === 'DUPLICATE_CHECK_FAILED') {

        this.applicationError =
          'We could not verify your previous applications. Please try again later. Your application has not been submitted.';

      } else {

        this.applicationError =
          'We could not submit your application. Please try again. If the issue continues, contact our team.';

      }

      // -------------------------------------
      // CLEANUP FAILED APPLICATION UPLOAD
      // -------------------------------------

      if (uploadedPath && !applicationSaved) {

        const { error: cleanupError } =
          await this.supabase.client.storage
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

  // TRACK JOBS

  trackByJobId(
    _index: number,
    job: JobOpening
  ): string {

    return job.id;
  }

  // FORMAT JOB DESCRIPTION

  formatJobDescription(description: string): string[] {

    return description
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
  }
}