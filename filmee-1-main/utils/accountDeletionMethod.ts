/** Password accounts retain password confirmation even if another provider exists. */
export function isGoogleOnlyAccount(account: { providerData?: readonly { providerId: string }[] } | null): boolean {
  const providers = account?.providerData ?? [];
  return providers.some(provider => provider.providerId === 'google.com')
    && !providers.some(provider => provider.providerId === 'password');
}
