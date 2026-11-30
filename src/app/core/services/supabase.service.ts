import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import {
    createClient,
    SupabaseClient,
    User,
    Session,
    AuthChangeEvent
} from '@supabase/supabase-js';

import { supabaseConfig } from '../config/supabase.config';

@Injectable({
    providedIn: 'root'
})
export class SupabaseService {

    private readonly platformId = inject(PLATFORM_ID);
    private readonly isBrowser = isPlatformBrowser(this.platformId);

    private readonly supabase: SupabaseClient;

    constructor() {
        this.supabase = createClient(
            supabaseConfig.url,
            supabaseConfig.publishableKey,
            {
                auth: {
                    persistSession: this.isBrowser,
                    autoRefreshToken: this.isBrowser,
                    detectSessionInUrl: this.isBrowser
                }
            }
        );
    }

    /**
     * Access the initialized Supabase client.
     */
    get client(): SupabaseClient {
        return this.supabase;
    }

    // AUTHENTICATION

    /**
     * Sign in using email and password.
     */
    async signIn(email: string, password: string) {
        return this.supabase.auth.signInWithPassword({
            email,
            password
        });
    }

    /**
     * Send a one-time password to an existing admin account.
     * Public sign-ups are disabled.
     */
    async sendOtp(email: string) {
        return this.supabase.auth.signInWithOtp({
            email,
            options: {
                shouldCreateUser: false
            }
        });
    }


    /**
     * Send a Magic Link to an existing account.
     */
    async sendMagicLink(
        email: string,
        redirectTo: string
    ) {
        return this.supabase.auth.signInWithOtp({
            email,
            options: {
                shouldCreateUser: false,
                emailRedirectTo: redirectTo
            }
        });
    }

    /**
     * Verify the email OTP and establish the session.
     */
    async verifyOtp(email: string, token: string) {
        return this.supabase.auth.verifyOtp({
            email,
            token,
            type: 'email'
        });
    }

    /**
     * Sign out the current user.
     */
    async signOut() {
        return this.supabase.auth.signOut();
    }

    async getCurrentUser(): Promise<User | null> {
        if (!this.isBrowser) return null;

        const { data, error } =
            await this.supabase.auth.getUser();

        if (error) throw error;

        return data.user;
    }

    async getSession(): Promise<Session | null> {
        if (!this.isBrowser) return null;

        const { data, error } =
            await this.supabase.auth.getSession();

        if (error) throw error;

        return data.session;
    }

    // DATABASE OPERATIONS

    async getAll<T>(
        table: string,
        columns = '*'
    ): Promise<T[]> {
        const { data, error } = await this.supabase
            .from(table)
            .select(columns);

        if (error) throw error;

        return (data ?? []) as T[];
    }

    async getById<T>(
        table: string,
        id: string
    ): Promise<T | null> {
        const { data, error } = await this.supabase
            .from(table)
            .select('*')
            .eq('id', id)
            .maybeSingle();

        if (error) throw error;

        return data as T | null;
    }

    async insert<T>(
        table: string,
        payload: Record<string, unknown>
    ): Promise<T> {
        const { data, error } = await this.supabase
            .from(table)
            .insert(payload)
            .select()
            .single();

        if (error) throw error;

        return data as T;
    }

    async update<T>(
        table: string,
        id: string,
        payload: Record<string, unknown>
    ): Promise<T> {
        const { data, error } = await this.supabase
            .from(table)
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        return data as T;
    }

    async delete(
        table: string,
        id: string
    ): Promise<void> {
        const { error } = await this.supabase
            .from(table)
            .delete()
            .eq('id', id);

        if (error) throw error;
    }

    // STORAGE OPERATIONS

    async uploadFile(
        bucket: string,
        file: File,
        folder = ''
    ): Promise<string> {

        if (!this.isBrowser) {
            throw new Error('File uploads are only available in the browser.');
        }

        const safeName = file.name.replace(
            /[^a-zA-Z0-9._-]/g,
            '_'
        );

        const filePath = [
            folder.replace(/^\/+|\/+$/g, ''),
            `${crypto.randomUUID()}-${safeName}`
        ].filter(Boolean).join('/');

        const { data, error } = await this.supabase.storage
            .from(bucket)
            .upload(filePath, file, {
                cacheControl: '3600',
                upsert: false
            });

        if (error) throw error;

        // Private resume bucket: return the storage path.
        if (bucket === 'resumes') {
            return data.path;
        }

        // Public image bucket: return the public URL.
        return this.getPublicUrl(bucket, data.path);
    }

    getPublicUrl(
        bucket: string,
        filePath: string
    ): string {
        const { data } = this.supabase.storage
            .from(bucket)
            .getPublicUrl(filePath);

        return data.publicUrl;
    }

    async getSignedUrl(
        bucket: string,
        filePath: string,
        expiresIn = 300
    ): Promise<string> {
        const { data, error } = await this.supabase.storage
            .from(bucket)
            .createSignedUrl(filePath, expiresIn);

        if (error) throw error;

        return data.signedUrl;
    }

    async deleteFile(
        bucket: string,
        filePath: string
    ): Promise<void> {
        const { error } = await this.supabase.storage
            .from(bucket)
            .remove([filePath]);

        if (error) throw error;
    }

    // CONNECTION VERIFICATION

    async testConnection(): Promise<boolean> {
        const { error } = await this.supabase
            .from('services')
            .select('id')
            .limit(1);

        if (error) throw error;

        return true;
    }
}