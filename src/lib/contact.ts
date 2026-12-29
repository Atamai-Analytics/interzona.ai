// The address behind "Ask for an invitation" on the public front page. Anyone can see it; the owner chose this one on 29 December 2026.
// While it is empty the button is not shown.
export const CONTACT_EMAIL: string = "dean@atamaianalytics.com";

/** Opens a new message in the visitor's own email program. Nothing is sent to, or kept by, the platform. */
export const askForInvitation = (to: string) =>
  `mailto:${to}?subject=${encodeURIComponent("Invitation to the Interzona platform")}&body=${encodeURIComponent(
    ["Hello,", "", "I would like an invitation to the Interzona Critical Minerals AI Platform.", "", "Name:", "Organisation:", "What I would like to use it for:", ""].join("\r\n"),
  )}`;
