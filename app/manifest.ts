import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Marques Consultoria Estratégica',
    short_name: 'Marques Consultoria',
    description: 'Consultoria em gestão, finanças, operações, suprimentos e logística para pequenas e médias empresas.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0C1220',
    theme_color: '#0C1220',
    orientation: 'portrait-primary',
    categories: ['business', 'productivity'],
    icons: [
      {
        src: '/icons/marques-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any'
      },
      {
        src: '/icons/marques-maskable.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'maskable'
      }
    ]
  };
}
