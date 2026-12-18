// One origin is shared by the API allowlist and both OAuth return URLs.
// Reject accidental paths and wildcard domains instead of normalizing them away.
export function validateConfig(webOrigin: unknown, domainPrefix: unknown) {
  const origin = typeof webOrigin === 'string' && URL.canParse(webOrigin) ? new URL(webOrigin) : null;
  if (!origin || origin.protocol !== 'https:' || origin.origin !== webOrigin ||
      origin.port || !origin.hostname.includes('.') ||
      !origin.hostname.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      !/[a-z]$/.test(origin.hostname)) {
    throw new Error('Set -c webOrigin=https://your-static-host.example (a single HTTPS origin, no slash, port or path).');
  }
  if (typeof domainPrefix !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domainPrefix) ||
      /amazon|aws|cognito/.test(domainPrefix)) {
    throw new Error('Set -c domainPrefix=unique-santa-name (1–63 lowercase alphanumerics or internal hyphens; no amazon/aws/cognito).');
  }
  return { webOrigin: origin.origin, domainPrefix, callback: origin.origin + '/exchange/' };
}
