import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/services/supabase.service';

interface SiteSetting {
  id: string;
  setting_key: string;
  setting_value: unknown;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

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
  business_hours: Record<string, unknown>;
  social_links: Record<string, unknown>;
  is_public: boolean;
}

interface StorageBucket {
  id: string;
  name: string;
  public: boolean;
  file_size_limit?: number | null;
  allowed_mime_types?: string[] | null;
}

interface StorageAsset {
  name: string;
  id?: string;
  updated_at?: string;
  created_at?: string;
  metadata?: { size?: number; mimetype?: string };
}

type SettingsTab = 'overview' | 'website' | 'contact' | 'storage';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './settings.html',
  styleUrl: './settings.scss'
})
export class Settings implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly requestTimeoutMs = 15000;

  readonly tabs: { id: SettingsTab; label: string; description: string }[] = [
    { id: 'overview', label: 'Overview', description: 'Workspace configuration summary' },
    { id: 'website', label: 'Website settings', description: 'Dynamic website content and visibility' },
    { id: 'contact', label: 'Contact details', description: 'Company information and public contact channels' },
    { id: 'storage', label: 'Storage', description: 'Supabase buckets and uploaded assets' }
  ];

  activeTab: SettingsTab = 'overview';
  loading = true;
  saving = false;
  uploading = false;
  settings: SiteSetting[] = [];
  buckets: StorageBucket[] = [];
  assets: StorageAsset[] = [];
  selectedBucket = '';
  assetFolder = 'settings-assets';
  selectedFile: File | null = null;
  searchTerm = '';
  settingFilter = 'all';
  editingSettingId: string | null = null;
  settingKey = '';
  settingValueJson = '{\n  \n}';
  settingIsPublic = false;
  contactExists = false;
  lastLoadedAt: Date | null = null;
  errorMessage = '';
  successMessage = '';

  contact: ContactDetails = this.emptyContact();
  businessHoursJson = '{\n  \n}';
  socialLinksJson = '{\n  \n}';

  ngOnInit(): void {
    void this.loadAll();
  }

  async loadAll(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.cdr.detectChanges();

    try {
      // A timeout prevents the page from remaining on the loading screen forever
      // if a Supabase request is stalled by connectivity, auth or Storage permissions.
      const tasks = [
        this.withTimeout(this.loadSiteSettings(), 'site_settings'),
        this.withTimeout(this.loadContactDetails(), 'contact_details'),
        this.withTimeout(this.loadStorageBuckets(), 'Supabase Storage')
      ];

      const results = await Promise.allSettled(tasks);
      const failed = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected'
      );

      if (failed.length) {
        this.errorMessage = failed
          .map(item => this.friendlyError(this.errorText(item.reason)))
          .join(' ');
        console.error('[Settings] One or more settings requests failed:', failed);
      }

      this.lastLoadedAt = new Date();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
      console.error('[Settings] Unable to load workspace settings:', error);
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  private async withTimeout<T>(request: Promise<T>, label: string): Promise<T> {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(
          `The ${label} request did not respond within ${this.requestTimeoutMs / 1000} seconds. Check your internet connection, Supabase project status and access policies.`
        ));
      }, this.requestTimeoutMs);
    });

    try {
      return await Promise.race([request, timeout]);
    } finally {
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    }
  }

  setTab(tab: SettingsTab): void {
    this.activeTab = tab;
    this.errorMessage = '';
    this.cdr.detectChanges();
    if (tab === 'storage' && this.selectedBucket) void this.loadAssets();
  }

  get publicSettingsCount(): number {
    return this.settings.filter(item => item.is_public).length;
  }

  get privateSettingsCount(): number {
    return this.settings.length - this.publicSettingsCount;
  }

  get publicBucketsCount(): number {
    return this.buckets.filter(bucket => bucket.public).length;
  }

  get canManageSelectedBucket(): boolean {
    return !!this.selectedBucket && this.selectedBucket !== 'resumes';
  }

  get filteredSettings(): SiteSetting[] {
    const term = this.searchTerm.trim().toLowerCase();
    return this.settings.filter(item => {
      const matchesTerm = !term || item.setting_key.toLowerCase().includes(term);
      const matchesVisibility = this.settingFilter === 'all'
        || (this.settingFilter === 'public' && item.is_public)
        || (this.settingFilter === 'private' && !item.is_public);
      return matchesTerm && matchesVisibility;
    });
  }

  async loadSiteSettings(): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('site_settings')
      .select('id, setting_key, setting_value, is_public, created_at, updated_at')
      .order('setting_key', { ascending: true });
    if (error) throw error;
    this.settings = (data ?? []) as SiteSetting[];
  }

  async loadContactDetails(): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('contact_details')
      .select('id, company_name, email, phone, whatsapp, address, city, state, country, postal_code, google_maps_url, business_hours, social_links, is_public')
      .eq('id', 1)
      .maybeSingle();
    if (error) throw error;
    this.contactExists = !!data;
    if (data) {
      this.contact = { ...this.emptyContact(), ...data } as ContactDetails;
      this.businessHoursJson = this.stringifyJson(this.contact.business_hours);
      this.socialLinksJson = this.stringifyJson(this.contact.social_links);
    } else {
      this.contact = this.emptyContact();
      this.businessHoursJson = '{\n  \n}';
      this.socialLinksJson = '{\n  \n}';
    }
  }

  async loadStorageBuckets(): Promise<void> {
    const { data, error } = await this.supabase.client.storage.listBuckets();
    if (error) throw error;
    this.buckets = (data ?? []) as StorageBucket[];
    if (!this.selectedBucket && this.buckets.length) {
      const preferred = this.buckets.find(bucket => bucket.name === 'company-assets' || bucket.name === 'website-assets');
      this.selectedBucket = (preferred ?? this.buckets[0]).name;
    }
    if (this.selectedBucket) await this.loadAssets();
  }

  async saveSetting(): Promise<void> {
    this.errorMessage = '';
    this.successMessage = '';
    const key = this.settingKey.trim();
    if (!key) { this.errorMessage = 'Enter a setting key.'; return; }
    let parsedValue: unknown;
    try { parsedValue = JSON.parse(this.settingValueJson); }
    catch { this.errorMessage = 'The setting value must be valid JSON.'; return; }

    this.saving = true;
    try {
      const payload = { setting_key: key, setting_value: parsedValue, is_public: this.settingIsPublic, updated_at: new Date().toISOString() };
      if (this.editingSettingId) {
        const { error } = await this.supabase.client.from('site_settings').update(payload).eq('id', this.editingSettingId);
        if (error) throw error;
      } else {
        const { error } = await this.supabase.client.from('site_settings').insert(payload);
        if (error) throw error;
      }
      this.successMessage = this.editingSettingId ? 'Website setting updated.' : 'Website setting created.';
      this.resetSettingEditor();
      await this.loadSiteSettings();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally { this.saving = false; this.cdr.detectChanges(); }
  }

  editSetting(item: SiteSetting): void {
    this.editingSettingId = item.id;
    this.settingKey = item.setting_key;
    this.settingValueJson = this.stringifyJson(item.setting_value);
    this.settingIsPublic = item.is_public;
    this.activeTab = 'website';
    this.errorMessage = '';
    this.successMessage = '';
  }

  async deleteSetting(item: SiteSetting): Promise<void> {
    if (!window.confirm(`Delete the “${item.setting_key}” setting? This cannot be undone.`)) return;
    this.errorMessage = '';
    this.successMessage = '';
    const { error } = await this.supabase.client.from('site_settings').delete().eq('id', item.id);
    if (error) { this.errorMessage = this.friendlyError(error.message); return; }
    this.successMessage = `“${item.setting_key}” was deleted.`;
    if (this.editingSettingId === item.id) this.resetSettingEditor();
    await this.loadSiteSettings();
  }

  resetSettingEditor(): void {
    this.editingSettingId = null;
    this.settingKey = '';
    this.settingValueJson = '{\n  \n}';
    this.settingIsPublic = false;
  }

  async saveContactDetails(): Promise<void> {
    this.errorMessage = '';
    this.successMessage = '';
    if (!this.contact.company_name.trim() || !this.contact.email.trim()) {
      this.errorMessage = 'Company name and email are required.';
      return;
    }
    if (!this.isValidEmail(this.contact.email)) { this.errorMessage = 'Enter a valid company email address.'; return; }
    let businessHours: Record<string, unknown>;
    let socialLinks: Record<string, unknown>;
    try {
      businessHours = JSON.parse(this.businessHoursJson) as Record<string, unknown>;
      socialLinks = JSON.parse(this.socialLinksJson) as Record<string, unknown>;
      if (!businessHours || Array.isArray(businessHours) || typeof businessHours !== 'object') throw new Error('Business hours must be a JSON object.');
      if (!socialLinks || Array.isArray(socialLinks) || typeof socialLinks !== 'object') throw new Error('Social links must be a JSON object.');
    } catch (error) { this.errorMessage = error instanceof Error ? error.message : 'Check the JSON fields.'; return; }

    this.saving = true;
    try {
      const { id, ...fields } = this.contact;
      const payload = {
        ...fields,
        id: 1,
        company_name: this.contact.company_name.trim(),
        email: this.contact.email.trim(),
        phone: this.nullIfBlank(this.contact.phone),
        whatsapp: this.nullIfBlank(this.contact.whatsapp),
        address: this.nullIfBlank(this.contact.address),
        city: this.nullIfBlank(this.contact.city),
        state: this.nullIfBlank(this.contact.state),
        country: this.nullIfBlank(this.contact.country),
        postal_code: this.nullIfBlank(this.contact.postal_code),
        google_maps_url: this.nullIfBlank(this.contact.google_maps_url),
        business_hours: businessHours,
        social_links: socialLinks,
        is_public: this.contact.is_public,
        updated_at: new Date().toISOString()
      };
      const { error } = await this.supabase.client.from('contact_details').upsert(payload, { onConflict: 'id' });
      if (error) throw error;
      this.contactExists = true;
      this.successMessage = 'Company contact details saved successfully.';
      await this.loadContactDetails();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally { this.saving = false; this.cdr.detectChanges(); }
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) return;
    if (!file.type.startsWith('image/')) { this.errorMessage = 'Choose an image file.'; input.value = ''; return; }
    if (file.size > 8 * 1024 * 1024) { this.errorMessage = 'Image must be 8 MB or smaller.'; input.value = ''; return; }
    this.selectedFile = file;
    this.errorMessage = '';
  }

  async uploadAsset(): Promise<void> {
    if (!this.selectedFile || !this.selectedBucket) { this.errorMessage = 'Choose a storage bucket and an image first.'; return; }
    if (!this.canManageSelectedBucket) { this.errorMessage = 'The resumes bucket is private and is managed through the Careers workspace. Uploading or deleting files here is disabled.'; return; }
    this.errorMessage = '';
    this.successMessage = '';
    this.uploading = true;
    const safeName = this.selectedFile.name.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/-+/g, '-');
    const path = `${this.assetFolder.trim().replace(/^\/+|\/+$/g, '') || 'settings-assets'}/${Date.now()}-${safeName}`;
    try {
      const { error } = await this.supabase.client.storage.from(this.selectedBucket).upload(path, this.selectedFile, {
        cacheControl: '3600', contentType: this.selectedFile.type, upsert: false
      });
      if (error) throw error;
      this.successMessage = `Uploaded ${this.selectedFile.name} to ${this.selectedBucket}.`;
      this.selectedFile = null;
      const fileInput = document.getElementById('settings-asset-file') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      await this.loadAssets();
    } catch (error) {
      this.errorMessage = this.friendlyError(this.errorText(error));
    } finally { this.uploading = false; this.cdr.detectChanges(); }
  }

  async loadAssets(): Promise<void> {
    if (!this.selectedBucket) { this.assets = []; return; }
    const { data, error } = await this.supabase.client.storage.from(this.selectedBucket).list('', {
      limit: 100, sortBy: { column: 'updated_at', order: 'desc' }
    });
    if (error) throw error;
    this.assets = (data ?? []).filter(item => item.name && !item.name.startsWith('.')) as StorageAsset[];
    this.cdr.detectChanges();
  }

  async changeBucket(): Promise<void> {
    this.assets = [];
    this.errorMessage = '';
    try { await this.loadAssets(); }
    catch (error) { this.errorMessage = this.friendlyError(this.errorText(error)); }
    finally { this.cdr.detectChanges(); }
  }

  getAssetUrl(asset: StorageAsset): string {
    const bucket = this.buckets.find(item => item.name === this.selectedBucket);
    const path = asset.name;
    if (bucket?.public) return this.supabase.client.storage.from(this.selectedBucket).getPublicUrl(path).data.publicUrl;
    return '';
  }

  async openAsset(asset: StorageAsset): Promise<void> {
    const bucket = this.buckets.find(item => item.name === this.selectedBucket);
    try {
      const url = bucket?.public
        ? this.getAssetUrl(asset)
        : (await this.supabase.client.storage.from(this.selectedBucket).createSignedUrl(asset.name, 300)).data?.signedUrl;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      else this.errorMessage = 'Could not create an access link for this file.';
    } catch (error) { this.errorMessage = this.friendlyError(this.errorText(error)); }
  }

  async deleteAsset(asset: StorageAsset): Promise<void> {
    if (!window.confirm(`Delete “${asset.name}” from ${this.selectedBucket}?`)) return;
    const { error } = await this.supabase.client.storage.from(this.selectedBucket).remove([asset.name]);
    if (error) { this.errorMessage = this.friendlyError(error.message); return; }
    this.successMessage = `${asset.name} was deleted.`;
    await this.loadAssets();
  }

  bucketVisibility(bucket: StorageBucket): string { return bucket.public ? 'Public' : 'Private'; }
  formatBytes(bytes?: number): string {
    if (bytes == null) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private emptyContact(): ContactDetails {
    return {
      id: 1, company_name: 'NAD Innovations', email: '', phone: null, whatsapp: null,
      address: null, city: null, state: null, country: null, postal_code: null,
      google_maps_url: null, business_hours: {}, social_links: {}, is_public: true
    };
  }

  private stringifyJson(value: unknown): string {
    try { return JSON.stringify(value ?? {}, null, 2); } catch { return '{}'; }
  }
  private nullIfBlank(value: string | null): string | null { return value?.trim() || null; }
  private isValidEmail(value: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
  private errorText(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (typeof error === 'object' && error !== null && 'message' in error) return String((error as { message: unknown }).message);
    return 'An unexpected error occurred.';
  }
  private friendlyError(message: string): string {
    if (/row-level security|permission denied|not allowed|unauthorized|forbidden/i.test(message)) {
      return 'Supabase denied this operation. Check authenticated admin RLS policies for site_settings and contact_details, plus Storage policies for bucket listing, upload, read and delete.';
    }
    return message;
  }
}