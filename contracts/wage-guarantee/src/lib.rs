#![no_std]
//! Wage guarantee: an agency locks one or more months of a worker's wages
//! before the job starts. Normal wages are paid straight to the worker. If a
//! payday is missed, the worker claims that month from the locked money.
//!
//! "Month" below means one pay period. Its length is set per job, so a demo
//! can use one minute and a real job can use 30 days.

mod types;

#[cfg(test)]
mod test;

use types::{
    DataKey, JobClosed, JobCreated, NoticeGiven, ToppedUp, WageClaimed, WagePaid, MAX_BATCH,
    MAX_MONTHS, MAX_PAGE, MAX_PERIOD, MIN_PERIOD,
};
pub use types::{Error, Job, PassStatus, WagePass};

use soroban_sdk::{contract, contractimpl, token, Address, Env, String, Vec};

#[contract]
pub struct WageGuarantee;

#[contractimpl]
impl WageGuarantee {
    /// The wage token is fixed at deployment. If each job could choose its own
    /// token, an agency could lock a worthless one and still look "protected".
    pub fn __constructor(env: Env, token: Address) {
        env.storage().instance().set(&DataKey::Token, &token);
        env.storage().instance().set(&DataKey::JobCount, &0u64);
    }

    /// Agency: open a job and lock `cover_months` of wages.
    #[allow(clippy::too_many_arguments)]
    pub fn create_job(
        env: Env,
        agency: Address,
        worker: Address,
        role: String,
        wage: i128,
        first_payday: u64,
        period: u64,
        grace: u64,
        total_months: u32,
        cover_months: u32,
    ) -> Result<u64, Error> {
        agency.require_auth();

        if agency == worker {
            return Err(Error::SameParty);
        }
        if wage <= 0 {
            return Err(Error::InvalidWage);
        }
        if role.is_empty() || role.len() > 40 {
            return Err(Error::InvalidRole);
        }
        if first_payday <= env.ledger().timestamp()
            || !(MIN_PERIOD..=MAX_PERIOD).contains(&period)
            || grace >= period
        {
            return Err(Error::InvalidSchedule);
        }
        if total_months == 0 || total_months > MAX_MONTHS {
            return Err(Error::InvalidSchedule);
        }
        if cover_months == 0 || cover_months > total_months {
            return Err(Error::InvalidCover);
        }
        // Check the dates and the largest possible lock-up now, so the simple
        // arithmetic used later can never overflow.
        period
            .checked_mul(total_months as u64 + 3) // room for notice and claiming
            .and_then(|length| first_payday.checked_add(length))
            .ok_or(Error::InvalidSchedule)?;
        wage.checked_mul(total_months as i128)
            .ok_or(Error::InvalidWage)?;
        let locked = wage * cover_months as i128;

        let id = job_count(&env) + 1;
        let job = Job {
            id,
            agency: agency.clone(),
            worker: worker.clone(),
            role,
            wage,
            first_payday,
            period,
            grace,
            total_months,
            cover_months,
            locked,
            paid_on_time: 0,
            paid_late: 0,
            claimed: 0,
            agency_agreed: false,
            worker_agreed: false,
            release_at: 0,
            closed: false,
        };
        save(&env, &job);
        env.storage().instance().set(&DataKey::JobCount, &id);
        extend_instance(&env);

        wage_token(&env).transfer(&agency, env.current_contract_address(), &locked);

        JobCreated {
            id,
            agency,
            worker,
            locked,
        }
        .publish(&env);
        Ok(id)
    }

    /// Agency: pay the oldest unpaid month straight to the worker. The locked
    /// money is not touched.
    pub fn pay(env: Env, id: u64) -> Result<(), Error> {
        let job = load_open(&env, id)?;
        job.agency.require_auth();
        pay_month(&env, job)
    }

    /// Agency: pay one due month on each of several jobs, with one signature.
    /// Either every worker is paid or none is.
    ///
    /// Only months whose payday has come are accepted. Without that rule, a
    /// month claimed just before this runs would make it pay the next month.
    /// Ids must be in rising order, so a job can't be listed twice.
    pub fn pay_many(env: Env, agency: Address, ids: Vec<u64>) -> Result<(), Error> {
        agency.require_auth();
        if ids.is_empty() || ids.len() > MAX_BATCH {
            return Err(Error::InvalidBatch);
        }
        let mut last = 0;
        for id in ids.iter() {
            if id <= last {
                return Err(Error::InvalidBatch);
            }
            last = id;
            let job = load_open(&env, id)?;
            if job.agency != agency {
                return Err(Error::NotAParty);
            }
            if job.settled() < job.total_months && env.ledger().timestamp() < job.next_payday() {
                return Err(Error::NotDueYet);
            }
            pay_month(&env, job)?;
        }
        Ok(())
    }

    /// Worker: take one month's wage from the locked money, once the payday
    /// and its grace period have passed. Call again for each missed month.
    pub fn claim(env: Env, id: u64) -> Result<(), Error> {
        let mut job = load_open(&env, id)?;
        job.worker.require_auth();
        if job.settled() >= job.total_months {
            return Err(Error::NothingOwed);
        }
        if env.ledger().timestamp() <= job.next_deadline() {
            return Err(Error::TooEarly);
        }
        if job.locked < job.wage {
            return Err(Error::NoCoverLeft);
        }

        job.locked -= job.wage;
        job.claimed += 1;
        job.reset_agreement();
        save(&env, &job);

        wage_token(&env).transfer(&env.current_contract_address(), &job.worker, &job.wage);

        WageClaimed {
            id,
            month: job.settled(),
            amount: job.wage,
            locked: job.locked,
        }
        .publish(&env);
        Ok(())
    }

    /// Agency: lock more months. Cover can never exceed the months left.
    pub fn top_up(env: Env, id: u64, months: u32) -> Result<(), Error> {
        let mut job = load_open(&env, id)?;
        job.agency.require_auth();

        let cover = job
            .months_covered()
            .checked_add(months)
            .ok_or(Error::InvalidCover)?;
        if months == 0 || cover > job.total_months - job.settled() {
            return Err(Error::InvalidCover);
        }
        let amount = job.wage * months as i128;
        job.locked += amount;
        save(&env, &job);

        wage_token(&env).transfer(&job.agency, env.current_contract_address(), &amount);

        ToppedUp {
            id,
            amount,
            locked: job.locked,
        }
        .publish(&env);
        Ok(())
    }

    /// Agency: end the job without needing the worker to agree.
    ///
    /// The job's last payday becomes the first one at least a full period
    /// away, so the worker always gets a whole month's notice and never an
    /// unpaid part month. After that payday and its grace period, the worker
    /// has one more period to claim anything missed. Then the agency can call
    /// `close_job` alone, which is how it recovers the cover if a worker has
    /// disappeared.
    pub fn give_notice(env: Env, id: u64) -> Result<(), Error> {
        let mut job = load_open(&env, id)?;
        job.agency.require_auth();
        if job.release_at > 0 {
            return Err(Error::NoticeAlreadyGiven);
        }
        if job.settled() >= job.total_months {
            return Err(Error::NothingOwed);
        }

        let now = env.ledger().timestamp();
        let last_month = (job.paydays_passed(now) + 2).max(job.settled() as u64);
        job.total_months = last_month.min(job.total_months as u64) as u32;
        let last_payday = job.first_payday + job.period * (job.total_months as u64 - 1);
        job.release_at = (last_payday + job.grace).max(now) + job.period;
        save(&env, &job);

        NoticeGiven {
            id,
            total_months: job.total_months,
            release_at: job.release_at,
        }
        .publish(&env);
        Ok(())
    }

    /// End a job and return the unused lock-up to the agency.
    ///
    /// The agency can close alone when every month is settled, or when its
    /// notice has run out (see `give_notice`). Otherwise ending early needs
    /// both sides, and is refused while a wage is due, so a worker can't
    /// be pushed into signing away money already owed. An agreement to end
    /// early lapses when the next month is paid or claimed.
    ///
    /// Returns true once the job is closed, false if the other side still has
    /// to agree.
    pub fn close_job(env: Env, id: u64, caller: Address) -> Result<bool, Error> {
        let mut job = load_open(&env, id)?;
        caller.require_auth();

        if caller == job.agency {
            job.agency_agreed = true;
        } else if caller == job.worker {
            job.worker_agreed = true;
        } else {
            return Err(Error::NotAParty);
        }

        let all_settled = job.settled() >= job.total_months;
        let now = env.ledger().timestamp();
        let after_notice = caller == job.agency && job.released(now);
        if !all_settled && !after_notice {
            if now >= job.next_payday() {
                return Err(Error::WageDue);
            }
            if !(job.agency_agreed && job.worker_agreed) {
                save(&env, &job);
                return Ok(false);
            }
        }

        let refund = job.locked;
        job.locked = 0;
        job.closed = true;
        save(&env, &job);

        if refund > 0 {
            wage_token(&env).transfer(&env.current_contract_address(), &job.agency, &refund);
        }

        JobClosed {
            id,
            refund,
            completed: all_settled,
        }
        .publish(&env);
        Ok(true)
    }

    // ---- The Wage Pass -----------------------------------------------------
    // Every job has one pass, owned by its worker. There is no transfer
    // function at all, so it can't be sold or taken. The pass is worked out
    // from the job on every read, so it can't disagree with the money.

    pub fn pass(env: Env, id: u64) -> Result<WagePass, Error> {
        let job = load(&env, id)?;
        Ok(job.pass(env.ledger().timestamp()))
    }

    pub fn owner_of(env: Env, id: u64) -> Result<Address, Error> {
        Ok(load(&env, id)?.worker)
    }

    // ---- Reads -------------------------------------------------------------

    pub fn job(env: Env, id: u64) -> Result<Job, Error> {
        load(&env, id)
    }

    /// Passes `start..start + limit`, at most MAX_PAGE at a time. Ids start at 1.
    pub fn passes(env: Env, start: u64, limit: u32) -> Vec<WagePass> {
        let now = env.ledger().timestamp();
        let first = start.max(1);
        let end = first
            .saturating_add(limit.min(MAX_PAGE) as u64)
            .min(job_count(&env) + 1);
        let mut page = Vec::new(&env);
        for id in first..end {
            if let Ok(job) = load(&env, id) {
                page.push_back(job.pass(now));
            }
        }
        page
    }

    pub fn job_count(env: Env) -> u64 {
        job_count(&env)
    }

    pub fn token(env: Env) -> Address {
        env.storage().instance().get(&DataKey::Token).unwrap()
    }
}

/// Pay the oldest unpaid month. The caller must have checked the agency's
/// signature already.
fn pay_month(env: &Env, mut job: Job) -> Result<(), Error> {
    if job.settled() >= job.total_months {
        return Err(Error::NothingOwed);
    }

    let on_time = env.ledger().timestamp() <= job.next_deadline();
    if on_time {
        job.paid_on_time += 1;
    } else {
        job.paid_late += 1;
    }
    job.reset_agreement();
    save(env, &job);

    wage_token(env).transfer(&job.agency, &job.worker, &job.wage);

    WagePaid {
        id: job.id,
        month: job.settled(),
        amount: job.wage,
        on_time,
    }
    .publish(env);
    Ok(())
}

fn wage_token(env: &Env) -> token::TokenClient<'_> {
    let address: Address = env.storage().instance().get(&DataKey::Token).unwrap();
    token::TokenClient::new(env, &address)
}

fn job_count(env: &Env) -> u64 {
    env.storage()
        .instance()
        .get(&DataKey::JobCount)
        .unwrap_or(0)
}

fn load(env: &Env, id: u64) -> Result<Job, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Job(id))
        .ok_or(Error::JobNotFound)
}

fn load_open(env: &Env, id: u64) -> Result<Job, Error> {
    let job = load(env, id)?;
    if job.closed {
        return Err(Error::JobClosed);
    }
    Ok(job)
}

/// Save a job and keep it, and the contract itself, live for as long as the
/// network allows.
fn save(env: &Env, job: &Job) {
    let key = DataKey::Job(job.id);
    let store = env.storage().persistent();
    store.set(&key, job);
    let max = env.storage().max_ttl();
    store.extend_ttl(&key, max / 2, max);
    extend_instance(env);
}

fn extend_instance(env: &Env) {
    let max = env.storage().max_ttl();
    env.storage().instance().extend_ttl(max / 2, max);
}
