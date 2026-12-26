package lk.tallybridge.correction;

import java.time.Instant;
import java.util.List;

import lk.tallybridge.ledger.JournalLine;
import lk.tallybridge.matching.ProblemType;
import lk.tallybridge.money.Money;

/**
 * A request to correct the books.
 *
 * @param reversesId the earlier correction this one cancels, or null
 * @param lines      what is written in the ledger when this is approved
 */
public record Correction(long id, ProblemType problemType, String source, String reference, Money amount,
		String reason, Status status, String proposedBy, Instant proposedAt, String decidedBy, Instant decidedAt,
		String decisionNote, Long reversesId, List<JournalLine> lines) {

	public enum Status {
		/** Waiting for another person. Nothing is in the ledger. */
		PROPOSED,
		/** Another person agreed. It is in the ledger. */
		APPROVED,
		/** Another person refused. Nothing is in the ledger. */
		REJECTED,
		/** It was approved, but a later correction cancelled it. */
		REVERSED
	}

	Correction withLines(List<JournalLine> newLines) {
		return new Correction(id, problemType, source, reference, amount, reason, status, proposedBy, proposedAt,
				decidedBy, decidedAt, decisionNote, reversesId, newLines);
	}

}
