import { Component, signal } from '@angular/core';

import {
  RouterLink,
  RouterLinkActive
} from '@angular/router';

@Component({
  selector: 'app-navbar',

  imports: [
    RouterLink,
    RouterLinkActive,
  ],

  templateUrl: './navbar.html',
  styleUrl: './navbar.scss'
})
export class Navbar {

  menuOpen = signal(false);

  toggleMenu(): void {
    this.menuOpen.update(value => !value);
  }

  closeMenu(): void {
    this.menuOpen.set(false);
  }
}