import { inject } from '@angular/core';
import {
    CanActivateFn,
    Router
} from '@angular/router';

import { AuthService } from './auth';

export const guestGuard: CanActivateFn = async () => {

    const authService = inject(AuthService);
    const router = inject(Router);

    const isAuthenticated =
        await authService.isAuthenticatedAdmin();

    if (isAuthenticated) {
        return router.createUrlTree(['/admin/dashboard']);
    }

    return true;
};