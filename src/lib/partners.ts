// Partner co-branding: a guest whose invitation was created by a partner's inviter sign-in sees "In collaboration with <partner>" with the
// partner's logo in the app header. Only that partner's invitees see it; the platform stays Interzona's (decided 29 Nov 2026: no
// site-wide partner logo). Keyed by the invitation's createdBy (the inviter name, INVITER_NAME in the environment).

export type Partner = { name: string; logo: string; logoWidth: number; logoHeight: number };

const PARTNERS: Record<string, Partner> = {
  Guy: { name: "Krixos Critical Minerals", logo: "/partners/krixos-critical-minerals.png", logoWidth: 711, logoHeight: 96 },
};

export function partnerFor(createdBy: string | undefined | null): Partner | null {
  return createdBy ? PARTNERS[createdBy] ?? null : null;
}
