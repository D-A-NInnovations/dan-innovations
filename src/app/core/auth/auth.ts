import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';

import { SupabaseService } from '../services/supabase.service';
import { AdminUser } from '../models/admin-user';

@Injectable({
    providedIn: 'root'
})
export class AuthService {

    private readonly adminState = signal<AdminUser | null>(null);

    readonly currentAdmin = this.adminState.asReadonly();

    readonly authLoading = signal(false);

    constructor(
        private readonly supabaseService: SupabaseService,
        private readonly router: Router
    ) {
        // Listen for Supabase authentication changes.
        this.supabaseService.client.auth.onAuthStateChange(
            (event) => {
                if (event === 'SIGNED_OUT') {
                    this.adminState.set(null);

                    // Redirect protected admin pages to login.
                    if (
                        this.router.url.startsWith('/admin') &&
                        !this.router.url.startsWith('/admin/login')
                    ) {
                        void this.router.navigateByUrl('/admin/login');
                    }
                }
            }
        );
    }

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

        if (error) {
            throw error;
        }
    }

    /**
     * Send a Magic Link to an existing account.
     */
    async sendMagicLink(
        email: string,
        redirectTo: string
    ): Promise<void> {

        const normalizedEmail = email.trim().toLowerCase();

        if (!normalizedEmail) {
            throw new Error('Please enter your email address.');
        }

        const { error } = await this.supabaseService.sendMagicLink(
            normalizedEmail,
            redirectTo
        );

        if (error) {
            throw error;
        }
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

        if (error) {
            throw error;
        }

        const user = data.user;

        if (!user) {
            throw new Error(
                'Authentication failed. Please try again.'
            );
        }

        // Check whether this authenticated user is an admin.
        const { data: admin, error: adminError } =
            await this.supabaseService.client
                .from('admin_users')
                .select('id, email, role, name, created_at, updated_at')
                .eq('id', user.id)
                .maybeSingle();

        if (adminError) {
            await this.supabaseService.signOut();
            this.adminState.set(null);
            throw adminError;
        }

        // Reject authenticated users who are not registered admins.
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
     * Restore and verify the admin session after browser refresh.
     */
    async getCurrentAdmin(): Promise<AdminUser | null> {

        this.authLoading.set(true);

        try {
            // Check for an existing persisted session.
            const session = await this.supabaseService.getSession();

            if (!session) {
                this.adminState.set(null);
                return null;
            }

            // Verify the current user with Supabase Auth.
            const user = await this.supabaseService.getCurrentUser();

            if (!user) {
                this.adminState.set(null);
                return null;
            }

            // Verify the user's admin record.
            const { data, error } =
                await this.supabaseService.client
                    .from('admin_users')
                    .select('id, email, role, name, created_at, updated_at')
                    .eq('id', user.id)
                    .maybeSingle();

            if (error) {
                console.error(
                    'Admin verification failed:',
                    error.message
                );

                throw error;
            }

            // No admin record means access must be denied.
            if (!data) {
                await this.supabaseService.signOut();
                this.adminState.set(null);
                return null;
            }

            this.adminState.set(data as AdminUser);

            return data as AdminUser;

        } catch (error) {
            console.error(
                'Session restoration failed:',
                error
            );

            this.adminState.set(null);

            return null;

        } finally {
            this.authLoading.set(false);
        }
    }

    /**
     * Check whether a valid admin session exists.
     */
    async isAuthenticatedAdmin(): Promise<boolean> {

        const admin = await this.getCurrentAdmin();

        return !!admin;
    }

    /**
     * Sign out the current admin.
     */
    async logout(): Promise<void> {

        const { error } = await this.supabaseService.signOut();

        this.adminState.set(null);

        if (error) {
            throw error;
        }

        // Explicit redirect after successful logout.
        if (!this.router.url.startsWith('/admin/login')) {
            await this.router.navigateByUrl('/admin/login');
        }
    }
}