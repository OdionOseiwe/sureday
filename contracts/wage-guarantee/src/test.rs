extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    IntoVal,
};

const START: u64 = 1_000_000;
const PERIOD: u64 = 60;
const GRACE: u64 = 20;
const WAGE: i128 = 50_0000000; // 50 USDC, 7 decimals
const FUNDS: i128 = 20 * WAGE;

struct Setup {
    env: Env,
    contract: WageGuaranteeClient<'static>,
    token: TokenClient<'static>,
    agency: Address,
    worker: Address,
}

impl Setup {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);
        let issuer = Address::generate(&env);
        let asset = env.register_stellar_asset_contract_v2(issuer).address();
        let agency = Address::generate(&env);
        let worker = Address::generate(&env);
        StellarAssetClient::new(&env, &asset).mint(&agency, &FUNDS);
        let id = env.register(WageGuarantee, (asset.clone(),));
        Setup {
            contract: WageGuaranteeClient::new(&env, &id),
            token: TokenClient::new(&env, &asset),
            env,
            agency,
            worker,
        }
    }

    fn role(&self) -> String {
        String::from_str(&self.env, "Security guard")
    }

    fn job(&self, total: u32, cover: u32) -> u64 {
        self.contract.create_job(
            &self.agency,
            &self.worker,
            &self.role(),
            &WAGE,
            &(START + PERIOD),
            &PERIOD,
            &GRACE,
            &total,
            &cover,
        )
    }

    /// Payday of month `n`, counting from 1.
    fn payday(&self, n: u64) -> u64 {
        START + PERIOD * n
    }

    fn at(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }

    fn status(&self, id: u64) -> PassStatus {
        self.contract.pass(&id).status
    }

    fn balances(&self) -> (i128, i128, i128) {
        (
            self.token.balance(&self.agency),
            self.token.balance(&self.worker),
            self.token.balance(&self.contract.address),
        )
    }
}

#[test]
fn creating_a_job_locks_the_cover() {
    let s = Setup::new();
    let id = s.job(6, 2);
    assert_eq!(id, 1);
    assert_eq!(s.balances(), (FUNDS - 2 * WAGE, 0, 2 * WAGE));
    let pass = s.contract.pass(&id);
    assert_eq!(pass.status, PassStatus::Protected);
    assert_eq!(pass.months_covered, 2);
    assert_eq!(pass.next_payday, s.payday(1));
    assert_eq!(pass.claim_after, s.payday(1) + GRACE);
    assert_eq!(s.contract.owner_of(&id), s.worker);
}

#[test]
fn paying_goes_to_the_worker_and_leaves_the_cover_alone() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.at(s.payday(1));
    assert_eq!(s.status(id), PassStatus::PaydayDue);
    s.contract.pay(&id);
    assert_eq!(s.balances(), (FUNDS - 3 * WAGE, WAGE, 2 * WAGE));
    assert_eq!(s.contract.job(&id).paid_on_time, 1);
    assert_eq!(s.status(id), PassStatus::Protected);
}

#[test]
fn payment_is_late_only_after_the_grace_period() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.at(s.payday(1) + GRACE);
    s.contract.pay(&id);
    s.at(s.payday(2) + GRACE + 1);
    s.contract.pay(&id);
    let job = s.contract.job(&id);
    assert_eq!((job.paid_on_time, job.paid_late), (1, 1));
}

#[test]
fn worker_claims_a_missed_payday() {
    let s = Setup::new();
    let id = s.job(6, 2);

    s.at(s.payday(1) + GRACE); // last second of grace
    assert_eq!(s.contract.try_claim(&id), Err(Ok(Error::TooEarly)));

    s.at(s.payday(1) + GRACE + 1);
    assert_eq!(s.status(id), PassStatus::Claimable);
    s.contract.claim(&id);
    assert_eq!(s.balances(), (FUNDS - 2 * WAGE, WAGE, WAGE));
    assert_eq!(s.status(id), PassStatus::LowCover);
}

#[test]
fn a_month_cannot_be_claimed_twice_or_claimed_after_payment() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.at(s.payday(1) + GRACE + 1);
    s.contract.claim(&id);
    assert_eq!(s.contract.try_claim(&id), Err(Ok(Error::TooEarly)));

    s.at(s.payday(2));
    s.contract.pay(&id);
    s.at(s.payday(2) + GRACE + 1);
    assert_eq!(s.contract.try_claim(&id), Err(Ok(Error::TooEarly)));
}

#[test]
fn several_missed_months_are_claimed_until_the_cover_runs_out() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.at(s.payday(3) + GRACE + 1);
    s.contract.claim(&id);
    s.contract.claim(&id);
    assert_eq!(s.contract.try_claim(&id), Err(Ok(Error::NoCoverLeft)));
    assert_eq!(s.status(id), PassStatus::Unprotected);
    assert_eq!(s.token.balance(&s.worker), 2 * WAGE);
}

#[test]
fn topping_up_restores_cover_but_never_beyond_the_months_left() {
    let s = Setup::new();
    let id = s.job(3, 2);
    s.at(s.payday(1) + GRACE + 1);
    s.contract.claim(&id);
    assert_eq!(s.contract.try_top_up(&id, &2), Err(Ok(Error::InvalidCover)));
    assert_eq!(s.contract.try_top_up(&id, &0), Err(Ok(Error::InvalidCover)));
    assert_eq!(
        s.contract.try_top_up(&id, &u32::MAX),
        Err(Ok(Error::InvalidCover))
    );
    s.contract.top_up(&id, &1);
    assert_eq!(s.contract.pass(&id).months_covered, 2);
    assert_eq!(s.status(id), PassStatus::Protected);
}

#[test]
fn finished_job_refunds_the_agency_without_the_worker() {
    let s = Setup::new();
    let id = s.job(2, 2);
    s.contract.pay(&id); // paying early is allowed
    s.contract.pay(&id);
    assert_eq!(s.contract.try_pay(&id), Err(Ok(Error::NothingOwed)));
    s.at(s.payday(9));
    assert_eq!(s.contract.try_claim(&id), Err(Ok(Error::NothingOwed)));
    assert!(s.contract.close_job(&id, &s.agency));
    assert_eq!(s.balances(), (FUNDS - 2 * WAGE, 2 * WAGE, 0));
    assert_eq!(s.status(id), PassStatus::Completed);
    assert_eq!(s.contract.try_pay(&id), Err(Ok(Error::JobClosed)));
}

#[test]
fn ending_early_needs_both_sides() {
    let s = Setup::new();
    let id = s.job(6, 2);
    assert!(!s.contract.close_job(&id, &s.agency));
    assert_eq!(s.token.balance(&s.contract.address), 2 * WAGE);
    assert!(s.contract.close_job(&id, &s.worker));
    assert_eq!(s.balances(), (FUNDS, 0, 0));
    assert_eq!(s.status(id), PassStatus::EndedEarly);
}

#[test]
fn an_old_agreement_to_end_early_lapses() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.contract.close_job(&id, &s.worker);
    s.contract.pay(&id);
    assert!(!s.contract.close_job(&id, &s.agency));
    assert!(!s.contract.job(&id).closed);
}

#[test]
fn a_job_cannot_be_closed_while_a_wage_is_due() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.contract.close_job(&id, &s.agency);
    s.at(s.payday(1));
    assert_eq!(
        s.contract.try_close_job(&id, &s.worker),
        Err(Ok(Error::WageDue))
    );
}

#[test]
fn strangers_cannot_close_a_job() {
    let s = Setup::new();
    let id = s.job(6, 2);
    let stranger = Address::generate(&s.env);
    assert_eq!(
        s.contract.try_close_job(&id, &stranger),
        Err(Ok(Error::NotAParty))
    );
}

#[test]
fn only_the_worker_can_claim_and_only_the_agency_can_pay() {
    let s = Setup::new();
    let id = s.job(6, 2);
    s.at(s.payday(1) + GRACE + 1);

    let sign = |who: &Address, fn_name: &'static str| {
        s.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &s.contract.address,
                fn_name,
                args: (id,).into_val(&s.env),
                sub_invokes: &[],
            },
        }]);
    };
    sign(&s.agency, "claim");
    assert!(s.contract.try_claim(&id).is_err());
    sign(&s.worker, "pay");
    assert!(s.contract.try_pay(&id).is_err());
    sign(&s.worker, "claim");
    assert!(s.contract.try_claim(&id).is_ok());
}

#[test]
fn bad_job_terms_are_refused() {
    let s = Setup::new();
    let soon = START + PERIOD;
    let create = |worker: &Address, role: &str, wage, first, period, grace, total, cover| {
        s.contract.try_create_job(
            &s.agency,
            worker,
            &String::from_str(&s.env, role),
            &wage,
            &first,
            &period,
            &grace,
            &total,
            &cover,
        )
    };
    let long_role = "x".repeat(41);
    let w = &s.worker;
    let cases = [
        (
            create(&s.agency, "Guard", WAGE, soon, 60, 20, 6, 2),
            Error::SameParty,
        ),
        (
            create(w, "Guard", 0, soon, 60, 20, 6, 2),
            Error::InvalidWage,
        ),
        (
            create(w, "Guard", i128::MAX, soon, 60, 20, 6, 2),
            Error::InvalidWage,
        ),
        (create(w, "", WAGE, soon, 60, 20, 6, 2), Error::InvalidRole),
        (
            create(w, &long_role, WAGE, soon, 60, 20, 6, 2),
            Error::InvalidRole,
        ),
        (
            create(w, "Guard", WAGE, START, 60, 20, 6, 2),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, soon, 59, 20, 6, 2),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, soon, 60, 60, 6, 2),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, u64::MAX, 60, 20, 6, 2),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, soon, 60, 20, 0, 0),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, soon, 60, 20, 61, 2),
            Error::InvalidSchedule,
        ),
        (
            create(w, "Guard", WAGE, soon, 60, 20, 6, 0),
            Error::InvalidCover,
        ),
        (
            create(w, "Guard", WAGE, soon, 60, 20, 6, 7),
            Error::InvalidCover,
        ),
    ];
    for (i, (result, expected)) in cases.into_iter().enumerate() {
        assert_eq!(result, Err(Ok(expected)), "case {i}");
    }
    assert_eq!(s.contract.job_count(), 0);
}

#[test]
fn money_locked_for_one_job_is_not_used_for_another() {
    let s = Setup::new();
    let first = s.job(6, 1);
    let second = s.job(6, 2);
    s.at(s.payday(2) + GRACE + 1);
    s.contract.claim(&first);
    assert_eq!(s.contract.try_claim(&first), Err(Ok(Error::NoCoverLeft)));
    assert_eq!(s.contract.job(&second).locked, 2 * WAGE);
    assert_eq!(s.token.balance(&s.contract.address), 2 * WAGE);
}

#[test]
fn passes_are_listed_in_pages() {
    let s = Setup::new();
    for _ in 0..3 {
        s.job(6, 1);
    }
    assert_eq!(s.contract.passes(&0, &20).len(), 3);
    assert_eq!(s.contract.passes(&3, &20).len(), 1);
    assert_eq!(s.contract.passes(&4, &20).len(), 0);
    assert_eq!(s.contract.passes(&u64::MAX, &20).len(), 0);
    assert_eq!(s.contract.passes(&1, &2).len(), 2);
    assert_eq!(s.contract.try_job(&99), Err(Ok(Error::JobNotFound)));
}

#[test]
fn several_workers_are_paid_with_one_signature() {
    let s = Setup::new();
    for _ in 0..3 {
        s.job(3, 1);
    }
    s.at(s.payday(1));
    let ids = soroban_sdk::vec![&s.env, 1u64, 2, 3];
    s.contract.pay_many(&s.agency, &ids);
    assert_eq!(s.env.auths().len(), 1);
    assert_eq!(s.balances(), (FUNDS - 6 * WAGE, 3 * WAGE, 3 * WAGE));
    for id in 1..=3 {
        assert_eq!(s.contract.job(&id).paid_on_time, 1);
    }
    assert_eq!(
        s.contract.try_pay_many(&s.agency, &ids),
        Err(Ok(Error::NotDueYet))
    );
}

#[test]
fn a_full_batch_is_accepted_and_a_larger_one_is_not() {
    let s = Setup::new();
    StellarAssetClient::new(&s.env, &s.token.address).mint(&s.agency, &(50 * WAGE));
    for _ in 0..11 {
        s.job(3, 1);
    }
    s.at(s.payday(1));
    let batch = |last: u64| Vec::from_iter(&s.env, 1..=last);
    assert_eq!(
        s.contract.try_pay_many(&s.agency, &batch(11)),
        Err(Ok(Error::InvalidBatch))
    );
    s.contract.pay_many(&s.agency, &batch(10));
    assert_eq!(s.token.balance(&s.worker), 10 * WAGE);
}

#[test]
fn if_one_payment_in_a_batch_fails_nobody_is_paid() {
    let s = Setup::new();
    s.job(3, 1);
    s.job(3, 1);
    s.at(s.payday(1));
    // Leave the agency with enough for one wage only.
    let spare = s.token.balance(&s.agency) - WAGE;
    s.token
        .transfer(&s.agency, Address::generate(&s.env), &spare);
    let ids = soroban_sdk::vec![&s.env, 1u64, 2];
    assert!(s.contract.try_pay_many(&s.agency, &ids).is_err());
    assert_eq!(s.token.balance(&s.worker), 0);
    assert_eq!(s.contract.job(&1).settled(), 0);
}

#[test]
fn bad_batches_are_refused() {
    let s = Setup::new();
    s.job(3, 1);
    s.job(3, 1);
    s.at(s.payday(1) + GRACE + 1);
    let pay =
        |who: &Address, ids: &[u64]| s.contract.try_pay_many(who, &Vec::from_slice(&s.env, ids));
    assert_eq!(pay(&s.agency, &[]), Err(Ok(Error::InvalidBatch)));
    assert_eq!(pay(&s.agency, &[1, 1]), Err(Ok(Error::InvalidBatch)));
    assert_eq!(pay(&s.agency, &[1, 9]), Err(Ok(Error::JobNotFound)));
    let stranger = Address::generate(&s.env);
    assert_eq!(pay(&stranger, &[1]), Err(Ok(Error::NotAParty)));
    // A month the worker has just claimed is not paid again.
    s.contract.claim(&1);
    assert_eq!(pay(&s.agency, &[1, 2]), Err(Ok(Error::NotDueYet)));
    assert_eq!(s.token.balance(&s.worker), WAGE);
}

#[test]
fn notice_ends_on_the_payday_after_next() {
    let s = Setup::new();
    let id = s.job(12, 2);
    s.at(s.payday(1));
    s.contract.pay(&id);
    s.at(s.payday(1) + 30); // half way through month 2
    s.contract.give_notice(&id);
    let job = s.contract.job(&id);
    assert_eq!(job.total_months, 3);
    assert_eq!(job.release_at, s.payday(3) + GRACE + PERIOD);
    assert_eq!(
        s.contract.try_give_notice(&id),
        Err(Ok(Error::NoticeAlreadyGiven))
    );
    // Paid up to the end: the agency closes straight away.
    s.contract.pay(&id);
    s.contract.pay(&id);
    assert!(s.contract.close_job(&id, &s.agency));
    assert_eq!(s.balances(), (FUNDS - 3 * WAGE, 3 * WAGE, 0));
}

#[test]
fn the_worker_can_still_claim_during_and_after_notice() {
    let s = Setup::new();
    let id = s.job(12, 2);
    s.contract.give_notice(&id); // before the first payday: 2 months left
    assert_eq!(s.contract.job(&id).total_months, 2);
    s.at(s.payday(2) + GRACE + PERIOD); // last second of the claim window
    assert_eq!(
        s.contract.try_close_job(&id, &s.agency),
        Err(Ok(Error::WageDue))
    );
    s.contract.claim(&id);
    s.contract.claim(&id);
    assert_eq!(s.token.balance(&s.worker), 2 * WAGE);
}

#[test]
fn the_agency_recovers_the_cover_when_a_worker_disappears() {
    let s = Setup::new();
    let id = s.job(12, 2);
    s.contract.give_notice(&id);
    s.at(s.payday(2) + GRACE + PERIOD + 1);
    assert_eq!(
        s.contract.try_close_job(&id, &s.worker),
        Err(Ok(Error::WageDue))
    );
    assert!(s.contract.close_job(&id, &s.agency));
    assert_eq!(s.balances(), (FUNDS, 0, 0));
    assert_eq!(s.status(id), PassStatus::EndedEarly);
}

#[test]
fn late_notice_still_leaves_a_full_period_to_claim() {
    let s = Setup::new();
    let id = s.job(2, 2);
    let now = s.payday(20); // long after the job should have finished
    s.at(now);
    s.contract.give_notice(&id);
    let job = s.contract.job(&id);
    assert_eq!((job.total_months, job.release_at), (2, now + PERIOD));
    assert_eq!(
        s.contract.try_close_job(&id, &s.agency),
        Err(Ok(Error::WageDue))
    );
    s.contract.claim(&id);
    s.at(now + PERIOD + 1);
    assert!(s.contract.close_job(&id, &s.agency));
    assert_eq!(s.balances(), (FUNDS - WAGE, WAGE, 0));
}

#[test]
fn notice_never_cuts_months_already_paid() {
    let s = Setup::new();
    let id = s.job(6, 1);
    for _ in 0..4 {
        s.contract.pay(&id);
    }
    s.contract.give_notice(&id);
    assert_eq!(s.contract.job(&id).total_months, 4);
    assert!(s.contract.close_job(&id, &s.agency));
}
