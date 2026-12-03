import {
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/services/supabase.service';

interface PortfolioProject {
  id: string;
  title: string;
  description: string;
  category: string;
  image_url: string | null;
  project_url: string | null;
  created_at: string;
  updated_at: string;
  image_urls: string[] | null;
}

interface ProjectFormData {
  title: string;
  description: string;
  category: string;
  image_url: string;
  project_url: string;
}

interface GalleryPreview {
  key: string;
  url: string;
  name: string;
  existing: boolean;
}

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './portfolio.html',
  styleUrl: './portfolio.scss'
})
export class Portfolio implements OnInit {

  private readonly supabase = inject(SupabaseService);

  private readonly tableName = 'projects';
  private readonly storageBucket = 'portfolio-images';
  private readonly storageFolder = 'admin-uploads';

  private readonly maxImageSize = 5 * 1024 * 1024;
  private readonly allowedImageTypes = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/avif'
  ];

  readonly categoryOptions = [
    'Web Application',
    'Automotive & E-Commerce',
    'Healthcare',
    'Enterprise Software',
    'Automation',
    'Social Impact',
    'E-Commerce',
    'Mobile Application',
    'UI/UX Design'
  ];

  readonly projects = signal<PortfolioProject[]>([]);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);

  readonly formOpen = signal(false);
  readonly editingProject = signal<PortfolioProject | null>(null);
  readonly projectToDelete = signal<PortfolioProject | null>(null);

  readonly searchTerm = signal('');
  readonly selectedCategory = signal('all');

  readonly successMessage = signal('');
  readonly errorMessage = signal('');
  readonly formError = signal('');
  readonly uploadError = signal('');

  formData: ProjectFormData = this.emptyForm();

  private selectedFiles: File[] = [];
  private retainedImages: string[] = [];
  private coverPreview: string | null = null;
  private readonly objectUrls = new Set<string>();

  readonly categories = computed(() => {
    const values = this.projects()
      .map(project => project.category?.trim())
      .filter((category): category is string => Boolean(category));

    return [...new Set(values)].sort((a, b) => a.localeCompare(b));
  });

  readonly categoryCount = computed(() => this.categories().length);

  readonly totalImages = computed(() =>
    this.projects().reduce((total, project) => total + this.getProjectImages(project).length, 0)
  );

  readonly filteredProjects = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const category = this.selectedCategory();

    return this.projects()
      .filter(project => {
        const matchesSearch =
          !query ||
          project.title.toLowerCase().includes(query) ||
          project.description.toLowerCase().includes(query) ||
          project.category.toLowerCase().includes(query);

        const matchesCategory = category === 'all' || project.category === category;
        return matchesSearch && matchesCategory;
      })
      .sort((a, b) => new Date(b.updated_at || b.created_at).getTime()
        - new Date(a.updated_at || a.created_at).getTime());
  });

  readonly currentGalleryPreviews = signal<GalleryPreview[]>([]);

  ngOnInit(): void {
    void this.loadProjects();
  }

  private emptyForm(): ProjectFormData {
    return {
      title: '',
      description: '',
      category: '',
      image_url: '',
      project_url: ''
    };
  }

  async loadProjects(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.errorMessage.set('');

    try {
      const { data, error } = await this.supabase.client
        .from(this.tableName)
        .select('id, title, description, category, image_url, project_url, created_at, updated_at, image_urls')
        .order('updated_at', { ascending: false });

      if (error) throw error;

      this.projects.set((data ?? []).map((row: any) => ({
        ...row,
        image_urls: Array.isArray(row.image_urls) ? row.image_urls : []
      })) as PortfolioProject[]);
    } catch (error: unknown) {
      console.error('[Admin Portfolio] Load failed:', error);
      this.loadFailed.set(true);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.loading.set(false);
    }
  }

  getProjectImages(project: PortfolioProject): string[] {
    const gallery = Array.isArray(project.image_urls) ? project.image_urls : [];
    return [...new Set([project.image_url, ...gallery].filter(
      (url): url is string => Boolean(url && url.trim())
    ))];
  }

  getPrimaryImage(project: PortfolioProject): string | null {
    return project.image_url || project.image_urls?.[0] || null;
  }

  countByCategory(category: string): number {
    return this.projects().filter(project => project.category === category).length;
  }

  openCreateForm(): void {
    this.resetForm();
    this.editingProject.set(null);
    this.formOpen.set(true);
  }

  openEditForm(project: PortfolioProject): void {
    this.resetForm();
    this.editingProject.set(project);
    this.formData = {
      title: project.title,
      description: project.description,
      category: project.category,
      image_url: project.image_url ?? '',
      project_url: project.project_url ?? ''
    };

    this.retainedImages = this.getProjectImages(project);
    this.refreshGalleryPreviews();
    this.formOpen.set(true);
  }

  closeForm(): void {
    if (this.saving()) return;
    this.formOpen.set(false);
    this.resetForm();
  }

  private resetForm(): void {
    this.releaseObjectUrls();
    this.formData = this.emptyForm();
    this.selectedFiles = [];
    this.retainedImages = [];
    this.coverPreview = null;
    this.currentGalleryPreviews.set([]);
    this.formError.set('');
    this.uploadError.set('');

    const input = document.getElementById('project-gallery-files') as HTMLInputElement | null;
    if (input) input.value = '';
  }

  onCoverUrlChange(value: string): void {
    this.coverPreview = value.trim() || null;
  }

  onGalleryFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    this.uploadError.set('');

    const invalid = files.find(file =>
      !this.allowedImageTypes.includes(file.type) || file.size > this.maxImageSize
    );

    if (invalid) {
      this.uploadError.set(
        !this.allowedImageTypes.includes(invalid.type)
          ? `${invalid.name} is not a supported image format. Use JPG, PNG, WEBP or AVIF.`
          : `${invalid.name} exceeds the 5 MB image limit.`
      );
      input.value = '';
      return;
    }

    const totalCount = this.retainedImages.length + this.selectedFiles.length + files.length;
    if (totalCount > 12) {
      this.uploadError.set('A project can contain up to 12 gallery images.');
      input.value = '';
      return;
    }

    this.selectedFiles.push(...files);
    this.refreshGalleryPreviews();
    input.value = '';
  }

  removeGalleryImage(key: string): void {
    if (key.startsWith('existing:')) {
      const index = Number(key.replace('existing:', ''));
      if (Number.isInteger(index)) this.retainedImages.splice(index, 1);
    } else if (key.startsWith('new:')) {
      const index = Number(key.replace('new:', ''));
      if (Number.isInteger(index)) this.selectedFiles.splice(index, 1);
    }

    this.refreshGalleryPreviews();
  }

  private refreshGalleryPreviews(): void {
    this.releaseObjectUrls();

    const previews: GalleryPreview[] = [
      ...this.retainedImages.map((url, index) => ({
        key: `existing:${index}`,
        url,
        name: `Existing image ${index + 1}`,
        existing: true
      })),
      ...this.selectedFiles.map((file, index) => {
        const url = URL.createObjectURL(file);
        this.objectUrls.add(url);
        return {
          key: `new:${index}`,
          url,
          name: file.name,
          existing: false
        };
      })
    ];

    this.currentGalleryPreviews.set(previews);
  }

  private releaseObjectUrls(): void {
    for (const url of this.objectUrls) URL.revokeObjectURL(url);
    this.objectUrls.clear();
  }

  async saveProject(): Promise<void> {
    if (this.saving()) return;

    this.formError.set('');
    this.errorMessage.set('');
    this.successMessage.set('');

    const title = this.formData.title.trim();
    const description = this.formData.description.trim();
    const category = this.formData.category.trim();
    const imageUrl = this.formData.image_url.trim();
    const projectUrl = this.formData.project_url.trim();

    if (title.length < 3) {
      this.formError.set('Enter a project title with at least 3 characters.');
      return;
    }
    if (description.length < 10) {
      this.formError.set('Add a project description with at least 10 characters.');
      return;
    }
    if (!category) {
      this.formError.set('Enter or select a project category.');
      return;
    }
    if (imageUrl && !this.isValidHttpUrl(imageUrl)) {
      this.formError.set('Enter a valid HTTP or HTTPS cover image URL.');
      return;
    }
    if (projectUrl && !this.isValidHttpUrl(projectUrl)) {
      this.formError.set('Enter a valid HTTP or HTTPS project URL.');
      return;
    }

    this.saving.set(true);
    const newlyUploadedPaths: string[] = [];

    try {
      const current = this.editingProject();

      for (const file of this.selectedFiles) {
        const path = this.buildStoragePath(file);
        const { error: uploadError } = await this.supabase.client.storage
          .from(this.storageBucket)
          .upload(path, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type
          });

        if (uploadError) throw uploadError;
        newlyUploadedPaths.push(path);
      }

      const uploadedUrls = newlyUploadedPaths.map(path => {
        const { data } = this.supabase.client.storage
          .from(this.storageBucket)
          .getPublicUrl(path);
        return data.publicUrl;
      });

      const finalImages = [...new Set([...this.retainedImages, ...uploadedUrls])];
      const primaryImage = imageUrl || finalImages[0] || null;

      // Keep image_url as the cover field and image_urls as the full gallery,
      // matching the table shape and existing Moon Star record.
      const galleryUrls = [...new Set([
        ...finalImages,
        ...(primaryImage ? [primaryImage] : [])
      ])];

      const payload = {
        title,
        description,
        category,
        image_url: primaryImage,
        image_urls: galleryUrls,
        project_url: projectUrl || null,
        updated_at: new Date().toISOString()
      };

      if (current) {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .update(payload)
          .eq('id', current.id);

        if (error) throw error;

        const removedUrls = this.getProjectImages(current)
          .filter(url => !galleryUrls.includes(url) && url !== imageUrl);

        await this.removeManagedImages(removedUrls);
        this.successMessage.set(`${title} updated successfully.`);
      } else {
        const { error } = await this.supabase.client
          .from(this.tableName)
          .insert({
            ...payload,
            created_at: new Date().toISOString()
          });

        if (error) throw error;
        this.successMessage.set(`${title} added to your portfolio.`);
      }

      this.formOpen.set(false);
      this.resetForm();
      await this.loadProjects();

    } catch (error: unknown) {
      console.error('[Admin Portfolio] Save failed:', error);

      if (newlyUploadedPaths.length) {
        const { error: cleanupError } = await this.supabase.client.storage
          .from(this.storageBucket)
          .remove(newlyUploadedPaths);

        if (cleanupError) {
          console.warn('[Admin Portfolio] Uploaded image cleanup failed:', cleanupError);
        }
      }

      this.formError.set(this.errorText(error));
    } finally {
      this.saving.set(false);
    }
  }

  requestDelete(project: PortfolioProject): void {
    this.projectToDelete.set(project);
  }

  cancelDelete(): void {
    if (!this.deleting()) this.projectToDelete.set(null);
  }

  async confirmDelete(): Promise<void> {
    const project = this.projectToDelete();
    if (!project || this.deleting()) return;

    this.deleting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const { error } = await this.supabase.client
        .from(this.tableName)
        .delete()
        .eq('id', project.id);

      if (error) throw error;

      await this.removeManagedImages(this.getProjectImages(project));

      this.projects.update(items => items.filter(item => item.id !== project.id));
      this.projectToDelete.set(null);
      this.successMessage.set(`${project.title} deleted successfully.`);
    } catch (error: unknown) {
      console.error('[Admin Portfolio] Delete failed:', error);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.deleting.set(false);
    }
  }

  private buildStoragePath(file: File): string {
    const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const safeExtension = /^[a-z0-9]+$/.test(extension) ? extension : 'jpg';
    return `${this.storageFolder}/${crypto.randomUUID()}.${safeExtension}`;
  }

  /**
   * Only delete files that belong to this Supabase bucket.
   * This deliberately leaves external URLs untouched.
   */
  private async removeManagedImages(urls: string[]): Promise<void> {
    const marker = `/storage/v1/object/public/${this.storageBucket}/`;
    const paths = urls
      .map(url => {
        const index = url.indexOf(marker);
        if (index < 0) return null;
        const path = decodeURIComponent(url.slice(index + marker.length));
        return path.startsWith(`${this.storageFolder}/`) ? path : null;
      })
      .filter((path): path is string => Boolean(path));

    if (!paths.length) return;

    const uniquePaths = [...new Set(paths)];
    const { error } = await this.supabase.client.storage
      .from(this.storageBucket)
      .remove(uniquePaths);

    if (error) {
      console.warn('[Admin Portfolio] Storage cleanup failed:', error);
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
      return 'Supabase denied this operation. Check the projects table RLS policies and portfolio-images Storage permissions for the signed-in administrator.';
    }
    if (/bucket not found/i.test(raw)) {
      return `The "${this.storageBucket}" Storage bucket was not found. Verify the bucket name in Supabase Storage.`;
    }
    if (/duplicate key|unique constraint/i.test(raw)) {
      return 'A conflicting record already exists. Review the existing projects and try again.';
    }
    return raw || 'Something went wrong. Please try again.';
  }
}