<p align="center"><img src="app/chat/ui/logo.svg" width="84" alt=""></p>
<h1 align="center">SFMC Local AI</h1>
<p align="center">An open-source desktop assistant for Salesforce Marketing Cloud Engagement.<br>The AI model runs entirely on your own computer.</p>
<p align="center"><a href="https://github.com/selimsevim/sfmc-local-ai/releases">Download for Mac and Windows</a> · <a href="https://huggingface.co/SelimSevim/sfmc-local-ai">Models</a> · <a href="docs/SETUP.md">Setup guide</a> · <a href="docs/RESULTS.md">Results</a></p>

![The app answering a question about a data extension, with a made-up account](docs/images/answer.png)

SFMC Local AI combines a small, fine-tuned language model with Salesforce's Model Context Protocol (MCP) server. You ask about your Marketing Cloud account in plain language, and the app looks it up. No external AI provider, no subscription, no token fees.

> **Early version.** The model has 0.8 billion parameters and makes mistakes. Read what a form says before you approve it, and start with an account where mistakes do no harm.

## What it does

- **Answers questions** about data extensions, SQL queries, automations, journeys, emails and folders: *"Which journeys are published?"*, *"What writes to Web Leads?"*, *"How many customers are in Norway?"*
- **Creates** folders, data extensions, SQL queries and simple automations. You see a form, change what you want, and approve it with a click.
- **Deletes** those same things, only after two separate approvals. The app first shows what uses the item.
- **Keeps several connections** apart. Each has its own sign-in, conversations and mode.
- **Searches your conversations** by keyword.
- **Lets you compare** the two included models on one request, without carrying anything out.

![A form for a new data extension. Nothing is created before the click](docs/images/create.png)

| Mode | Allows |
|---|---|
| Metadata only (every new connection) | Names, fields, SQL, automations, journeys, settings. No rows, row counts or people |
| Read-only | Also rows, row counts and single people |
| Builder | Also creating (one approval) and deleting (two approvals) |

It cannot send, publish, run or schedule anything, and it cannot change rows or contacts.

## Privacy

- The model, the app and your history are on your computer. The app connects only to this computer and to Salesforce's official MCP servers. There is no telemetry.
- The desktop app saves the sign-in encrypted, with a key from the macOS Keychain or by Windows itself. Run from source, it is kept in a file in your home folder that only you can read.
- Rows and single records are shown but never saved.
- Feedback stays on your computer until you send it yourself. The feedback file leaves out answers and values, and replaces the names in your account.

The AI does not decide what is allowed. Modes, supported operations and approvals are enforced by ordinary code around the model (`live/mode.ts`, `app/core/safety.ts`, `app/core/approvals.ts`).

## Install

Both models are inside, nothing else has to be installed. Get the file for your computer from [Releases](https://github.com/selimsevim/sfmc-local-ai/releases).

1. **Mac** (Apple silicon, macOS 13.3 or later): open the `.dmg` and drag the app to Applications. The app is not signed with an Apple certificate yet, so macOS blocks the first start. Open **System Settings → Privacy & Security** and choose **Open Anyway**.
2. **Windows** (10 or 11, 64-bit Intel or AMD): open the `.exe`. It is not signed yet either, so Windows may warn you. Choose **More info**, then **Run anyway**. The Windows version is new: it passed its automatic checks with a made-up account, but has not been used with a real Salesforce sign-in yet.
3. Connect your account: [docs/SETUP.md](docs/SETUP.md). You need an installed package in Marketing Cloud.

## Run from source

Needs macOS on Apple silicon, Node 23.6 or later, Xcode command line tools and cmake.

    npm ci && (cd live && npm ci)
    npm run models             # downloads both models from Hugging Face, about 1.1 GB
    desktop/build-runner.sh    # builds the model runner, llama.cpp
    npm run demo               # the app with a made-up account
    npm start -- --account NAME

The build of the desktop app is described in [desktop/README.md](desktop/README.md).

## How it works

1. The app finds what your question names in Salesforce, and remembers it for a while. It never reads the whole account up front.
2. The model reads the question and these names, and answers with one function call, or several steps.
3. The app checks that call, turns it into real MCP calls or an approval form, and shows the result. The words around the answer are fixed: the model does not write them.

| Path | Purpose |
|---|---|
| `app/core/` | Name resolution, checks, translation to MCP calls, approvals |
| `app/chat/` | The app's server and page |
| `desktop/` | The desktop app for Mac and Windows |
| `live/` | Connection to Salesforce's MCP server, and a stand-in server for the automatic tests |
| `model/` | The functions the model can choose from |
| `evaluation/`, `benchmarks/`, `fixtures/` | The benchmark: 309 requests about a made-up company |
| `training/` | The code that made the training data and trained the models |

## Develop

    npm test
    npm run test:chat
    npm run test:live          # against the stand-in, not a real account
    npm run benchmark:verify

All data in this repository is made up. Please never put account names, IDs, addresses, credentials or customer data in an issue or a pull request.

## Feedback

Write to [selim.sevim@redpill-linpro.com](mailto:selim.sevim@redpill-linpro.com), or open an issue. Report security problems by mail, not in an issue.

## About

**Redpill Linpro CX** brings together expertise in customer experience, CRM, marketing automation and AI. As a Salesforce partner, Redpill Linpro helps organizations design, implement and integrate Salesforce solutions, building on its Nordic heritage of open-source technology and digital independence.

**The creator:** Selim, Marketing Automation Tech Lead at Redpill Linpro CX. With a background in Salesforce Marketing Cloud, marketing technology and enterprise integrations, Selim developed this project to explore a simple question: *how much of a Marketing Cloud expert's everyday work can a small, locally running AI model handle?*

Built for the Salesforce community. Powered by local AI.

## Licence

Apache 2.0. The models are fine-tuned from [Qwen3.5 0.8B](https://huggingface.co/Qwen/Qwen3.5-0.8B) (Apache 2.0). The app includes [llama.cpp](https://github.com/ggml-org/llama.cpp) (MIT), Electron (MIT) and the Inter Tight font (OFL).

An independent open-source project. Salesforce and Marketing Cloud are trademarks of Salesforce, Inc.
