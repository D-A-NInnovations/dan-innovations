import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/services/supabase.service';

interface TechnologyRecord {
  id: string;
  name: string;
  category: string;
  icon_url: string | null;
  created_at: string;
  updated_at: string;
}

interface TechnologyFormData {
  name: string;
  category: string;
  icon_url: string;
}

@Component({
  selector: 'app-admin-technologies',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './technologies.html',
  styleUrl: './technologies.scss',
  changeDetection: ChangeDetectionStrategy.Default
})
export class AdminTechnologies implements OnInit {

  private readonly supabase = inject(SupabaseService);

  // Database table and existing project Storage bucket.
  private readonly tableName = 'technologies';
  private readonly storageBucket = 'company-assets';
  private readonly storageFolder = 'technology-icons';

  private readonly maxIconSize = 2 * 1024 * 1024;
  private readonly allowedIconTypes = [
    'image/svg+xml',
    'image/png',
    'image/jpeg',
    'image/webp'
  ];

  readonly categoryOptions = [
    'Frontend',
    'Backend',
    'Database',
    'Cloud & DevOps',
    'Mobile Development',
    'Messaging',
    'Tools'
  ];

  readonly technologies = signal<TechnologyRecord[]>([]);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);

  readonly formOpen = signal(false);
  readonly editingTechnology = signal<TechnologyRecord | null>(null);
  readonly technologyToDelete = signal<TechnologyRecord | null>(null);

  readonly searchTerm = signal('');
  readonly selectedCategory = signal('all');

  readonly successMessage = signal('');
  readonly errorMessage = signal('');
  readonly formError = signal('');
  readonly iconError = signal('');

  readonly formIconPreview = signal<string | null>(null);
  readonly selectedIconName = signal('');

  formData: TechnologyFormData = this.emptyForm();
  private selectedIconFile: File | null = null;
  private iconObjectUrl: string | null = null;
  private removeExistingIcon = false;
  readonly failedIconIds = signal<Set<string>>(new Set());

  readonly categories = computed(() => {
    const fromDatabase = this.technologies()
      .map(item => item.category?.trim())
      .filter((category): category is string => Boolean(category));

    return [...new Set([...this.categoryOptions, ...fromDatabase])]
      .filter(category => fromDatabase.includes(category))
      .sort((a, b) => a.localeCompare(b));
  });

  readonly categoryCount = computed(() => this.categories().length);

  readonly latestUpdated = computed(() => {
    const dates = this.technologies()
      .map(item => item.updated_at || item.created_at)
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

    return dates[0] ?? null;
  });

  readonly filteredTechnologies = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const category = this.selectedCategory();

    return this.technologies()
      .filter(item => {
        const matchesQuery =
          !query ||
          item.name.toLowerCase().includes(query) ||
          item.category.toLowerCase().includes(query);

        const matchesCategory =
          category === 'all' || item.category === category;

        return matchesQuery && matchesCategory;
      })
      .sort((a, b) =>
        a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
      );
  });

  ngOnInit(): void {
    void this.loadTechnologies();
  }

  private emptyForm(): TechnologyFormData {
    return { name: '', category: '', icon_url: '' };
  }

  async loadTechnologies(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.errorMessage.set('');

    try {
      const { data, error } = await this.supabase.client
        .from(this.tableName)
        .select('id, name, category, icon_url, created_at, updated_at')
        .order('category', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw error;

      this.technologies.set((data ?? []) as TechnologyRecord[]);
    } catch (error: unknown) {
      console.error('[Admin Technologies] Load failed:', error);
      this.loadFailed.set(true);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.loading.set(false);
    }
  }

  countByCategory(category: string): number {
    return this.technologies().filter(item => item.category === category).length;
  }

  getInitials(name: string): string {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');
  }

  onIconError(id: string): void {
    this.failedIconIds.update(current => {
      const next = new Set(current);
      next.add(id);
      return next;
    });

    // The card uses the URL field; this set is available if a fallback
    // indicator is required by a future template revision.
  }

  openCreateForm(): void {
    this.resetForm();
    this.editingTechnology.set(null);
    this.formOpen.set(true);
  }

  openEditForm(technology: TechnologyRecord): void {
    this.resetForm();
    this.editingTechnology.set(technology);
    this.formData = {
      name: technology.name,
      category: technology.category,
      icon_url: technology.icon_url ?? ''
    };
    this.formIconPreview.set(technology.icon_url);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.resetForm();
  }

  private resetForm(): void {
    if (this.iconObjectUrl) {
      URL.revokeObjectURL(this.iconObjectUrl);
      this.iconObjectUrl = null;
    }

    this.formData = this.emptyForm();
    this.selectedIconFile = null;
    this.removeExistingIcon = false;
    this.formIconPreview.set(null);
    this.selectedIconName.set('');
    this.iconError.set('');
    this.formError.set('');

    const input = document.getElementById('technology-icon-file') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  onIconUrlChange(value: string): void {
    if (!this.selectedIconFile) {
      this.formIconPreview.set(value.trim() || null);
      this.removeExistingIcon = false;
    }
  }

  onIconSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.iconError.set('');
    if (!file) return;

    if (!this.allowedIconTypes.includes(file.type)) {
      this.iconError.set('Choose an SVG, PNG, JPG or WEBP image.');
      input.value = '';
      return;
    }

    if (file.size > this.maxIconSize) {
      this.iconError.set('The icon is larger than 2 MB. Please choose a smaller file.');
      input.value = '';
      return;
    }

    if (this.iconObjectUrl) URL.revokeObjectURL(this.iconObjectUrl);

    this.selectedIconFile = file;
    this.selectedIconName.set(file.name);
    this.removeExistingIcon = false;
    this.iconObjectUrl = URL.createObjectURL(file);
    this.formIconPreview.set(this.iconObjectUrl);
  }

  clearSelectedIcon(): void {
    this.selectedIconFile = null;
    this.selectedIconName.set('');

    if (this.iconObjectUrl) {
      URL.revokeObjectURL(this.iconObjectUrl);
      this.iconObjectUrl = null;
    }

    this.removeExistingIcon = true;
    this.formData.icon_url = '';
    this.formIconPreview.set(null);

    const input = document.getElementById('technology-icon-file') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  async saveTechnology(): Promise<void> {
    if (this.saving()) return;

    this.formError.set('');
    this.errorMessage.set('');
    this.successMessage.set('');

    const name = this.formData.name.trim();
    const category = this.formData.category.trim();
    const iconUrlInput = this.formData.icon_url.trim();

    if (name.length < 2) {
      this.formError.set('Enter a technology name with at least 2 characters.');
      return;
    }

    if (!category) {
      this.formError.set('Select a technology category.');
      return;
    }

    if (iconUrlInput && !this.isValidHttpUrl(iconUrlInput) && !this.selectedIconFile) {
      this.formError.set('Enter a valid HTTPS or HTTP icon URL, or upload an icon file.');
      return;
    }

    this.saving.set(true);
    let newlyUploadedPath: string | null = null;

    try {
      const current = this.editingTechnology();
      let iconUrl: string | null = this.removeExistingIcon
        ? null
        : (iconUrlInput || current?.icon_url || null);

      if (this.selectedIconFile) {
        newlyUploadedPath = this.buildStoragePath(this.selectedIconFile);

        const { error: uploadError } = await this.supabase.client.storage
          .from(this.storageBucket)
          .upload(newlyUploadedPath, this.selectedIconFile, {
            cacheControl: '3600',
            upsert: false,
            contentType: this.selectedIconFile.type
          });

        if (uploadError) throw uploadError;

        const { data } = this.supabase.client.storage
          .from(this.storageBucket)
          .getPublicUrl(newlyUploadedPath);

        iconUrl = data.publicUrl;
      }

      const payload = {
        name,
        category,
        icon_url: iconUrl,
        updated_at: new Date().toISOString()
      };

      if (current) {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .update(payload)
          .eq('id', current.id);

        if (error) throw error;

        if ((this.selectedIconFile || this.removeExistingIcon) && current.icon_url) {
          await this.removeManagedIcon(current.icon_url);
        }

        this.successMessage.set(`${name} updated successfully.`);
      } else {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .insert({
            ...payload,
            created_at: new Date().toISOString()
          });

        if (error) throw error;

        this.successMessage.set(`${name} added to your technology stack.`);
      }

      this.formOpen.set(false);
      this.resetForm();
      await this.loadTechnologies();

    } catch (error: unknown) {
      console.error('[Admin Technologies] Save failed:', error);

      if (newlyUploadedPath) {
        const { error: cleanupError } = await this.supabase.client.storage
          .from(this.storageBucket)
          .remove([newlyUploadedPath]);

        if (cleanupError) {
          console.warn('[Admin Technologies] Uploaded icon cleanup failed:', cleanupError);
        }
      }

      this.formError.set(this.errorText(error));
    } finally {
      this.saving.set(false);
    }
  }

  requestDelete(technology: TechnologyRecord): void {
    this.technologyToDelete.set(technology);
  }

  cancelDelete(): void {
    if (!this.deleting()) this.technologyToDelete.set(null);
  }

  async confirmDelete(): Promise<void> {
    const technology = this.technologyToDelete();
    if (!technology || this.deleting()) return;

    this.deleting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const { error } = await this.supabase.client
        .from(this.tableName)
        .delete()
        .eq('id', technology.id);

      if (error) throw error;

      if (technology.icon_url) {
        await this.removeManagedIcon(technology.icon_url);
      }

      this.technologies.update(items => items.filter(item => item.id !== technology.id));
      this.technologyToDelete.set(null);
      this.successMessage.set(`${technology.name} removed successfully.`);
    } catch (error: unknown) {
      console.error('[Admin Technologies] Delete failed:', error);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.deleting.set(false);
    }
  }

  private buildStoragePath(file: File): string {
    const extension = file.name.split('.').pop()?.toLowerCase() || 'png';
    const safeExtension = /^[a-z0-9]+$/.test(extension) ? extension : 'png';
    return `${this.storageFolder}/${crypto.randomUUID()}.${safeExtension}`;
  }

  /**
   * Remove only objects uploaded by this component into
   * company-assets/technology-icons. External Devicon URLs are never deleted.
   */
  private async removeManagedIcon(iconUrl: string): Promise<void> {
    const marker = `/storage/v1/object/public/${this.storageBucket}/`;
    const markerIndex = iconUrl.indexOf(marker);

    if (markerIndex < 0) return;

    const objectPath = decodeURIComponent(iconUrl.slice(markerIndex + marker.length));
    if (!objectPath.startsWith(`${this.storageFolder}/`)) return;

    const { error } = await this.supabase.client.storage
      .from(this.storageBucket)
      .remove([objectPath]);

    if (error) {
      console.warn('[Admin Technologies] Storage icon cleanup failed:', error);
    }
  }

  private isValidHttpUrl(value: string): boolean {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }

  private errorText(error: unknown): string {
    const raw = error instanceof Error
      ? error.message
      : String((error as { message?: string })?.message ?? error);

    if (/row-level security|permission denied|not allowed/i.test(raw)) {
      return 'Supabase denied this operation. Check the technologies table RLS policies and company-assets Storage permissions for the signed-in administrator.';
    }

    if (/bucket not found/i.test(raw)) {
      return `The "${this.storageBucket}" Storage bucket was not found. Verify the bucket name in Supabase Storage.`;
    }

    if (/duplicate key|unique constraint/i.test(raw)) {
      return 'This technology may already exist. Check the existing records and try a different name.';
    }

    return raw || 'Something went wrong. Please try again.';
  }
}