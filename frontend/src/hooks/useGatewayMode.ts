import { useQuery } from '@tanstack/react-query';
import { paymentApi } from '@/services/api/endpoints';

/**
 * True when payments go through DOKU. Only a local/dev API with PAYMENT_PROVIDER=manual answers false, so DOKU is
 * assumed until the API says otherwise.
 */
export function useGatewayMode() {
  const { data } = useQuery({ queryKey: ['payment-mode'], queryFn: () => paymentApi.quote(10_000), staleTime: Infinity });
  return data?.gateway_enabled ?? true;
}
