use soroban_sdk::{contracterror, contractevent, contracttype, Address, String};

pub const MIN_PERIOD: u64 = 60; // one minute, for demos
pub const MAX_PERIOD: u64 = 366 * 24 * 60 * 60;
pub const MAX_MONTHS: u32 = 60;
pub const MAX_PAGE: u32 = 20;
/// Kept small so a full batch fits in one Stellar transaction.
pub const MAX_BATCH: u32 = 10;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    JobNotFound = 1,
    JobClosed = 2,
    SameParty = 3,
    InvalidWage = 4,
    InvalidRole = 5,
    InvalidSchedule = 6,
    InvalidCover = 7,
    NothingOwed = 8,
    TooEarly = 9,
    NoCoverLeft = 10,
    NotAParty = 11,
    WageDue = 12,
    InvalidBatch = 13,
    NotDueYet = 14,
    NoticeAlreadyGiven = 15,
}

#[contracttype]
pub enum DataKey {
    Token,
    JobCount,
    Job(u64),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Job {
    pub id: u64,
    pub agency: Address,
    pub worker: Address,
    pub role: String,
    pub wage: i128,
    pub first_payday: u64,
    pub period: u64,
    pub grace: u64,
    /// Months of work. Giving notice can shorten it.
    pub total_months: u32,
    /// Months locked when the job was created.
    pub cover_months: u32,
    pub locked: i128,
    pub paid_on_time: u32,
    pub paid_late: u32,
    pub claimed: u32,
    pub agency_agreed: bool,
    pub worker_agreed: bool,
    /// After notice, when the agency may close alone; 0 if none was given.
    pub release_at: u64,
    pub closed: bool,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PassStatus {
    /// Wages are locked and nothing is due.
    Protected = 0,
    /// Payday has arrived; the agency is inside its grace period.
    PaydayDue = 1,
    /// Payday was missed and the worker can claim.
    Claimable = 2,
    /// Less is locked than the agency first promised.
    LowCover = 3,
    /// Nothing is locked and work remains.
    Unprotected = 4,
    /// Every month was settled.
    Completed = 5,
    /// Both sides agreed to end the job early.
    EndedEarly = 6,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WagePass {
    pub job: Job,
    pub status: PassStatus,
    pub months_covered: u32,
    pub months_settled: u32,
    /// The payday of the oldest unpaid month; 0 when there is none.
    pub next_payday: u64,
    /// When that month becomes claimable; 0 when there is none.
    pub claim_after: u64,
}

impl Job {
    pub fn settled(&self) -> u32 {
        self.paid_on_time + self.paid_late + self.claimed
    }

    pub fn months_covered(&self) -> u32 {
        (self.locked / self.wage) as u32
    }

    /// How many paydays have come by `now`, paid or not.
    pub fn paydays_passed(&self, now: u64) -> u64 {
        if now < self.first_payday {
            0
        } else {
            (now - self.first_payday) / self.period + 1
        }
    }

    /// True once notice has run out and the worker has had time to claim.
    pub fn released(&self, now: u64) -> bool {
        self.release_at > 0 && now > self.release_at
    }

    /// An agreement to end early only counts for the current month.
    pub fn reset_agreement(&mut self) {
        self.agency_agreed = false;
        self.worker_agreed = false;
    }

    /// The payday of the oldest unpaid month.
    pub fn next_payday(&self) -> u64 {
        self.first_payday + self.period * self.settled() as u64
    }

    /// The last moment that payment still counts as on time.
    pub fn next_deadline(&self) -> u64 {
        self.next_payday() + self.grace
    }

    pub fn status(&self, now: u64) -> PassStatus {
        let left = self.total_months - self.settled();
        if left == 0 {
            PassStatus::Completed
        } else if self.closed {
            PassStatus::EndedEarly
        } else if self.months_covered() == 0 {
            PassStatus::Unprotected
        } else if now > self.next_deadline() {
            PassStatus::Claimable
        } else if now >= self.next_payday() {
            PassStatus::PaydayDue
        } else if self.months_covered() < self.cover_months.min(left) {
            PassStatus::LowCover
        } else {
            PassStatus::Protected
        }
    }

    pub fn pass(self, now: u64) -> WagePass {
        let open = !self.closed && self.settled() < self.total_months;
        WagePass {
            status: self.status(now),
            months_covered: self.months_covered(),
            months_settled: self.settled(),
            next_payday: if open { self.next_payday() } else { 0 },
            claim_after: if open { self.next_deadline() } else { 0 },
            job: self,
        }
    }
}

#[contractevent]
pub struct JobCreated {
    #[topic]
    pub id: u64,
    pub agency: Address,
    pub worker: Address,
    pub locked: i128,
}

#[contractevent]
pub struct WagePaid {
    #[topic]
    pub id: u64,
    pub month: u32,
    pub amount: i128,
    pub on_time: bool,
}

#[contractevent]
pub struct WageClaimed {
    #[topic]
    pub id: u64,
    pub month: u32,
    pub amount: i128,
    pub locked: i128,
}

#[contractevent]
pub struct ToppedUp {
    #[topic]
    pub id: u64,
    pub amount: i128,
    pub locked: i128,
}

#[contractevent]
pub struct NoticeGiven {
    #[topic]
    pub id: u64,
    pub total_months: u32,
    pub release_at: u64,
}

#[contractevent]
pub struct JobClosed {
    #[topic]
    pub id: u64,
    pub refund: i128,
    pub completed: bool,
}
