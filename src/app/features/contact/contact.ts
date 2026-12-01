import {
  Component,
  OnInit,
  ChangeDetectorRef,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule, NgForm } from '@angular/forms';

import { SupabaseService } from '../../core/services/supabase.service';
import { RouterLink } from '@angular/router';

/* =========================================================
   INTERFACES
========================================================= */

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
  business_hours: Record<string, string>;
  social_links: Record<string, string>;
  is_public: boolean;
}

interface TeamMember {
  id: string;
  name: string;
  designation: string;
  photo_url: string | null;
  linkedin_url: string | null;
}

interface SocialLink {
  name: string;
  url: string;
}

/* =========================================================
   CONTACT COMPONENT
========================================================= */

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

  /* =======================================================
     DEPENDENCIES
  ======================================================= */

  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  /* =======================================================
     COMPONENT STATE
  ======================================================= */

  contact: ContactDetails | null = null;

  teamMembers: TeamMember[] = [];

  isLoading = true;
  hasError = false;
  isSubmitting = false;

  formData = {
    fullName: '',
    email: '',
    phone: '',
    service: '',
    subject: '',
    message: ''
  };

  /* =======================================================
     LIFECYCLE
  ======================================================= */

  ngOnInit(): void {
    void this.loadPageData();
  }

  /* =======================================================
     LOAD CONTACT & TEAM DATA FROM SUPABASE
  ======================================================= */

  async loadPageData(): Promise<void> {

    this.isLoading = true;
    this.hasError = false;

    this.cdr.markForCheck();

    try {

      const [contactResult, teamResult] = await Promise.all([

        // Contact details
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

        // Team members
        this.supabase.client
          .from('team_members')
          .select(`
            id,
            name,
            designation,
            photo_url,
            linkedin_url
          `)
          .order('created_at', {
            ascending: true
          })

      ]);

      // Check Supabase errors
      if (contactResult.error) {
        throw contactResult.error;
      }

      if (teamResult.error) {
        throw teamResult.error;
      }

      // Assign contact details
      this.contact = contactResult.data as ContactDetails | null;

      // Assign team members
      this.teamMembers = (teamResult.data ?? []) as TeamMember[];

      // Set default JSONB values
      if (this.contact) {

        this.contact.business_hours =
          this.contact.business_hours ?? {};

        this.contact.social_links =
          this.contact.social_links ?? {};

      }

      this.hasError = false;

    } catch (error) {

      console.error(
        '[Contact] Failed to load page data:',
        error
      );

      this.hasError = true;

      this.contact = null;
      this.teamMembers = [];

    } finally {

      this.isLoading = false;

      // Update the UI after asynchronous Supabase requests
      this.cdr.detectChanges();

    }

  }

  /* =======================================================
     BUSINESS HOURS
  ======================================================= */

  get businessHours(): Record<string, string> {

    return this.contact?.business_hours ?? {};

  }

  /* =======================================================
     PHONE LINK
  ======================================================= */

  get phoneLink(): string {

    return (this.contact?.phone ?? '')
      .replace(/[^\d+]/g, '');

  }

  /* =======================================================
     WHATSAPP LINK
  ======================================================= */

  get whatsappLink(): string {

    const number = (this.contact?.whatsapp ?? '')
      .replace(/\D/g, '');

    return number
      ? `https://wa.me/${number}`
      : '';

  }

  /* =======================================================
     CONTACT ADDRESS
  ======================================================= */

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
      .filter((part): part is string =>
        Boolean(part?.trim())
      )
      .join(', ');

  }

  /* =======================================================
     GOOGLE MAPS LINK
  ======================================================= */

  get mapsLink(): string {

    const configuredUrl =
      this.contact?.google_maps_url?.trim();

    if (configuredUrl) {
      return configuredUrl;
    }

    const query = encodeURIComponent(
      this.contactAddress || 'Kerala, India'
    );

    return `https://www.google.com/maps/search/?api=1&query=${query}`;

  }

  /* =======================================================
     SOCIAL LINKS
  ======================================================= */

  get socialLinks(): SocialLink[] {

    const links = this.contact?.social_links ?? {};

    const supportedPlatforms = [
      'linkedin',
      'instagram',
      'facebook',
      'github'
    ];

    return supportedPlatforms

      .filter(platform => {
        const value = links[platform]?.trim();
        return Boolean(value);
      })

      .map(platform => ({
        name: this.capitalize(platform),
        url: links[platform].trim()
      }));

  }

  /* =======================================================
     TEAM MEMBER INITIALS
  ======================================================= */

  getInitials(name: string): string {

    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');

  }

  /* =======================================================
     CAPITALIZE TEXT
  ======================================================= */

  private capitalize(value: string): string {

    return value.charAt(0).toUpperCase() + value.slice(1);

  }

  /* =======================================================
     SUBMIT CONTACT ENQUIRY
  ======================================================= */

  submitEnquiry(form: NgForm): void {

    // Validate form
    if (
      form.invalid ||
      !this.contact?.email ||
      this.isSubmitting
    ) {

      form.control.markAllAsTouched();

      this.cdr.markForCheck();

      return;

    }

    this.isSubmitting = true;

    this.cdr.markForCheck();

    const recipient = this.contact.email;

    const subject =
      this.formData.subject.trim() ||
      `New enquiry from ${this.formData.fullName.trim()}`;

    const body = [

      `Name: ${this.formData.fullName.trim()}`,

      `Email: ${this.formData.email.trim()}`,

      `Phone: ${this.formData.phone.trim() || 'Not provided'}`,

      `Service: ${this.formData.service || 'Not specified'}`,

      '',

      'Message:',

      this.formData.message.trim(),

      '',

      '---',

      `Sent through the ${this.contact.company_name} website contact form.`

    ].join('\n');

    const mailtoUrl =
      `mailto:${encodeURIComponent(recipient)}` +
      `?subject=${encodeURIComponent(subject)}` +
      `&body=${encodeURIComponent(body)}`;

    try {

      // Open the user's default email application
      window.location.href = mailtoUrl;

      // Reset form
      form.resetForm();

      this.formData = {
        fullName: '',
        email: '',
        phone: '',
        service: '',
        subject: '',
        message: ''
      };

    } catch (error) {

      console.error(
        '[Contact] Unable to open email application:',
        error
      );

    } finally {

      this.isSubmitting = false;

      this.cdr.detectChanges();

    }

  }

}