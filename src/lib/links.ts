const q = encodeURIComponent;
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const KARACHI_QUICK_SEARCHES = ['SAP Business One', 'SAP B1 Support', 'ERP Consultant', 'Oracle EBS', 'Business Analyst'];

export function searchLinks(keywords: string, city: string) {
  const place = city ? `${city}, Pakistan` : 'Pakistan';
  return [
    { name: 'LinkedIn Jobs', url: `https://www.linkedin.com/jobs/search/?keywords=${q(keywords)}&location=${q(place)}` },
    { name: 'Indeed Pakistan', url: `https://pk.indeed.com/jobs?q=${q(keywords)}&l=${q(city)}` },
    { name: 'Rozee.pk', url: `https://www.google.com/search?q=${q(`site:rozee.pk ${keywords} ${city} jobs`)}` },
    { name: 'Mustakbil', url: `https://www.google.com/search?q=${q(`site:mustakbil.com ${slug(keywords).replace(/-/g, ' ')} ${city} jobs`)}` },
    { name: 'BrightSpyre', url: `https://www.google.com/search?q=${q(`site:brightspyre.com ${keywords} ${city}`)}` },
    { name: 'Company careers', url: `https://www.google.com/search?q=${q(`"${keywords}" ${place} careers apply`)}` },
  ];
}
