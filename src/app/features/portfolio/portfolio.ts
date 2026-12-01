import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  inject
} from '@angular/core';

import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';

interface ProjectItem {
  id: string;
  title: string;
  description: string;
  category: string;
  image_url: string | null;
  image_urls: string[];
  project_url: string | null;
  created_at?: string;
}

@Component({
  selector: 'app-portfolio',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './portfolio.html',
  styleUrl: './portfolio.scss'
})
export class Portfolio implements OnInit {

  // Selected Projects section reference
  @ViewChild('projectsSection')
  private projectsSection?: ElementRef<HTMLElement>;

  private readonly platformId = inject(PLATFORM_ID);

  isLoading = true;
  hasError = false;

  projects: ProjectItem[] = [];

  searchTerm = '';
  selectedCategory = 'All';

  // Current image index for each project gallery.
  galleryIndexes: Record<string, number> = {};

  // Tracks broken image URLs.
  private readonly failedImages = new Set<string>();

  private loadingRequest = false;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.loadProjects();
  }

  // LOAD PROJECTS FROM SUPABASE

  async loadProjects(): Promise<void> {

    if (this.loadingRequest) return;

    this.loadingRequest = true;
    this.isLoading = true;
    this.hasError = false;

    this.cdr.detectChanges();

    try {

      const { data, error } = await this.supabaseService.client
        .from('projects')
        .select(`
          id,
          title,
          description,
          category,
          image_url,
          image_urls,
          project_url,
          created_at
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const uniqueProjects = new Map<string, ProjectItem>();

      for (const item of data ?? []) {

        const key = String(item.title ?? '')
          .trim()
          .toLowerCase();

        if (!key || uniqueProjects.has(key)) continue;

        const gallery: string[] = Array.isArray(item.image_urls)
          ? item.image_urls.filter(
            (url: unknown): url is string =>
              typeof url === 'string' && url.trim().length > 0
          )
          : [];

        // Backward compatibility with image_url.
        if (gallery.length === 0 && item.image_url) {
          gallery.push(item.image_url);
        }

        uniqueProjects.set(key, {
          id: item.id,
          title: item.title,
          description: item.description ?? '',
          category: item.category?.trim() || 'Other',
          image_url: item.image_url ?? null,
          image_urls: gallery,
          project_url: item.project_url ?? null,
          created_at: item.created_at
        });

      }

      this.projects = Array.from(uniqueProjects.values());

      // Initialize each project gallery.
      this.galleryIndexes = {};

      for (const project of this.projects) {
        this.galleryIndexes[project.id] = 0;
      }

      // Reset invalid selected category.
      if (
        this.selectedCategory !== 'All' &&
        !this.categories.includes(this.selectedCategory)
      ) {
        this.selectedCategory = 'All';
      }

    } catch (error) {

      console.error(
        '[Portfolio] Failed to load projects:',
        error
      );

      this.hasError = true;
      this.projects = [];

    } finally {

      this.isLoading = false;
      this.loadingRequest = false;

      this.cdr.detectChanges();

    }

  }

  // HERO - SCROLL TO SELECTED PROJECTS

  scrollToProjects(event: Event): void {

    event.preventDefault();

    // Avoid accessing browser APIs during SSR.
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const section = this.projectsSection?.nativeElement;

    if (!section) {
      console.error(
        '[Portfolio] Selected Projects section reference not found.'
      );
      return;
    }

    // Calculate the exact document position.
    const sectionPosition =
      section.getBoundingClientRect().top + window.scrollY;

    // Adjust for the fixed/sticky navbar.
    const navbarOffset = 100;

    window.scrollTo({
      top: Math.max(0, sectionPosition - navbarOffset),
      behavior: 'smooth'
    });

  }

  // PROJECT CATEGORIES

  get categories(): string[] {

    const values = new Set(
      this.projects.map(
        project => project.category || 'Other'
      )
    );

    return [
      'All',
      ...Array.from(values).sort()
    ];

  }

  selectCategory(category: string): void {
    this.selectedCategory = category;
  }

  // SEARCH AND FILTER PROJECTS

  get filteredProjects(): ProjectItem[] {

    const search = this.searchTerm
      .trim()
      .toLowerCase();

    return this.projects.filter(project => {

      const matchesCategory =
        this.selectedCategory === 'All' ||
        project.category === this.selectedCategory;

      const matchesSearch =
        !search ||
        project.title.toLowerCase().includes(search) ||
        project.description.toLowerCase().includes(search) ||
        project.category.toLowerCase().includes(search);

      return matchesCategory && matchesSearch;

    });

  }

  resetFilters(): void {

    this.selectedCategory = 'All';
    this.searchTerm = '';

  }

  // PORTFOLIO STATISTICS

  get projectCount(): number {
    return this.projects.length;
  }

  get categoryCount(): number {

    return new Set(
      this.projects.map(project => project.category)
    ).size;

  }

  get totalGalleryImages(): number {

    return this.projects.reduce(
      (total, project) => total + project.image_urls.length,
      0
    );

  }

  // PROJECT IMAGE GALLERY

  getImageIndex(project: ProjectItem): number {

    return this.galleryIndexes[project.id] ?? 0;

  }

  previousImage(project: ProjectItem): void {

    const count = project.image_urls.length;

    if (count <= 1) return;

    const current = this.getImageIndex(project);

    this.galleryIndexes[project.id] =
      (current - 1 + count) % count;

  }

  nextImage(project: ProjectItem): void {

    const count = project.image_urls.length;

    if (count <= 1) return;

    const current = this.getImageIndex(project);

    this.galleryIndexes[project.id] =
      (current + 1) % count;

  }

  selectImage(project: ProjectItem, index: number): void {

    if (
      index < 0 ||
      index >= project.image_urls.length
    ) {
      return;
    }

    this.galleryIndexes[project.id] = index;

  }

  // IMAGE ERROR HANDLING

  isImageFailed(url: string): boolean {

    return this.failedImages.has(url);

  }

  onImageError(url: string): void {

    this.failedImages.add(url);

    this.cdr.detectChanges();

  }

  // RETRY

  retryLoading(): void {

    this.loadProjects();

  }

  // TRACK PROJECTS

  trackByProjectId(
    index: number,
    project: ProjectItem
  ): string {

    return project.id;

  }

}