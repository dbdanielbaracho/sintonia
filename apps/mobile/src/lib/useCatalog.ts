import { useEffect, useState } from 'react';
import { loadCatalog, type Catalog } from './api';

// Catálogo e configurações do app (definidos no painel admin).
export function useCatalog() {
  const [c, setC] = useState<Catalog | null>(null);
  useEffect(() => { loadCatalog().then(setC).catch(() => {}); }, []);
  return c;
}
