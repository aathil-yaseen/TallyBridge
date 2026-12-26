package lk.tallybridge.ledger;

import lk.tallybridge.money.Money;

/** One side of a journal. The amount is always positive; the side says the direction. */
public record JournalLine(Account account, Side side, Money amount) {

	public enum Side {

		DEBIT, CREDIT;

		Side opposite() {
			return this == DEBIT ? CREDIT : DEBIT;
		}

	}

	public JournalLine {
		if (amount.isNegative() || amount.isZero()) {
			throw new IllegalArgumentException("A journal line needs an amount above zero");
		}
	}

}
