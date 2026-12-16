import { useEffect, useState } from 'react';
import { loadCatalog, type Catalog } from '../api';

export function useCatalog() {
  const [c, setC] = useState<Catalog | null>(null);
  useEffect(() => { loadCatalog().then(setC).catch(() => {}); }, []);
  return c;
}
