package lk.tallybridge.matching;

import java.time.LocalDate;
import java.util.List;

import lk.tallybridge.money.Money;

/**
 * The result of comparing the shop, the providers and the bank.
 *
 * @param payments one line for every order in the shop
 * @param problems what a person should look at; one problem can affect many payments
 * @param waiting  other records we cannot check yet, because a file is missing
 */
public record MatchingReport(Summary summary, List<PaymentLine> payments, List<Problem> problems,
		List<Waiting> waiting) {

	public enum Status {
		/** The shop, the provider and the bank all agree. */
		MATCHED,
		/** Something does not agree. */
		UNMATCHED,
		/** We need another file before we can decide. */
		WAITING
	}

	public record Summary(int orders, int matched, int unmatched, int waiting, int problems) {
	}

	/** @param reason why the payment is not matched, or null if it is */
	public record PaymentLine(String orderRef, LocalDate date, String provider, Money amount, Status status,
			String reason) {
	}

	/**
	 * One thing that is wrong.
	 *
	 * @param reference the order, transaction, payout or bank reference to look at
	 * @param amount    the money affected
	 */
	public record Problem(ProblemType type, String source, String reference, Money amount, String explanation) {
	}

	public record Waiting(String source, String reference, String reason) {
	}

}
