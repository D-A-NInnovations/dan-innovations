import { Injectable, signal } from '@angular/core';

import { SupabaseService } from '../services/supabase.service';
import { AdminUser } from '../models/admin-user';

@Injectable({
    providedIn: 'root'
})
export class AuthService {

    private readonly adminState = signal<AdminUser | null>(null);

    readonly currentAdmin = this.adminState.asReadonly();

    constructor(
        private readonly supabaseService: SupabaseService
    ) { }

    /**
     * Send OTP to an existing Supabase Auth account.
     */
    async sendOtp(email: string): Promise<void> {

        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedEmail) {
            throw new Error('Please enter your email address.');
        }

        const { error } = await this.supabaseService.sendOtp(
            normalizedEmail
        );

        if (error) throw error;
    }


    /**
     * Send a Magic Link to an existing email account.
     */
    async sendMagicLink(
        email: string,
        redirectTo: string
    ): Promise<void> {

        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedEmail) {
            throw new Error('Please enter your email address.');
        }

        const { error } =
            await this.supabaseService.sendMagicLink(
                normalizedEmail,
                redirectTo
            );

        if (error) throw error;
    }

    /**
     * Verify OTP and authorize the admin using admin_users.
     */
    async verifyOtp(
        email: string,
        token: string
    ): Promise<AdminUser> {

        const normalizedEmail = email.trim().toLowerCase();
        const normalizedToken = token.trim();

        if (!normalizedEmail || !normalizedToken) {
            throw new Error('Email and OTP are required.');
        }

        const { data, error } =
            await this.supabaseService.verifyOtp(
                normalizedEmail,
                normalizedToken
            );

        if (error) throw error;

        const user = data.user;

        if (!user) {
            throw new Error('Authentication failed. Please try again.');
        }

        // Verify the authenticated user's admin record.
        const { data: admin, error: adminError } =
            await this.supabaseService.client
                .from('admin_users')
                .select('id, email, role, name, created_at, updated_at')
                .eq('id', user.id)
                .maybeSingle();

        if (adminError) {
            await this.supabaseService.signOut();
            throw adminError;
        }

        // Reject users who are authenticated but not registered admins.
        if (!admin) {
            await this.supabaseService.signOut();
            this.adminState.set(null);

            throw new Error(
                'Your account is not registered as an administrator.'
            );
        }

        this.adminState.set(admin as AdminUser);

        return admin as AdminUser;
    }

    /**
     * Restore the admin session after browser refresh.
     */
    async getCurrentAdmin(): Promise<AdminUser | null> {

        const user = await this.supabaseService.getCurrentUser();

        if (!user) {
            this.adminState.set(null);
            return null;
        }

        const { data, error } =
            await this.supabaseService.client
                .from('admin_users')
                .select('id, email, role, name, created_at, updated_at')
                .eq('id', user.id)
                .maybeSingle();

        if (error) throw error;

        if (!data) {
            await this.supabaseService.signOut();
            this.adminState.set(null);
            return null;
        }

        this.adminState.set(data as AdminUser);

        return data as AdminUser;
    }

    /**
     * Check whether a valid admin session exists.
     */
    async isAuthenticatedAdmin(): Promise<boolean> {

        try {
            const admin = await this.getCurrentAdmin();
            return !!admin;
        } catch {
            this.adminState.set(null);
            return false;
        }
    }

    /**
     * Sign out the current admin.
     */
    async logout(): Promise<void> {

        const { error } = await this.supabaseService.signOut();

        this.adminState.set(null);

        if (error) throw error;
    }
}