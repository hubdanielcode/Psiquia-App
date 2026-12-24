import test from "node:test";
import assert from "node:assert/strict";
import {
  canReviewAppointment,
  computeReviewStats,
  formatRatingPTBR,
  formatReviewerPublicName,
  REVIEW_MAX_COMMENT_LENGTH,
  reviewInputSchema,
} from "@/modules/reviews/domain/reviews";

const SAMPLE_UUID = "550e8400-e29b-41d4-a716-446655440000";

test("reviewInputSchema accepts 0 to 5 integer ratings, trims comments, and rejects out-of-range values", () => {
  for (const rating of [0, 1, 2, 3, 4, 5]) {
    const parsed = reviewInputSchema.safeParse({
      appointmentId: SAMPLE_UUID,
      rating,
      comment: "  Excelente acolhimento e pontualidade.  ",
      sessionOccurred: rating > 0,
    });
    assert.equal(parsed.success, true, `Expected rating ${rating} to be valid`);
    if (parsed.success) {
      assert.equal(parsed.data.rating, rating);
      assert.equal(parsed.data.comment, "Excelente acolhimento e pontualidade.");
    }
  }

  // Blank comment normalizes to null
  const emptyComment = reviewInputSchema.safeParse({
    appointmentId: SAMPLE_UUID,
    rating: 5,
    comment: "   ",
  });
  assert.equal(emptyComment.success, true);
  if (emptyComment.success) {
    assert.equal(emptyComment.data.comment, null);
    assert.equal(emptyComment.data.sessionOccurred, true);
  }

  // Rejects out of range, decimals, and oversized comments
  assert.equal(reviewInputSchema.safeParse({ appointmentId: SAMPLE_UUID, rating: -1 }).success, false);
  assert.equal(reviewInputSchema.safeParse({ appointmentId: SAMPLE_UUID, rating: 6 }).success, false);
  assert.equal(reviewInputSchema.safeParse({ appointmentId: SAMPLE_UUID, rating: 4.5 }).success, false);
  assert.equal(
    reviewInputSchema.safeParse({
      appointmentId: SAMPLE_UUID,
      rating: 4,
      comment: "a".repeat(REVIEW_MAX_COMMENT_LENGTH + 1),
    }).success,
    false,
  );
  assert.equal(reviewInputSchema.safeParse({ appointmentId: "not-a-uuid", rating: 5 }).success, false);
});

test("canReviewAppointment blocks future and in-progress sessions and unlocks right after session end", () => {
  const sessionStart = new Date("2026-10-10T14:00:00.000Z");

  // 1 hour before start -> blocked
  const before = canReviewAppointment(sessionStart, 50, new Date("2026-10-10T13:00:00.000Z"));
  assert.equal(before.allowed, false);

  // 25 minutes into a 50-minute session -> still blocked
  const during = canReviewAppointment(sessionStart, 50, new Date("2026-10-10T14:25:00.000Z"));
  assert.equal(during.allowed, false);

  // Exactly at session end -> allowed
  const exactEnd = canReviewAppointment(sessionStart, 50, new Date("2026-10-10T14:50:00.000Z"));
  assert.equal(exactEnd.allowed, true);

  // After session end -> allowed
  const after = canReviewAppointment(sessionStart, 50, new Date("2026-10-11T10:00:00.000Z"));
  assert.equal(after.allowed, true);
});

test("computeReviewStats, formatReviewerPublicName, and formatRatingPTBR format review outputs safely", () => {
  assert.deepEqual(computeReviewStats([]), { averageRating: null, reviewCount: 0 });
  assert.deepEqual(computeReviewStats([5, 4, 5]), { averageRating: 4.7, reviewCount: 3 });
  assert.deepEqual(computeReviewStats([0, 5]), { averageRating: 2.5, reviewCount: 2 });

  assert.equal(formatReviewerPublicName("Beatriz Nogueira"), "Beatriz N.");
  assert.equal(formatReviewerPublicName("  Lucas  "), "Lucas");
  assert.equal(formatReviewerPublicName(""), "Paciente verificado");
  assert.equal(formatReviewerPublicName(null), "Paciente verificado");

  assert.equal(formatRatingPTBR(4.8), "4,8");
  assert.equal(formatRatingPTBR(5), "5,0");
  assert.equal(formatRatingPTBR(0), "0,0");
});
