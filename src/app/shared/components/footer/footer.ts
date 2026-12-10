import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SupabaseService } from '../../../core/services/supabase.service';

interface SocialLink {
  url: string;
  icon: string;
  name: string;
}

interface ContactDetails {
  id: number;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  google_maps_url: string | null;
  business_hours: unknown;
  social_links: Record<string, SocialLink> | string | null;
  is_public: boolean;
}

interface FooterService {
  id: number;
  title: string;
}

interface ContactMethod {
  name: string;
  url: string;
  icon: string;
  label: string;
}

@Component({
  selector: 'app-footer',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './footer.html',
  styleUrl: './footer.scss'
})
export class Footer implements OnInit {

  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly currentYear = new Date().getFullYear();

  // Company information
  contact: ContactDetails | null = null;

  // Dynamic services
  services: FooterService[] = [];

  // Loading state
  isLoading = true;

  // Fallback information
  readonly companyName = 'NAD Innovations';

  readonly defaultDescription =
    'We create thoughtful digital solutions that help businesses move forward and turn ambitious ideas into meaningful technology.';

  async ngOnInit(): Promise<void> {
    await this.loadFooterData();
  }

  /**
   * Load public contact details and active services.
   */
  private async loadFooterData(): Promise<void> {
    try {
      const [contactResult, servicesResult] = await Promise.all([

        this.supabase.client
          .from('contact_details')
          .select(`
            id,
            company_name,
            email,
            phone,
            whatsapp,
            address,
            city,
            state,
            country,
            postal_code,
            google_maps_url,
            business_hours,
            social_links,
            is_public
          `)
          .eq('id', 1)
          .eq('is_public', true)
          .maybeSingle(),

        this.supabase.client
          .from('services')
          .select('id, title')
          .eq('is_active', true)
          .order('title', { ascending: true })

      ]);

      if (contactResult.error) {
        console.error(
          'Contact details loading failed:',
          contactResult.error.message
        );
      } else {
        this.contact = contactResult.data as ContactDetails | null;
      }

      if (servicesResult.error) {
        console.error(
          'Services loading failed:',
          servicesResult.error.message
        );
      } else {
        this.services = (servicesResult.data ?? []) as FooterService[];
      }

    } catch (error) {
      console.error('Footer initialization failed:', error);
    } finally {
      this.isLoading = false;

      this.cdr.markForCheck();
    }
  }

  /**
   * Company information.
   */
  get displayCompanyName(): string {
    return this.contact?.company_name || this.companyName;
  }

  get description(): string {
    return this.defaultDescription;
  }

  /**
   * Email.
   */
  get email(): string {
    return this.contact?.email?.trim() || '';
  }

  get emailUrl(): string {
    return this.email ? `mailto:${this.email}` : '';
  }

  /**
   * Phone.
   */
  get phone(): string {
    return this.contact?.phone?.trim() || '';
  }

  get phoneUrl(): string {
    const number = this.phone.replace(/[^\d+]/g, '');
    return number ? `tel:${number}` : '';
  }

  /**
   * WhatsApp.
   * Supports numbers stored with +, spaces and country codes.
   */
  get whatsappNumber(): string {
    return (this.contact?.whatsapp || '').replace(/\D/g, '');
  }

  get whatsappUrl(): string {
    return this.whatsappNumber
      ? `https://wa.me/${this.whatsappNumber}`
      : '';
  }

  /**
   * Parse Supabase social_links JSON.
   *
   * Supports both JSONB objects and JSON strings.
   */
  get socialLinks(): Record<string, SocialLink> {

    const raw = this.contact?.social_links;

    if (!raw) {
      return {};
    }

    try {
      const parsed: unknown =
        typeof raw === 'string' ? JSON.parse(raw) : raw;

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed)
      ) {
        return {};
      }

      return parsed as Record<string, SocialLink>;

    } catch (error) {
      console.error('Invalid social links data:', error);
      return {};
    }
  }

  /**
   * Dynamic social media links.
   * Only valid, non-empty URLs are displayed.
   */
  get socialLinksList(): Array<SocialLink & { key: string }> {

    return Object.entries(this.socialLinks)
      .map(([key, value]) => ({
        key,
        name: value?.name || this.formatSocialName(key),
        icon: (value?.icon || key).toLowerCase(),
        url: this.normalizeExternalUrl(value?.url)
      }))
      .filter(link => !!link.url);
  }

  /**
   * Contact methods for footer.
   */
  get contactMethods(): ContactMethod[] {

    const methods: ContactMethod[] = [];

    if (this.emailUrl) {
      methods.push({
        name: 'Email',
        url: this.emailUrl,
        icon: 'mail',
        label: `Email ${this.displayCompanyName}`
      });
    }

    if (this.phoneUrl) {
      methods.push({
        name: 'Call',
        url: this.phoneUrl,
        icon: 'phone',
        label: `Call ${this.displayCompanyName}`
      });
    }

    if (this.whatsappUrl) {
      methods.push({
        name: 'WhatsApp',
        url: this.whatsappUrl,
        icon: 'whatsapp',
        label: `Chat with ${this.displayCompanyName}`
      });
    }

    return methods;
  }

  /**
   * Address.
   */
  get fullAddress(): string {

    return [
      this.contact?.address,
      this.contact?.city,
      this.contact?.state,
      this.contact?.postal_code,
      this.contact?.country
    ]
      .filter(Boolean)
      .join(', ');
  }

  get locationLabel(): string {
    return [
      this.contact?.city,
      this.contact?.state,
      this.contact?.country
    ]
      .filter(Boolean)
      .join(', ');
  }

  get googleMapsUrl(): string {
    return this.normalizeExternalUrl(
      this.contact?.google_maps_url
    );
  }

  /**
   * Utility methods.
   */
  private normalizeExternalUrl(
    value: string | null | undefined
  ): string {

    const url = value?.trim();

    if (!url) {
      return '';
    }

    try {
      const parsed = new URL(url);

      return ['https:', 'http:'].includes(parsed.protocol)
        ? parsed.href
        : '';

    } catch {
      return '';
    }
  }

  private formatSocialName(key: string): string {
    return key.charAt(0).toUpperCase() + key.slice(1);
  }

}