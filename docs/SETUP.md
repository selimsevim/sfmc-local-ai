# Connect your Marketing Cloud account

You need a user who may create an installed package, and permission to connect the account.

## 1. Create an installed package

In Marketing Cloud: **Setup → Apps → Installed Packages → New**. Add an **API Integration** component of type **Public App**. If a redirect address is asked for, enter `https://salesforce.com` for now. Give it only what you need:

| Scope | Used for |
|---|---|
| Data > Data Extensions > Read | Data extensions, fields, rows |
| Automation > Automations > Read | Automations, SQL queries |
| Automation > Journeys > Read | Journeys |
| Assets > Documents and Images > Read | Content Builder |
| Contacts > List and Subscribers > Read | Subscription status |

To create and delete from the app, add **Write** for Data Extensions, Automations, and Documents and Images. Do not add Execute, Send, or Write for contacts and subscribers: the app never needs them.

## 2. Add the connection

1. Start the app and choose a name for the connection.
2. Paste the **MCP address** of the package. Only Salesforce's official servers are accepted. Treat this address as private.
3. If you want the connection to accept one business unit only, enter its ID (MID).
4. The app shows a **redirect address**. Save it in the installed package, exactly as shown.
5. Choose **Sign in to Salesforce**. Your password is typed on Salesforce's page and never reaches the app.

Every new connection starts in **Metadata only**. You can change the mode in the list of connections.

What you can see is limited by three things together: the package, your Salesforce user and the mode.

## When something does not work

- **Emails or templates are missing:** your Salesforce user may have no permission for Content Builder.
- **You changed the scopes of the package:** sign in again. An old sign-in keeps the old permissions.
- **"This is another business unit":** you were signed in to a different one in Marketing Cloud. Change there, then sign in again.

## Disconnect

Remove the connection in the app, and delete the installed package in Marketing Cloud.
