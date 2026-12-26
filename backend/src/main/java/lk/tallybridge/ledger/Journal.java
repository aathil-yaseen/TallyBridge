package lk.tallybridge.ledger;

import java.util.List;

import lk.tallybridge.ledger.JournalLine.Side;
import lk.tallybridge.money.Money;

/** A double-entry journal: money never appears or disappears, it only moves between accounts. */
public record Journal(List<JournalLine> lines) {

	public Journal {
		lines = List.copyOf(lines);
		if (lines.size() < 2 || !total(lines, Side.DEBIT).equals(total(lines, Side.CREDIT))) {
			throw new IllegalArgumentException("Debits and credits must be equal");
		}
	}

	/** Moves money between two accounts. A negative amount moves it the other way. */
	public static Journal move(Money amount, Account debit, Account credit) {
		if (amount.isNegative()) {
			return move(amount.negated(), credit, debit);
		}
		return new Journal(List.of(new JournalLine(debit, Side.DEBIT, amount),
				new JournalLine(credit, Side.CREDIT, amount)));
	}

	/** The opposite journal. Posting both leaves every account as it was. */
	public Journal reversed() {
		return new Journal(lines.stream()
				.map(line -> new JournalLine(line.account(), line.side().opposite(), line.amount()))
				.toList());
	}

	private static Money total(List<JournalLine> lines, Side side) {
		return lines.stream()
				.filter(line -> line.side() == side)
				.map(JournalLine::amount)
				.reduce(Money::plus)
				.orElseThrow(() -> new IllegalArgumentException("A journal needs a debit and a credit"));
	}

}
