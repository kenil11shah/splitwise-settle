const PLAIN = {
  group_type: { trip: 'Trip', flatmates: 'Flatmates', couple: 'Couple', colleagues: 'Colleagues', family: 'Family', friends_general: 'Friends', unknown: 'Not clear' },
  blocker: { awkward_to_ask: 'Feels awkward asking', forgot_low_priority: 'Forgets to settle', doubt_about_balance: 'Does not trust the balance', paid_but_not_recorded: 'Paid outside, not recorded', partial_or_item_settle: 'Cannot record a part payment', waiting_for_batch: 'Waits until the end', cannot_pay_now: 'Cannot pay right now', cross_group_or_currency: 'Spread across groups', not_on_app: 'Friend not on the app', logging_limits: 'Free plan limit', payment_rail_issue: 'In-app payment fails', none: 'No problem described' },
  channel: { in_app: 'Paid inside the app', upi_direct: 'UPI', bank_or_card: 'Bank transfer or card', cash: 'Cash', netted_over_time: 'Cancelled out against later expenses', unknown: 'Not mentioned' },
  speed: { settles_fast: 'Settles fast', stays_open: 'Stays unpaid', unknown: 'Not clear' },
  trust: { doubts_math: 'Doubts the maths', trusts_numbers: 'Trusts the numbers', doubts_entries: 'Doubts the entries', doubts_payment_status: 'Unsure if a payment counted', not_mentioned: 'Not mentioned' },
  role: { tracker_organiser: 'Keeps track for the group', paid_first: 'Paid first and is owed money', owes: 'Owes money', both: 'Both paid and owes', unknown: 'Not clear' },
  stage: { recording: 'Recording a payment', checking_balance: 'Checking the balance', after_settling: 'After settling', paying: 'Paying', none: 'Not clear', asking: 'Asking for money', waiting: 'Waiting', adding: 'Adding expenses' },
  control: { High: 'A lot', Medium: 'Partly', Low: 'Very little' },
};
const plain = (field, v) => (PLAIN[field] && PLAIN[field][v]) || String(v ?? '').replace(/_/g, ' ');
