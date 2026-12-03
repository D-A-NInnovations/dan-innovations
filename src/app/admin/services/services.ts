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

interface ServiceRecord {
  id: string;
  title: string;
  description: string;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface ServiceFormData {
  title: string;
  description: string;
  is_active: boolean;
}

@Component({
  selector: 'app-admin-services',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './services.html',
  styleUrl: './services.scss',
  changeDetection: ChangeDetectionStrategy.Default
})
export class AdminServices implements OnInit {

  private readonly supabase = inject(SupabaseService);

  private readonly tableName = 'services';
  private readonly imageBucket = 'service-images';
  private readonly maxImageSize = 5 * 1024 * 1024;
  private readonly allowedImageTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif'
  ];

  readonly services = signal<ServiceRecord[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);

  readonly formOpen = signal(false);
  readonly editingService = signal<ServiceRecord | null>(null);
  readonly serviceToDelete = signal<ServiceRecord | null>(null);
  readonly busyServiceId = signal<string | null>(null);

  readonly searchTerm = signal('');
  readonly statusFilter = signal<'all' | 'published' | 'hidden'>('all');

  readonly successMessage = signal('');
  readonly errorMessage = signal('');
  readonly formError = signal('');
  readonly imageError = signal('');

  readonly imagePreview = signal<string | null>(null);

  formData: ServiceFormData = this.createEmptyForm();
  private selectedImage: File | null = null;
  private removeCurrentImage = false;

  readonly publishedCount = computed(
    () => this.services().filter(service => service.is_active).length
  );

  readonly hiddenCount = computed(
    () => this.services().filter(service => !service.is_active).length
  );

  readonly filteredServices = computed(() => {
    const term = this.searchTerm().trim().toLowerCase();
    const filter = this.statusFilter();

    return this.services().filter(service => {
      const matchesSearch = !term ||
        service.title.toLowerCase().includes(term) ||
        service.description.toLowerCase().includes(term);

      const matchesStatus =
        filter === 'all' ||
        (filter === 'published' && service.is_active) ||
        (filter === 'hidden' && !service.is_active);

      return matchesSearch && matchesStatus;
    });
  });

  ngOnInit(): void {
    void this.loadServices();
  }

  private createEmptyForm(): ServiceFormData {
    return {
      title: '',
      description: '',
      is_active: true
    };
  }

  async loadServices(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    this.errorMessage.set('');

    try {
      const { data, error } = await this.supabase.client
        .from(this.tableName)
        .select('id, title, description, image_url, is_active, created_at, updated_at')
        .order('created_at', { ascending: false });

      if (error) throw error;

      this.services.set((data ?? []) as ServiceRecord[]);
    } catch (error: unknown) {
      console.error('[Admin Services] Load failed:', error);
      this.loadError.set(true);
      this.errorMessage.set(this.getErrorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  openCreateForm(): void {
    this.resetFormState();
    this.editingService.set(null);
    this.formOpen.set(true);
  }

  openEditForm(service: ServiceRecord): void {
    this.resetFormState();
    this.editingService.set(service);
    this.formData = {
      title: service.title,
      description: service.description,
      is_active: service.is_active
    };
    this.imagePreview.set(service.image_url);
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.resetFormState();
  }

  private resetFormState(): void {
    this.formData = this.createEmptyForm();
    this.selectedImage = null;
    this.removeCurrentImage = false;
    this.imagePreview.set(null);
    this.imageError.set('');
    this.formError.set('');
  }

  onImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;

    this.selectedImage = null;
    this.imageError.set('');

    if (!file) return;

    if (!this.allowedImageTypes.includes(file.type)) {
      this.imageError.set('Choose a JPG, PNG, WEBP or GIF image.');
      input.value = '';
      return;
    }

    if (file.size > this.maxImageSize) {
      this.imageError.set('The image is larger than 5 MB. Please choose a smaller file.');
      input.value = '';
      return;
    }

    this.selectedImage = file;
    this.removeCurrentImage = false;
    this.imagePreview.set(URL.createObjectURL(file));
  }

  removeSelectedImage(): void {
    this.selectedImage = null;
    this.removeCurrentImage = true;
    this.imagePreview.set(null);

    const input = document.getElementById('service-image') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  async saveService(): Promise<void> {
    if (this.saving()) return;

    this.formError.set('');
    this.successMessage.set('');
    this.errorMessage.set('');

    const title = this.formData.title.trim();
    const description = this.formData.description.trim();

    if (title.length < 2) {
      this.formError.set('Please enter a service title with at least 2 characters.');
      return;
    }

    if (description.length < 10) {
      this.formError.set('Please enter a service description with at least 10 characters.');
      return;
    }

    this.saving.set(true);

    let newlyUploadedPath: string | null = null;

    try {
      const current = this.editingService();
      let imageUrl = current?.image_url ?? null;

      if (this.selectedImage) {
        newlyUploadedPath = this.buildImagePath(this.selectedImage);
        const { error: uploadError } = await this.supabase.client.storage
          .from(this.imageBucket)
          .upload(newlyUploadedPath, this.selectedImage, {
            cacheControl: '3600',
            upsert: false,
            contentType: this.selectedImage.type
          });

        if (uploadError) throw uploadError;

        const { data } = this.supabase.client.storage
          .from(this.imageBucket)
          .getPublicUrl(newlyUploadedPath);

        imageUrl = data.publicUrl;
      } else if (this.removeCurrentImage) {
        imageUrl = null;
      }

      const payload = {
        title,
        description,
        image_url: imageUrl,
        is_active: this.formData.is_active,
        updated_at: new Date().toISOString()
      };

      if (current) {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .update(payload)
          .eq('id', current.id);

        if (error) throw error;

        if (this.selectedImage && current.image_url) {
          await this.removeStoredImage(current.image_url);
        } else if (this.removeCurrentImage && current.image_url) {
          await this.removeStoredImage(current.image_url);
        }

        this.successMessage.set('Service updated successfully.');
      } else {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .insert({
            ...payload,
            created_at: new Date().toISOString()
          });

        if (error) throw error;

        this.successMessage.set('New service created successfully.');
      }

      this.formOpen.set(false);
      this.resetFormState();
      await this.loadServices();

    } catch (error: unknown) {
      console.error('[Admin Services] Save failed:', error);

      if (newlyUploadedPath) {
        const { error: cleanupError } = await this.supabase.client.storage
          .from(this.imageBucket)
          .remove([newlyUploadedPath]);

        if (cleanupError) {
          console.error('[Admin Services] Failed to clean up uploaded image:', cleanupError);
        }
      }

      this.formError.set(this.getErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  async togglePublished(service: ServiceRecord): Promise<void> {
    if (this.busyServiceId()) return;

    this.busyServiceId.set(service.id);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const nextStatus = !service.is_active;

      const { error } = await this.supabase.client
        .from(this.tableName)
        .update({
          is_active: nextStatus,
          updated_at: new Date().toISOString()
        })
        .eq('id', service.id);

      if (error) throw error;

      this.services.update(items =>
        items.map(item =>
          item.id === service.id
            ? { ...item, is_active: nextStatus }
            : item
        )
      );

      this.successMessage.set(
        nextStatus ? 'Service published on your website.' : 'Service unpublished successfully.'
      );
    } catch (error: unknown) {
      console.error('[Admin Services] Status update failed:', error);
      this.errorMessage.set(this.getErrorMessage(error));
    } finally {
      this.busyServiceId.set(null);
    }
  }

  requestDelete(service: ServiceRecord): void {
    this.serviceToDelete.set(service);
  }

  cancelDelete(): void {
    if (!this.deleting()) this.serviceToDelete.set(null);
  }

  async confirmDelete(): Promise<void> {
    const service = this.serviceToDelete();
    if (!service || this.deleting()) return;

    this.deleting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const { error } = await this.supabase.client
        .from(this.tableName)
        .delete()
        .eq('id', service.id);

      if (error) throw error;

      if (service.image_url) {
        await this.removeStoredImage(service.image_url);
      }

      this.services.update(items => items.filter(item => item.id !== service.id));
      this.serviceToDelete.set(null);
      this.successMessage.set('Service deleted successfully.');
    } catch (error: unknown) {
      console.error('[Admin Services] Delete failed:', error);
      this.errorMessage.set(this.getErrorMessage(error));
    } finally {
      this.deleting.set(false);
    }
  }

  private buildImagePath(file: File): string {
    const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const safeExtension = /^[a-z0-9]+$/.test(extension) ? extension : 'jpg';
    return `services/${crypto.randomUUID()}.${safeExtension}`;
  }

  /**
   * Only remove objects that belong to this configured bucket.
   * External image URLs are left untouched.
   */
  private async removeStoredImage(imageUrl: string): Promise<void> {
    const marker = `/storage/v1/object/public/${this.imageBucket}/`;
    const index = imageUrl.indexOf(marker);

    if (index < 0) return;

    const objectPath = decodeURIComponent(imageUrl.slice(index + marker.length));
    if (!objectPath || objectPath.startsWith('http')) return;

    const { error } = await this.supabase.client.storage
      .from(this.imageBucket)
      .remove([objectPath]);

    if (error) {
      console.warn('[Admin Services] Image cleanup failed:', error);
    }
  }

  private getErrorMessage(error: unknown): string {
    const message = error instanceof Error
      ? error.message
      : String((error as { message?: string })?.message ?? error);

    if (/row-level security|permission denied|not allowed/i.test(message)) {
      return 'Supabase denied this action. Check the services table RLS policies and service-images bucket permissions for the signed-in admin.';
    }

    if (/bucket not found/i.test(message)) {
      return `The "${this.imageBucket}" storage bucket was not found. Check the bucket name in Supabase Storage.`;
    }

    if (/duplicate key|unique constraint/i.test(message)) {
      return 'A service with these details may already exist. Please review the record and try again.';
    }

    return message || 'Something went wrong. Please try again.';
  }
}