import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  inject
} from '@angular/core';

import { CommonModule, DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/services/supabase.service';

interface TeamMember {
  id: string;
  name: string;
  designation: string;
  photo_url: string | null;
  linkedin_url: string | null;
  created_at: string;
  updated_at: string;
}

@Component({
  selector: 'app-team',
  standalone: true,
  imports: [CommonModule, FormsModule, DatePipe],
  templateUrl: './team.html',
  styleUrl: './team.scss'
})
export class Team implements OnInit, OnDestroy {

  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  private readonly bucket = 'team-images';

  // TEAM DATA

  members: TeamMember[] = [];
  filteredMembers: TeamMember[] = [];

  searchTerm = '';

  // LOADING & STATUS

  loading = true;
  saving = false;

  deletingId: string | null = null;

  errorMessage = '';
  successMessage = '';

  // EDITOR

  editorOpen = false;
  editingId: string | null = null;

  selectedFile: File | null = null;
  previewUrl: string | null = null;

  form = {
    name: '',
    designation: '',
    linkedin_url: ''
  };

  // INITIALIZATION

  ngOnInit(): void {
    void this.loadMembers();
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
  }

  // CHANGE DETECTION

  private refreshView(): void {
    this.cdr.detectChanges();
  }

  // LOAD TEAM MEMBERS

  async loadMembers(): Promise<void> {

    this.loading = true;
    this.errorMessage = '';

    this.refreshView();

    try {

      const { data, error } = await this.supabase.client
        .from('team_members')
        .select(`
          id,
          name,
          designation,
          photo_url,
          linkedin_url,
          created_at,
          updated_at
        `)
        .order('created_at', { ascending: true });

      if (error) {
        throw error;
      }

      this.members = (data ?? []) as TeamMember[];

      this.applySearch();

    } catch (error) {

      console.error('[Team] Failed to load team members:', error);

      this.members = [];
      this.filteredMembers = [];

      this.errorMessage = this.friendlyError(
        this.getErrorMessage(error)
      );

    } finally {

      this.loading = false;

      // Ensure the loading state is updated in the UI.
      this.refreshView();
    }
  }

  // TEAM STATISTICS

  get totalMembers(): number {
    return this.members.length;
  }

  get leadershipCount(): number {
    return this.members.filter(member =>
      /director|chief|ceo|cto|founder|manager/i.test(member.designation)
    ).length;
  }

  get photoCount(): number {
    return this.members.filter(member =>
      !!member.photo_url
    ).length;
  }

  // SEARCH

  applySearch(): void {

    const term = this.searchTerm.trim().toLowerCase();

    this.filteredMembers = this.members.filter(member => {

      const searchableValues = [
        member.name,
        member.designation,
        member.linkedin_url ?? ''
      ];

      return !term || searchableValues.some(value =>
        value.toLowerCase().includes(term)
      );
    });

    this.refreshView();
  }

  // CREATE TEAM MEMBER

  openCreate(): void {

    this.resetEditor();

    this.editorOpen = true;

    this.refreshView();
  }

  // EDIT TEAM MEMBER

  openEdit(member: TeamMember): void {

    this.revokePreviewUrl();

    this.editingId = member.id;

    this.form = {
      name: member.name,
      designation: member.designation,
      linkedin_url: member.linkedin_url ?? ''
    };

    this.selectedFile = null;
    this.previewUrl = member.photo_url;

    this.errorMessage = '';
    this.successMessage = '';

    this.editorOpen = true;

    this.refreshView();
  }

  // CLOSE EDITOR

  closeEditor(): void {

    if (this.saving) {
      return;
    }

    this.editorOpen = false;

    this.resetEditor();

    this.refreshView();
  }

  // RESET EDITOR

  private resetEditor(): void {

    this.revokePreviewUrl();

    this.editingId = null;

    this.form = {
      name: '',
      designation: '',
      linkedin_url: ''
    };

    this.selectedFile = null;
    this.previewUrl = null;

    this.errorMessage = '';
  }

  // IMAGE PREVIEW CLEANUP

  private revokePreviewUrl(): void {

    if (this.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(this.previewUrl);
    }
  }

  // IMAGE UPLOAD SELECTION

  onPhotoSelected(event: Event): void {

    const input = event.target as HTMLInputElement;

    const file = input.files?.[0] ?? null;

    if (!file) {
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp'
    ];

    if (!allowedTypes.includes(file.type)) {

      this.errorMessage = 'Please choose a JPG, PNG or WebP image.';

      input.value = '';

      this.refreshView();

      return;
    }

    const maxSize = 5 * 1024 * 1024;

    if (file.size > maxSize) {

      this.errorMessage = 'Image size must be 5 MB or less.';

      input.value = '';

      this.refreshView();

      return;
    }

    this.errorMessage = '';

    this.revokePreviewUrl();

    this.selectedFile = file;

    this.previewUrl = URL.createObjectURL(file);

    this.refreshView();
  }

  // SAVE TEAM MEMBER

  async saveMember(): Promise<void> {

    this.errorMessage = '';
    this.successMessage = '';

    const name = this.form.name.trim();
    const designation = this.form.designation.trim();
    const linkedin = this.form.linkedin_url.trim();

    // Validate required fields.
    if (!name || !designation) {

      this.errorMessage = 'Name and designation are required.';

      this.refreshView();

      return;
    }

    // Validate LinkedIn URL.
    if (linkedin && !this.isValidHttpUrl(linkedin)) {

      this.errorMessage = 'Enter a valid LinkedIn URL beginning with https://.';

      this.refreshView();

      return;
    }

    this.saving = true;

    const wasEditing = !!this.editingId;
    const currentId = this.editingId;

    const existingMember = this.members.find(
      member => member.id === currentId
    );

    let photoUrl = existingMember?.photo_url ?? null;
    let uploadedPath: string | null = null;

    this.refreshView();

    try {

      // ----------------------------------------
      // UPLOAD NEW PROFILE PHOTO
      // ----------------------------------------

      if (this.selectedFile) {

        const safeName = this.selectedFile.name
          .toLowerCase()
          .replace(/[^a-z0-9.-]+/g, '-')
          .replace(/-+/g, '-');

        uploadedPath = `team-members/${Date.now()}-${safeName}`;

        const { error: uploadError } = await this.supabase.client
          .storage
          .from(this.bucket)
          .upload(uploadedPath, this.selectedFile, {
            cacheControl: '3600',
            contentType: this.selectedFile.type,
            upsert: false
          });

        if (uploadError) {
          throw uploadError;
        }

        const { data: publicData } = this.supabase.client
          .storage
          .from(this.bucket)
          .getPublicUrl(uploadedPath);

        photoUrl = publicData.publicUrl;
      }

      // ----------------------------------------
      // DATABASE PAYLOAD
      // ----------------------------------------

      const payload = {
        name,
        designation,
        photo_url: photoUrl,
        linkedin_url: linkedin || null,
        updated_at: new Date().toISOString()
      };

      // ----------------------------------------
      // UPDATE EXISTING MEMBER
      // ----------------------------------------

      if (currentId) {

        const { error } = await this.supabase.client
          .from('team_members')
          .update(payload)
          .eq('id', currentId);

        if (error) {
          throw error;
        }

      } else {

        // --------------------------------------
        // INSERT NEW MEMBER
        // --------------------------------------

        const { error } = await this.supabase.client
          .from('team_members')
          .insert(payload);

        if (error) {
          throw error;
        }
      }

      // ----------------------------------------
      // REMOVE OLD IMAGE AFTER SUCCESSFUL UPDATE
      // ----------------------------------------

      if (this.selectedFile && existingMember?.photo_url) {

        const oldPath = this.storagePathFromPublicUrl(
          existingMember.photo_url
        );

        if (oldPath) {

          const { error: removeError } = await this.supabase.client
            .storage
            .from(this.bucket)
            .remove([oldPath]);

          if (removeError) {
            console.warn('[Team] Old image cleanup failed:', removeError);
          }
        }
      }

      // ----------------------------------------
      // SUCCESS
      // ----------------------------------------

      this.editorOpen = false;

      this.resetEditor();

      this.successMessage = wasEditing
        ? 'Team member updated successfully.'
        : 'Team member added successfully.';

      await this.loadMembers();

    } catch (error) {

      console.error('[Team] Save operation failed:', error);

      // Remove newly uploaded image if database operation failed.
      if (uploadedPath) {

        const { error: cleanupError } = await this.supabase.client
          .storage
          .from(this.bucket)
          .remove([uploadedPath]);

        if (cleanupError) {
          console.warn('[Team] Uploaded image cleanup failed:', cleanupError);
        }
      }

      this.errorMessage = this.friendlyError(
        this.getErrorMessage(error)
      );

    } finally {

      this.saving = false;

      this.refreshView();
    }
  }

  // DELETE TEAM MEMBER

  async deleteMember(member: TeamMember): Promise<void> {

    const confirmed = window.confirm(
      `Delete ${member.name} from the team? This cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    this.deletingId = member.id;

    this.errorMessage = '';
    this.successMessage = '';

    this.refreshView();

    try {

      const { error } = await this.supabase.client
        .from('team_members')
        .delete()
        .eq('id', member.id);

      if (error) {
        throw error;
      }

      // Remove the managed image after successful database deletion.
      const path = this.storagePathFromPublicUrl(member.photo_url);

      if (path) {

        const { error: removeError } = await this.supabase.client
          .storage
          .from(this.bucket)
          .remove([path]);

        if (removeError) {
          console.warn('[Team] Image cleanup failed:', removeError);
        }
      }

      this.successMessage = `${member.name} was removed from the team.`;

      await this.loadMembers();

    } catch (error) {

      console.error('[Team] Delete operation failed:', error);

      this.errorMessage = this.friendlyError(
        this.getErrorMessage(error)
      );

    } finally {

      this.deletingId = null;

      this.refreshView();
    }
  }

  // SUPABASE STORAGE PATH

  private storagePathFromPublicUrl(
    url: string | null | undefined
  ): string | null {

    if (!url) {
      return null;
    }

    const marker = `/storage/v1/object/public/${this.bucket}/`;

    const index = url.indexOf(marker);

    if (index === -1) {
      return null;
    }

    return decodeURIComponent(
      url.substring(index + marker.length)
    );
  }

  // URL VALIDATION

  private isValidHttpUrl(value: string): boolean {

    try {

      const url = new URL(value);

      return url.protocol === 'https:' || url.protocol === 'http:';

    } catch {

      return false;
    }
  }

  // ERROR HANDLING

  private getErrorMessage(error: unknown): string {

    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof error.message === 'string'
    ) {
      return error.message;
    }

    return 'An unexpected error occurred. Please try again.';
  }

  private friendlyError(message: string): string {

    if (/row-level security|permission denied|not allowed|403/i.test(message)) {

      return 'Supabase denied this operation. Check team_members table RLS policies and team-images Storage permissions for authenticated administrators.';
    }

    if (/failed to fetch|networkerror|fetch failed/i.test(message)) {

      return 'Unable to connect to Supabase. Check your internet connection and Supabase project configuration.';
    }

    if (/invalid api key|jwt/i.test(message)) {

      return 'Supabase authentication failed. Please sign in again and verify your project API configuration.';
    }

    return message;
  }
}