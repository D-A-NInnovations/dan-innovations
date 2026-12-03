
import { Routes } from '@angular/router';

import { authGuard } from './core/auth/auth-guard';
import { guestGuard } from './core/auth/guest-guard';

export const routes: Routes = [

    // PUBLIC WEBSITE
    {
        path: '',
        loadComponent: () =>
            import('./layouts/public-layout/public-layout')
                .then(m => m.PublicLayout),

        children: [

            {
                path: '',
                title: 'NAD Innovations | Home',
                loadComponent: () =>
                    import('./features/home/home')
                        .then(m => m.Home)
            },

            {
                path: 'services',
                title: 'Our Services | NAD Innovations',
                loadComponent: () =>
                    import('./features/services/services')
                        .then(m => m.Services)
            },

            {
                path: 'technologies',
                title: 'Technologies | NAD Innovations',
                loadComponent: () =>
                    import('./features/technologies/technologies')
                        .then(m => m.Technologies)
            },

            {
                path: 'portfolio',
                title: 'Our Portfolio | NAD Innovations',
                loadComponent: () =>
                    import('./features/portfolio/portfolio')
                        .then(m => m.Portfolio)
            },

            {
                path: 'contact',
                title: 'Contact Us | NAD Innovations',
                loadComponent: () =>
                    import('./features/contact/contact')
                        .then(m => m.Contact)
            },

            {
                path: 'team',
                title: 'Our Team | NAD Innovations',
                loadComponent: () =>
                    import('./features/team/team')
                        .then(m => m.Team)
            },

            {
                path: 'careers',
                title: 'Careers | NAD Innovations',
                loadComponent: () =>
                    import('./features/careers/careers')
                        .then(m => m.Careers)
            }
        ]
    },

    // ADMIN LOGIN - WITHOUT ADMIN SIDEBAR

    {
        path: 'admin/login',
        title: 'Admin Login | NAD Innovations',
        canActivate: [guestGuard],
        loadComponent: () =>
            import('./admin/login/login')
                .then(m => m.Login)
    },

    // ADMIN AUTH CALLBACK

    {
        path: 'admin/auth-callback',
        title: 'Admin Authentication | NAD Innovations',
        loadComponent: () =>
            import('./admin/auth-callback/auth-callback')
                .then(m => m.AuthCallback)
    },

    // PROTECTED ADMIN PANEL

    {
        path: 'admin',
        canActivate: [authGuard],

        loadComponent: () =>
            import('./layouts/admin-layout/admin-layout')
                .then(m => m.AdminLayout),

        children: [

            {
                path: '',
                pathMatch: 'full',
                redirectTo: 'dashboard'
            },

            {
                path: 'dashboard',
                title: 'Dashboard | NAD Innovations',
                loadComponent: () =>
                    import('./admin/dashboard/dashboard')
                        .then(m => m.Dashboard)
            },

            {
                path: 'services',
                title: 'Manage Services | NAD Innovations',
                loadComponent: () =>
                    import('./admin/services/services')
                        .then(m => m.AdminServices)
            },

            {
                path: 'technologies',
                title: 'Manage Technologies | NAD Innovations',
                loadComponent: () =>
                    import('./admin/technologies/technologies')
                        .then(m => m.AdminTechnologies)
            },

            {
                path: 'portfolio',
                title: 'Manage Portfolio | NAD Innovations',
                loadComponent: () =>
                    import('./admin/portfolio/portfolio')
                        .then(m => m.Portfolio)
            },

            {
                path: 'enquiries',
                title: 'Manage Enquiries | NAD Innovations',
                loadComponent: () =>
                    import('./admin/enquiries/enquiries')
                        .then(m => m.Enquiries)
            },

            {
                path: 'team',
                title: 'Manage Team | NAD Innovations',
                loadComponent: () =>
                    import('./admin/team/team')
                        .then(m => m.Team)
            },

            {
                path: 'careers',
                title: 'Manage Careers | NAD Innovations',
                loadComponent: () =>
                    import('./admin/careers/careers')
                        .then(m => m.Careers)
            },

            {
                path: 'settings',
                title: 'Website Settings | NAD Innovations',
                loadComponent: () =>
                    import('./admin/settings/settings')
                        .then(m => m.Settings)
            }
        ]
    },

    // INVALID ROUTES
    {
        path: '**',
        redirectTo: ''
    }
];
