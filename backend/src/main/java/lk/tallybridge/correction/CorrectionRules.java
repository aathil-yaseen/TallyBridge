package lk.tallybridge.correction;

import java.util.Optional;

import lk.tallybridge.ledger.Account;
import lk.tallybridge.ledger.Journal;
import lk.tallybridge.matching.ProblemType;
import lk.tallybridge.money.Money;

/**
 * Decides which accounts each kind of problem moves money between.
 *
 * <p>We assume the shop's books already hold its own sales as money the provider owes us, and the fees exactly
 * as the provider reported them. A correction moves only the part that is wrong.
 */
final class CorrectionRules {

	private CorrectionRules() {
	}

	/** Returns nothing if the problem changes no amounts, such as money that only came late. */
	static Optional<Journal> journalFor(ProblemType type, Money amount) {
		return switch (type) {
			case MISSING_IN_REPORT, WRONG_AMOUNT, MISSING_BANK_CREDIT, WRONG_BANK_AMOUNT ->
				Optional.of(Journal.move(amount, Account.TO_RECOVER_FROM_PROVIDER, Account.PROVIDER_RECEIVABLE));
			case FEE_DIFFERENCE ->
				Optional.of(Journal.move(amount, Account.TO_RECOVER_FROM_PROVIDER, Account.PAYMENT_FEES));
			case PAID_TWICE ->
				Optional.of(Journal.move(amount, Account.PROVIDER_RECEIVABLE, Account.CUSTOMER_REFUNDS_OWED));
			case UNKNOWN_ORDER ->
				Optional.of(Journal.move(amount, Account.PROVIDER_RECEIVABLE, Account.UNIDENTIFIED_RECEIPTS));
			case UNKNOWN_BANK_CREDIT ->
				Optional.of(Journal.move(amount, Account.BANK, Account.UNIDENTIFIED_RECEIPTS));
			case DUPLICATE_IN_REPORT, CONFLICTING_ROWS, LATE_PAYOUT -> Optional.empty();
		};
	}

}
