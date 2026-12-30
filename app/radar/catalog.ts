import editions from './editions.json';
import { createRadarCatalog } from './edition-catalog';

// The homepage, historical page and PDF all use this same validated archive.
export const radarCatalog = createRadarCatalog(editions);
