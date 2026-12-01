import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';

interface ServiceItem {
  id: string;
  title: string;
  description: string;
  image_url: string | null;
  is_active: boolean;
}

@Component({
  selector: 'app-services',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './services.html',
  styleUrl: './services.scss'
})
export class Services implements OnInit {

  isLoading = true;
  hasError = false;

  services: ServiceItem[] = [];

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    void this.loadServices();
  }


  async loadServices(): Promise<void> {
    this.isLoading = true;
    this.hasError = false;

    try {
      const request = this.supabaseService.client
        .from('services')
        .select('id, title, description, image_url')
        .eq('is_active', true)
        .order('created_at', { ascending: true });

      const timeout = new Promise<never>((_, reject) => {
        setTimeout(
          () => reject(new Error('Services request timed out. Check your Supabase connection.')),
          12000
        );
      });

      const { data, error } = await Promise.race([
        request,
        timeout
      ]);

      if (error) {
        throw error;
      }

      this.services = (data ?? []) as ServiceItem[];

    } catch (error) {
      this.hasError = true;
      this.services = [];
    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  retryLoading(): void {
    void this.loadServices();
  }

  getImageUrl(imageUrl: string | null): string {
    return imageUrl?.trim() || '';
  }

  trackByServiceId(
    index: number,
    service: ServiceItem
  ): string {
    return service.id;
  }
}