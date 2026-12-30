# To verify against a live account

The mock server makes an assumption on each of these. None has been checked.

| Question | Why it matters |
|---|---|
| Does a row filter `EmailConsent eq 'false'` or `neq 'true'` return rows where the value is empty? | "Customers **without** email consent" is deliberately **not in the test set** until this is known |
| Does the data extension response say whether it is standard, filtered, synchronized or shared? | "Can this DE receive new records?" depends on it |
| Where does an automation response give the last run's ID, and are earlier runs available? | `runs` currently means the most recent run only |
| Are run times returned in server time (UTC-6) or UTC? | Questions about "before 6 a.m. my time" |
| With a status filter, does the journeys call look at every version or only the newest? | Live journeys with a newer draft |
| Does a schedule stay visible while the automation is paused? | "Is it scheduled?" |
| Do date filters without a time compare against midnight? | Month boundaries |
