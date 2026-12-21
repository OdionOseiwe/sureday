# Sureday

**Your wages are locked before you start work. If payday is missed, you claim them yourself.**

**Live app:** https://sureday.onrender.com/ (Stellar testnet. The free server sleeps when idle, so the first visit can take about a minute.)

## What it does

Sureday is payroll with a safety net, built on Stellar.

1. An agency creates a job and locks one or more months of the worker's wages in a Soroban contract.
2. Every payday, the agency pays the worker through Sureday. The locked money isn't touched.
3. If a payday and its grace period pass without pay, the worker claims that month from the locked money. Nobody has to approve it.
4. When the job ends, the agency gets back whatever is still locked.

The worker sees all of this on a **Wage Pass**, a non-transferable card that turns green, yellow or red depending on whether their wages are safe.

## Who it's for

- **Workers placed by staffing agencies**, such as security guards, cleaners and factory staff, who are often last in line when a client pays the agency late.
- **Staffing agencies** that want to prove to workers and clients that wages are guaranteed. Any employer can use it the same way.

## On Stellar testnet

| | |
|---|---|
| Contract | [CBKVBWQ5OTFPCD7GNAKAL27TM5RT2O22AH6WNBU7CRUJMLFR4U53XHFC](https://stellar.expert/explorer/testnet/contract/CBKVBWQ5OTFPCD7GNAKAL27TM5RT2O22AH6WNBU7CRUJMLFR4U53XHFC) |
| Create a job and lock wages |[cd5accbb577ff48f4e165c622744b1cdfe2d234d47aaf3d3da2ccaa0e54e628f](https://stellar.expert/explorer/testnet/tx/cd5accbb577ff48f4e165c622744b1cdfe2d234d47aaf3d3da2ccaa0e54e628f)|
| Pay a wage |[0a7732dd14c4b58342ba1858d25e813c6acd5477245802bb35c197bdef11e327] (https://stellar.expert/explorer/testnet/tx/0a7732dd14c4b58342ba1858d25e813c6acd5477245802bb35c197bdef11e327)|
| Pay several workers at once | 
[0e803222a9d20dee1ddd8d95ef9304e6d34b129a88b19b786049059d2f917099]
(https://stellar.expert/explorer/testnet/tx/0e803222a9d20dee1ddd8d95ef9304e6d34b129a88b19b786049059d2f917099)|
| Worker claims a missed payday (fee paid by Sureday) | [2c0d752f11b0438176ab478eb8755c2d860d0cd8a40ff40527c590bae2a3365e](https://stellar.expert/explorer/testnet/tx/2c0d752f11b0438176ab478eb8755c2d860d0cd8a40ff40527c590bae2a3365e) |
| Agency gives notice, then closes the job |
[1bf807ea708c4ffbd33a7b270dd6add94a2cee23f96a53fd8a1dd151593f8bcb]
(https://stellar.expert/explorer/testnet/tx/1bf807ea708c4ffbd33a7b270dd6add94a2cee23f96a53fd8a1dd151593f8bcb)|

Wages are paid in Circle's testnet USDC (`USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`).

## How to run

You need **Node.js 22 or newer**.

### Option 1: try it without a wallet (one command)

```sh
npm install
npm run demo
```

Open http://localhost:5173.

1. Go to **For agencies**, continue as the sample agency, and create a job with **Every minute** as the payday.
2. Go to **For workers**, continue as the sample worker, and wait about 80 seconds.
3. The pass turns yellow and you can claim.

**Demo mode is simulated.** It runs the contract's rules in memory, with sample accounts and no blockchain. Use Option 2 to see it on Stellar.

### Option 2: run it on Stellar testnet

You also need the [Varial wallet](https://varialwallet.com) set to Testnet.

```sh
npm install
cp .env.example .env
```

Put the contract ID from the table above into `CONTRACT_ID` in `.env`, then run:

```sh
npm run dev
```

Open http://localhost:5173, then set up two wallets:

1. Create two Varial accounts: an agency and a worker.
2. Fund both with free test XLM at https://lab.stellar.org/account/fund.
3. Connect each account in the app and choose **Enable USDC**.
4. Get test USDC for the agency at https://faucet.circle.com (choose Stellar Testnet).
5. As the agency, create a job with a 1 USDC wage and **Every minute** as the payday. Switch to the worker to watch the pass and claim.

**To deploy your own contract instead,** install [Rust](https://rustup.rs) 1.91+ and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) 30+, then run `rustup target add wasm32v1-none` and `npm run deploy` in place of the `cp` step. It also sets up a fee account, so workers don't need any XLM.

### Environment variables

`npm run deploy` writes these to `.env`. **Never commit `.env`.**

| Name | Required | What it is |
|---|---|---|
| `CONTRACT_ID` | Yes | The deployed wage-guarantee contract |
| `TOKEN_ISSUER` | Yes | The USDC issuer, as in `.env.example` |
| `TOKEN_SYMBOL` | No | Defaults to `USDC` |
| `SPONSOR_SECRET` | No | **Secret.** Testnet account that pays workers' network fees. Without it, workers pay their own |
| `RPC_URL` | No | Defaults to `https://soroban-testnet.stellar.org` |
| `PORT` | No | Defaults to `4000` |

### Tests

```sh
cargo test           # contract rules
npm test             # API and demo rules
npm run typecheck
```

### Production build

```sh
npm ci --include=dev && npm run build
npm start            # serves the API and the built app on one port
```

## How it works

```
React app ──> Express API ──> Stellar RPC ──> wage-guarantee contract (Rust/Soroban)
    │              builds transactions; its only key pays workers' network fees
    └── Varial wallet signs them
```

| Contract function | Who | What it does |
|---|---|---|
| `create_job` | Agency | Sets the wage and paydays, and locks the cover |
| `pay` | Agency | Pays the oldest unpaid month straight to the worker |
| `pay_many` | Agency | Pays up to 10 due wages with one signature; all are paid or none |
| `claim` | Worker | Takes a missed month once the grace period ends |
| `top_up` | Agency | Locks more months |
| `give_notice` | Agency | Ends the job on the first payday at least a month away, without the worker's agreement |
| `close_job` | Either | Refunds unused cover when every month is settled, both sides agree, or notice has run out |
| `pass`, `passes`, `owner_of` | Anyone | Reads Wage Passes |

Design choices:

- **The contract has no owner or admin.** Nobody, including the people who deployed it, can move locked wages or change the rules.
- **One token, fixed at deployment,** so an agency can't lock a worthless token and still look safe.
- **Paying and recording happen in one transaction,** so the contract never relies on anyone's word that a wage was paid.
- **A job can't be closed while a wage is due,** so a worker can't be pushed into giving up money already owed. An agreement to end early lapses when the next month is paid or claimed.
- **Workers need no XLM.** The app pays to open their wallet, and pays the fee when they claim. They still sign everything themselves.
- **Agencies have a public record** at `/agency/<address>`, added up from the contract. Months nobody paid or claimed stay on it, even after a job closes.
- **The Wage Pass has no transfer function,** so nobody can pressure a worker into handing it over. Its status is worked out from the job on every read.

## What's unfinished or limited

- **Testnet only.** The contract has not been audited.
- It covers only the months that are locked.
- It only sees payments made through Sureday. If an agency pays by bank transfer or sends crypto directly, the worker can still claim that month.
- It can't tell whether someone came to work. If a worker disappears, the agency gives notice and gets the unclaimed cover back once it runs out. A worker who wasn't paid must claim before then.
- The Wage Pass is a non-transferable record inside this contract. It doesn't follow a Stellar NFT standard, so wallets won't list it.
- Wages are set and paid in USDC. Naira amounts are daily estimates from [Exchange Rate API](https://www.exchangerate-api.com), and street rates can differ.
- Wages and wallet addresses are public. Don't put names in the role field.
- The fee account's secret key sits in `.env` on the server. Anyone can ask it to open a wallet, and each one ties up a little XLM. A real launch needs limits and a properly protected key.
- An agency could build a good record by "hiring" its own wallets. The record shows payments, not identity.
- The API lists jobs by reading all of them, which suits a demo, not thousands of jobs.

## Next steps

- Let the client company lock the wages, so workers are protected even if the agency fails.
- Reminders before payday, and naira payouts to bank accounts.
- An index of contract events, so the app scales past a few hundred jobs.

## Licence

MIT
