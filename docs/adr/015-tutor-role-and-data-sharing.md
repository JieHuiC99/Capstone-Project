# ADR-015: A tutor role with consented data sharing, and a booking demo without payments

- **Status:** Accepted by the developer on 2026-11-13. Supervisor and ethics review pending (Q14).
- **Update 5 Dec 2026:** the booking demo and the tutor directory (FR-TUTOR-03) were removed:
  fictional tutors and an unpaid booking flow made the prototype look unfinished and lay outside the
  proposal. The tutor role and consented sharing (FR-TUTOR-01/02) are unchanged.
- **Date:** 2026-11-13
- **Deciders:** Developer
- **Related requirements:** FR-TUTOR-01..03; NFR-SEC-01, NFR-PRIV-01, NFR-COST-01

## Context
The developer asked for a way to find real tutors and pay teaching fees. A paid marketplace
needs:
- a payment provider, with fees;
- tutor vetting and safety measures;
- legal terms and data-protection agreements.

That conflicts with the zero-cost constraint (NFR-COST-01) and the scope of a capstone.

## Decision
- **Role:** `Profile.role` is learner or tutor; one account has one role.
- **Consent first:**
  - A learner creates a single-use invite code. The tutor enters it, which makes a `TutorLink`.
  - The learner chooses per scope what the tutor may see: progress, weak points, exam results.
    Transcripts are never shared.
  - The learner can change scopes or revoke the link at any time. A revoked link or a scope
    turned off gives a **404**, exactly like a missing object.
- **Assignments:** a tutor can send a word list; cards are made only when the learner accepts it.
- **Directory and booking:**
  - `TutorProfile` (rate in MYR, shown only) and `BookingRequest` (requested / accepted /
    declined).
  - Six obviously fictional demo tutors (`seed_tutors`) are marked "Demo profile". Their
    requests are auto-accepted for the demo.
  - The confirm step says **"Demo only: no payment is taken"** and has no payment fields.
- **Deletion:** deleting either account cascades to its links, assignments, profile and bookings.

## Consequences
- **Privacy:** sharing is opt-in, granular and revocable; tests cover a non-linked tutor, a revoked
  link, a scope turned off, and acceptance by someone else.
- **Ethics:** a real deployment would need tutor identity checks, safeguarding, messaging
  moderation, terms, and a payment provider. These are future work and listed as limitations.
- **Cost:** no money is handled, so NFR-COST-01 is unaffected.

## Verification
`tests/test_tutoring.py` (11); app test for word-list parsing.
