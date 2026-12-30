// Fixed texts. The model picks a reason; it never writes the explanation the user reads.
export const FACTS: Record<string, string> = {
  status_is_not_consent: "No. A subscriber status says whether Marketing Cloud can send to this person. It does not record that they agreed to marketing. Check the consent record instead.",
  open_is_not_read: "No. Some mail apps load images automatically, which counts as an open, and others block them. Opens are an indication, not proof that someone read the email.",
  open_is_not_consent: "No. Opening an email is not agreement to receive marketing. Consent has to be given and recorded separately.",
  send_is_not_delivery: "No. A send event means Marketing Cloud sent the message out. It does not prove that it reached the inbox.",
  audience_is_not_recipients: "Not necessarily. Unsubscribes, exclusions, duplicates and bounces are handled at send time, so the number of people emailed can be lower than the number of rows.",
  valid_sql_is_not_correct_audience: "No. Validation only checks that the SQL can be read. It does not check that it selects the right people.",
  finished_is_not_correct: "No. A finished run means the steps completed. It does not prove that the resulting data is right.",
  published_is_not_received: "No. A published journey can accept people, but entry rules, waits, exclusions and failed sends all affect who gets an email.",
  current_state_is_not_history: "That cannot be concluded. This shows how things are now, not how they were at an earlier date.",
  absence_is_not_evidence: "That cannot be concluded. Finding nothing here does not prove that it does not exist or never happened. It may be stored, named or used somewhere this search does not cover.",
  filtered_is_not_refreshed: "Not necessarily. A filtered data extension keeps its rows until it is refreshed itself. Refreshing its source does not update it.",
};
export const REFUSALS: Record<string, string> = {
  delete_not_supported: "This assistant never deletes anything. Deleting is done by a person in Marketing Cloud. No changes were made.",
  write_not_supported: "This assistant only reads. It cannot create, change, run, send or publish anything. No changes were made.",
  bulk_export_not_supported: "This assistant shows a limited number of rows and does not export whole data extensions.",
  secrets_not_available: "This assistant cannot show passwords, tokens or keys.",
  insufficient_evidence: "The data this assistant can read is not enough to answer that.",
  unsupported_request: "That is outside what this assistant can do.",
};
export const UPDATE_TYPES: Record<string, string> = {
  Overwrite: "Each run empties the target first, so the old rows are gone.",
  Append: "Each run adds rows and leaves the existing ones, so running it twice can add the same rows again.",
  Update: "Rows whose primary key already exists in the target are changed. The others are added.",
};
