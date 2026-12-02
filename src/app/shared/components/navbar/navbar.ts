import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  inject,
  signal
} from '@angular/core';

import {
  RouterLink,
  RouterLinkActive
} from '@angular/router';

import { SupabaseService } from '../../../core/services/supabase.service';

interface PublicBrandDetails {
  icon_url: string | null;
}

@Component({
  selector: 'app-navbar',
  standalone: true,
  imports: [
    RouterLink,
    RouterLinkActive
  ],
  templateUrl: './navbar.html',
  styleUrl: './navbar.scss'
})
export class Navbar implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly menuOpen = signal(false);
  readonly companyIconUrl = signal<string | null>(null);

  ngOnInit(): void {
    void this.loadCompanyIcon();
  }

  async loadCompanyIcon(): Promise<void> {
    try {
      const { data, error } = await this.supabase.client
        .from('contact_details')
        .select('icon_url')
        .eq('id', 1)
        .eq('is_public', true)
        .maybeSingle();

      if (error) throw error;

      const details = data as PublicBrandDetails | null;
      this.companyIconUrl.set(details?.icon_url?.trim() || null);
    } catch (error) {
      console.error('Unable to load NAD Innovations logo:', error);
      this.companyIconUrl.set(null);
    } finally {
      this.cdr.markForCheck();
    }
  }

  onLogoError(): void {
    this.companyIconUrl.set(null);
  }

  toggleMenu(): void {
    this.menuOpen.update((isOpen) => !isOpen);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeMenu();
  }
}