import { Component, input } from '@angular/core';

@Component({
  selector: 'app-section-title',
  standalone: true,
  templateUrl: './section-title.html',
  styleUrl: './section-title.scss'
})
export class SectionTitle {
  eyebrow = input('OUR EXPERTISE');
  title = input.required<string>();
  highlight = input('');
  description = input('');
}