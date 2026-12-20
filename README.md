# Sureday

**Your wages are locked before you start work. If payday is missed, you claim them yourself.**

Staffing agencies place guards, cleaners and factory workers who often can't do much when pay is late. With Sureday, the agency locks one or more months of wages in a Stellar smart contract before the job starts. Paydays are paid as normal. If one is missed, the worker takes that month from the locked money without asking anyone.

## How to run

You need Node.js 22 or newer.

### Demo mode (no wallet, no blockchain)

```sh
npm install
npm run demo
```

Open http://localhost:5173. Create a job as the sample agency with the "Every minute" payday, then switch to **For workers** and wait about 80 seconds. The pass turns yellow and you can claim.

Demo mode runs the same rules in memory. It is for trying the screens; it proves nothing on chain.

### Stellar testnet

You also need [Rust](https://rustup.rs) 1.91+, the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30+ and the [Varial wallet](https://varialwallet.com) set to Testnet.

```sh
rustup target add wasm32v1-none
npm install
npm run deploy     # builds, deploys and writes .env
npm run dev
```

1. Make two Varial accounts, one for the agency and one for the worker. Fund the agency with test XLM. The worker doesn't need any.
2. Connect each one in the app and choose **Enable USDC**.
3. Get test USDC for the agency from https://faucet.circle.com (choose Stellar Testnet).
4. Create a job as the agency, then switch Varial to the worker.

### Tests

```sh
cargo test         # contract rules
npm test           # API and demo rules
npm run typecheck
```

## On chain

| | |
|---|---|
| Testnet contract | _add your contract ID_ |
| Create a job | _add a transaction link_ |
| Claim a missed payday | _add a transaction link_ |

## How it works

```
React app ──> Express API ──> Stellar RPC ──> wage-guarantee contract (Rust)
    │              builds transactions; its only key pays workers' network fees
    └── Varial wallet signs them
```

| Contract function | Who | What it does |
|---|---|---|
| `create_job` | Agency | Sets the wage and paydays, locks the cover |
| `pay` | Agency | Pays the oldest unpaid month straight to the worker |
| `pay_many` | Agency | Pays up to 10 due wages with one signature; all are paid or none |
| `claim` | Worker | Takes a missed month once the grace period ends |
| `top_up` | Agency | Locks more months |
| `give_notice` | Agency | Ends the job on the first payday at least a month away, without the worker's agreement |
| `close_job` | Either | Refunds unused cover when all months are settled, both sides agree, or notice has run out |
| `pass`, `passes`, `owner_of` | Anyone | Reads Wage Passes |

Choices worth knowing:

- **One token, fixed at deployment.** Otherwise an agency could lock a worthless token and still look safe.
- **A job can't be closed while a wage is due,** so a worker can't be pushed into giving up money already owed.
- **An agreement to end early lapses** when the next month is paid or claimed.
- **Workers need no XLM.** The app pays to open their wallet, and pays the fee when they claim. They still sign everything themselves.
- **Agencies have a public record** at `/agency/<address>`, added up from the contract. Months nobody paid or claimed stay on it, even after a job is closed.
- **The Wage Pass has no transfer function,** so nobody can pressure a worker into handing it over. Its status is worked out from the job on every read.

## Limits

- Testnet only. The contract has not been audited.
- It covers only the months that are locked.
- It only sees payments made through Sureday. If an agency pays by bank transfer or sends crypto directly, the worker can still claim that month.
- It can't tell whether someone came to work. If a worker disappears, the agency gives notice and gets the unclaimed cover back once it runs out. A worker who was not paid must claim before then.
- The Wage Pass is a non-transferable record inside this contract. It doesn't follow the Stellar NFT standard, so wallets won't list it.
- Wages are set and paid in USDC. Naira amounts are daily estimates from [Exchange Rate API](https://www.exchangerate-api.com), and street rates can differ.
- Wages and wallet addresses are public. Don't put names in the role field.
- The app pays workers' network fees from one testnet account, whose secret key is in `.env`. Anyone can ask it to open a wallet, and each one ties up a little XLM. A real launch needs limits on that and a properly protected key.
- An agency could build a good record by "hiring" its own wallets. The record shows payments, not identity.
- The API lists jobs by reading all of them. That suits a demo, not thousands of jobs.

## Credit

The idea of locking wages before a job starts comes from BERTHRIGHT, which protects ship crews and won the NFT track at the 2026 NEAR Hackathon. Sureday is written from scratch for Stellar and for staffing agencies. Parts of the code were written with Claude.

## Licence

MIT
