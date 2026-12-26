package lk.tallybridge.ledger;

import java.time.Instant;
import java.util.List;

import lk.tallybridge.money.Money;

/** The whole ledger, and the totals of every account that was used. */
public record LedgerView(List<Balance> balances, List<PostedJournal> journals) {

	public record Balance(Account account, Money debits, Money credits) {
	}

	public record PostedJournal(long journalId, long correctionId, Instant postedAt, List<JournalLine> lines) {
	}

}
