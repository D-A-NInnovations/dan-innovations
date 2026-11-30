import { inject } from '@angular/core';
import {
  CanActivateFn,
  Router
} from '@angular/router';

import { AuthService } from './auth';

export const authGuard: CanActivateFn = async (_route, state) => {

  const authService = inject(AuthService);
  const router = inject(Router);

  const authorized =
    await authService.isAuthenticatedAdmin();

  if (authorized) {
    return true;
  }

  return router.createUrlTree(['/admin/login'], {
    queryParams: {
      returnUrl: state.url
    }
  });
};