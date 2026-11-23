export function normalizeEmailForDeduplication(email: string): string {
  const [localPart, ...domainParts] = email.trim().split('@');
  if (!localPart || domainParts.length !== 1 || !domainParts[0]) {
    throw new Error('A single email address is required for normalization.');
  }

  const domain = domainParts[0].toLowerCase();
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    const username = localPart.split('+', 1)[0].replaceAll('.', '').toLowerCase();
    return `${username}@gmail.com`;
  }

  return `${localPart}@${domain}`;
}
