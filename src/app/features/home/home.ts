import { Component, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { SupabaseService } from '../../core/services/supabase.service';

interface HomeHero {
  title: string;
  eyebrow: string;
  highlight: string;
  image_url: string | null;
  description: string;
  primary_button: string;
  primary_button_link: string;
  portfolio_button: string;
  portfolio_button_link?: string;
  secondary_button: string;
  secondary_button_link: string;
  background_image: string | null;
  bottom_text: string;
}

interface HomeAbout {
  eyebrow: string;
  title: string;
  description: string;
  secondary_description: string;
  image_url: string;
  caption: string;
  mission: string;
  vision: string;
  button_text: string;
  button_link: string;
}

interface HomeStat {
  value: string;
  label: string;
}

interface HomeHighlight {
  title: string;
  description: string;
}

interface HomeWhy {
  eyebrow: string;
  title: string;
  description: string;
  items: HomeHighlight[];
}

interface ContactDetails {
  company_name: string;
  email: string;
  phone: string | null;
  whatsapp: string | null;
  city: string | null;
  country: string | null;
}

interface SiteSetting {
  setting_key: string;
  setting_value: Record<string, unknown>;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss'
})
export class Home implements OnInit {

  // ==========================================
  // PAGE STATE
  // ==========================================

  readonly isLoading = signal(true);
  readonly hasError = signal(false);

  // ==========================================
  // HOMEPAGE CONTENT
  // ==========================================

  // Hero content
  readonly hero = signal<HomeHero>({
    title: 'Building Digital Experiences That Inspire.',
    eyebrow: 'INNOVATION MEETS EXCELLENCE',
    highlight: 'Digital Experiences',
    image_url: null,
    description:
      'We transform ambitious ideas into powerful digital solutions through innovation, technology and creativity.',
    primary_button: 'Explore Our Services',
    primary_button_link: '/services',
    portfolio_button: 'Explore Our Works',
    portfolio_button_link: '/portfolio',
    secondary_button: 'Start a Project',
    secondary_button_link: '/contact',
    background_image: null,
    bottom_text: 'Technology with purpose. Innovation with impact.'
  });

  readonly about = signal<HomeAbout>({
    eyebrow: 'WHO WE ARE',
    title: 'Turning Vision Into Digital Reality.',
    description:
      'We believe technology should do more than solve problems. It should create opportunities, simplify experiences and help businesses move forward.',
    secondary_description:
      'Our approach combines creativity, technical expertise and a commitment to building reliable digital solutions.',
    image_url: '',
    caption: 'Driven by Innovation',
    mission: 'To create meaningful digital solutions through innovation, quality and technology.',
    vision: 'To become a trusted technology partner for businesses around the world.',
    button_text: 'Discover More',
    button_link: '/team'
  });

  readonly statistics = signal<HomeStat[]>([
    { value: '01+', label: 'A Vision for Innovation' },
    { value: '100%', label: 'Commitment to Quality' },
    { value: '24/7', label: 'Digital Possibilities' }
  ]);

  readonly whyChooseUs = signal<HomeWhy>({
    eyebrow: 'THE NAD DIFFERENCE',
    title: 'Technology That Moves Your Business Forward.',
    description:
      'We focus on building practical, scalable and meaningful digital experiences that create lasting value.',
    items: [
      {
        title: 'Purpose-Driven Development',
        description:
          'Every solution begins with understanding your goals and business needs.'
      },
      {
        title: 'Modern Technology',
        description:
          'We use modern tools and technologies to build reliable digital products.'
      },
      {
        title: 'Quality at Every Step',
        description:
          'We value clean engineering, thoughtful design and continuous improvement.'
      }
    ]
  });

  readonly contact = signal<ContactDetails | null>(null);

  constructor(
    private readonly supabaseService: SupabaseService
  ) { }

  // ==========================================
  // INITIALIZATION
  // ==========================================

  ngOnInit(): void {
    void this.loadHomePage();
  }

  // ==========================================
  // LOAD HOMEPAGE DATA FROM SUPABASE
  // ==========================================

  async loadHomePage(): Promise<void> {

    this.isLoading.set(true);
    this.hasError.set(false);

    try {
      const client = this.supabaseService.client;

      const [settingsResult, contactResult] = await Promise.all([

        client
          .from('site_settings')
          .select('setting_key, setting_value')
          .eq('is_public', true),

        client
          .from('contact_details')
          .select('company_name, email, phone, whatsapp, city, country')
          .eq('is_public', true)
          .maybeSingle()

      ]);

      if (settingsResult.error) {
        throw settingsResult.error;
      }

      if (contactResult.error) {
        throw contactResult.error;
      }

      const settings = (settingsResult.data ?? []) as SiteSetting[];

      // Load individual homepage settings.
      const heroData = this.getSetting<HomeHero>(
        settings,
        'home_hero'
      );

      const aboutData = this.getSetting<HomeAbout>(
        settings,
        'home_about'
      );

      const statisticsData = this.getSetting<{
        items?: HomeStat[];
      }>(
        settings,
        'home_statistics'
      );

      const whyData = this.getSetting<HomeWhy>(
        settings,
        'home_why_choose_us'
      );

      // Update signals while preserving fallback values.
      if (heroData) {
        this.hero.update(current => ({
          ...current,
          ...heroData
        }));
      }

      if (aboutData) {
        this.about.update(current => ({
          ...current,
          ...aboutData
        }));
      }

      if (Array.isArray(statisticsData?.items)) {
        this.statistics.set(statisticsData.items);
      }

      if (whyData) {
        this.whyChooseUs.update(current => ({
          ...current,
          ...whyData,
          items: Array.isArray(whyData.items)
            ? whyData.items
            : current.items
        }));
      }

      this.contact.set(
        contactResult.data as ContactDetails | null
      );

      console.log('[Homepage] Content loaded successfully.');

    } catch (error: unknown) {

      console.error('[Homepage] Data loading failed:', error);

      this.hasError.set(true);

    } finally {

      this.isLoading.set(false);

      console.log('[Homepage] Loading completed.');
    }
  }

  // ==========================================
  // SITE SETTINGS HELPER
  // ==========================================

  private getSetting<T>(
    settings: SiteSetting[],
    key: string
  ): T | null {

    const setting = settings.find(
      item => item.setting_key === key
    );

    return setting
      ? setting.setting_value as T
      : null;
  }

  // ==========================================
  // CONTACT HELPERS
  // ==========================================

  whatsappLink(): string | null {

    const number = this.contact()?.whatsapp;

    if (!number) {
      return null;
    }

    const cleanedNumber = number.replace(/\D/g, '');

    return cleanedNumber
      ? `https://wa.me/${cleanedNumber}`
      : null;
  }

  // ==========================================
  // RETRY
  // ==========================================

  retryLoading(): void {
    void this.loadHomePage();
  }
}