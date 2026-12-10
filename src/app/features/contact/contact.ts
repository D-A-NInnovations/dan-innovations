import {
  Component,
  OnInit,
  ChangeDetectorRef,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';

interface ContactDetails {
  id: number;
  company_name: string;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  postal_code: string | null;
  google_maps_url: string | null;
  business_hours: Record<string, string> | string | null;
  social_links: Record<string, unknown> | string | null;
  is_public: boolean;
}

interface SocialLink {
  name: string;
  url: string;
  icon: string;
}

interface ServiceOption {
  id: string;
  title: string;
}

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink
  ],
  templateUrl: './contact.html',
  styleUrl: './contact.scss'
})
export class Contact implements OnInit {

  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  contact: ContactDetails | null = null;
  services: ServiceOption[] = [];

  isLoading = true;
  hasError = false;

  isSubmitting = false;
  submitSuccess = false;
  submitError = '';

  formData = {
    fullName: '',
    email: '',
    phone: '',
    service: '',
    subject: '',
    message: ''
  };

  ngOnInit(): void {
    void this.loadPageData();
  }

  async loadPageData(): Promise<void> {
    this.isLoading = true;
    this.hasError = false;

    this.cdr.markForCheck();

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
        throw contactResult.error;
      }

      this.contact = contactResult.data as ContactDetails | null;

      if (this.contact) {
        this.contact.business_hours = this.parseRecord(
          this.contact.business_hours
        ) as Record<string, string>;

        this.contact.social_links = this.parseRecord(
          this.contact.social_links
        );
      }

      if (servicesResult.error) {
        console.error(
          '[Contact] Failed to load services:',
          servicesResult.error
        );

        this.services = [];
      } else {
        this.services = (servicesResult.data ?? []) as ServiceOption[];
      }

      this.hasError = false;

    } catch (error) {
      console.error(
        '[Contact] Failed to load contact data:',
        error
      );

      this.hasError = true;
      this.contact = null;
      this.services = [];

    } finally {
      this.isLoading = false;
      this.cdr.detectChanges();
    }
  }

  /**
   * Converts a JSON string or object into a safe object.
   */
  private parseRecord(value: unknown): Record<string, any> {
    if (!value) {
      return {};
    }

    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);

        return parsed && typeof parsed === 'object'
          ? parsed
          : {};

      } catch {
        console.warn('[Contact] Invalid JSON value:', value);
        return {};
      }
    }

    if (typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }

    return {};
  }

  get businessHours(): Record<string, string> {
    return this.parseRecord(
      this.contact?.business_hours
    ) as Record<string, string>;
  }

  get phoneLink(): string {
    return (this.contact?.phone ?? '').replace(/[^\d+]/g, '');
  }

  get whatsappLink(): string {
    const number = (this.contact?.whatsapp ?? '').replace(/\D/g, '');

    return number
      ? `https://wa.me/${number}`
      : '';
  }

  get contactAddress(): string {
    if (!this.contact) {
      return '';
    }

    return [
      this.contact.address,
      this.contact.city,
      this.contact.state,
      this.contact.postal_code,
      this.contact.country
    ]
      .filter(
        (part): part is string =>
          Boolean(part?.trim())
      )
      .join(', ');
  }

  get mapsLink(): string {
    const configuredUrl = this.contact?.google_maps_url?.trim();

    if (configuredUrl) {
      return configuredUrl;
    }

    const query = encodeURIComponent(
      this.contactAddress || 'Manjeri, Kerala, India'
    );

    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  }

  /**
   * Supports this Supabase structure:
   *
   * {
   *   "instagram": {
   *     "url": "https://www.instagram.com/nad_innovations/",
   *     "icon": "instagram",
   *     "name": "Instagram"
   *   }
   * }
   */
  get socialLinks(): SocialLink[] {
    const links = this.parseRecord(
      this.contact?.social_links
    );

    const supportedPlatforms = [
      'instagram',
      'linkedin',
      'facebook',
      'github'
    ];

    return supportedPlatforms
      .map(platform => {
        const item = links[platform];

        if (!item) {
          return null;
        }

        // Supports both object values and older plain URL strings.
        const url =
          typeof item === 'string'
            ? item
            : item.url;

        const name =
          typeof item === 'object' && item?.name
            ? String(item.name)
            : this.capitalize(platform);

        const icon =
          typeof item === 'object' && item?.icon
            ? String(item.icon)
            : platform;

        if (
          typeof url !== 'string' ||
          !this.isValidExternalUrl(url)
        ) {
          return null;
        }

        return {
          name,
          url: url.trim(),
          icon
        };
      })
      .filter((item): item is SocialLink => item !== null);
  }

  private isValidExternalUrl(value: string): boolean {
    try {
      const url = new URL(value.trim());

      return url.protocol === 'https:' ||
        url.protocol === 'http:';

    } catch {
      return false;
    }
  }

  private capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  async submitEnquiry(form: NgForm): Promise<void> {
    this.submitError = '';

    if (this.isSubmitting) {
      return;
    }

    if (form.invalid) {
      form.control.markAllAsTouched();
      this.cdr.markForCheck();
      return;
    }

    const fullName = this.formData.fullName.trim();
    const email = this.formData.email.trim().toLowerCase();
    const phone = this.formData.phone.trim();
    const service = this.formData.service.trim();
    const subject = this.formData.subject.trim();
    const message = this.formData.message.trim();

    if (fullName.length < 2 || message.length < 10) {
      this.submitError =
        'Please check your name and project description.';
      return;
    }

    this.isSubmitting = true;
    this.cdr.markForCheck();

    try {
      const { error } = await this.supabase.client
        .from('project_enquiries')
        .insert({
          full_name: fullName,
          email,
          phone: phone || null,
          service: service || null,
          subject: subject || null,
          message,
          status: 'new'
        });

      if (error) {
        throw error;
      }

      this.submitSuccess = true;
      this.submitError = '';

      form.resetForm();

      this.resetFormData();

    } catch (error) {
      console.error(
        '[Contact] Project enquiry submission failed:',
        error
      );

      this.submitSuccess = false;

      this.submitError =
        'We could not submit your enquiry right now. Please try again. If the problem continues, contact us directly using the details on this page.';

    } finally {
      this.isSubmitting = false;
      this.cdr.detectChanges();
    }
  }

  startAnotherEnquiry(): void {
    this.submitSuccess = false;
    this.submitError = '';

    this.resetFormData();

    this.cdr.markForCheck();
  }

  private resetFormData(): void {
    this.formData = {
      fullName: '',
      email: '',
      phone: '',
      service: '',
      subject: '',
      message: ''
    };
  }
}