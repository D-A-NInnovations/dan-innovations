import {
  ChangeDetectorRef,
  Component,
  OnInit,
  inject
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SupabaseService } from '../../core/services/supabase.service';

interface TeamMember {
  id: string;
  name: string;
  designation: string;
  photo_url: string | null;
  linkedin_url: string | null;
}

@Component({
  selector: 'app-team',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './team.html',
  styleUrl: './team.scss'
})
export class Team implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly cdr = inject(ChangeDetectorRef);

  teamMembers: TeamMember[] = [];
  isLoading = true;
  hasError = false;

  ngOnInit(): void {
    void this.loadTeamMembers();
  }

  async loadTeamMembers(): Promise<void> {
    this.isLoading = true;
    this.hasError = false;
    this.cdr.markForCheck();

    try {
      const { data, error } = await this.supabase.client
        .from('team_members')
        .select('id, name, designation, photo_url, linkedin_url')
        .order('created_at', { ascending: true });

      if (error) {
        throw error;
      }

      this.teamMembers = (data ?? []) as TeamMember[];
    } catch (error) {
      console.error('Unable to load team members:', error);
      this.teamMembers = [];
      this.hasError = true;
    } finally {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  getInitials(name: string): string {
    return name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');
  }

  trackById(_index: number, member: TeamMember): string {
    return member.id;
  }
}