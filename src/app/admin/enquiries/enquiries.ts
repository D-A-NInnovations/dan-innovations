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

type EnquiryStatus = 'new' | 'in_progress' | 'completed' | 'archived';

interface Enquiry {
  id: number;
  full_name: string;
  email: string;
  phone: string | null;
  service: string | null;
  subject: string | null;
  message: string;
  status: EnquiryStatus | string;
  created_at: string;
}

@Component({
  selector: 'app-enquiries',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './enquiries.html',
  styleUrl: './enquiries.scss'
})
export class Enquiries implements OnInit {

  private readonly supabase = inject(SupabaseService);

  // Change this only if your actual Supabase table has a different name.
  private readonly tableName = 'project_enquiries';

  readonly statusOptions = [
    { value: 'new', label: 'New' },
    { value: 'in_progress', label: 'In progress' },
    { value: 'completed', label: 'Completed' },
    { value: 'archived', label: 'Archived' }
  ];

  readonly enquiries = signal<Enquiry[]>([]);
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly updatingStatus = signal(false);
  readonly deleting = signal(false);

  readonly searchTerm = signal('');
  readonly selectedStatus = signal('all');
  readonly selectedEnquiry = signal<Enquiry | null>(null);
  readonly enquiryToDelete = signal<Enquiry | null>(null);
  readonly detailStatus = signal<EnquiryStatus>('new');

  readonly successMessage = signal('');
  readonly errorMessage = signal('');
  readonly detailError = signal('');

  readonly filteredEnquiries = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const status = this.selectedStatus();

    return this.enquiries()
      .filter(item => {
        const matchesStatus = status === 'all' || item.status === status;
        const searchable = [
          item.full_name,
          item.email,
          item.phone ?? '',
          item.service ?? '',
          item.subject ?? '',
          item.message,
          String(item.id)
        ].join(' ').toLowerCase();

        return matchesStatus && (!query || searchable.includes(query));
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  });

  ngOnInit(): void {
    void this.loadEnquiries();
  }

  async loadEnquiries(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.errorMessage.set('');

    try {
      const { data, error } = await this.supabase.client
        .from(this.tableName)
        .select('id, full_name, email, phone, service, subject, message, status, created_at')
        .order('created_at', { ascending: false });

      if (error) throw error;

      this.enquiries.set((data ?? []).map((row: any) => ({
        ...row,
        status: row.status || 'new'
      })) as Enquiry[]);
    } catch (error: unknown) {
      console.error('[Admin Enquiries] Load failed:', error);
      this.loadFailed.set(true);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.loading.set(false);
    }
  }

  countByStatus(status: string): number {
    return this.enquiries().filter(item => item.status === status).length;
  }

  statusLabel(status: string): string {
    return this.statusOptions.find(option => option.value === status)?.label
      ?? status.replace(/[_-]/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
  }

  initials(name: string): string {
    return (name || 'N A')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('');
  }

  openDetails(item: Enquiry): void {
    this.selectedEnquiry.set(item);
    this.detailStatus.set(this.normaliseStatus(item.status));
    this.detailError.set('');
  }

  closeDetails(): void {
    if (this.updatingStatus()) return;
    this.selectedEnquiry.set(null);
    this.detailError.set('');
  }

  async saveStatus(): Promise<void> {
    const item = this.selectedEnquiry();
    if (!item || this.updatingStatus()) return;

    const nextStatus = this.detailStatus();
    this.updatingStatus.set(true);
    this.detailError.set('');
    this.errorMessage.set('');

    try {
      const { error } = await this.supabase.client
        .from(this.tableName)
        .update({ status: nextStatus })
        .eq('id', item.id);

      if (error) throw error;

      this.enquiries.update(items => items.map(existing =>
        existing.id === item.id ? { ...existing, status: nextStatus } : existing
      ));

      this.selectedEnquiry.set({ ...item, status: nextStatus });
      this.successMessage.set(`Enquiry #${item.id} marked as ${this.statusLabel(nextStatus).toLowerCase()}.`);
    } catch (error: unknown) {
      console.error('[Admin Enquiries] Status update failed:', error);
      this.detailError.set(this.errorText(error));
    } finally {
      this.updatingStatus.set(false);
    }
  }

  requestDelete(item: Enquiry): void {
    this.enquiryToDelete.set(item);
  }

  cancelDelete(): void {
    if (!this.deleting()) this.enquiryToDelete.set(null);
  }

  async confirmDelete(): Promise<void> {
    const item = this.enquiryToDelete();
    if (!item || this.deleting()) return;

    this.deleting.set(true);
    this.errorMessage.set('');

    try {
      const { error } = await this.supabase.client
        .from(this.tableName)
        .delete()
        .eq('id', item.id);

      if (error) throw error;

      this.enquiries.update(items => items.filter(existing => existing.id !== item.id));
      this.enquiryToDelete.set(null);

      if (this.selectedEnquiry()?.id === item.id) {
        this.selectedEnquiry.set(null);
      }

      this.successMessage.set(`Enquiry #${item.id} from ${item.full_name} deleted successfully.`);
    } catch (error: unknown) {
      console.error('[Admin Enquiries] Delete failed:', error);
      this.errorMessage.set(this.errorText(error));
    } finally {
      this.deleting.set(false);
    }
  }

  private normaliseStatus(status: string): EnquiryStatus {
    return this.statusOptions.some(option => option.value === status)
      ? status as EnquiryStatus
      : 'new';
  }

  private errorText(error: unknown): string {
    const raw = error instanceof Error
      ? error.message
      : String((error as { message?: string })?.message ?? error);

    if (/row-level security|permission denied|not allowed/i.test(raw)) {
      return 'Supabase denied this operation. Check the project_enquiries table RLS policies and allow authenticated administrators to select, update and delete enquiries.';
    }
    if (/relation .* does not exist|table .* not found/i.test(raw)) {
      return `The "${this.tableName}" table was not found. Update tableName in enquiries.ts to match your actual Supabase table.`;
    }
    return raw || 'Something went wrong. Please try again.';
  }
}