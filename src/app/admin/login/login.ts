import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../core/auth/auth';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {

  email = '';

  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly currentYear = new Date().getFullYear();

  constructor(
    private readonly authService: AuthService
  ) { }

  async sendMagicLink(): Promise<void> {

    this.errorMessage.set('');
    this.successMessage.set('');

    const normalizedEmail = this.email.trim().toLowerCase();

    if (!normalizedEmail) {
      this.errorMessage.set('Please enter your email address.');
      return;
    }

    this.loading.set(true);

    try {

      const redirectTo =
        `${window.location.origin}/admin/auth-callback`;

      await this.authService.sendMagicLink(
        normalizedEmail,
        redirectTo
      );

      this.successMessage.set(
        'Magic Link sent successfully. Please check your inbox and click the sign-in link.'
      );

    } catch (error: unknown) {

      this.errorMessage.set(
        error instanceof Error
          ? error.message
          : 'Unable to send the sign-in link.'
      );

    } finally {

      this.loading.set(false);

    }
  }
}