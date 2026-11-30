import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '../../core/auth/auth';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [],
  templateUrl: './auth-callback.html',
  styleUrl: './auth-callback.scss'
})
export class AuthCallback implements OnInit {

  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(true);
  readonly errorMessage = signal('');

  async ngOnInit(): Promise<void> {

    try {
      const admin = await this.authService.getCurrentAdmin();

      if (!admin) {
        throw new Error(
          'This account is not registered as an administrator.'
        );
      }

      await this.router.navigateByUrl('/admin/dashboard');

    } catch (error: unknown) {

      this.errorMessage.set(
        error instanceof Error
          ? error.message
          : 'Unable to verify your account.'
      );

      this.loading.set(false);
    }
  }
}