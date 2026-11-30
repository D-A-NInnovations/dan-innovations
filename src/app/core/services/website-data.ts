
import { Injectable, inject } from '@angular/core';

import { SupabaseService } from './supabase.service';

@Injectable({
    providedIn: 'root'
})
export class WebsiteDataService {

    private readonly supabase = inject(SupabaseService).client;

    // SERVICES
    async getServices() {
        const { data, error } = await this.supabase
            .from('services')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return data;
    }

    // TECHNOLOGIES
    async getTechnologies() {
        const { data, error } = await this.supabase
            .from('technologies')
            .select('*')
            .order('category');

        if (error) throw error;

        return data;
    }

    // PORTFOLIO
    async getProjects() {
        const { data, error } = await this.supabase
            .from('projects')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) throw error;

        return data;
    }

    // TEAM
    async getTeamMembers() {
        const { data, error } = await this.supabase
            .from('team_members')
            .select('*')
            .order('created_at');

        if (error) throw error;

        return data;
    }

    // CAREERS
    async getJobOpenings() {
        const { data, error } = await this.supabase
            .from('job_openings')
            .select('*')
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return data;
    }

    // CONTACT DETAILS
    async getContactDetails() {
        const { data, error } = await this.supabase
            .from('contact_details')
            .select('*')
            .eq('is_public', true)
            .maybeSingle();

        if (error) throw error;

        return data;
    }

    // PUBLIC WEBSITE SETTINGS
    async getSiteSettings() {
        const { data, error } = await this.supabase
            .from('site_settings')
            .select('*')
            .eq('is_public', true);

        if (error) throw error;

        return data;
    }

    // CONTACT FORM
    async submitContactMessage(message: {
        name: string;
        email: string;
        subject: string;
        message: string;
    }) {
        const { data, error } = await this.supabase
            .from('contact_messages')
            .insert(message)
            .select()
            .single();

        if (error) throw error;

        return data;
    }
}
