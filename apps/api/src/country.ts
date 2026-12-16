// País da pessoa para a tabela de preços: DDI do celular confirmado; se não houver, o país da conexão
// informado pelo Cloudflare (cabeçalho CF-IPCountry); se não, o país padrão do painel.
const DDI: [string, string][] = [
  ['+351', 'PT'], ['+598', 'UY'], ['+595', 'PY'], ['+591', 'BO'], ['+593', 'EC'], ['+502', 'GT'], ['+506', 'CR'], ['+507', 'PA'],
  ['+55', 'BR'], ['+54', 'AR'], ['+56', 'CL'], ['+57', 'CO'], ['+51', 'PE'], ['+58', 'VE'], ['+52', 'MX'], ['+34', 'ES'],
  ['+44', 'GB'], ['+49', 'DE'], ['+33', 'FR'], ['+39', 'IT'], ['+31', 'NL'], ['+41', 'CH'], ['+43', 'AT'], ['+32', 'BE'],
  ['+81', 'JP'], ['+82', 'KR'], ['+86', 'CN'], ['+91', 'IN'], ['+61', 'AU'], ['+64', 'NZ'], ['+27', 'ZA'],
  ['+1', 'US'],
];
export function countryFor(phone: string | null | undefined, headers?: Record<string, unknown>): string | null {
  if (phone) for (const [code, cc] of DDI) if (phone.startsWith(code)) return cc;
  const h = headers?.['cf-ipcountry'];
  if (typeof h === 'string' && /^[A-Z]{2}$/.test(h) && h !== 'XX' && h !== 'T1') return h;
  return null;
}
