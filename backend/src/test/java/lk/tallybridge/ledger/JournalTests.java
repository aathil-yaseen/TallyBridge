package lk.tallybridge.ledger;

import java.util.List;

import lk.tallybridge.ledger.JournalLine.Side;
import lk.tallybridge.money.Money;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JournalTests {

	private static final JournalLine DEBIT_75 = new JournalLine(Account.TO_RECOVER_FROM_PROVIDER, Side.DEBIT, lkr("75.00"));
	private static final JournalLine CREDIT_75 = new JournalLine(Account.PAYMENT_FEES, Side.CREDIT, lkr("75.00"));

	@Test
	void movesMoneyFromOneAccountToAnother() {
		assertThat(Journal.move(lkr("75.00"), Account.TO_RECOVER_FROM_PROVIDER, Account.PAYMENT_FEES).lines())
				.containsExactly(DEBIT_75, CREDIT_75);
	}

	@Test
	void movesANegativeAmountTheOtherWay() {
		assertThat(Journal.move(lkr("-75.00"), Account.PAYMENT_FEES, Account.TO_RECOVER_FROM_PROVIDER).lines())
				.containsExactly(DEBIT_75, CREDIT_75);
	}

	@Test
	void reversingTwiceGivesTheOriginal() {
		Journal journal = new Journal(List.of(DEBIT_75, CREDIT_75));

		assertThat(journal.reversed().lines()).extracting(JournalLine::side).containsExactly(Side.CREDIT, Side.DEBIT);
		assertThat(journal.reversed().reversed()).isEqualTo(journal);
	}

	@Test
	void refusesAJournalThatDoesNotBalance() {
		JournalLine credit74 = new JournalLine(Account.PAYMENT_FEES, Side.CREDIT, lkr("74.00"));

		assertThatThrownBy(() -> new Journal(List.of(DEBIT_75, credit74))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new Journal(List.of(DEBIT_75, DEBIT_75))).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> new Journal(List.of())).isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void refusesALineWithoutAPositiveAmount() {
		assertThatThrownBy(() -> new JournalLine(Account.BANK, Side.DEBIT, lkr("0.00")))
				.isInstanceOf(IllegalArgumentException.class);
	}

	private static Money lkr(String amount) {
		return Money.of(amount, "LKR");
	}

}
