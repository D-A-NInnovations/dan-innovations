import {
  ChangeDetectorRef,
  Component,
  OnInit
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';

interface TechnologyItem {
  id: string;
  name: string;
  category: string;
  icon_url: string | null;
}

@Component({
  selector: 'app-technologies',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './technologies.html',
  styleUrl: './technologies.scss'
})
export class Technologies implements OnInit {

  isLoading = true;
  hasError = false;

  technologies: TechnologyItem[] = [];

  searchTerm = '';
  selectedCategory = 'All';

  private loadingRequest = false;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    void this.loadTechnologies();
  }

  async loadTechnologies(): Promise<void> {

    // Prevent overlapping requests.
    if (this.loadingRequest) return;

    this.loadingRequest = true;
    this.isLoading = true;
    this.hasError = false;

    this.cdr.detectChanges();

    try {
      const { data, error } = await this.supabaseService.client
        .from('technologies')
        .select('id, name, category, icon_url')
        .order('category', { ascending: true })
        .order('name', { ascending: true });

      if (error) throw error;

      // Deduplicate by technology name.
      const uniqueItems = new Map<string, TechnologyItem>();

      for (const item of (data ?? []) as TechnologyItem[]) {
        const name = item.name?.trim();

        if (!name) continue;

        const key = name.toLowerCase();

        if (!uniqueItems.has(key)) {
          uniqueItems.set(key, {
            ...item,
            name,
            category: item.category?.trim() || 'Other'
          });
        }
      }

      this.technologies = Array.from(uniqueItems.values());

      // Reset invalid category selections.
      if (
        this.selectedCategory !== 'All' &&
        !this.technologies.some(
          item => item.category === this.selectedCategory
        )
      ) {
        this.selectedCategory = 'All';
      }

    } catch (error: unknown) {

      console.error('[Technologies] Failed to load:', error);

      this.hasError = true;
      this.technologies = [];

    } finally {

      this.isLoading = false;
      this.loadingRequest = false;

      this.cdr.detectChanges();
    }
  }

  // UNIQUE CATEGORIES
  get categories(): string[] {
    return [
      'All',
      ...Array.from(
        new Set(
          this.technologies.map(item => item.category)
        )
      ).sort((a, b) => a.localeCompare(b))
    ];
  }

  // FILTERED TECHNOLOGIES
  get filteredTechnologies(): TechnologyItem[] {

    const term = this.searchTerm.trim().toLowerCase();

    return this.technologies.filter(item => {

      const matchesCategory =
        this.selectedCategory === 'All' ||
        item.category === this.selectedCategory;

      const matchesSearch =
        !term ||
        item.name.toLowerCase().includes(term) ||
        item.category.toLowerCase().includes(term);

      return matchesCategory && matchesSearch;
    });
  }

  // STATISTICS
  get technologyCount(): number {
    return this.technologies.length;
  }

  get categoryCount(): number {
    return new Set(
      this.technologies.map(item => item.category)
    ).size;
  }

  // FILTER ACTIONS
  selectCategory(category: string): void {
    this.selectedCategory = category;
  }

  resetFilters(): void {
    this.selectedCategory = 'All';
    this.searchTerm = '';
  }

  // RETRY
  retryLoading(): void {
    void this.loadTechnologies();
  }
}