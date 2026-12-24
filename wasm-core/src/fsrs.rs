use serde::{Deserialize, Serialize};
use std::cmp::Ordering;

/// Official FSRS-5 19-parameter default weight vector.
pub const FSRS5_DEFAULT_WEIGHTS: [f64; 19] = [
    0.40255, 1.18385, 3.173, 15.69105, // w0..w3: initial stability S0(G)
    7.1949, 0.5345, 1.4604, 0.0046,    // w4..w7: initial & updated difficulty
    1.54575, 0.1192, 1.01925,          // w8..w10: stability recall growth
    1.9395, 0.11, 0.29605, 2.2698,     // w11..w14: post-lapse forget stability
    0.2315, 2.9898,                    // w15 (hard penalty), w16 (easy bonus)
    0.51655, 0.6621,                   // w17..w18: FSRS-5 short-term same-day stability
];

const DECAY: f64 = -0.5;
/// `FACTOR = 0.9^(1/DECAY) - 1 = 19/81` so `R(S, S) = 0.9`.
const FACTOR: f64 = 19.0 / 81.0;
const MS_PER_DAY: f64 = 86_400_000.0;
const RELEARN_STEP_MINUTES: f64 = 10.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum FsrsState {
    #[default]
    #[serde(alias = "NEW")]
    New,
    #[serde(alias = "LEARNING")]
    Learning,
    #[serde(alias = "REVIEW")]
    Review,
    #[serde(alias = "RELEARNING")]
    Relearning,
}

#[derive(Debug, Clone, Deserialize)]
pub struct FsrsParamsInput {
    #[serde(default)]
    pub weights: Option<Vec<f64>>,
    #[serde(default = "default_desired_retention")]
    pub desired_retention: f64,
    #[serde(default = "default_max_interval_days")]
    pub maximum_interval_days: f64,
    #[serde(default = "default_enable_short_term")]
    pub enable_short_term: bool,
}

fn default_desired_retention() -> f64 {
    0.9
}

fn default_max_interval_days() -> f64 {
    36500.0
}

fn default_enable_short_term() -> bool {
    true
}

impl Default for FsrsParamsInput {
    fn default() -> Self {
        Self {
            weights: None,
            desired_retention: default_desired_retention(),
            maximum_interval_days: default_max_interval_days(),
            enable_short_term: default_enable_short_term(),
        }
    }
}

struct FsrsParams {
    w: [f64; 19],
    desired_retention: f64,
    max_interval_days: f64,
    enable_short_term: bool,
}

impl FsrsParams {
    fn from_input(inp: FsrsParamsInput) -> Self {
        let mut w = FSRS5_DEFAULT_WEIGHTS;
        if let Some(custom) = inp.weights {
            if custom.len() == 19 && custom.iter().all(|v| v.is_finite()) {
                for (i, val) in custom.into_iter().enumerate() {
                    w[i] = val;
                }
            }
        }
        let desired_retention = if inp.desired_retention.is_finite() {
            inp.desired_retention.clamp(0.70, 0.99)
        } else {
            0.9
        };
        let max_interval_days = if inp.maximum_interval_days.is_finite() {
            inp.maximum_interval_days.clamp(1.0, 36500.0)
        } else {
            36500.0
        };
        Self {
            w,
            desired_retention,
            max_interval_days,
            enable_short_term: inp.enable_short_term,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
pub struct FsrsCardInput {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub stability: f64,
    #[serde(default)]
    pub difficulty: f64,
    #[serde(default)]
    pub state: FsrsState,
    #[serde(default)]
    pub reps: u32,
    #[serde(default)]
    pub lapses: u32,
    #[serde(default)]
    pub last_review_ms: Option<f64>,
    #[serde(default)]
    pub next_review_ms: Option<f64>,
    #[serde(default)]
    pub mastered: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct FsrsRatingPreview {
    pub rating: u8,
    pub label_vi: String,
    pub state: FsrsState,
    pub stability: f64,
    pub difficulty: f64,
    pub interval_days: f64,
    pub scheduled_days: u32,
    pub next_review_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FsrsScheduleResult {
    pub id: String,
    pub rating: u8,
    pub state: FsrsState,
    pub stability: f64,
    pub difficulty: f64,
    pub retrievability: f64,
    pub elapsed_days: f64,
    pub interval_days: f64,
    pub scheduled_days: u32,
    pub reps: u32,
    pub lapses: u32,
    pub last_review_ms: f64,
    pub next_review_ms: f64,
    pub previews: Vec<FsrsRatingPreview>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FsrsPriorityItem {
    pub id: String,
    pub state: FsrsState,
    pub stability: f64,
    pub difficulty: f64,
    pub retrievability: f64,
    pub elapsed_days: f64,
    pub overdue_days: f64,
    pub is_due: bool,
    pub priority_score: f64,
    pub next_review_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FsrsBatchPrioritizeResult {
    pub items: Vec<FsrsPriorityItem>,
    pub due_count: usize,
    pub new_count: usize,
    pub total_count: usize,
    pub average_retrievability: f64,
}

fn round4(v: f64) -> f64 {
    if !v.is_finite() {
        return 0.0;
    }
    (v * 10_000.0).round() / 10_000.0
}

/// Power-law forgetting curve: `R(t, S) = (1 + FACTOR * t / S)^DECAY`.
pub fn retrievability(elapsed_days: f64, stability: f64) -> f64 {
    if !stability.is_finite() || stability <= 0.0 {
        return 0.0;
    }
    let t = if elapsed_days.is_finite() {
        elapsed_days.max(0.0)
    } else {
        0.0
    };
    (1.0 + FACTOR * t / stability).powf(DECAY).clamp(0.0, 1.0)
}

fn init_stability(w: &[f64; 19], rating: u8) -> f64 {
    let idx = (rating.clamp(1, 4) - 1) as usize;
    w[idx].max(0.01)
}

fn init_difficulty(w: &[f64; 19], rating: u8) -> f64 {
    let g = f64::from(rating.clamp(1, 4));
    (w[4] - (w[5] * (g - 1.0)).exp() + 1.0).clamp(1.0, 10.0)
}

fn next_difficulty(w: &[f64; 19], d: f64, rating: u8) -> f64 {
    let g = f64::from(rating.clamp(1, 4));
    let delta_d = -w[6] * (g - 3.0);
    let d_damped = d + delta_d * (10.0 - d) / 9.0;
    let d0_easy = init_difficulty(w, 4);
    (w[7] * d0_easy + (1.0 - w[7]) * d_damped).clamp(1.0, 10.0)
}

fn short_term_stability(w: &[f64; 19], s: f64, rating: u8) -> f64 {
    let g = f64::from(rating.clamp(1, 4));
    (s * (w[17] * (g - 3.0 + w[18])).exp()).max(0.01)
}

fn next_recall_stability(w: &[f64; 19], d: f64, s: f64, r: f64, rating: u8) -> f64 {
    let hard_penalty = if rating == 2 { w[15] } else { 1.0 };
    let easy_bonus = if rating == 4 { w[16] } else { 1.0 };
    let growth = w[8].exp()
        * (11.0 - d)
        * s.powf(-w[9])
        * ((w[10] * (1.0 - r)).exp() - 1.0)
        * hard_penalty
        * easy_bonus;
    (s * (1.0 + growth.max(0.0))).max(0.01)
}

fn next_forget_stability(w: &[f64; 19], d: f64, s: f64, r: f64) -> f64 {
    let sf = w[11]
        * d.powf(-w[12])
        * ((s + 1.0).powf(w[13]) - 1.0)
        * (w[14] * (1.0 - r)).exp();
    sf.min(s).max(0.01)
}

fn next_interval_days(stability: f64, desired_retention: f64, max_interval: f64) -> u32 {
    let raw = (stability / FACTOR) * (desired_retention.powf(1.0 / DECAY) - 1.0);
    let clamped = raw.round().clamp(1.0, max_interval);
    clamped as u32
}

fn rating_label_vi(rating: u8) -> &'static str {
    match rating {
        1 => "Quên (Học lại)",
        2 => "Khó",
        3 => "Tốt",
        _ => "Dễ",
    }
}

struct ComputedOutcome {
    state: FsrsState,
    stability: f64,
    difficulty: f64,
    interval_days: f64,
    scheduled_days: u32,
    next_review_ms: f64,
    reps: u32,
    lapses: u32,
}

fn compute_all_outcomes(
    card: &FsrsCardInput,
    now_ms: f64,
    params: &FsrsParams,
) -> (f64, f64, [ComputedOutcome; 4]) {
    let is_new = card.state == FsrsState::New || card.reps == 0 || card.stability <= 0.0;
    let elapsed_days = if is_new {
        0.0
    } else if let Some(last_ms) = card.last_review_ms.filter(|v| v.is_finite()) {
        ((now_ms - last_ms) / MS_PER_DAY).max(0.0)
    } else {
        0.0
    };

    let current_r = if is_new {
        1.0
    } else {
        retrievability(elapsed_days, card.stability)
    };

    let mut raw_s = [0.0f64; 4];
    let mut raw_d = [0.0f64; 4];

    for g in 1..=4u8 {
        let idx = (g - 1) as usize;
        if is_new {
            raw_s[idx] = init_stability(&params.w, g);
            raw_d[idx] = init_difficulty(&params.w, g);
        } else {
            let d = if card.difficulty.is_finite() && card.difficulty >= 1.0 {
                card.difficulty.clamp(1.0, 10.0)
            } else {
                init_difficulty(&params.w, 3)
            };
            let s = card.stability.max(0.01);
            raw_d[idx] = next_difficulty(&params.w, d, g);

            let same_day = params.enable_short_term
                && elapsed_days < 1.0
                && matches!(card.state, FsrsState::Learning | FsrsState::Relearning);

            if same_day {
                raw_s[idx] = short_term_stability(&params.w, s, g);
            } else if g == 1 {
                raw_s[idx] = next_forget_stability(&params.w, d, s, current_r);
            } else {
                raw_s[idx] = next_recall_stability(&params.w, d, s, current_r, g);
            }
        }
    }

    // Compute monotonic scheduled intervals for Hard (2), Good (3), Easy (4)
    let mut hard_days = next_interval_days(raw_s[1], params.desired_retention, params.max_interval_days);
    let mut good_days = next_interval_days(raw_s[2], params.desired_retention, params.max_interval_days);
    let mut easy_days = next_interval_days(raw_s[3], params.desired_retention, params.max_interval_days);

    if good_days < hard_days {
        good_days = hard_days;
    }
    if easy_days <= good_days {
        easy_days = (good_days + 1).min(params.max_interval_days as u32);
    }
    if is_new && hard_days > good_days {
        hard_days = good_days;
    }

    let again_step_days = RELEARN_STEP_MINUTES / 1440.0;
    let again_state = if is_new {
        FsrsState::Learning
    } else {
        FsrsState::Relearning
    };
    let again_lapses = if is_new { card.lapses } else { card.lapses + 1 };

    let outcomes = [
        ComputedOutcome {
            state: again_state,
            stability: raw_s[0],
            difficulty: raw_d[0],
            interval_days: again_step_days,
            scheduled_days: 0,
            next_review_ms: (now_ms + RELEARN_STEP_MINUTES * 60_000.0).round(),
            reps: card.reps + 1,
            lapses: again_lapses,
        },
        ComputedOutcome {
            state: FsrsState::Review,
            stability: raw_s[1],
            difficulty: raw_d[1],
            interval_days: f64::from(hard_days),
            scheduled_days: hard_days,
            next_review_ms: (now_ms + f64::from(hard_days) * MS_PER_DAY).round(),
            reps: card.reps + 1,
            lapses: card.lapses,
        },
        ComputedOutcome {
            state: FsrsState::Review,
            stability: raw_s[2],
            difficulty: raw_d[2],
            interval_days: f64::from(good_days),
            scheduled_days: good_days,
            next_review_ms: (now_ms + f64::from(good_days) * MS_PER_DAY).round(),
            reps: card.reps + 1,
            lapses: card.lapses,
        },
        ComputedOutcome {
            state: FsrsState::Review,
            stability: raw_s[3],
            difficulty: raw_d[3],
            interval_days: f64::from(easy_days),
            scheduled_days: easy_days,
            next_review_ms: (now_ms + f64::from(easy_days) * MS_PER_DAY).round(),
            reps: card.reps + 1,
            lapses: card.lapses,
        },
    ];

    (elapsed_days, current_r, outcomes)
}

pub fn fsrs_schedule_impl(
    card_json: &str,
    rating: u8,
    now_ms: f64,
    params_json: &str,
) -> Result<FsrsScheduleResult, String> {
    if !(1..=4).contains(&rating) {
        return Err("rating FSRS phải nằm trong khoảng 1 (Again) .. 4 (Easy).".to_string());
    }
    if !now_ms.is_finite() || now_ms < 0.0 {
        return Err("now_ms không hợp lệ.".to_string());
    }

    let card: FsrsCardInput = if card_json.trim().is_empty() {
        FsrsCardInput::default()
    } else {
        serde_json::from_str(card_json).map_err(|e| format!("card_json không hợp lệ: {}", e))?
    };

    let params_inp: FsrsParamsInput = if params_json.trim().is_empty() {
        FsrsParamsInput::default()
    } else {
        serde_json::from_str(params_json)
            .map_err(|e| format!("params_json không hợp lệ: {}", e))?
    };
    let params = FsrsParams::from_input(params_inp);

    let (elapsed_days, current_r, outcomes) = compute_all_outcomes(&card, now_ms, &params);
    let previews: Vec<FsrsRatingPreview> = outcomes
        .iter()
        .enumerate()
        .map(|(i, o)| {
            let r = (i + 1) as u8;
            FsrsRatingPreview {
                rating: r,
                label_vi: rating_label_vi(r).to_string(),
                state: o.state,
                stability: round4(o.stability),
                difficulty: round4(o.difficulty),
                interval_days: round4(o.interval_days),
                scheduled_days: o.scheduled_days,
                next_review_ms: o.next_review_ms,
            }
        })
        .collect();

    let chosen = &outcomes[(rating - 1) as usize];
    Ok(FsrsScheduleResult {
        id: card.id,
        rating,
        state: chosen.state,
        stability: round4(chosen.stability),
        difficulty: round4(chosen.difficulty),
        retrievability: round4(current_r),
        elapsed_days: round4(elapsed_days),
        interval_days: round4(chosen.interval_days),
        scheduled_days: chosen.scheduled_days,
        reps: chosen.reps,
        lapses: chosen.lapses,
        last_review_ms: now_ms.round(),
        next_review_ms: chosen.next_review_ms,
        previews,
    })
}

pub fn fsrs_batch_prioritize_impl(
    cards_json: &str,
    now_ms: f64,
    limit: usize,
) -> Result<FsrsBatchPrioritizeResult, String> {
    if !now_ms.is_finite() || now_ms < 0.0 {
        return Err("now_ms không hợp lệ.".to_string());
    }
    let cards: Vec<FsrsCardInput> =
        serde_json::from_str(cards_json).map_err(|e| format!("cards_json không hợp lệ: {}", e))?;

    let mut items: Vec<FsrsPriorityItem> = Vec::with_capacity(cards.len());
    let mut due_count = 0usize;
    let mut new_count = 0usize;
    let mut r_sum = 0.0f64;
    let mut r_cnt = 0usize;

    for card in cards {
        let is_new = card.state == FsrsState::New || card.reps == 0 || card.stability <= 0.0;
        let elapsed_days = if is_new {
            0.0
        } else if let Some(last_ms) = card.last_review_ms.filter(|v| v.is_finite()) {
            ((now_ms - last_ms) / MS_PER_DAY).max(0.0)
        } else {
            0.0
        };

        let r = if is_new {
            1.0
        } else {
            let val = retrievability(elapsed_days, card.stability);
            r_sum += val;
            r_cnt += 1;
            val
        };

        let next_ms = card.next_review_ms.filter(|v| v.is_finite()).unwrap_or(now_ms);
        let overdue_days = ((now_ms - next_ms) / MS_PER_DAY).max(0.0);
        let is_due = !card.mastered && (is_new || next_ms <= now_ms);

        if is_new {
            new_count += 1;
        }
        if is_due {
            due_count += 1;
        }

        let priority_score = if card.mastered {
            -100.0
        } else if is_new {
            // Interleave new cards cleanly behind acutely overdue/forgetting cards
            55.0 + f64::from(card.lapses.min(5)) * 2.0
        } else if is_due {
            let forgetting_urgency = (1.0 - r) * 100.0;
            let overdue_boost = (overdue_days + 1.0).ln() * 14.0;
            let lapse_boost = f64::from(card.lapses.min(10)) * 3.5;
            let diff_boost = card.difficulty.clamp(1.0, 10.0) * 1.2;
            let relearn_boost = if matches!(card.state, FsrsState::Learning | FsrsState::Relearning) {
                25.0
            } else {
                0.0
            };
            40.0 + forgetting_urgency + overdue_boost + lapse_boost + diff_boost + relearn_boost
        } else {
            // Upcoming cards ordered by lowest retrievability & closest due time
            let days_until = ((next_ms - now_ms) / MS_PER_DAY).max(0.01);
            (1.0 - r) * 30.0 + (1.0 / (days_until + 1.0)) * 15.0
        };

        items.push(FsrsPriorityItem {
            id: card.id,
            state: card.state,
            stability: round4(card.stability),
            difficulty: round4(card.difficulty),
            retrievability: round4(r),
            elapsed_days: round4(elapsed_days),
            overdue_days: round4(overdue_days),
            is_due,
            priority_score: round4(priority_score),
            next_review_ms: next_ms.round(),
        });
    }

    items.sort_by(|a, b| {
        b.priority_score
            .total_cmp(&a.priority_score)
            .then_with(|| {
                a.next_review_ms
                    .partial_cmp(&b.next_review_ms)
                    .unwrap_or(Ordering::Equal)
            })
            .then_with(|| a.id.cmp(&b.id))
    });

    let total_count = items.len();
    if limit > 0 && items.len() > limit {
        items.truncate(limit);
    }

    let average_retrievability = if r_cnt > 0 {
        round4(r_sum / r_cnt as f64)
    } else {
        1.0
    };

    Ok(FsrsBatchPrioritizeResult {
        items,
        due_count,
        new_count,
        total_count,
        average_retrievability,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fsrs5_retrievability_identity_at_s() {
        let r = retrievability(10.0, 10.0);
        assert!((r - 0.9).abs() < 1e-6, "Expected R(S, S) == 0.9, got {}", r);
    }

    #[test]
    fn fsrs5_new_card_and_progression() {
        let t0 = 1_700_000_000_000.0;
        let res1 = fsrs_schedule_impl(r#"{"id":"m1"}"#, 3, t0, "{}").unwrap();
        assert_eq!(res1.state, FsrsState::Review);
        assert_eq!(res1.reps, 1);
        assert_eq!(res1.lapses, 0);
        assert!(res1.stability > 3.0);
        assert_eq!(res1.previews.len(), 4);
        // Monotonic intervals across Again < Hard <= Good < Easy
        assert!(res1.previews[0].interval_days < res1.previews[1].interval_days);
        assert!(res1.previews[1].scheduled_days <= res1.previews[2].scheduled_days);
        assert!(res1.previews[2].scheduled_days < res1.previews[3].scheduled_days);

        // Next review at scheduled time -> Good grows stability substantially
        let t1 = res1.next_review_ms;
        let card2 = serde_json::json!({
            "id": "m1",
            "stability": res1.stability,
            "difficulty": res1.difficulty,
            "state": "review",
            "reps": res1.reps,
            "lapses": res1.lapses,
            "last_review_ms": res1.last_review_ms,
            "next_review_ms": res1.next_review_ms
        })
        .to_string();
        let res2 = fsrs_schedule_impl(&card2, 3, t1, "{}").unwrap();
        assert!(res2.stability > res1.stability * 2.0);
        assert!(res2.scheduled_days > res1.scheduled_days);

        // Lapse (Again = 1) lowers stability, increments lapses, puts in Relearning (10 min retry)
        let res_lapse = fsrs_schedule_impl(&card2, 1, t1, "{}").unwrap();
        assert_eq!(res_lapse.state, FsrsState::Relearning);
        assert_eq!(res_lapse.lapses, 1);
        assert!(res_lapse.stability <= res1.stability);
        assert_eq!(res_lapse.scheduled_days, 0);
    }

    #[test]
    fn fsrs5_batch_prioritize_orders_overdue_and_at_risk_first() {
        let now = 1_700_000_000_000.0;
        let cards = serde_json::json!([
            {
                "id": "future_safe",
                "stability": 30.0,
                "difficulty": 4.0,
                "state": "review",
                "reps": 5,
                "lapses": 0,
                "last_review_ms": now - 2.0 * MS_PER_DAY,
                "next_review_ms": now + 28.0 * MS_PER_DAY
            },
            {
                "id": "overdue_critical",
                "stability": 2.0,
                "difficulty": 8.5,
                "state": "review",
                "reps": 4,
                "lapses": 2,
                "last_review_ms": now - 10.0 * MS_PER_DAY,
                "next_review_ms": now - 8.0 * MS_PER_DAY
            },
            {
                "id": "brand_new",
                "state": "new"
            },
            {
                "id": "mastered_card",
                "stability": 100.0,
                "difficulty": 2.0,
                "state": "review",
                "reps": 10,
                "mastered": true,
                "last_review_ms": now - 20.0 * MS_PER_DAY,
                "next_review_ms": now - 1.0 * MS_PER_DAY
            }
        ])
        .to_string();

        let res = fsrs_batch_prioritize_impl(&cards, now, 10).unwrap();
        assert_eq!(res.total_count, 4);
        assert_eq!(res.due_count, 2); // overdue_critical + brand_new
        assert_eq!(res.new_count, 1);
        assert_eq!(res.items[0].id, "overdue_critical");
        assert_eq!(res.items[1].id, "brand_new");
        assert_eq!(res.items[3].id, "mastered_card");
    }
}
