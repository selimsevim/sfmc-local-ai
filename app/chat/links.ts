// Every address the app may open in the browser or the mail program, besides Salesforce's own sign-in page. The page only names one; the address comes from here.
export const FEEDBACK_MAIL = "selim.sevim@redpill-linpro.com";
export const LINKS: Record<string, string> = {
  mail: `mailto:${FEEDBACK_MAIL}?subject=${encodeURIComponent("SFMC Local AI: feedback")}`,
  redpill: "https://www.redpill-linpro.com/en/solutions/customer-experience",
  github: "https://github.com/selimsevim/sfmc-local-ai",
  huggingface: "https://huggingface.co/SelimSevim/sfmc-local-ai",
};
