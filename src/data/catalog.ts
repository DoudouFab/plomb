import { CatalogItem, Diameter, OutletPoint, TubeFinish } from '../types/plumbing';

export const DP_BASE = 'https://discount-plomberie.com';

export function dpSearchUrl(query: string): string {
  return `${DP_BASE}/recherche?controller=search&s=${encodeURIComponent(query)}`;
}

/**
 * Base de références structurée autour du catalogue Discount-Plomberie.
 * Les prix marqués "Indicatif" sont des estimations TTC issues des gammes relevées
 * sur discount-plomberie.com ; chaque prix, référence et lien est modifiable
 * directement dans l'onglet Catalogue (sauvegardé localement).
 */
export const DEFAULT_CATALOG: CatalogItem[] = [
  // === TUBES MULTICOUCHES — NU ===
  {
    id: 'tube-nu-16-25',
    sku: 'DP-MC-NU16-25',
    label: 'Tube multicouche nu Ø16 — couronne 25 m',
    category: 'tube',
    diameter: '16',
    finish: 'nu',
    coilLength: 25,
    priceTtc: 27.3,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 16 couronne 25m'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'tube-nu-16-50',
    sku: 'DP-MC-NU16-50',
    label: 'Tube multicouche nu Ø16 — couronne 50 m',
    category: 'tube',
    diameter: '16',
    finish: 'nu',
    coilLength: 50,
    priceTtc: 49.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 16 couronne 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-16-100',
    sku: 'DP-MC-NU16-100',
    label: 'Tube multicouche nu Ø16 — couronne 100 m',
    category: 'tube',
    diameter: '16',
    finish: 'nu',
    coilLength: 100,
    priceTtc: 88.8,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 16 couronne 100m'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'tube-nu-20-25',
    sku: 'DP-MC-NU20-25',
    label: 'Tube multicouche nu Ø20 — couronne 25 m',
    category: 'tube',
    diameter: '20',
    finish: 'nu',
    coilLength: 25,
    priceTtc: 39.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 20 couronne 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-20-50',
    sku: 'DP-MC-NU20-50',
    label: 'Tube multicouche nu Ø20 — couronne 50 m',
    category: 'tube',
    diameter: '20',
    finish: 'nu',
    coilLength: 50,
    priceTtc: 74.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 20 couronne 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-20-100',
    sku: 'DP-MC-NU20-100',
    label: 'Tube multicouche nu Ø20 — couronne 100 m',
    category: 'tube',
    diameter: '20',
    finish: 'nu',
    coilLength: 100,
    priceTtc: 139.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 20 couronne 100m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-26-25',
    sku: 'DP-MC-NU26-25',
    label: 'Tube multicouche nu Ø26 — couronne 25 m',
    category: 'tube',
    diameter: '26',
    finish: 'nu',
    coilLength: 25,
    priceTtc: 64.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 26 couronne 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-26-50',
    sku: 'DP-MC-NU26-50',
    label: 'Tube multicouche nu Ø26 — couronne 50 m',
    category: 'tube',
    diameter: '26',
    finish: 'nu',
    coilLength: 50,
    priceTtc: 124.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 26 couronne 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-nu-32-50',
    sku: 'DP-MC-NU32-50',
    label: 'Tube multicouche nu Ø32 — couronne 50 m',
    category: 'tube',
    diameter: '32',
    finish: 'nu',
    coilLength: 50,
    priceTtc: 199.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche nu 32 couronne 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === TUBES MULTICOUCHES — GAINÉ ===
  {
    id: 'tube-gaine-16-25',
    sku: 'DP-MC-G16-25',
    label: 'Tube multicouche gainé Ø16 — couronne 25 m',
    category: 'tube',
    diameter: '16',
    finish: 'gaine',
    coilLength: 25,
    priceTtc: 34.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 16 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-16-50',
    sku: 'DP-MC-G16-50',
    label: 'Tube multicouche gainé Ø16 — couronne 50 m',
    category: 'tube',
    diameter: '16',
    finish: 'gaine',
    coilLength: 50,
    priceTtc: 64.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 16 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-16-100',
    sku: 'DP-MC-G16-100',
    label: 'Tube multicouche gainé Ø16 — couronne 100 m',
    category: 'tube',
    diameter: '16',
    finish: 'gaine',
    coilLength: 100,
    priceTtc: 118.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 16 100m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-20-25',
    sku: 'DP-MC-G20-25',
    label: 'Tube multicouche gainé Ø20 — couronne 25 m',
    category: 'tube',
    diameter: '20',
    finish: 'gaine',
    coilLength: 25,
    priceTtc: 49.9,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 20 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-20-50',
    sku: 'DP-MC-G20-50',
    label: 'Tube multicouche gainé Ø20 — couronne 50 m',
    category: 'tube',
    diameter: '20',
    finish: 'gaine',
    coilLength: 50,
    priceTtc: 92.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 20 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-26-25',
    sku: 'DP-MC-G26-25',
    label: 'Tube multicouche gainé Ø26 — couronne 25 m',
    category: 'tube',
    diameter: '26',
    finish: 'gaine',
    coilLength: 25,
    priceTtc: 79.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 26 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-26-50',
    sku: 'DP-MC-G26-50',
    label: 'Tube multicouche gainé Ø26 — couronne 50 m',
    category: 'tube',
    diameter: '26',
    finish: 'gaine',
    coilLength: 50,
    priceTtc: 149.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 26 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-gaine-32-50',
    sku: 'DP-MC-G32-50',
    label: 'Tube multicouche gainé Ø32 — couronne 50 m',
    category: 'tube',
    diameter: '32',
    finish: 'gaine',
    coilLength: 50,
    priceTtc: 235.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche gaine 32 50m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === TUBES MULTICOUCHES — ISOLÉ ===
  {
    id: 'tube-isole-16-25',
    sku: 'DP-MC-I16-25',
    label: 'Tube multicouche isolé Ø16 — couronne 25 m',
    category: 'tube',
    diameter: '16',
    finish: 'isole',
    coilLength: 25,
    priceTtc: 49.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche isole 16 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-isole-20-25',
    sku: 'DP-MC-I20-25',
    label: 'Tube multicouche isolé Ø20 — couronne 25 m',
    category: 'tube',
    diameter: '20',
    finish: 'isole',
    coilLength: 25,
    priceTtc: 64.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche isole 20 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-isole-26-25',
    sku: 'DP-MC-I26-25',
    label: 'Tube multicouche isolé Ø26 — couronne 25 m',
    category: 'tube',
    diameter: '26',
    finish: 'isole',
    coilLength: 25,
    priceTtc: 96.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche isole 26 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'tube-isole-32-25',
    sku: 'DP-MC-I32-25',
    label: 'Tube multicouche isolé Ø32 — couronne 25 m',
    category: 'tube',
    diameter: '32',
    finish: 'isole',
    coilLength: 25,
    priceTtc: 138.0,
    unit: 'couronne',
    url: dpSearchUrl('tube multicouche isole 32 25m'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === COUDES ÉGAUX & RÉDUITS À SERTIR (TH) ===
  {
    id: 'coude-egal-16',
    sku: 'DP-CE-16',
    label: 'Coude égal à sertir TH Ø16',
    category: 'coude',
    diameter: '16',
    dimensions: '16',
    priceTtc: 3.15,
    unit: 'pc',
    url: dpSearchUrl('coude egal multicouche sertir 16'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'coude-egal-20',
    sku: 'DP-CE-20',
    label: 'Coude égal à sertir TH Ø20',
    category: 'coude',
    diameter: '20',
    dimensions: '20',
    priceTtc: 4.1,
    unit: 'pc',
    url: dpSearchUrl('coude egal multicouche sertir 20'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'coude-egal-26',
    sku: 'DP-CE-26',
    label: 'Coude égal à sertir TH Ø26',
    category: 'coude',
    diameter: '26',
    dimensions: '26',
    priceTtc: 7.2,
    unit: 'pc',
    url: dpSearchUrl('coude egal multicouche sertir 26'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'coude-egal-32',
    sku: 'DP-CE-32',
    label: 'Coude égal à sertir TH Ø32',
    category: 'coude',
    diameter: '32',
    dimensions: '32',
    priceTtc: 12.5,
    unit: 'pc',
    url: dpSearchUrl('coude egal multicouche sertir 32'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'coude-red-20-16',
    sku: 'DP-CR-2016',
    label: 'Coude réduit à sertir TH 20×16',
    category: 'coude',
    diameter: '20',
    dimensions: '20×16',
    priceTtc: 6.24,
    unit: 'pc',
    url: dpSearchUrl('coude reduit multicouche sertir 20 16'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'coude-red-26-20',
    sku: 'DP-CR-2620',
    label: 'Coude réduit à sertir TH 26×20',
    category: 'coude',
    diameter: '26',
    dimensions: '26×20',
    priceTtc: 8.9,
    unit: 'pc',
    url: dpSearchUrl('coude reduit multicouche sertir 26 20'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'coude-red-26-16',
    sku: 'DP-CR-2616',
    label: 'Coude réduit à sertir TH 26×16',
    category: 'coude',
    diameter: '26',
    dimensions: '26×16',
    priceTtc: 8.6,
    unit: 'pc',
    url: dpSearchUrl('coude reduit multicouche sertir 26 16'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === TÉS ÉGAUX & RÉDUITS À SERTIR (TH) ===
  {
    id: 'te-egal-16',
    sku: 'DP-TE-16',
    label: 'Té égal à sertir TH Ø16',
    category: 'te',
    diameter: '16',
    dimensions: '16×16×16',
    priceTtc: 4.4,
    unit: 'pc',
    url: dpSearchUrl('te egal multicouche sertir 16'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'te-egal-20',
    sku: 'DP-TE-20',
    label: 'Té égal à sertir TH Ø20',
    category: 'te',
    diameter: '20',
    dimensions: '20×20×20',
    priceTtc: 5.8,
    unit: 'pc',
    url: dpSearchUrl('te egal multicouche sertir 20'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'te-egal-26',
    sku: 'DP-TE-26',
    label: 'Té égal à sertir TH Ø26',
    category: 'te',
    diameter: '26',
    dimensions: '26×26×26',
    priceTtc: 10.2,
    unit: 'pc',
    url: dpSearchUrl('te egal multicouche sertir 26'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'te-egal-32',
    sku: 'DP-TE-32',
    label: 'Té égal à sertir TH Ø32',
    category: 'te',
    diameter: '32',
    dimensions: '32×32×32',
    priceTtc: 17.9,
    unit: 'pc',
    url: dpSearchUrl('te egal multicouche sertir 32'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'te-red-20-16-20',
    sku: 'DP-TR-201620',
    label: 'Té réduit à sertir TH 20×16×20',
    category: 'te',
    diameter: '20',
    dimensions: '20×16×20',
    priceTtc: 5.48,
    unit: 'pc',
    url: dpSearchUrl('te reduit multicouche sertir 20 16 20'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'te-red-26-20-26',
    sku: 'DP-TR-262026',
    label: 'Té réduit à sertir TH 26×20×26',
    category: 'te',
    diameter: '26',
    dimensions: '26×20×26',
    priceTtc: 9.8,
    unit: 'pc',
    url: dpSearchUrl('te reduit multicouche sertir 26 20 26'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'te-red-26-16-26',
    sku: 'DP-TR-261626',
    label: 'Té réduit à sertir TH 26×16×26',
    category: 'te',
    diameter: '26',
    dimensions: '26×16×26',
    priceTtc: 9.4,
    unit: 'pc',
    url: dpSearchUrl('te reduit multicouche sertir 26 16 26'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === COLLECTEURS / NOURRICES LAITON À VANNES ===
  {
    id: 'col-2v-20',
    sku: 'DP-COL-2V-34',
    label: 'Collecteur laiton à vannes 2 voies MF 3/4" (20×27) — départs 1/2"',
    category: 'collecteur',
    diameter: '20',
    ways: 2,
    priceTtc: 14.9,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 2 voies 3/4'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'col-3v-20',
    sku: 'DP-COL-3V-34',
    label: 'Collecteur laiton à vannes 3 voies MF 3/4" (20×27) — départs 1/2"',
    category: 'collecteur',
    diameter: '20',
    ways: 3,
    priceTtc: 21.5,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 3 voies 3/4'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'col-4v-20',
    sku: 'DP-COL-4V-34',
    label: 'Collecteur laiton à vannes 4 voies MF 3/4" (20×27) — départs 1/2"',
    category: 'collecteur',
    diameter: '20',
    ways: 4,
    priceTtc: 27.9,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 4 voies 3/4'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'col-3v-26',
    sku: 'DP-COL-3V-1',
    label: 'Collecteur laiton à vannes 3 voies MF 1" (26×34) — départs 1/2"',
    category: 'collecteur',
    diameter: '26',
    ways: 3,
    priceTtc: 28.9,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 3 voies 1 pouce'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'col-4v-26',
    sku: 'DP-COL-4V-1',
    label: 'Collecteur laiton à vannes 4 voies MF 1" (26×34) — départs 1/2"',
    category: 'collecteur',
    diameter: '26',
    ways: 4,
    priceTtc: 36.5,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 4 voies 1 pouce'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'col-5v-26',
    sku: 'DP-COL-5V-1',
    label: 'Collecteur laiton à vannes 5 voies MF 1" (26×34) — départs 1/2"',
    category: 'collecteur',
    diameter: '26',
    ways: 5,
    priceTtc: 44.9,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 5 voies 1 pouce'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'col-6v-26',
    sku: 'DP-COL-6V-1',
    label: 'Collecteur laiton à vannes 6 voies MF 1" (26×34) — départs 1/2"',
    category: 'collecteur',
    diameter: '26',
    ways: 6,
    priceTtc: 52.9,
    unit: 'pc',
    url: dpSearchUrl('collecteur laiton vanne 6 voies 1 pouce'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === VANNES ===
  {
    id: 'vanne-mf-20',
    sku: 'DP-VA-MF20',
    label: 'Vanne d’arrêt 1/4 tour laiton MF 3/4" (20×27)',
    category: 'vanne',
    diameter: '20',
    priceTtc: 6.87,
    unit: 'pc',
    url: dpSearchUrl('vanne arret laiton mf 1/4 tour'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'vanne-mf-26',
    sku: 'DP-VA-MF26',
    label: 'Vanne d’arrêt 1/4 tour laiton MF 1" (26×34)',
    category: 'vanne',
    diameter: '26',
    priceTtc: 10.9,
    unit: 'pc',
    url: dpSearchUrl('vanne arret laiton mf 26x34'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'vanne-sertir-16',
    sku: 'DP-VA-TH16',
    label: 'Vanne d’arrêt multicouche à sertir TH Ø16',
    category: 'vanne',
    diameter: '16',
    priceTtc: 9.9,
    unit: 'pc',
    url: dpSearchUrl('vanne multicouche a sertir 16'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === RACCORDS COMPLÉMENTAIRES ===
  {
    id: 'rac-ecrou-16-1521',
    sku: 'DP-RET-161521',
    label: 'Raccord multicouche à sertir écrou tournant Ø16 — 1/2" (15×21)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 2.71,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 16'),
    sourceNote: 'Indicatif TTC (Discount-Plomberie)',
  },
  {
    id: 'rac-ecrou-20-2027',
    sku: 'DP-RET-202027',
    label: 'Raccord multicouche à sertir écrou tournant Ø20 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '20',
    priceTtc: 3.9,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 20'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-ecrou-26-2634',
    sku: 'DP-RET-262634',
    label: 'Raccord multicouche à sertir écrou tournant Ø26 — 1" (26×34)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 6.4,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 26'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'bouchon-34',
    sku: 'DP-BOU-34',
    label: 'Bouchon laiton femelle 3/4" (20×27) avec joint',
    category: 'raccord',
    diameter: '20',
    priceTtc: 2.1,
    unit: 'pc',
    url: dpSearchUrl('bouchon laiton 3/4'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'bouchon-1',
    sku: 'DP-BOU-1',
    label: 'Bouchon laiton femelle 1" (26×34) avec joint',
    category: 'raccord',
    diameter: '26',
    priceTtc: 2.9,
    unit: 'pc',
    url: dpSearchUrl('bouchon laiton 1 pouce'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },

  // === RACCORDS TERMINAUX, APPLIQUES, SORTIES DE CLOISON & TRANSITIONS ===
  {
    id: 'rac-male-16-1217',
    sku: 'DP-RM-161217',
    label: 'Raccord multicouche à sertir mâle Ø16 — 3/8" (12×17)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 2.65,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 16 12x17'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-ecrou-16-1217',
    sku: 'DP-RET-161217',
    label: 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/8" (12×17)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 2.85,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 16 12x17'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-16-1521',
    sku: 'DP-RM-161521',
    label: 'Raccord multicouche à sertir mâle Ø16 — 1/2" (15×21)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 2.75,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 16 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-fem-16-1521',
    sku: 'DP-RF-161521',
    label: 'Raccord multicouche à sertir femelle fixe Ø16 — 1/2" (15×21)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 2.9,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir femelle 16 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-16-2027',
    sku: 'DP-RM-162027',
    label: 'Raccord multicouche à sertir mâle Ø16 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 3.4,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 16 20x27'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-ecrou-16-2027',
    sku: 'DP-RET-162027',
    label: 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 3.6,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 16 20x27'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-20-1521',
    sku: 'DP-RM-201521',
    label: 'Raccord multicouche à sertir mâle Ø20 — 1/2" (15×21)',
    category: 'raccord',
    diameter: '20',
    priceTtc: 3.3,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 20 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-ecrou-20-1521',
    sku: 'DP-RET-201521',
    label: 'Raccord multicouche à sertir écrou tournant F Ø20 — 1/2" (15×21)',
    category: 'raccord',
    diameter: '20',
    priceTtc: 3.5,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 20 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-20-2027',
    sku: 'DP-RM-202027',
    label: 'Raccord multicouche à sertir mâle Ø20 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '20',
    priceTtc: 3.8,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 20 20x27'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-26-2027',
    sku: 'DP-RM-262027',
    label: 'Raccord multicouche à sertir mâle Ø26 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 5.5,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 26 20x27'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-ecrou-26-2027',
    sku: 'DP-RET-262027',
    label: 'Raccord multicouche à sertir écrou tournant F Ø26 — 3/4" (20×27)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 5.9,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir ecrou tournant 26 20x27'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-male-26-2634',
    sku: 'DP-RM-262634',
    label: 'Raccord multicouche à sertir mâle Ø26 — 1" (26×34)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 6.1,
    unit: 'pc',
    url: dpSearchUrl('raccord multicouche sertir male 26 26x34'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'applique-16-f1521',
    sku: 'DP-APP-161521',
    label: 'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 6.5,
    unit: 'pc',
    url: dpSearchUrl('coude applique mural multicouche sertir 16 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'applique-20-f1521',
    sku: 'DP-APP-201521',
    label: 'Coude applique mural à sertir F Ø20 — 1/2" (15×21) (encastré)',
    category: 'raccord',
    diameter: '20',
    priceTtc: 7.9,
    unit: 'pc',
    url: dpSearchUrl('coude applique mural multicouche sertir 20 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'applique-double-16-1521',
    sku: 'DP-APPD-161521',
    label: 'Kit robinetterie encastré double entraxe 150 mm Ø16 F 1/2"',
    category: 'raccord',
    diameter: '16',
    priceTtc: 19.9,
    unit: 'pc',
    url: dpSearchUrl('kit robinetterie encastre double multicouche 16 150mm'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'sortie-cloison-16-f1521',
    sku: 'DP-SCL-161521',
    label: 'Sortie de cloison creuse (Placo) à sertir Ø16 — F 1/2" (15×21)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 12.9,
    unit: 'pc',
    url: dpSearchUrl('sortie de cloison multicouche sertir 16 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'sortie-cloison-16-m1217',
    sku: 'DP-SCL-161217',
    label: 'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 13.5,
    unit: 'pc',
    url: dpSearchUrl('sortie de cloison multicouche 16 12x17'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-sol-16-f1521',
    sku: 'DP-RSOL-161521',
    label: 'Coude sortie de sol avec rosace Ø16 — F 1/2" (15×21)',
    category: 'raccord',
    diameter: '16',
    priceTtc: 14.9,
    unit: 'pc',
    url: dpSearchUrl('sortie de sol multicouche 16 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-cuivre-16',
    sku: 'DP-TCU-16',
    label: 'Raccord transition cuivre → multicouche à sertir Ø16',
    category: 'raccord',
    diameter: '16',
    priceTtc: 5.9,
    unit: 'pc',
    url: dpSearchUrl('raccord transition cuivre multicouche 16'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-pe-25-26',
    sku: 'DP-TPE-2526',
    label: 'Raccord compression laiton PE Ø25 — F 3/4" (20×27)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 9.5,
    unit: 'pc',
    url: dpSearchUrl('raccord compression laiton PE 25'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rac-pe-32-26',
    sku: 'DP-TPE-3226',
    label: 'Raccord compression laiton PE Ø32 — F 1" (26×34)',
    category: 'raccord',
    diameter: '26',
    priceTtc: 12.9,
    unit: 'pc',
    url: dpSearchUrl('raccord compression laiton PE 32'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rob-wc-1217',
    sku: 'DP-ROB-WC',
    label: 'Robinet d’arrêt WC équerre M/M 3/8" (12×17)',
    category: 'vanne',
    diameter: '16',
    priceTtc: 5.9,
    unit: 'pc',
    url: dpSearchUrl('robinet arret wc equerre 3/8'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rob-mal-2027',
    sku: 'DP-ROB-MAL',
    label: 'Robinet machine à laver / L-V mâle 3/4" (20×27)',
    category: 'vanne',
    diameter: '16',
    priceTtc: 7.9,
    unit: 'pc',
    url: dpSearchUrl('robinet machine a laver 3/4'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rob-ext-1521',
    sku: 'DP-ROB-EXT',
    label: 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"',
    category: 'vanne',
    diameter: '16',
    priceTtc: 11.9,
    unit: 'pc',
    url: dpSearchUrl('robinet puisage exterieur 15x21'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rob-schell-1217',
    sku: 'DP-SCHELL-1217',
    label: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 3/8" (12×17)',
    category: 'vanne',
    diameter: '16',
    priceTtc: 6.9,
    unit: 'pc',
    url: dpSearchUrl('robinet arret schell equerre 1/2 3/8'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
  {
    id: 'rob-schell-1521',
    sku: 'DP-SCHELL-1521',
    label: 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)',
    category: 'vanne',
    diameter: '16',
    priceTtc: 7.2,
    unit: 'pc',
    url: dpSearchUrl('robinet arret schell equerre 1/2 1/2'),
    sourceNote: 'Estimation TTC à vérifier sur site',
  },
];

export const CATEGORY_LABELS: Record<CatalogItem['category'], string> = {
  tube: 'Tubes multicouches',
  coude: 'Coudes à sertir',
  te: 'Tés à sertir',
  collecteur: 'Collecteurs / Nourrices',
  vanne: 'Vannes d’arrêt',
  raccord: 'Raccords & bouchons',
};

export interface CoilPlan {
  item: CatalogItem;
  coilsCount: number;
  totalMetersProvided: number;
  leftoverMeters: number;
  summaryText: string;
}

/**
 * Calcule le nombre de couronnes à acheter pour couvrir `neededMeters`
 * selon le diamètre, la finition (nu / gainé / isolé) et la préférence de longueur.
 */
export function computeCoilPlan(
  catalog: CatalogItem[],
  diameter: Diameter,
  finish: TubeFinish,
  neededMeters: number,
  preference: 'auto' | '25' | '50' | '100'
): CoilPlan | null {
  const candidates = catalog
    .filter(
      (c) =>
        c.category === 'tube' &&
        c.diameter === diameter &&
        c.finish === finish &&
        c.coilLength &&
        c.coilLength > 0
    )
    .sort((a, b) => (a.coilLength || 0) - (b.coilLength || 0));

  const pool =
    candidates.length > 0
      ? candidates
      : catalog
          .filter((c) => c.category === 'tube' && c.diameter === diameter && c.coilLength)
          .sort((a, b) => (a.coilLength || 0) - (b.coilLength || 0));

  if (pool.length === 0) return null;

  let chosen: CatalogItem = pool[0];
  if (preference !== 'auto') {
    const target = Number(preference);
    chosen =
      pool.find((c) => c.coilLength === target) ||
      pool.reduce((best, cur) =>
        Math.abs((cur.coilLength || 0) - target) < Math.abs((best.coilLength || 0) - target)
          ? cur
          : best
      );
  } else {
    // Pick the coil option with the lowest total price covering neededMeters
    let bestCost = Infinity;
    for (const c of pool) {
      const len = c.coilLength || 25;
      const qty = Math.max(1, Math.ceil(neededMeters / len));
      const cost = qty * c.priceTtc;
      if (cost < bestCost) {
        bestCost = cost;
        chosen = c;
      }
    }
  }

  const len = chosen.coilLength || 25;
  const coilsCount = Math.max(1, Math.ceil(neededMeters / len));
  const totalMetersProvided = coilsCount * len;
  const leftoverMeters = Math.round((totalMetersProvided - neededMeters) * 100) / 100;

  return {
    item: chosen,
    coilsCount,
    totalMetersProvided,
    leftoverMeters,
    summaryText: `${coilsCount} × ${len} m (${totalMetersProvided} m fournis, chute ${leftoverMeters} m)`,
  };
}

export function normalizeDims(s: string): string {
  return s.toLowerCase().replace(/\s+/g, '').replace(/[-x*]/g, '×');
}

export function matchCatalogItem(
  catalog: CatalogItem[],
  params: {
    category: CatalogItem['category'];
    diameter?: Diameter;
    dimensions?: string;
    ways?: number;
    finish?: TubeFinish;
    overrideId?: string;
  }
): CatalogItem | undefined {
  if (params.overrideId) {
    const found = catalog.find((c) => c.id === params.overrideId);
    if (found) return found;
  }

  if (params.category === 'collecteur') {
    const exact = catalog.find(
      (c) =>
        c.category === 'collecteur' &&
        c.ways === params.ways &&
        c.diameter === params.diameter
    );
    if (exact) return exact;
    return catalog.find(
      (c) => c.category === 'collecteur' && c.ways === params.ways
    );
  }

  if (params.category === 'coude' || params.category === 'te') {
    if (params.dimensions) {
      const norm = normalizeDims(params.dimensions);
      const exactDim = catalog.find(
        (c) =>
          c.category === params.category &&
          c.dimensions &&
          normalizeDims(c.dimensions) === norm
      );
      if (exactDim) return exactDim;
    }
    return catalog.find(
      (c) => c.category === params.category && c.diameter === params.diameter
    );
  }

  if (params.category === 'vanne') {
    return (
      catalog.find((c) => c.category === 'vanne' && c.diameter === '20') ||
      catalog.find((c) => c.category === 'vanne')
    );
  }

  return catalog.find((c) => c.category === params.category);
}

export function loadCatalog(storageKey: string): CatalogItem[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as CatalogItem[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const existingIds = new Set(parsed.map((item) => item.id));
        const missingDefaults = DEFAULT_CATALOG.filter((item) => !existingIds.has(item.id));
        return missingDefaults.length > 0 ? [...parsed, ...missingDefaults] : parsed;
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_CATALOG;
}

export function saveCatalog(storageKey: string, items: CatalogItem[]): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export interface AdapterSuggestion {
  label: string;
  catalogId?: string;
  qty: number;
  reason: string;
}

/**
 * Suggère le raccord multicouche à sertir adapté selon le raccord présent
 * côté appareil / entrée d'alimentation, le diamètre et le type de pose.
 */
export function suggestAdapterForOutlet(
  outlet: Pick<OutletPoint, 'diameter' | 'mounting' | 'presentType' | 'kind' | 'water'>,
  catalog: CatalogItem[]
): { recommended: AdapterSuggestion; alternatives: AdapterSuggestion[] } {
  const { diameter: d, mounting, presentType, water } = outlet;
  const qty = water === 'fc' ? 2 : 1;

  const findLabel = (id: string, fallback: string) => {
    const it = catalog.find((c) => c.id === id);
    return it ? it.label : fallback;
  };

  const make = (id: string | undefined, fallback: string, reason: string): AdapterSuggestion => ({
    label: id ? findLabel(id, fallback) : fallback,
    catalogId: id && catalog.some((c) => c.id === id) ? id : undefined,
    qty,
    reason,
  });

  // 1. Encastré / Cloison creuse / Sortie de sol / Extérieur override smart defaults
  if (mounting === 'encastre') {
    const mainId = d === '20' ? 'applique-20-f1521' : 'applique-16-f1521';
    return {
      recommended: make(
        mainId,
        `Coude applique mural à sertir F Ø${d} — 1/2" (15×21) (encastré)`,
        'Pose encastrée dans mur plein'
      ),
      alternatives: [
        make('applique-double-16-1521', 'Kit robinetterie encastré double entraxe 150 mm Ø16 F 1/2"', 'Mitigeur douche / bain'),
        make('sortie-cloison-16-f1521', 'Sortie de cloison creuse (Placo) Ø16 — F 1/2" (15×21)', 'Boîtier fixation rapide'),
        make(d === '20' ? 'rac-male-20-1521' : 'rac-male-16-1521', `Raccord mâle à sertir Ø${d} — 1/2"`, 'Si raccord présent femelle'),
      ],
    };
  }

  if (mounting === 'cloison_creuse') {
    if (presentType === 'flexible_38' || presentType === 'f_12_17') {
      return {
        recommended: make(
          'sortie-cloison-16-m1217',
          'Sortie de cloison creuse (Placo) à sertir Ø16 — M 3/8" (12×17)',
          'Cloison creuse + flexible 3/8"'
        ),
        alternatives: [
          make('sortie-cloison-16-f1521', 'Sortie de cloison creuse (Placo) Ø16 — F 1/2" (15×21)', 'Avec robinet équerre 1/2"'),
          make('rac-male-16-1217', 'Raccord multicouche à sertir mâle Ø16 — 3/8" (12×17)', 'Sortie directe apparente'),
        ],
      };
    }
    return {
      recommended: make(
        'sortie-cloison-16-f1521',
        'Sortie de cloison creuse (Placo) à sertir Ø16 — F 1/2" (15×21)',
        'Fixation sur plaque de plâtre'
      ),
      alternatives: [
        make('sortie-cloison-16-m1217', 'Sortie de cloison creuse (Placo) Ø16 — M 3/8" (12×17)', 'Pour flexible 3/8" direct'),
        make('applique-double-16-1521', 'Kit robinetterie encastré double entraxe 150 mm Ø16 F 1/2"', 'Mitigeur entraxe 150 mm'),
        make('applique-16-f1521', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21)', 'Avec platine standard'),
      ],
    };
  }

  if (mounting === 'sol') {
    return {
      recommended: make(
        'rac-sol-16-f1521',
        'Coude sortie de sol avec rosace Ø16 — F 1/2" (15×21)',
        'Sortie de sol apparente'
      ),
      alternatives: [
        make('rac-male-16-1521', 'Raccord multicouche à sertir mâle Ø16 — 1/2"', 'Raccord droit'),
        make('rac-ecrou-16-1521', 'Raccord multicouche à sertir écrou tournant F Ø16 — 1/2"', 'Écrou tournant'),
      ],
    };
  }

  if (mounting === 'exterieur') {
    return {
      recommended: make(
        'applique-16-f1521',
        'Coude applique mural à sertir F Ø16 — 1/2" (15×21) (encastré)',
        'Platine façade pour robinet extérieur'
      ),
      alternatives: [
        make('rob-ext-1521', 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"', 'Robinet extérieur complet'),
        make('sortie-cloison-16-f1521', 'Sortie de cloison creuse Ø16 — F 1/2" (15×21)', 'Traversée de doublage'),
        make('rac-male-16-1521', 'Raccord multicouche à sertir mâle Ø16 — 1/2"', 'Raccord simple'),
      ],
    };
  }

  // 2. Apparent matching opposite thread / material
  switch (presentType) {
    case 'm_12_17':
      return {
        recommended: make('rac-ecrou-16-1217', 'Raccord multicouche à sertir écrou tournant F Ø16 — 3/8" (12×17)', 'Opposé au mâle 3/8"'),
        alternatives: [
          make('rob-wc-1217', 'Robinet d’arrêt WC équerre M/M 3/8" (12×17)', 'Si vanne WC manquante'),
          make('rac-male-16-1217', 'Raccord multicouche à sertir mâle Ø16 — 3/8"', 'Si flexible à visser'),
        ],
      };
    case 'f_12_17':
    case 'flexible_38':
      return {
        recommended: make('rac-male-16-1217', 'Raccord multicouche à sertir mâle Ø16 — 3/8" (12×17)', 'Compatible écrou / femelle 3/8"'),
        alternatives: [
          make('sortie-cloison-16-m1217', 'Sortie de cloison creuse Ø16 — M 3/8" (12×17)', 'Fixation propre sous évier / lavabo'),
          make('rob-wc-1217', 'Robinet d’arrêt WC équerre M/M 3/8" (12×17)', 'Robinet d’arrêt intégré'),
        ],
      };
    case 'm_15_21':
      return {
        recommended: make(
          d === '20' ? 'rac-ecrou-20-1521' : 'rac-ecrou-16-1521',
          `Raccord multicouche à sertir écrou tournant F Ø${d} — 1/2" (15×21)`,
          'Opposé au mâle 1/2"'
        ),
        alternatives: [
          make('rac-fem-16-1521', 'Raccord multicouche à sertir femelle fixe Ø16 — 1/2" (15×21)', 'Version femelle fixe'),
          make('applique-16-f1521', 'Coude applique mural à sertir F Ø16 — 1/2" (15×21)', 'Version coude mural'),
        ],
      };
    case 'f_15_21':
    case 'flexible_12':
      return {
        recommended: make(
          d === '20' ? 'rac-male-20-1521' : 'rac-male-16-1521',
          `Raccord multicouche à sertir mâle Ø${d} — 1/2" (15×21)`,
          'Opposé au femelle / flexible 1/2"'
        ),
        alternatives: [
          make('rac-ecrou-16-1521', 'Raccord multicouche à sertir écrou tournant F Ø16 — 1/2"', 'Écrou tournant'),
          make('sortie-cloison-16-f1521', 'Sortie de cloison creuse Ø16 — F 1/2" (15×21)', 'Fixation murale'),
        ],
      };
    case 'm_20_27':
      return {
        recommended: make(
          d === '26' ? 'rac-ecrou-26-2027' : d === '16' ? 'rac-ecrou-16-2027' : 'rac-ecrou-20-2027',
          `Raccord multicouche à sertir écrou tournant F Ø${d} — 3/4" (20×27)`,
          'Opposé au mâle 3/4"'
        ),
        alternatives: [
          make('rob-mal-2027', 'Robinet machine à laver / L-V mâle 3/4" (20×27)', 'Robinet MAL / L-V'),
          make('rac-male-20-2027', 'Raccord multicouche à sertir mâle Ø20 — 3/4"', 'Version mâle'),
        ],
      };
    case 'f_20_27':
      return {
        recommended: make(
          d === '26' ? 'rac-male-26-2027' : d === '16' ? 'rac-male-16-2027' : 'rac-male-20-2027',
          `Raccord multicouche à sertir mâle Ø${d} — 3/4" (20×27)`,
          'Opposé au femelle 3/4"'
        ),
        alternatives: [
          make('rac-ecrou-20-2027', 'Raccord multicouche à sertir écrou tournant F Ø20 — 3/4"', 'Écrou tournant'),
          make('vanne-mf-20', 'Vanne d’arrêt 1/4 tour laiton MF 3/4" (20×27)', 'Avec vanne d’arrêt'),
        ],
      };
    case 'm_26_34':
      return {
        recommended: make(
          'rac-ecrou-26-2634',
          'Raccord multicouche à sertir écrou tournant F Ø26 — 1" (26×34)',
          'Opposé au mâle 1" (compteur / pompe)'
        ),
        alternatives: [
          make('vanne-mf-26', 'Vanne d’arrêt 1/4 tour laiton MF 1" (26×34)', 'Avec vanne 1"'),
          make('rac-male-26-2634', 'Raccord multicouche à sertir mâle Ø26 — 1" (26×34)', 'Version mâle'),
        ],
      };
    case 'f_26_34':
      return {
        recommended: make(
          'rac-male-26-2634',
          'Raccord multicouche à sertir mâle Ø26 — 1" (26×34)',
          'Opposé au femelle 1"'
        ),
        alternatives: [
          make('rac-ecrou-26-2634', 'Raccord multicouche à sertir écrou tournant F Ø26 — 1"', 'Écrou tournant'),
        ],
      };
    case 'cuivre_12':
    case 'cuivre_14':
    case 'cuivre_16':
      return {
        recommended: make('rac-cuivre-16', 'Raccord transition cuivre → multicouche à sertir Ø16', 'Transition cuivre vers multicouche'),
        alternatives: [
          make('rac-male-16-1521', 'Raccord multicouche à sertir mâle Ø16 — 1/2" (15×21)', 'Si raccord laiton vissé existant'),
        ],
      };
    case 'pe_25':
      return {
        recommended: make('rac-pe-25-26', 'Raccord compression laiton PE Ø25 — F 3/4" (20×27)', 'Transition PEHD Ø25'),
        alternatives: [
          make('rac-male-26-2027', 'Raccord multicouche à sertir mâle Ø26 — 3/4" (20×27)', 'Coupler après raccord PE'),
        ],
      };
    case 'pe_32':
      return {
        recommended: make('rac-pe-32-26', 'Raccord compression laiton PE Ø32 — F 1" (26×34)', 'Transition PEHD Ø32'),
        alternatives: [
          make('rac-male-26-2634', 'Raccord multicouche à sertir mâle Ø26 — 1" (26×34)', 'Coupler après raccord PE'),
        ],
      };
    default:
      return {
        recommended: make(
          d === '26' ? 'rac-ecrou-26-2634' : d === '20' ? 'rac-ecrou-20-2027' : 'rac-ecrou-16-1521',
          `Raccord multicouche à sertir Ø${d} adapté`,
          'Raccord standard à préciser'
        ),
        alternatives: [
          make('rac-male-16-1521', 'Raccord multicouche à sertir mâle Ø16 — 1/2" (15×21)', 'Option mâle'),
          make('bouchon-34', 'Bouchon laiton femelle 3/4" (20×27) avec joint', 'Bouchon d’attente'),
        ],
      };
  }
}

export interface SchellValveSuggestion {
  catalogId: string;
  label: string;
  qty: number;
  alreadyIncluded: boolean;
}

/**
 * Détermine de façon uniforme la petite vanne / robinet d'arrêt type Schell à prévoir
 * pour un appareil selon son nom, son filetage présent, sa pose et son diamètre.
 */
export function getSchellValveForOutlet(
  outlet: Pick<
    OutletPoint,
    'name' | 'mounting' | 'presentType' | 'diameter' | 'water' | 'adapterCatalogId' | 'presentCatalogId' | 'adapterLabel' | 'presentLabel'
  >,
  catalog: CatalogItem[]
): SchellValveSuggestion {
  const n = (outlet.name || '').toLowerCase();
  let catalogId = 'rob-schell-1521';
  let fallback = 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 1/2" (15×21)';

  if (/\b(lave[- ]?vaisselle|l-v|lave[- ]?linge|machine à laver|\bmal\b)\b/i.test(n)) {
    catalogId = 'rob-mal-2027';
    fallback = 'Robinet machine à laver / L-V mâle 3/4" (20×27)';
  } else if (/\bwc\b|chasse/i.test(n) || outlet.presentType === 'm_12_17') {
    catalogId = 'rob-wc-1217';
    fallback = 'Robinet d’arrêt WC équerre M/M 3/8" (12×17)';
  } else if (outlet.mounting === 'exterieur' || /robinet ext|puisage|arrosage/i.test(n)) {
    catalogId = 'rob-ext-1521';
    fallback = 'Robinet de puisage extérieur 1/2" (15×21) + nez 3/4"';
  } else if (outlet.presentType === 'flexible_38' || outlet.presentType === 'f_12_17') {
    catalogId = 'rob-schell-1217';
    fallback = 'Robinet d’arrêt Schell équerre chromé M 1/2" → M 3/8" (12×17)';
  } else if (outlet.diameter === '26' || outlet.diameter === '32' || outlet.presentType === 'm_26_34' || outlet.presentType === 'f_26_34') {
    catalogId = 'vanne-mf-26';
    fallback = 'Vanne d’arrêt laiton 1/4 tour M/F 1" (26×34)';
  } else if (outlet.diameter === '20' || outlet.presentType === 'm_20_27' || outlet.presentType === 'f_20_27') {
    catalogId = 'vanne-mf-20';
    fallback = 'Vanne d’arrêt laiton 1/4 tour M/F 3/4" (20×27)';
  }

  const item = catalog.find((c) => c.id === catalogId);
  const label = item ? item.label : fallback;
  const qty = outlet.water === 'fc' ? 2 : 1;

  const alreadyIncluded =
    outlet.adapterCatalogId === catalogId ||
    outlet.presentCatalogId === catalogId ||
    (outlet.adapterLabel || '').toLowerCase() === label.toLowerCase() ||
    (outlet.presentLabel || '').toLowerCase() === label.toLowerCase();

  return { catalogId, label, qty, alreadyIncluded };
}

