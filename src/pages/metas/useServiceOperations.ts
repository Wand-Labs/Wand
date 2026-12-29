import { useEffect, useState } from 'react';
import { metaApi, type ServiceOperation } from '../../lib/metaApi';

/** What a service button can do, loaded once one is being edited. */
export function useServiceOperations(wanted: boolean): ServiceOperation[] {
  const [operations, setOperations] = useState<ServiceOperation[]>([]);
  useEffect(() => {
    if (wanted) metaApi.serviceActions().then(setOperations, () => setOperations([]));
  }, [wanted]);
  return operations;
}
